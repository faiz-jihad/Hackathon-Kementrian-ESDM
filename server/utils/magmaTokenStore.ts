import { timingSafeEqual } from 'node:crypto'
import { get as blobGet, put as blobPut } from '@vercel/blob'
import {
  createExternalTimer,
  extractErrorDetails,
  logExternalEvent,
  readResponsePreviewForLog,
  sanitizeUrlForLog
} from './externalLogger.ts'
import { isTokenExpired, parseRetryAfterSeconds, validateMagmaBaseUrl } from './magma.ts'

export const MAGMA_TOKEN_BLOB_PATH = 'magma/token.json'
export const MAGMA_LOGIN_TIMEOUT_MS = 8000
export const MAGMA_LOGIN_COOLDOWN_MS = 60 * 60 * 1000

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN_VALUE_PATTERN = /^[\x21-\x7E]+$/

export interface StoredMagmaToken {
  token: string
  expiredAt: string
  updatedAtIso: string
}

export interface MagmaBlobStorage {
  get: (
    pathname: string,
    options: { access: 'private'; useCache?: boolean }
  ) => Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> | null } | null>
  put: (
    pathname: string,
    body: string,
    options: {
      access: 'private'
      addRandomSuffix?: boolean
      allowOverwrite?: boolean
      contentType?: string
    }
  ) => Promise<unknown>
}

export class MagmaTokenRefreshError extends Error {
  statusCode: number
  retryAfterSeconds?: number

  constructor(message: string, statusCode = 502, retryAfterSeconds?: number) {
    super(message)
    this.name = 'MagmaTokenRefreshError'
    this.statusCode = statusCode
    this.retryAfterSeconds = retryAfterSeconds
  }
}

let inMemoryToken: StoredMagmaToken | null = null
let lastSuccessfulLoginMs = 0
let loginRateLimitUntilMs = 0
let inFlightRefreshPromise: Promise<RefreshMagmaTokenResult> | null = null

export function resetMagmaTokenStoreForTesting(): void {
  inMemoryToken = null
  lastSuccessfulLoginMs = 0
  loginRateLimitUntilMs = 0
  inFlightRefreshPromise = null
}

export function clearInMemoryMagmaToken(): void {
  inMemoryToken = null
}

export function isVercelBlobConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.BLOB_READ_WRITE_TOKEN?.trim() || env.BLOB_STORE_ID?.trim())
}

export function verifyCronAuthorization(
  authHeader: string | undefined,
  expectedSecret: string | undefined
): boolean {
  const secret = typeof expectedSecret === 'string' ? expectedSecret.trim() : ''
  if (!secret || typeof authHeader !== 'string') {
    return false
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  if (!match) {
    return false
  }

  const provided = match[1].trim()
  const expectedBuf = Buffer.from(secret, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (expectedBuf.length !== providedBuf.length) {
    return false
  }

  return timingSafeEqual(expectedBuf, providedBuf)
}

function isUsableTokenRecord(
  token: string | undefined,
  expiredAt: string | undefined,
  nowMs: number
): boolean {
  const cleanedToken = typeof token === 'string' ? token.trim() : ''
  const cleanedExpiry = typeof expiredAt === 'string' ? expiredAt.trim() : ''
  if (!cleanedToken || !TOKEN_VALUE_PATTERN.test(cleanedToken) || !cleanedExpiry) {
    return false
  }
  return !isTokenExpired(cleanedExpiry, nowMs)
}

function isValidTokenExpiryFormat(expiredAt: string): boolean {
  const cleaned = expiredAt.trim()
  if (!cleaned) {
    return false
  }
  return !isTokenExpired(cleaned, Number.NEGATIVE_INFINITY)
}

function parseStoredMagmaToken(raw: string): StoredMagmaToken | null {
  try {
    const parsed = JSON.parse(raw) as Partial<StoredMagmaToken> | null
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    const token = typeof parsed.token === 'string' ? parsed.token.trim() : ''
    const expiredAt = typeof parsed.expiredAt === 'string' ? parsed.expiredAt.trim() : ''
    const updatedAtIso =
      typeof parsed.updatedAtIso === 'string' && parsed.updatedAtIso.trim()
        ? parsed.updatedAtIso.trim()
        : new Date().toISOString()

    if (!token || !TOKEN_VALUE_PATTERN.test(token) || !isValidTokenExpiryFormat(expiredAt)) {
      return null
    }

    return { token, expiredAt, updatedAtIso }
  } catch {
    return null
  }
}

function defaultBlobStorage(): MagmaBlobStorage {
  return {
    get: blobGet,
    put: blobPut
  }
}

export async function readStoredMagmaTokenFromBlob(
  blobImpl?: MagmaBlobStorage
): Promise<StoredMagmaToken | null> {
  if (!blobImpl && !isVercelBlobConfigured()) {
    return null
  }

  const storage = blobImpl ?? defaultBlobStorage()
  try {
    const result = await storage.get(MAGMA_TOKEN_BLOB_PATH, {
      access: 'private',
      useCache: false
    })
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null
    }
    const text = await new Response(result.stream).text()
    return parseStoredMagmaToken(text)
  } catch (err) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-auth',
      event: 'blob_read_failed',
      meta: extractErrorDetails(err)
    })
    return null
  }
}

