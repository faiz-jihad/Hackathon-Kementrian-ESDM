import { recordTelemetryEvent } from '../utils/telemetry'

export default defineEventHandler(async (event) => {
  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: 'Format body telemetri tidak valid.'
    })
  }

  const updated = recordTelemetryEvent(body, { allowServerEvents: false })
  if (!updated) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Payload telemetri tidak sesuai skema anonim.'
    })
  }

  return { ok: true }
})
