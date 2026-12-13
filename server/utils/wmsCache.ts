import type { WmsLayerKey, WmsLayerOption, WmsMetaResponse } from '#shared/types/merapi'
import {
  createExternalTimer,
  extractErrorDetails,
  logExternalEvent,
  readResponsePreviewForLog,
  sanitizeUrlForLog
} from './externalLogger.ts'
import { DISCLAIMER_TEXT, SOURCE_LABEL, validateMagmaBaseUrl } from './magma.ts'

export const WMS_ZOOM = 12
export const WMS_TILE_SIZE = 256
export const WMS_GRID_BOUNDS = {
  minX: 3302,
  maxX: 3306,
  minY: 2131,
  maxY: 2135,
  centerX: 3304,
  centerY: 2133
} as const

export const WMS_CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const WMS_TIMEOUT_MS = 8000
export const MAX_WMS_TILE_BYTES = 2 * 1024 * 1024
export const WMS_MAX_CONCURRENT_UPSTREAM = 3
export const BASEMAP_MAX_CONCURRENT_UPSTREAM = 4

const WEB_MERCATOR_HALF_CIRCUMFERENCE = 20037508.342789244
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff]
const WMS_DEFAULT_MAX_RETRIES = 1
const WMS_DEFAULT_RETRY_DELAY_MS = 250
const BASEMAP_USER_AGENT =
  'InclusiveMerapiAssistant/1.0 (+https://github.com/faiz-jihad/Hackathon-Kementrian-ESDM)'

export const WMS_LAYER_OPTIONS: WmsLayerOption[] = [
  {
    key: 'pmbgi:KRB_GA_2023_KSP',
    label: 'Kawasan Rawan Bencana (KRB) Gunungapi',
    description: 'Menampilkan zona rawan bencana gunungapi resmi sekitar Gunung Merapi.'
  }
]

const ALLOWED_LAYERS = new Set<WmsLayerKey>(WMS_LAYER_OPTIONS.map((layer) => layer.key))

export type BasemapProvider = 'osm' | 'esri'

interface CachedWmsTile {
  buffer: Uint8Array
  contentType: string
  fetchedAtMs: number
  expiresAtMs: number
}

interface CachedBasemapTile extends CachedWmsTile {
  provider: BasemapProvider
}

function createConcurrencyLimiter(maxConcurrent: number) {
  let active = 0
  const waiters: Array<() => void> = []

  return {
    async run<T>(fn: () => Promise<T>): Promise<T> {
      if (active >= maxConcurrent) {
        await new Promise<void>((resolve) => waiters.push(resolve))
      } else {
        active += 1
      }
      try {
        return await fn()
      } finally {
        const next = waiters.shift()
        if (next) {
          next()
        } else {
          active -= 1
        }
      }
    }
  }
}

const wmsLimiter = createConcurrencyLimiter(WMS_MAX_CONCURRENT_UPSTREAM)
const basemapLimiter = createConcurrencyLimiter(BASEMAP_MAX_CONCURRENT_UPSTREAM)
const tileCache = new Map<string, CachedWmsTile>()
const inFlightTiles = new Map<string, Promise<WmsTileResult>>()
const basemapCache = new Map<string, CachedBasemapTile>()
const inFlightBasemapTiles = new Map<string, Promise<BasemapTileResult>>()

export function resetWmsCacheForTesting(): void {
  tileCache.clear()
  inFlightTiles.clear()
  basemapCache.clear()
  inFlightBasemapTiles.clear()
}

export function isAllowedWmsLayer(layer: string): layer is WmsLayerKey {
  return ALLOWED_LAYERS.has(layer as WmsLayerKey)
}

export function isWithinMerapiGrid(x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= WMS_GRID_BOUNDS.minX &&
    x <= WMS_GRID_BOUNDS.maxX &&
    y >= WMS_GRID_BOUNDS.minY &&
    y <= WMS_GRID_BOUNDS.maxY
  )
}