export async function writeStoredMagmaTokenToBlob(
  record: StoredMagmaToken,
  blobImpl?: MagmaBlobStorage
): Promise<boolean> {
  if (!blobImpl && !isVercelBlobConfigured()) {
    return false
  }

  const storage = blobImpl ?? defaultBlobStorage()
  await storage.put(MAGMA_TOKEN_BLOB_PATH, JSON.stringify(record), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json'
  })
  return true
}

export interface LoginMagmaOptions {
  baseUrl: string
  appId: string
  secretKey: string
  fetchImpl?: typeof fetch
  now?: () => number
}

export async function loginMagmaStakeholder(options: LoginMagmaOptions): Promise<StoredMagmaToken> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? (() => Date.now())
  const nowMs = now()

  let baseUrl: string
  try {
    baseUrl = validateMagmaBaseUrl(options.baseUrl)
  } catch (err) {
    throw new MagmaTokenRefreshError(
      err instanceof Error ? err.message : 'Base URL MAGMA tidak valid.',
      500
    )
  }

  const appId = options.appId.trim()
  const secretKey = options.secretKey.trim()
  if (!appId || !UUID_PATTERN.test(appId) || !secretKey) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-auth',
      event: 'config_invalid',
      status: 503,
      meta: { reason: 'missing_or_invalid_credentials' }
    })
    throw new MagmaTokenRefreshError(
      'Kredensial MAGMA_APP_ID atau MAGMA_SECRET_KEY di server belum dikonfigurasi dengan valid.',
      503
    )
  }

  const loginUrl = new URL(baseUrl)
  loginUrl.pathname = `${loginUrl.pathname.replace(/\/+$/, '')}/login/stakeholder`
  loginUrl.searchParams.set('app_id', appId)
  loginUrl.searchParams.set('secret_key', secretKey)
  const target = sanitizeUrlForLog(loginUrl.toString())
  const timer = createExternalTimer()

  let response: Response
  try {
    response = await fetchImpl(loginUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(MAGMA_LOGIN_TIMEOUT_MS)
    })
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    logExternalEvent({
      level: isTimeout ? 'warn' : 'error',
      service: 'magma-auth',
      event: isTimeout ? 'login_timeout' : 'login_network_error',
      status: isTimeout ? 504 : 502,
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        ...extractErrorDetails(err)
      }
    })
    throw new MagmaTokenRefreshError(
      isTimeout
        ? 'Permintaan login MAGMA melebihi batas waktu 8 detik.'
        : 'Gagal menghubungi endpoint login MAGMA Indonesia.',
      isTimeout ? 504 : 502
    )
  }

  if (response.status >= 300 && response.status < 400) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-auth',
      event: 'login_redirect_rejected',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: { target }
    })
    throw new MagmaTokenRefreshError(
      'Endpoint login MAGMA mengembalikan redirect yang tidak diizinkan.',
      502
    )
  }

  if (response.status === 429) {
    const retryAfter = parseRetryAfterSeconds(response.headers.get('retry-after'), nowMs)
    loginRateLimitUntilMs = nowMs + retryAfter * 1000
    logExternalEvent({
      level: 'warn',
      service: 'magma-auth',
      event: 'login_rate_limited',
      status: 429,
      durationMs: timer.elapsedMs(),
      meta: { target, retryAfterSeconds: retryAfter }
    })
    throw new MagmaTokenRefreshError(
      'Batas permintaan login MAGMA tercapai (HTTP 429).',
      429,
      retryAfter
    )
  }

  if (response.status === 401 || response.status === 403) {
    const responsePreview = await readResponsePreviewForLog(response)
    logExternalEvent({
      level: 'error',
      service: 'magma-auth',
      event: 'login_rejected',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        ...(responsePreview ? { responsePreview } : {})
      }
    })
    throw new MagmaTokenRefreshError(
      `Login MAGMA ditolak oleh server hulu (HTTP ${response.status}).`,
      503
    )
  }

  if (!response.ok) {
    const responsePreview = await readResponsePreviewForLog(response)
    logExternalEvent({
      level: response.status >= 500 ? 'error' : 'warn',
      service: 'magma-auth',
      event: 'login_http_error',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        ...(responsePreview ? { responsePreview } : {})
      }
    })
    throw new MagmaTokenRefreshError(
      `Endpoint login MAGMA mengembalikan status HTTP ${response.status}.`,
      response.status >= 500 ? 502 : 503
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch (err) {
    logExternalEvent({
      level: 'error',
      service: 'magma-auth',
      event: 'login_invalid_json',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        ...extractErrorDetails(err)
      }
    })
    throw new MagmaTokenRefreshError('Respons JSON login MAGMA tidak dapat dibaca.', 502)
  }

  const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null
  const token = typeof obj?.token === 'string' ? obj.token.trim() : ''
  const expiredAt = typeof obj?.expired_at === 'string' ? obj.expired_at.trim() : ''

  if (!token || !TOKEN_VALUE_PATTERN.test(token) || !isValidTokenExpiryFormat(expiredAt)) {
    logExternalEvent({
      level: 'error',
      service: 'magma-auth',
      event: 'login_schema_invalid',
      status: 502,
      durationMs: timer.elapsedMs(),
      meta: { target }
    })
    throw new MagmaTokenRefreshError(
      'Respons login MAGMA tidak memiliki token dan expired_at yang valid.',
      502
    )
  }

  const record: StoredMagmaToken = {
    token,
    expiredAt,
    updatedAtIso: new Date(nowMs).toISOString()
  }

  logExternalEvent({
    level: 'info',
    service: 'magma-auth',
    event: 'login_success',
    status: response.status,
    durationMs: timer.elapsedMs(),
    meta: { target, expiredAt }
  })

  return record
}

