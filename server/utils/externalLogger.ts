export type ExternalLogLevel = 'debug' | 'info' | 'warn' | 'error'
export type ExternalLogConfigLevel = ExternalLogLevel | 'silent'
export type ExternalLogFormat = 'pretty' | 'json'
export type ExternalServiceName =
  | 'magma-auth'
  | 'magma-var'
  | 'magma-location'
  | 'magma-wms'
  | 'map-basemap'
  | 'ai'
  | 'tts'

export interface ExternalLogEntry {
  level: ExternalLogLevel
  service: ExternalServiceName
  event: string
  durationMs?: number
  status?: number
  meta?: Record<string, unknown>
}

export interface FormattedExternalLog {
  timestamp: string
  level: ExternalLogLevel
  scope: 'external'
  service: ExternalServiceName
  event: string
  durationMs?: number
  status?: number
  [key: string]: unknown
}

export type ExternalLoggerSink = (
  level: ExternalLogLevel,
  serializedLine: string,
  entry: FormattedExternalLog
) => void

const LEVEL_PRIORITY: Record<ExternalLogConfigLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100
}

const SENSITIVE_KEY_PATTERN = /token|secret|api[_-]?key|authorization|password|cookie|app[_-]?id/i
const SENSITIVE_QUERY_KEYS = new Set(['key', 'auth'])
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._\-~+/=]+/gi
const BASIC_AUTH_PATTERN = /\bBasic\s+[A-Za-z0-9+/=]{8,}/gi
const QUOTED_INLINE_CREDENTIAL_PATTERN =
  /(["']?)(api[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|token|password)\1\s*([:=])\s*(["'])([^"'\r\n]+)\4/gi
const INLINE_CREDENTIAL_PATTERN =
  /\b(api[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|token|password)\s*([:=])\s*([^\s,;'"&}\]]+)/gi
const API_KEY_PREFIX_PATTERN =
  /\b(?:sk-[A-Za-z0-9_-]{12,}|rc_(?:live|test)_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{20,})\b/g
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
const CONTROL_NEWLINE_PATTERN = /[\r\n\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g
const MAX_SANITIZE_DEPTH = 4
const RESERVED_LOG_FIELDS = new Set([
  'timestamp',
  'level',
  'scope',
  'service',
  'event',
  'durationMs',
  'status'
])
const PRETTY_PRIORITY_KEYS = [
  'model',
  'reasoningEffort',
  'voice',
  'textLength',
  'reportId',
  'activityLevel',
  'layer',
  'x',
  'y',
  'pointsCount',
  'retryAfterSeconds',
  'retryAfter',
  'errorType',
  'errorCode',
  'errorClass',
  'errorSource',
  'errorName',
  'errorMessage',
  'causeName',
  'causeCode',
  'causeMessage',
  'requestId',
  'reason',
  'rawLength',
  'rawPreview',
  'responsePreview',
  'target'
] as const

let customSink: ExternalLoggerSink | null = null
let levelOverrideForTesting: ExternalLogConfigLevel | null = null
let formatOverrideForTesting: ExternalLogFormat | null = null

export function setExternalLoggerSinkForTesting(sink: ExternalLoggerSink | null): void {
  customSink = sink
}

export function setExternalLogLevelForTesting(level: ExternalLogConfigLevel | null): void {
  levelOverrideForTesting = level
}

export function setExternalLogFormatForTesting(format: ExternalLogFormat | null): void {
  formatOverrideForTesting = format
}

export function resolveExternalLogLevel(): ExternalLogConfigLevel {
  if (levelOverrideForTesting) {
    return levelOverrideForTesting
  }
  const raw = typeof process !== 'undefined' ? process.env?.LOG_LEVEL : undefined
  const cleaned = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (Object.hasOwn(LEVEL_PRIORITY, cleaned)) {
    return cleaned as ExternalLogConfigLevel
  }
  return 'info'
}

export function resolveExternalLogFormat(): ExternalLogFormat {
  if (formatOverrideForTesting) {
    return formatOverrideForTesting
  }
  const raw = typeof process !== 'undefined' ? process.env?.LOG_FORMAT : undefined
  const cleaned = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (cleaned === 'pretty' || cleaned === 'json') {
    return cleaned
  }
  const nodeEnv = typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined
  return nodeEnv === 'production' ? 'json' : 'pretty'
}

export function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim())
    const keptParams = new URLSearchParams()
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!SENSITIVE_KEY_PATTERN.test(k) && !SENSITIVE_QUERY_KEYS.has(k.toLowerCase())) {
        keptParams.append(k, sanitizeString(v))
      }
    }
    const query = keptParams.toString()
    return query ? `${parsed.origin}${parsed.pathname}?${query}` : `${parsed.origin}${parsed.pathname}`
  } catch {
    return '[invalid-url]'
  }
}

