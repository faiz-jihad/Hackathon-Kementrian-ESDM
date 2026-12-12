import type { H3Event } from 'h3'
import { EdgeTtsError, synthesizeIndonesianSpeech } from '../../utils/edgeTts'
import { extractErrorDetails, logExternalEvent } from '../../utils/externalLogger'

const MAX_TTS_REQUEST_BODY_BYTES = 16_384
const TTS_RATE_LIMIT_MAX = 20
const TTS_RATE_LIMIT_WINDOW_MS = 60_000
const MAX_RATE_LIMIT_CLIENTS = 500

interface RateLimitBucket {
  count: number
  resetAtMs: number
}

const clientRateLimits = new Map<string, RateLimitBucket>()

function enforceTtsRateLimit(event: H3Event, nowMs = Date.now()): void {
  const clientKey = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
  const existing = clientRateLimits.get(clientKey)

  if (!existing || nowMs >= existing.resetAtMs) {
    if (!existing && clientRateLimits.size >= MAX_RATE_LIMIT_CLIENTS) {
      for (const [key, bucket] of clientRateLimits.entries()) {
        if (nowMs >= bucket.resetAtMs) {
          clientRateLimits.delete(key)
        }
      }
      if (clientRateLimits.size >= MAX_RATE_LIMIT_CLIENTS) {
        const oldestKey = clientRateLimits.keys().next().value
        if (oldestKey) {
          clientRateLimits.delete(oldestKey)
        }
      }
    }
    clientRateLimits.set(clientKey, {
      count: 1,
      resetAtMs: nowMs + TTS_RATE_LIMIT_WINDOW_MS
    })
    return
  }

  if (existing.count >= TTS_RATE_LIMIT_MAX) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000))
    setResponseHeader(event, 'Retry-After', String(retryAfterSeconds))
    throw createError({
      statusCode: 429,
      statusMessage: 'Permintaan audio terlalu sering. Silakan coba beberapa saat lagi.'
    })
  }

  existing.count += 1
}

async function readBoundedJsonBody(event: H3Event): Promise<Record<string, unknown>> {
  const rawContentLength = getHeader(event, 'content-length')
  if (rawContentLength) {
    const declaredBytes = Number(rawContentLength)
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_TTS_REQUEST_BODY_BYTES) {
      throw createError({
        statusCode: 413,
        statusMessage: 'Ukuran permintaan audio melebihi batas yang diizinkan.'
      })
    }
  }

  const req = event.node.req
  const chunks: Buffer[] = []
  let totalBytes = 0

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    totalBytes += buf.byteLength
    if (totalBytes > MAX_TTS_REQUEST_BODY_BYTES) {
      req.destroy()
      throw createError({
        statusCode: 413,
        statusMessage: 'Ukuran permintaan audio melebihi batas yang diizinkan.'
      })
    }
    chunks.push(buf)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: 'Payload permintaan TTS tidak valid.'
    })
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Payload permintaan TTS tidak valid.'
    })
  }

  return parsed as Record<string, unknown>
}

export default defineEventHandler(async (event) => {
  enforceTtsRateLimit(event)
  const body = await readBoundedJsonBody(event)

  const reportId =
    typeof body.reportId === 'string' && body.reportId.trim()
      ? body.reportId.trim().slice(0, 64)
      : undefined

  try {
    const result = await synthesizeIndonesianSpeech({
      text: body.text as string,
      voice: body.voice,
      reportId
    })

    setResponseHeader(event, 'Content-Type', 'audio/mpeg')
    setResponseHeader(event, 'Cache-Control', 'private, max-age=3600')
    setResponseHeader(event, 'X-TTS-Cache', result.cacheHit ? 'HIT' : 'MISS')
    setResponseHeader(event, 'X-TTS-Voice', result.voice)
    return result.audio
  } catch (err) {
    if (err instanceof EdgeTtsError) {
      if (err.retryAfterSeconds) {
        setResponseHeader(event, 'Retry-After', String(err.retryAfterSeconds))
      }
      throw createError({
        statusCode: err.statusCode,
        statusMessage: err.message
      })
    }

    logExternalEvent({
      level: 'error',
      service: 'tts',
      event: 'unexpected_error',
      status: 502,
      meta: {
        ...(reportId ? { reportId } : {}),
        ...extractErrorDetails(err)
      }
    })
    throw createError({
      statusCode: 502,
      statusMessage: 'Layanan audio sementara tidak tersedia.'
    })
  }
})
