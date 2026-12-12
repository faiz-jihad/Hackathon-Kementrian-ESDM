import { createHash } from 'node:crypto'
import { EdgeTTS } from 'node-edge-tts'
import { DEFAULT_EDGE_TTS_VOICE } from '../../shared/constants/merapi.ts'
import type { EdgeTtsVoiceId } from '../../shared/types/merapi'
import {
  createExternalTimer,
  extractErrorDetails,
  logExternalEvent
} from './externalLogger.ts'

export const EDGE_TTS_TIMEOUT_MS = 10_000
export const EDGE_TTS_MAX_TEXT_LENGTH = 3500
export const EDGE_TTS_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'
export const EDGE_TTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const EDGE_TTS_MAX_CACHE_ENTRIES = 20

const ALLOWED_EDGE_TTS_VOICES = new Set<EdgeTtsVoiceId>([
  'id-ID-GadisNeural',
  'id-ID-ArdiNeural'
])
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g

export class EdgeTtsError extends Error {
  statusCode: number

  constructor(message: string, statusCode = 502) {
    super(message)
    this.name = 'EdgeTtsError'
    this.statusCode = statusCode
  }
}

interface EdgeTtsCacheEntry {
  audio: Buffer
  voice: EdgeTtsVoiceId
  createdAtMs: number
}

const audioCache = new Map<string, EdgeTtsCacheEntry>()
const inFlightSyntheses = new Map<string, Promise<Buffer>>()

export function resetEdgeTtsCacheForTesting(): void {
  audioCache.clear()
  inFlightSyntheses.clear()
}

export function isValidEdgeTtsVoice(value: unknown): value is EdgeTtsVoiceId {
  return typeof value === 'string' && ALLOWED_EDGE_TTS_VOICES.has(value as EdgeTtsVoiceId)
}

/** Remove SSML/XML-unsafe characters and control bytes before sending text to Edge TTS. */
export function sanitizeTtsSpeechText(rawText: string): string {
  return rawText
    .replace(/[<>]/g, ' ')
    .replace(/&/g, ' dan ')
    .replace(CONTROL_CHAR_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildAudioCacheKey(voice: EdgeTtsVoiceId, text: string): string {
  return createHash('sha256').update(`${voice}|${text}`).digest('hex')
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }
  const maybeErr = err as { name?: unknown; message?: unknown }
  const name = typeof maybeErr.name === 'string' ? maybeErr.name : ''
  const message = typeof maybeErr.message === 'string' ? maybeErr.message : ''
  return name === 'TimeoutError' || name === 'AbortError' || /timed?\s*out/i.test(message)
}

async function defaultSynthesizeImpl(params: {
  text: string
  voice: EdgeTtsVoiceId
  timeoutMs: number
}): Promise<Buffer> {
  const tts = new EdgeTTS({
    voice: params.voice,
    lang: 'id-ID',
    outputFormat: EDGE_TTS_OUTPUT_FORMAT,
    timeout: params.timeoutMs
  })

  const chunks: Buffer[] = []
  for await (const chunk of tts.streamAudio(params.text)) {
    if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks)
}

function withHardTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<T>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new EdgeTtsError('Batas waktu pembuatan audio TTS terlampaui.', 504))
    }, timeoutMs)
  })
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== undefined) {
      clearTimeout(timerId)
    }
  })
}

export interface SynthesizeIndonesianSpeechOptions {
  text: string
  voice?: unknown
  reportId?: string
  synthesizeImpl?: (params: {
    text: string
    voice: EdgeTtsVoiceId
    timeoutMs: number
  }) => Promise<Buffer>
  now?: () => number
}