function sanitizeString(value: string): string {
  return value
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(BASIC_AUTH_PATTERN, 'Basic [REDACTED]')
    .replace(QUOTED_INLINE_CREDENTIAL_PATTERN, '$1$2$1$3$4[REDACTED]$4')
    .replace(INLINE_CREDENTIAL_PATTERN, '$1$2[REDACTED]')
    .replace(API_KEY_PREFIX_PATTERN, '[REDACTED]')
    .replace(JWT_PATTERN, '[REDACTED]')
    .replace(CONTROL_NEWLINE_PATTERN, ' ')
    .trim()
}

export function truncateForLog(value: string, maxLength = 300): string {
  const limit = Number.isFinite(maxLength) && maxLength >= 0 ? Math.floor(maxLength) : 300
  const cleaned = sanitizeString(value)
  if (cleaned.length <= limit) {
    return cleaned
  }
  const adjustForSurrogate = (cut: number): number => {
    if (cut > 0) {
      const prevCode = cleaned.charCodeAt(cut - 1)
      if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
        return cut - 1
      }
    }
    return cut
  }
  if (limit <= 3) {
    return cleaned.slice(0, adjustForSurrogate(limit))
  }
  return `${cleaned.slice(0, adjustForSurrogate(limit - 3))}...`
}

function readHeaderValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') {
    return undefined
  }
  const maybeHeaders = headers as { get?: (key: string) => unknown }
  if (typeof maybeHeaders.get === 'function') {
    try {
      const val = maybeHeaders.get(name)
      return typeof val === 'string' && val.trim() ? val.trim() : undefined
    } catch {
      return undefined
    }
  }
  const targetLower = name.toLowerCase()
  for (const [key, rawVal] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() !== targetLower) {
      continue
    }
    if (typeof rawVal === 'string' && rawVal.trim()) {
      return rawVal.trim()
    }
    if (Array.isArray(rawVal) && typeof rawVal[0] === 'string' && rawVal[0].trim()) {
      return rawVal[0].trim()
    }
  }
  return undefined
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readCodeString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    return value.trim()
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  return undefined
}

export function extractErrorDetails(err: unknown): Record<string, unknown> {
  if (!err || typeof err !== 'object') {
    const details: Record<string, unknown> = { errorName: 'UnknownError' }
    if (typeof err === 'string' && err.trim()) {
      const sanitizedMsg = truncateForLog(err, 300)
      if (sanitizedMsg) {
        details.errorMessage = sanitizedMsg
      }
    }
    return details
  }

  const obj = err as Record<string, unknown>
  const rawName = readNonEmptyString(obj.name)
  const sanitizedName = rawName ? sanitizeString(rawName) : ''
  const details: Record<string, unknown> = {
    errorName: sanitizedName || 'UnknownError'
  }

  const nestedError =
    obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : undefined

  const rawMessage =
    readNonEmptyString(obj.message) ?? readNonEmptyString(nestedError?.message)
  if (rawMessage) {
    const sanitizedMsg = truncateForLog(rawMessage, 300)
    if (sanitizedMsg) {
      details.errorMessage = sanitizedMsg
    }
  }

  const errorType = readNonEmptyString(obj.type) ?? readNonEmptyString(nestedError?.type)
  if (errorType) {
    details.errorType = sanitizeString(errorType)
  }

  const errorCode = readCodeString(obj.code) ?? readCodeString(nestedError?.code)
  if (errorCode) {
    details.errorCode = sanitizeString(errorCode)
  }

  const errorSource = readNonEmptyString(nestedError?.source)
  if (errorSource) {
    details.errorSource = sanitizeString(errorSource)
  }

  const errorClass = readNonEmptyString(nestedError?.error_class)
  if (errorClass) {
    details.errorClass = sanitizeString(errorClass)
  }

  const requestId =
    readNonEmptyString(obj.requestID) ??
    readNonEmptyString(obj.request_id) ??
    readHeaderValue(obj.headers, 'x-request-id')
  if (requestId) {
    details.requestId = sanitizeString(requestId)
  }

  const retryAfter = readHeaderValue(obj.headers, 'retry-after')
  if (retryAfter) {
    details.retryAfter = sanitizeString(retryAfter)
  }

  let chosenCause: Record<string, unknown> | undefined
  let chosenCauseHasCode = false
  let current: unknown = obj.cause
  let depth = 0
  const seen = new WeakSet<object>([obj])

  while (current && typeof current === 'object' && depth < 4) {
    if (seen.has(current)) {
      break
    }
    seen.add(current)
    const candidate = current as Record<string, unknown>
    const hasCode = readCodeString(candidate.code) !== undefined
    if (hasCode || !chosenCauseHasCode) {
      chosenCause = candidate
      if (hasCode) {
        chosenCauseHasCode = true
      }
    }
    current = candidate.cause
    depth += 1
  }

  if (chosenCause) {
    const causeName = readNonEmptyString(chosenCause.name)
    if (causeName) {
      const sanitizedCauseName = sanitizeString(causeName)
      if (sanitizedCauseName) {
        details.causeName = sanitizedCauseName
      }
    }
    const causeCode = readCodeString(chosenCause.code)
    if (causeCode) {
      details.causeCode = sanitizeString(causeCode)
    }
    const causeMessage = readNonEmptyString(chosenCause.message)
    if (causeMessage) {
      const sanitizedCauseMsg = truncateForLog(causeMessage, 200)
      if (sanitizedCauseMsg) {
        details.causeMessage = sanitizedCauseMsg
      }
    }
  }

  return details
}