export function tileToWebMercatorBbox(z: number, x: number, y: number): string {
  const numTiles = 2 ** z
  const worldSpan = WEB_MERCATOR_HALF_CIRCUMFERENCE * 2
  const tileSpan = worldSpan / numTiles

  const minX = -WEB_MERCATOR_HALF_CIRCUMFERENCE + x * tileSpan
  const maxX = -WEB_MERCATOR_HALF_CIRCUMFERENCE + (x + 1) * tileSpan
  const maxY = WEB_MERCATOR_HALF_CIRCUMFERENCE - y * tileSpan
  const minY = WEB_MERCATOR_HALF_CIRCUMFERENCE - (y + 1) * tileSpan

  return `${minX},${minY},${maxX},${maxY}`
}

export function buildWmsTileUrl(baseUrl: string, layer: WmsLayerKey, x: number, y: number): string {
  if (!isAllowedWmsLayer(layer) || !isWithinMerapiGrid(x, y)) {
    throw new Error('Parameter layer atau koordinat tile WMS di luar batas Merapi yang diizinkan.')
  }

  const cleanedBase = validateMagmaBaseUrl(baseUrl)
  const url = new URL(`${cleanedBase}/public/geohazard/map-layer/wms`)
  url.searchParams.set('service', 'WMS')
  url.searchParams.set('request', 'GetMap')
  url.searchParams.set('layers', layer)
  url.searchParams.set('styles', '')
  url.searchParams.set('format', 'image/png')
  url.searchParams.set('transparent', 'true')
  url.searchParams.set('version', '1.1.1')
  url.searchParams.set('tiled', 'true')
  url.searchParams.set('width', String(WMS_TILE_SIZE))
  url.searchParams.set('height', String(WMS_TILE_SIZE))
  url.searchParams.set('srs', 'EPSG:3857')
  url.searchParams.set('bbox', tileToWebMercatorBbox(WMS_ZOOM, x, y))
  return url.toString()
}

function hasSignature(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) {
    return false
  }
  return signature.every((expected, idx) => bytes[idx] === expected)
}

function hasPngSignature(bytes: Uint8Array): boolean {
  return hasSignature(bytes, PNG_SIGNATURE)
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  return hasSignature(bytes, JPEG_SIGNATURE)
}

function extractMediaType(rawContentType: string): string {
  return (rawContentType.split(';', 1)[0] || '').trim().toLowerCase()
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer())
    return buffer.byteLength > maxBytes ? null : buffer
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (!value || value.byteLength === 0) {
        continue
      }
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

