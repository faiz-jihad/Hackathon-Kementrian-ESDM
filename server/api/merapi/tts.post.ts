import { EdgeTtsError, synthesizeIndonesianSpeech } from '../../utils/edgeTts'
import { extractErrorDetails, logExternalEvent } from '../../utils/externalLogger'

export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, unknown> | null>(event).catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Payload permintaan TTS tidak valid.'
    })
  }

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