function isReadableTextContentType(contentType: string): boolean {
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (!mediaType) {
    return true
  }
  return (
    mediaType.startsWith('text/') ||
    mediaType === 'application/json' ||
    mediaType.endsWith('+json') ||
    mediaType === 'application/xml' ||
    mediaType === 'application/vnd.ogc.se_xml' ||
    (mediaType.endsWith('+xml') && !mediaType.startsWith('image/'))
  )
}

export async function readResponsePreviewForLog(
  response: Response,
  maxChars = 200,
  timeoutMs = 500
): Promise<string | undefined> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  let timerId: ReturnType<typeof setTimeout> | undefined

  try {
    const contentType = response.headers?.get('content-type') || ''
    if (!isReadableTextContentType(contentType)) {
      return undefined
    }

    const safeMaxChars = Number.isFinite(maxChars) && maxChars >= 0 ? Math.floor(maxChars) : 200
    const maxBytes = Math.max(safeMaxChars * 4, 2048)
    const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 500

    const readBody = async (): Promise<string> => {
      if (response.body && typeof response.body.getReader === 'function') {
        reader = response.body.getReader()
        const decoder = new TextDecoder()
        let rawText = ''
        let bytesRead = 0
        while (bytesRead < maxBytes) {
          const { done, value } = await reader.read()
          if (done) {
            break
          }
          if (value) {
            const remaining = maxBytes - bytesRead
            const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value
            rawText += decoder.decode(slice, { stream: true })
            bytesRead += slice.byteLength
            if (value.byteLength >= remaining) {
              break
            }
          }
        }
        rawText += decoder.decode()
        return rawText
      }

      const contentLengthRaw = response.headers?.get('content-length')
      if (contentLengthRaw !== null && contentLengthRaw !== undefined) {
        const contentLength = Number(contentLengthRaw)
        if (Number.isFinite(contentLength) && contentLength > maxBytes * 4) {
          return ''
        }
      }
      return await response.text()
    }

    const timeoutPromise = new Promise<string>((resolve) => {
      timerId = setTimeout(() => {
        if (reader) {
          void reader.cancel().catch(() => {})
        }
        resolve('')
      }, safeTimeoutMs)
    })

    const rawText = await Promise.race([readBody(), timeoutPromise])
    const preview = truncateForLog(rawText, safeMaxChars)
    return preview || undefined
  } catch {
    return undefined
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId)
    }
    if (reader) {
      void reader.cancel().catch(() => {})
    }
  }
}