function waitMs(delayMs: number): Promise<void> {
  if (delayMs <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

export interface WmsTileResult {
  buffer: Uint8Array
  contentType: string
  fetchedAtIso: string
  expiresAtIso: string
  fromCache: boolean
}

export interface BasemapTileResult extends WmsTileResult {
  provider: BasemapProvider
}

export function buildOsmBasemapUrl(x: number, y: number): string {
  if (!isWithinMerapiGrid(x, y)) {
    throw new Error('Koordinat tile peta dasar di luar batas Merapi yang diizinkan.')
  }
  return `https://tile.openstreetmap.org/${WMS_ZOOM}/${x}/${y}.png`
}

export function buildEsriBasemapUrl(x: number, y: number): string {
  if (!isWithinMerapiGrid(x, y)) {
    throw new Error('Koordinat tile peta dasar di luar batas Merapi yang diizinkan.')
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${WMS_ZOOM}/${y}/${x}`
}

export async function getWmsTile(options: {
  baseUrl: string
  layer: string
  x: number
  y: number
  fetchImpl?: typeof fetch
  now?: () => number
  maxRetries?: number
  retryDelayMs?: number
}): Promise<WmsTileResult> {
  if (!isAllowedWmsLayer(options.layer)) {
    throw new Error('Layer WMS tidak termasuk daftar layer yang diizinkan.')
  }

  if (!isWithinMerapiGrid(options.x, options.y)) {
    throw new Error('Koordinat tile WMS berada di luar wilayah grid Merapi (zoom 12).')
  }

  let tileUrl: string
  try {
    tileUrl = buildWmsTileUrl(options.baseUrl, options.layer, options.x, options.y)
  } catch (err) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-wms',
      event: 'config_invalid',
      meta: {
        layer: options.layer,
        x: options.x,
        y: options.y,
        ...extractErrorDetails(err)
      }
    })
    throw err
  }
  const target = sanitizeUrlForLog(tileUrl)

  const now = options.now ?? (() => Date.now())
  const nowMs = now()
  const cacheKey = `${options.layer}:${WMS_ZOOM}:${options.x}:${options.y}`
  const existing = tileCache.get(cacheKey)

  if (existing && nowMs < existing.expiresAtMs) {
    logExternalEvent({
      level: 'debug',
      service: 'magma-wms',
      event: 'cache_hit',
      meta: { layer: options.layer, x: options.x, y: options.y }
    })
    return {
      buffer: existing.buffer,
      contentType: existing.contentType,
      fetchedAtIso: new Date(existing.fetchedAtMs).toISOString(),
      expiresAtIso: new Date(existing.expiresAtMs).toISOString(),
      fromCache: true
    }
  }

  if (existing && nowMs >= existing.expiresAtMs) {
    tileCache.delete(cacheKey)
  }

  const existingInFlight = inFlightTiles.get(cacheKey)
  if (existingInFlight) {
    return existingInFlight
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const maxRetries = Math.max(0, options.maxRetries ?? WMS_DEFAULT_MAX_RETRIES)
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? WMS_DEFAULT_RETRY_DELAY_MS)

  const handleTransientFailure = (
    err: unknown,
    attempt: number,
    canRetry: boolean,
    durationMs: number
  ): true => {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    if (canRetry) {
      logExternalEvent({
        level: 'debug',
        service: 'magma-wms',
        event: 'retry_scheduled',
        durationMs,
        meta: {
          target,
          layer: options.layer,
          x: options.x,
          y: options.y,
          attempt: attempt + 1,
          reason: isTimeout ? 'timeout' : 'network_error'
        }
      })
      return true
    }
    logExternalEvent({
      level: isTimeout ? 'warn' : 'error',
      service: 'magma-wms',
      event: isTimeout ? 'timeout' : 'network_error',
      durationMs,
      meta: {
        target,
        layer: options.layer,
        x: options.x,
        y: options.y,
        ...extractErrorDetails(err)
      }
    })
    throw err
  }

  const promise = (async (): Promise<WmsTileResult> => {
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const canRetry = attempt < maxRetries
      const outcome = await wmsLimiter.run(
        async (): Promise<{ retry: true } | { retry: false; result: WmsTileResult }> => {
          const timer = createExternalTimer()
          let response: Response
          try {
            response = await fetchImpl(tileUrl, {
              headers: { Accept: 'image/png' },
              redirect: 'manual',
              signal: AbortSignal.timeout(WMS_TIMEOUT_MS)
            })
          } catch (err) {
            handleTransientFailure(err, attempt, canRetry, timer.elapsedMs())
            return { retry: true }
          }

          let bodyConsumed = false
          try {
            if (response.status >= 300 && response.status < 400) {
              logExternalEvent({
                level: 'warn',
                service: 'magma-wms',
                event: 'redirect_rejected',
                status: response.status,
                durationMs: timer.elapsedMs(),
                meta: { target, layer: options.layer, x: options.x, y: options.y }
              })
              throw new Error('Layanan WMS mengembalikan redirect yang tidak diizinkan.')
            }

            if (!response.ok) {
              if (response.status >= 500 && canRetry) {
                await response.body?.cancel().catch(() => {})
                bodyConsumed = true
                logExternalEvent({
                  level: 'debug',
                  service: 'magma-wms',
                  event: 'retry_scheduled',
                  status: response.status,
                  durationMs: timer.elapsedMs(),
                  meta: {
                    target,
                    layer: options.layer,
                    x: options.x,
                    y: options.y,
                    attempt: attempt + 1,
                    reason: `http_${response.status}`
                  }
                })
                return { retry: true }
              }

              const durationMs = timer.elapsedMs()
              const contentType = response.headers.get('content-type')?.trim()
              const responsePreview = await readResponsePreviewForLog(response)
              logExternalEvent({
                level: response.status >= 500 ? 'error' : 'warn',
                service: 'magma-wms',
                event: 'http_error',
                status: response.status,
                durationMs,
                meta: {
                  target,
                  layer: options.layer,
                  x: options.x,
                  y: options.y,
                  ...(contentType ? { contentType } : {}),
                  ...(responsePreview ? { responsePreview } : {})
                }
              })
              throw new Error(`Layanan WMS mengembalikan HTTP ${response.status}.`)
            }

            const rawContentType = response.headers.get('content-type') || ''
            if (extractMediaType(rawContentType) !== 'image/png') {
              logExternalEvent({
                level: 'warn',
                service: 'magma-wms',
                event: 'invalid_content_type',
                status: response.status,
                durationMs: timer.elapsedMs(),
                meta: {
                  target,
                  layer: options.layer,
                  x: options.x,
                  y: options.y,
                  contentType: rawContentType.toLowerCase()
                }
              })
              throw new Error('Respons WMS bukan berkas gambar PNG yang valid.')
            }

            const contentLengthRaw = response.headers.get('content-length')
            if (contentLengthRaw !== null) {
              const contentLength = Number(contentLengthRaw)
              if (Number.isFinite(contentLength) && contentLength > MAX_WMS_TILE_BYTES) {
                logExternalEvent({
                  level: 'warn',
                  service: 'magma-wms',
                  event: 'size_limit_exceeded',
                  status: response.status,
                  durationMs: timer.elapsedMs(),
                  meta: { target, layer: options.layer, x: options.x, y: options.y, contentLength }
                })
                throw new Error('Ukuran berkas tile WMS melebihi batas aman.')
              }
            }

            bodyConsumed = true
            let buffer: Uint8Array | null
            try {
              buffer = await readBoundedBytes(response, MAX_WMS_TILE_BYTES)
            } catch (err) {
              handleTransientFailure(err, attempt, canRetry, timer.elapsedMs())
              return { retry: true }
            }

            if (!buffer) {
              logExternalEvent({
                level: 'warn',
                service: 'magma-wms',
                event: 'size_limit_exceeded',
                status: response.status,
                durationMs: timer.elapsedMs(),
                meta: { target, layer: options.layer, x: options.x, y: options.y }
              })
              throw new Error('Ukuran berkas tile WMS melebihi batas aman.')
            }

            if (!hasPngSignature(buffer)) {
              logExternalEvent({
                level: 'warn',
                service: 'magma-wms',
                event: 'invalid_png_payload',
                status: response.status,
                durationMs: timer.elapsedMs(),
                meta: {
                  target,
                  layer: options.layer,
                  x: options.x,
                  y: options.y,
                  bytes: buffer.byteLength
                }
              })
              throw new Error('Isi berkas tile WMS bukan gambar PNG yang valid.')
            }

            const completedMs = now()
            const expiresAtMs = completedMs + WMS_CACHE_TTL_MS

            tileCache.set(cacheKey, {
              buffer,
              contentType: 'image/png',
              fetchedAtMs: completedMs,
              expiresAtMs
            })

            logExternalEvent({
              level: 'info',
              service: 'magma-wms',
              event: 'tile_fetched',
              status: response.status,
              durationMs: timer.elapsedMs(),
              meta: {
                target,
                layer: options.layer,
                x: options.x,
                y: options.y,
                bytes: buffer.byteLength
              }
            })

            return {
              retry: false,
              result: {
                buffer,
                contentType: 'image/png',
                fetchedAtIso: new Date(completedMs).toISOString(),
                expiresAtIso: new Date(expiresAtMs).toISOString(),
                fromCache: false
              }
            }
          } finally {
            if (!bodyConsumed && !response.bodyUsed) {
              await response.body?.cancel().catch(() => {})
            }
          }
        }
      )

      if (outcome.retry) {
        await waitMs(retryDelayMs)
        continue
      }
      return outcome.result
    }

    throw new Error('Gagal memuat tile WMS setelah percobaan ulang.')
  })().finally(() => {
    if (inFlightTiles.get(cacheKey) === promise) {
      inFlightTiles.delete(cacheKey)
    }
  })

  inFlightTiles.set(cacheKey, promise)
  return promise
}

function normalizeBasemapContentType(rawContentType: string): 'image/png' | 'image/jpeg' | null {
  const mediaType = extractMediaType(rawContentType)
  if (mediaType === 'image/png') {
    return 'image/png'
  }
  if (mediaType === 'image/jpeg' || mediaType === 'image/jpg') {
    return 'image/jpeg'
  }
  return null
}

function hasValidBasemapImageBytes(buffer: Uint8Array, mimeType: 'image/png' | 'image/jpeg'): boolean {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_WMS_TILE_BYTES) {
    return false
  }
  return mimeType === 'image/png' ? hasPngSignature(buffer) : hasJpegSignature(buffer)
}

async function fetchValidatedBasemapTile(options: {
  fetchImpl: typeof fetch
  tileUrl: string
  provider: BasemapProvider
}): Promise<{ buffer: Uint8Array; mimeType: 'image/png' | 'image/jpeg'; status: number }> {
  const response = await options.fetchImpl(options.tileUrl, {
    headers: {
      Accept: 'image/png,image/jpeg;q=0.9',
      'User-Agent': BASEMAP_USER_AGENT
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(WMS_TIMEOUT_MS)
  })

  let bodyConsumed = false
  try {
    if (response.status >= 300 && response.status < 400) {
      throw new Error(`Provider ${options.provider} mengembalikan redirect HTTP ${response.status}.`)
    }

    if (!response.ok) {
      throw new Error(`Provider ${options.provider} mengembalikan HTTP ${response.status}.`)
    }

    const mimeType = normalizeBasemapContentType(response.headers.get('content-type') || '')
    if (!mimeType) {
      throw new Error(`Provider ${options.provider} mengembalikan tipe konten bukan gambar.`)
    }

    const contentLengthRaw = response.headers.get('content-length')
    if (contentLengthRaw !== null) {
      const contentLength = Number(contentLengthRaw)
      if (Number.isFinite(contentLength) && contentLength > MAX_WMS_TILE_BYTES) {
        throw new Error(`Ukuran tile peta dasar dari ${options.provider} melebihi batas aman.`)
      }
    }

    bodyConsumed = true
    const buffer = await readBoundedBytes(response, MAX_WMS_TILE_BYTES)
    if (!buffer) {
      throw new Error(`Ukuran tile peta dasar dari ${options.provider} melebihi batas aman.`)
    }
    if (!hasValidBasemapImageBytes(buffer, mimeType)) {
      throw new Error(`Berkas tile peta dasar dari ${options.provider} bukan gambar valid.`)
    }

    return {
      buffer,
      mimeType,
      status: response.status
    }
  } finally {
    if (!bodyConsumed && !response.bodyUsed) {
      await response.body?.cancel().catch(() => {})
    }
  }
}

export async function getBasemapTile(options: {
  x: number
  y: number
  fetchImpl?: typeof fetch
  now?: () => number
}): Promise<BasemapTileResult> {
  if (!isWithinMerapiGrid(options.x, options.y)) {
    throw new Error('Koordinat tile peta dasar berada di luar wilayah grid Merapi (zoom 12).')
  }

  const now = options.now ?? (() => Date.now())
  const nowMs = now()
  const cacheKey = `${WMS_ZOOM}:${options.x}:${options.y}`
  const existing = basemapCache.get(cacheKey)

  if (existing && nowMs < existing.expiresAtMs) {
    logExternalEvent({
      level: 'debug',
      service: 'map-basemap',
      event: 'cache_hit',
      meta: { provider: existing.provider, x: options.x, y: options.y }
    })
    return {
      buffer: existing.buffer,
      contentType: existing.contentType,
      provider: existing.provider,
      fetchedAtIso: new Date(existing.fetchedAtMs).toISOString(),
      expiresAtIso: new Date(existing.expiresAtMs).toISOString(),
      fromCache: true
    }
  }

  if (existing && nowMs >= existing.expiresAtMs) {
    basemapCache.delete(cacheKey)
  }

  const existingInFlight = inFlightBasemapTiles.get(cacheKey)
  if (existingInFlight) {
    return existingInFlight
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const providers: BasemapProvider[] = ['osm', 'esri']

  const promise = basemapLimiter
    .run(async (): Promise<BasemapTileResult> => {
      let lastError: Error = new Error('Gagal memuat tile peta dasar.')

      for (let i = 0; i < providers.length; i += 1) {
        const provider = providers[i]!
        const nextProvider = providers[i + 1]
        const tileUrl =
          provider === 'osm'
            ? buildOsmBasemapUrl(options.x, options.y)
            : buildEsriBasemapUrl(options.x, options.y)
        const target = sanitizeUrlForLog(tileUrl)
        const timer = createExternalTimer()

        try {
          const { buffer, mimeType, status } = await fetchValidatedBasemapTile({
            fetchImpl,
            tileUrl,
            provider
          })

          const completedMs = now()
          const expiresAtMs = completedMs + WMS_CACHE_TTL_MS

          basemapCache.set(cacheKey, {
            buffer,
            contentType: mimeType,
            provider,
            fetchedAtMs: completedMs,
            expiresAtMs
          })

          logExternalEvent({
            level: 'info',
            service: 'map-basemap',
            event: 'tile_fetched',
            status,
            durationMs: timer.elapsedMs(),
            meta: {
              target,
              provider,
              x: options.x,
              y: options.y,
              bytes: buffer.byteLength
            }
          })

          return {
            buffer,
            contentType: mimeType,
            provider,
            fetchedAtIso: new Date(completedMs).toISOString(),
            expiresAtIso: new Date(expiresAtMs).toISOString(),
            fromCache: false
          }
        } catch (err) {
          lastError = err instanceof Error ? err : new Error('Gagal memuat tile peta dasar.')
          if (nextProvider) {
            logExternalEvent({
              level: 'debug',
              service: 'map-basemap',
              event: 'provider_fallback',
              durationMs: timer.elapsedMs(),
              meta: {
                provider,
                nextProvider,
                x: options.x,
                y: options.y,
                ...extractErrorDetails(err)
              }
            })
          } else {
            logExternalEvent({
              level: 'warn',
              service: 'map-basemap',
              event: 'fetch_failed',
              durationMs: timer.elapsedMs(),
              meta: {
                target,
                provider,
                x: options.x,
                y: options.y,
                ...extractErrorDetails(err)
              }
            })
          }
        }
      }

      throw lastError
    })
    .finally(() => {
      if (inFlightBasemapTiles.get(cacheKey) === promise) {
        inFlightBasemapTiles.delete(cacheKey)
      }
    })

  inFlightBasemapTiles.set(cacheKey, promise)
  return promise
}

function formatIsoToWib(iso: string | null): string | null {
  if (!iso) {
    return null
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date) + ' WIB'
  )
}

export function getWmsMeta(nowMs = Date.now()): WmsMetaResponse {
  let latestFetchedMs: number | null = null
  let earliestExpiresMs: number | null = null
  let hasActiveEntry = false
  let hadExpiredEntry = false

  for (const [key, entry] of tileCache.entries()) {
    if (nowMs >= entry.expiresAtMs) {
      hadExpiredEntry = true
      tileCache.delete(key)
      continue
    }
    hasActiveEntry = true
    if (latestFetchedMs === null || entry.fetchedAtMs > latestFetchedMs) {
      latestFetchedMs = entry.fetchedAtMs
    }
    if (earliestExpiresMs === null || entry.expiresAtMs < earliestExpiresMs) {
      earliestExpiresMs = entry.expiresAtMs
    }
  }

  const lastUpdatedIso = latestFetchedMs !== null ? new Date(latestFetchedMs).toISOString() : null
  const expiresAtIso = earliestExpiresMs !== null ? new Date(earliestExpiresMs).toISOString() : null

  return {
    sourceLabel: SOURCE_LABEL,
    disclaimer: DISCLAIMER_TEXT,
    zoom: WMS_ZOOM,
    grid: { ...WMS_GRID_BOUNDS, tileSize: WMS_TILE_SIZE },
    layers: WMS_LAYER_OPTIONS,
    cacheTtlHours: 24,
    lastUpdatedIso,
    lastUpdatedWib: formatIsoToWib(lastUpdatedIso),
    expiresAtIso,
    isExpired: !hasActiveEntry && hadExpiredEntry
  }
}