export interface RefreshMagmaTokenOptions {
  baseUrl: string
  appId: string
  secretKey: string
  fallbackEnvToken?: string
  fallbackEnvExpiresAt?: string
  force?: boolean
  persistToBlob?: boolean
  fetchImpl?: typeof fetch
  blobImpl?: MagmaBlobStorage
  now?: () => number
}

export interface RefreshMagmaTokenResult {
  status: 'refreshed' | 'skipped_valid'
  expiredAt: string
  persistedToBlob: boolean
  updatedAtIso: string
}

async function seedBlobBestEffort(
  record: StoredMagmaToken,
  blobImpl?: MagmaBlobStorage
): Promise<boolean> {
  if (!blobImpl && !isVercelBlobConfigured()) {
    return false
  }
  try {
    return await writeStoredMagmaTokenToBlob(record, blobImpl)
  } catch (err) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-auth',
      event: 'blob_write_failed',
      meta: extractErrorDetails(err)
    })
    return false
  }
}

export async function refreshMagmaToken(
  options: RefreshMagmaTokenOptions
): Promise<RefreshMagmaTokenResult> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise
  }

  const run = async (): Promise<RefreshMagmaTokenResult> => {
    const now = options.now ?? (() => Date.now())
    const nowMs = now()
    const shouldPersist = options.persistToBlob !== false

    if (!options.force) {
      const blobRecord = await readStoredMagmaTokenFromBlob(options.blobImpl)
      if (blobRecord && isUsableTokenRecord(blobRecord.token, blobRecord.expiredAt, nowMs)) {
        inMemoryToken = blobRecord
        return {
          status: 'skipped_valid',
          expiredAt: blobRecord.expiredAt,
          persistedToBlob: true,
          updatedAtIso: blobRecord.updatedAtIso
        }
      }

      if (inMemoryToken && isUsableTokenRecord(inMemoryToken.token, inMemoryToken.expiredAt, nowMs)) {
        const persistedToBlob = shouldPersist
          ? await seedBlobBestEffort(inMemoryToken, options.blobImpl)
          : false
        return {
          status: 'skipped_valid',
          expiredAt: inMemoryToken.expiredAt,
          persistedToBlob,
          updatedAtIso: inMemoryToken.updatedAtIso
        }
      }

      const envToken = options.fallbackEnvToken?.trim() ?? ''
      const envExpiry = options.fallbackEnvExpiresAt?.trim() ?? ''
      if (isUsableTokenRecord(envToken, envExpiry, nowMs)) {
        const record: StoredMagmaToken = {
          token: envToken,
          expiredAt: envExpiry,
          updatedAtIso: new Date(nowMs).toISOString()
        }
        inMemoryToken = record
        const persistedToBlob = shouldPersist
          ? await seedBlobBestEffort(record, options.blobImpl)
          : false
        return {
          status: 'skipped_valid',
          expiredAt: record.expiredAt,
          persistedToBlob,
          updatedAtIso: record.updatedAtIso
        }
      }
    }

    if (nowMs < loginRateLimitUntilMs) {
      const retryAfter = Math.max(1, Math.ceil((loginRateLimitUntilMs - nowMs) / 1000))
      throw new MagmaTokenRefreshError(
        'Batas permintaan login MAGMA masih aktif. Tunggu sebelum mencoba lagi.',
        429,
        retryAfter
      )
    }

    if (
      !options.force &&
      lastSuccessfulLoginMs > 0 &&
      nowMs - lastSuccessfulLoginMs < MAGMA_LOGIN_COOLDOWN_MS
    ) {
      const retryAfter = Math.max(
        1,
        Math.ceil((MAGMA_LOGIN_COOLDOWN_MS - (nowMs - lastSuccessfulLoginMs)) / 1000)
      )
      throw new MagmaTokenRefreshError(
        'Batas kuota login MAGMA (1 kali per jam) belum berakhir.',
        429,
        retryAfter
      )
    }

    const record = await loginMagmaStakeholder({
      baseUrl: options.baseUrl,
      appId: options.appId,
      secretKey: options.secretKey,
      fetchImpl: options.fetchImpl,
      now
    })

    lastSuccessfulLoginMs = nowMs
    inMemoryToken = record

    let persistedToBlob = false
    if (shouldPersist && (options.blobImpl || isVercelBlobConfigured())) {
      try {
        persistedToBlob = await writeStoredMagmaTokenToBlob(record, options.blobImpl)
      } catch (err) {
        logExternalEvent({
          level: 'error',
          service: 'magma-auth',
          event: 'blob_write_failed',
          meta: extractErrorDetails(err)
        })
        throw new MagmaTokenRefreshError(
          'Token MAGMA baru berhasil diperoleh, tetapi gagal disimpan ke Vercel Blob.',
          500
        )
      }
    }

    return {
      status: 'refreshed',
      expiredAt: record.expiredAt,
      persistedToBlob,
      updatedAtIso: record.updatedAtIso
    }
  }

  inFlightRefreshPromise = run().finally(() => {
    inFlightRefreshPromise = null
  })
  return inFlightRefreshPromise
}