export async function synthesizeIndonesianSpeech(
  options: SynthesizeIndonesianSpeechOptions
): Promise<{
  audio: Buffer
  voice: EdgeTtsVoiceId
  cacheHit: boolean
}> {
  let resolvedVoice: EdgeTtsVoiceId = DEFAULT_EDGE_TTS_VOICE
  if (options.voice !== undefined && options.voice !== null && options.voice !== '') {
    if (!isValidEdgeTtsVoice(options.voice)) {
      throw new EdgeTtsError('Pilihan suara Bahasa Indonesia tidak valid.', 400)
    }
    resolvedVoice = options.voice
  }

  if (typeof options.text !== 'string') {
    throw new EdgeTtsError('Teks untuk audio TTS harus berupa string.', 400)
  }

  const sanitizedText = sanitizeTtsSpeechText(options.text)
  if (!sanitizedText) {
    throw new EdgeTtsError('Teks untuk audio TTS tidak boleh kosong.', 400)
  }
  if (sanitizedText.length > EDGE_TTS_MAX_TEXT_LENGTH) {
    throw new EdgeTtsError(
      `Teks untuk audio TTS melebihi batas maksimal ${EDGE_TTS_MAX_TEXT_LENGTH} karakter.`,
      400
    )
  }

  const now = options.now ?? (() => Date.now())
  const nowMs = now()
  const cacheKey = buildAudioCacheKey(resolvedVoice, sanitizedText)
  const reportId =
    typeof options.reportId === 'string' && options.reportId.trim()
      ? options.reportId.trim().slice(0, 64)
      : undefined

  const cached = audioCache.get(cacheKey)
  if (cached) {
    if (nowMs - cached.createdAtMs < EDGE_TTS_CACHE_TTL_MS) {
      // Refresh insertion order to keep the most recently used entries in cache.
      audioCache.delete(cacheKey)
      audioCache.set(cacheKey, cached)
      logExternalEvent({
        level: 'debug',
        service: 'tts',
        event: 'cache_hit',
        meta: {
          voice: resolvedVoice,
          textLength: sanitizedText.length,
          ...(reportId ? { reportId } : {})
        }
      })
      return {
        audio: cached.audio,
        voice: resolvedVoice,
        cacheHit: true
      }
    }
    audioCache.delete(cacheKey)
  }

  const existingInFlight = inFlightSyntheses.get(cacheKey)
  if (existingInFlight) {
    const audio = await existingInFlight
    return {
      audio,
      voice: resolvedVoice,
      cacheHit: true
    }
  }

  const runSynthesis = async (): Promise<Buffer> => {
    const timer = createExternalTimer()
    const impl = options.synthesizeImpl ?? defaultSynthesizeImpl

    try {
      const audio = await withHardTimeout(
        impl({
          text: sanitizedText,
          voice: resolvedVoice,
          timeoutMs: EDGE_TTS_TIMEOUT_MS
        }),
        EDGE_TTS_TIMEOUT_MS
      )

      if (!Buffer.isBuffer(audio) || audio.byteLength === 0) {
        logExternalEvent({
          level: 'warn',
          service: 'tts',
          event: 'empty_audio',
          status: 502,
          durationMs: timer.elapsedMs(),
          meta: {
            voice: resolvedVoice,
            textLength: sanitizedText.length,
            ...(reportId ? { reportId } : {})
          }
        })
        throw new EdgeTtsError('Server TTS mengembalikan audio kosong.', 502)
      }

      if (audioCache.size >= EDGE_TTS_MAX_CACHE_ENTRIES) {
        const oldestKey = audioCache.keys().next().value
        if (oldestKey) {
          audioCache.delete(oldestKey)
        }
      }
      audioCache.set(cacheKey, {
        audio,
        voice: resolvedVoice,
        createdAtMs: now()
      })

      logExternalEvent({
        level: 'info',
        service: 'tts',
        event: 'synthesize_success',
        status: 200,
        durationMs: timer.elapsedMs(),
        meta: {
          voice: resolvedVoice,
          textLength: sanitizedText.length,
          bytes: audio.byteLength,
          ...(reportId ? { reportId } : {})
        }
      })

      return audio
    } catch (err) {
      if (err instanceof EdgeTtsError) {
        if (err.statusCode === 504) {
          logExternalEvent({
            level: 'warn',
            service: 'tts',
            event: 'timeout',
            status: 504,
            durationMs: timer.elapsedMs(),
            meta: {
              voice: resolvedVoice,
              textLength: sanitizedText.length,
              ...(reportId ? { reportId } : {})
            }
          })
        }
        throw err
      }

      const timedOut = isTimeoutError(err)
      const status = timedOut ? 504 : 502
      logExternalEvent({
        level: timedOut ? 'warn' : 'error',
        service: 'tts',
        event: timedOut ? 'timeout' : 'request_failed',
        status,
        durationMs: timer.elapsedMs(),
        meta: {
          voice: resolvedVoice,
          textLength: sanitizedText.length,
          ...(reportId ? { reportId } : {}),
          ...extractErrorDetails(err)
        }
      })

      throw new EdgeTtsError(
        timedOut
          ? 'Pembuatan audio TTS melebihi batas waktu.'
          : 'Layanan audio TTS sementara tidak dapat dihubungi.',
        status
      )
    }
  }

  const inFlightPromise = runSynthesis().finally(() => {
    inFlightSyntheses.delete(cacheKey)
  })
  inFlightSyntheses.set(cacheKey, inFlightPromise)

  const audio = await inFlightPromise
  return {
    audio,
    voice: resolvedVoice,
    cacheHit: false
  }
}
