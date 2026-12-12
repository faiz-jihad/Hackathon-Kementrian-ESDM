import type { WmsLayerKey, WmsLayerOption, WmsMetaResponse } from '../../shared/types/merapi'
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

const WEB_MERCATOR_HALF_CIRCUMFERENCE = 20037508.342789244
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export const WMS_LAYER_OPTIONS: WmsLayerOption[] = [
  {
    key: 'pmbgi:KRB_GA_2023_KSP',
    label: 'Kawasan Rawan Bencana (KRB) Gunungapi',
    description: 'Menampilkan zona rawan bencana gunungapi resmi sekitar Gunung Merapi.'
  },
  {
    key: 'pmbgi:ga_rek',
    label: 'Peta Zona Rekomendasi Gunungapi',
    description: 'Menampilkan batas radius dan zona rekomendasi keselamatan PVMBG.'
  }
]

const ALLOWED_LAYERS = new Set<WmsLayerKey>(WMS_LAYER_OPTIONS.map((layer) => layer.key))

interface CachedWmsTile {
  buffer: Uint8Array
  contentType: string
  fetchedAtMs: number
  expiresAtMs: number
}

const tileCache = new Map<string, CachedWmsTile>()

export function resetWmsCacheForTesting(): void {
  tileCache.clear()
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

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) {
    return false
  }
  return PNG_SIGNATURE.every((expected, idx) => bytes[idx] === expected)
}

export interface WmsTileResult {
  buffer: Uint8Array
  contentType: string
  fetchedAtIso: string
  expiresAtIso: string
  fromCache: boolean
}

export async function getWmsTile(options: {
  baseUrl: string
  layer: string
  x: number
  y: number
  fetchImpl?: typeof fetch
  now?: () => number
}): Promise<WmsTileResult> {
  if (!isAllowedWmsLayer(options.layer)) {
    throw new Error('Layer WMS tidak termasuk daftar layer yang diizinkan.')
  }

  if (!isWithinMerapiGrid(options.x, options.y)) {
    throw new Error('Koordinat tile WMS berada di luar wilayah grid Merapi (zoom 12).')
  }

  const nowMs = (options.now ?? (() => Date.now()))()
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

  const fetchImpl = options.fetchImpl ?? fetch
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
  const timer = createExternalTimer()

  let response: Response
  try {
    response = await fetchImpl(tileUrl, {
      headers: { Accept: 'image/png' },
      redirect: 'manual',
      signal: AbortSignal.timeout(WMS_TIMEOUT_MS)
    })
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    logExternalEvent({
      level: isTimeout ? 'warn' : 'error',
      service: 'magma-wms',
      event: isTimeout ? 'timeout' : 'network_error',
      durationMs: timer.elapsedMs(),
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

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (!contentType.startsWith('image/png')) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-wms',
      event: 'invalid_content_type',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: { target, layer: options.layer, x: options.x, y: options.y, contentType }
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

  const arrayBuffer = await response.arrayBuffer()
  const buffer = new Uint8Array(arrayBuffer)

  if (buffer.byteLength > MAX_WMS_TILE_BYTES || !hasPngSignature(buffer)) {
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

  const expiresAtMs = nowMs + WMS_CACHE_TTL_MS

  tileCache.set(cacheKey, {
    buffer,
    contentType: 'image/png',
    fetchedAtMs: nowMs,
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
    buffer,
    contentType: 'image/png',
    fetchedAtIso: new Date(nowMs).toISOString(),
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    fromCache: false
  }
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