export interface ResolveActiveMagmaTokenOptions {
  baseUrl: string
  appId?: string
  secretKey?: string
  fallbackEnvToken?: string
  fallbackEnvExpiresAt?: string
  fetchImpl?: typeof fetch
  blobImpl?: MagmaBlobStorage
  now?: () => number
}

export async function resolveActiveMagmaToken(
  options: ResolveActiveMagmaTokenOptions
): Promise<{ token: string; tokenExpiresAt: string }> {
  const now = options.now ?? (() => Date.now())
  const nowMs = now()

  if (inMemoryToken && isUsableTokenRecord(inMemoryToken.token, inMemoryToken.expiredAt, nowMs)) {
    return {
      token: inMemoryToken.token,
      tokenExpiresAt: inMemoryToken.expiredAt
    }
  }

  const blobRecord = await readStoredMagmaTokenFromBlob(options.blobImpl)
  if (blobRecord && isUsableTokenRecord(blobRecord.token, blobRecord.expiredAt, nowMs)) {
    inMemoryToken = blobRecord
    return {
      token: blobRecord.token,
      tokenExpiresAt: blobRecord.expiredAt
    }
  }

  const envToken = options.fallbackEnvToken?.trim() ?? ''
  const envExpiry = options.fallbackEnvExpiresAt?.trim() ?? ''
  if (isUsableTokenRecord(envToken, envExpiry, nowMs)) {
    inMemoryToken = {
      token: envToken,
      expiredAt: envExpiry,
      updatedAtIso: new Date(nowMs).toISOString()
    }
    return {
      token: envToken,
      tokenExpiresAt: envExpiry
    }
  }

  const appId = options.appId?.trim() ?? ''
  const secretKey = options.secretKey?.trim() ?? ''
  if (appId && secretKey) {
    try {
      await refreshMagmaToken({
        baseUrl: options.baseUrl,
        appId,
        secretKey,
        fallbackEnvToken: envToken,
        fallbackEnvExpiresAt: envExpiry,
        persistToBlob: false,
        fetchImpl: options.fetchImpl,
        blobImpl: options.blobImpl,
        now
      })
      if (inMemoryToken && isUsableTokenRecord(inMemoryToken.token, inMemoryToken.expiredAt, nowMs)) {
        await seedBlobBestEffort(inMemoryToken, options.blobImpl)
        return {
          token: inMemoryToken.token,
          tokenExpiresAt: inMemoryToken.expiredAt
        }
      }
    } catch (err) {
      logExternalEvent({
        level: 'warn',
        service: 'magma-auth',
        event: 'fallback_refresh_failed',
        meta: extractErrorDetails(err)
      })
    }
  }

  return {
    token: envToken,
    tokenExpiresAt: envExpiry
  }
}