function sanitizeValue(value: unknown, activeAncestors: WeakSet<object>, depth: number): unknown {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    return sanitizeString(value)
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (value instanceof Error) {
    return {
      name: sanitizeString(value.name),
      message: sanitizeString(value.message)
    }
  }
  if (depth >= MAX_SANITIZE_DEPTH) {
    return '[TRUNCATED]'
  }
  if (typeof value === 'object') {
    if (activeAncestors.has(value)) {
      return '[CIRCULAR]'
    }
    activeAncestors.add(value)
    try {
      if (Array.isArray(value)) {
        return value.slice(0, 20).map((item) => sanitizeValue(item, activeAncestors, depth + 1))
      }
      const out: Record<string, unknown> = {}
      for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
        if (SENSITIVE_KEY_PATTERN.test(key)) {
          out[key] = '[REDACTED]'
        } else {
          out[key] = sanitizeValue(val, activeAncestors, depth + 1)
        }
      }
      return out
    } finally {
      activeAncestors.delete(value)
    }
  }
  return String(value)
}

export function sanitizeLogMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta || typeof meta !== 'object') {
    return {}
  }
  const activeAncestors = new WeakSet<object>()
  activeAncestors.add(meta)
  const sanitized: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(meta)) {
    const safeKey = RESERVED_LOG_FIELDS.has(key) ? `meta_${key}` : key
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[safeKey] = '[REDACTED]'
    } else {
      sanitized[safeKey] = sanitizeValue(val, activeAncestors, 1)
    }
  }
  return sanitized
}

export function createExternalTimer(): { elapsedMs: () => number } {
  const startedAt = performance.now()
  return {
    elapsedMs: () => Math.max(0, Math.round(performance.now() - startedAt))
  }
}

function formatPrettyValue(value: unknown): string {
  if (typeof value === 'string') {
    if (/[\s|"]/.test(value) || value.length === 0) {
      return JSON.stringify(value)
    }
    return value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return JSON.stringify(value)
}

export function formatPrettyExternalLog(entry: FormattedExternalLog): string {
  const parts: string[] = [
    `[external:${entry.service}] ${entry.level.toUpperCase()} ${entry.event}`
  ]
  if (typeof entry.status === 'number') {
    parts.push(`status=${entry.status}`)
  }
  if (typeof entry.durationMs === 'number') {
    parts.push(`${entry.durationMs}ms`)
  }

  const suppressGenericErrorName =
    entry.errorName === 'Error' && (Boolean(entry.errorType) || Boolean(entry.errorMessage))

  const detailPairs: string[] = []
  const seenKeys = new Set<string>(RESERVED_LOG_FIELDS)

  for (const key of PRETTY_PRIORITY_KEYS) {
    seenKeys.add(key)
    if (key === 'errorName' && suppressGenericErrorName) {
      continue
    }
    const val = entry[key]
    if (val !== undefined && val !== null) {
      detailPairs.push(`${key}=${formatPrettyValue(val)}`)
    }
  }

  for (const [key, val] of Object.entries(entry)) {
    if (seenKeys.has(key) || val === undefined || val === null) {
      continue
    }
    detailPairs.push(`${key}=${formatPrettyValue(val)}`)
  }

  if (detailPairs.length > 0) {
    parts.push(detailPairs.join(' '))
  }

  return parts.join(' | ')
}

export function logExternalEvent(entry: ExternalLogEntry): void {
  try {
    const configuredLevel = resolveExternalLogLevel()
    if (LEVEL_PRIORITY[entry.level] < LEVEL_PRIORITY[configuredLevel]) {
      return
    }

    const formatted: FormattedExternalLog = {
      timestamp: new Date().toISOString(),
      level: entry.level,
      scope: 'external',
      service: entry.service,
      event: sanitizeString(entry.event),
      ...(typeof entry.durationMs === 'number' ? { durationMs: entry.durationMs } : {}),
      ...(typeof entry.status === 'number' ? { status: entry.status } : {}),
      ...sanitizeLogMeta(entry.meta)
    }

    const format = resolveExternalLogFormat()
    const serialized =
      format === 'pretty' ? formatPrettyExternalLog(formatted) : JSON.stringify(formatted)
    if (customSink) {
      customSink(entry.level, serialized, formatted)
      return
    }

    switch (entry.level) {
      case 'debug':
        console.debug(serialized)
        break
      case 'info':
        console.info(serialized)
        break
      case 'warn':
        console.warn(serialized)
        break
      case 'error':
        console.error(serialized)
        break
    }
  } catch {
    // Logging must never disrupt primary MAGMA/AI/WMS operations.
  }
}
