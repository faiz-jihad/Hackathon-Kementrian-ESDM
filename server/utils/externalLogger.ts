export type ExternalLogLevel = 'debug' | 'info' | 'warn' | 'error'
export type ExternalLogConfigLevel = ExternalLogLevel | 'silent'
export type ExternalServiceName = 'magma-var' | 'magma-location' | 'magma-wms' | 'ai'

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

let customSink: ExternalLoggerSink | null = null
let levelOverrideForTesting: ExternalLogConfigLevel | null = null

export function setExternalLoggerSinkForTesting(sink: ExternalLoggerSink | null): void {
  customSink = sink
}

export function setExternalLogLevelForTesting(level: ExternalLogConfigLevel | null): void {
  levelOverrideForTesting = level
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
    .replace(CONTROL_NEWLINE_PATTERN, ' ')
    .trim()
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

    const serialized = JSON.stringify(formatted)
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
