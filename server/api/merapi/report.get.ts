import type { MerapiReportApiResponse } from '#shared/types/merapi'
import { simplifyMerapiReport } from '../../utils/aiSimplifier'
import { extractErrorDetails, logExternalEvent } from '../../utils/externalLogger'
import { fetchLatestMerapiFromMagma, MagmaUpstreamError } from '../../utils/magma'
import { clearInMemoryMagmaToken, resolveActiveMagmaToken } from '../../utils/magmaTokenStore'
import { recordTelemetryEvent } from '../../utils/telemetry'

const REPORT_ID_PATTERN = /^MER-[0-9A-Za-z_-]{4,32}$/

export default defineEventHandler(async (event): Promise<MerapiReportApiResponse> => {
  const query = getQuery(event)
  const rawCachedReportId =
    typeof query.cachedReportId === 'string' ? query.cachedReportId.trim() : ''

  if (rawCachedReportId && !REPORT_ID_PATTERN.test(rawCachedReportId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Parameter cachedReportId tidak valid.'
    })
  }

  const forceRefresh = query.force === '1' || query.force === 'true'
  const config = useRuntimeConfig(event)
  const magmaBaseUrl =
    process.env.MAGMA_API_BASE_URL ||
    String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api')

  let official
  try {
    const activeToken = await resolveActiveMagmaToken({
      baseUrl: magmaBaseUrl,
      appId: process.env.MAGMA_APP_ID || String(config.magmaAppId || ''),
      secretKey: process.env.MAGMA_SECRET_KEY || String(config.magmaSecretKey || ''),
      fallbackEnvToken: process.env.MAGMA_API_TOKEN || String(config.magmaApiToken || ''),
      fallbackEnvExpiresAt:
        process.env.MAGMA_API_TOKEN_EXPIRES_AT || String(config.magmaApiTokenExpiresAt || '')
    })

    official = await fetchLatestMerapiFromMagma({
      baseUrl: magmaBaseUrl,
      token: activeToken.token,
      tokenExpiresAt: activeToken.tokenExpiresAt,
      forceRefresh
    })
  } catch (err) {
    if (err instanceof MagmaUpstreamError) {
      if (err.statusCode === 503) {
        clearInMemoryMagmaToken()
      }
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
      service: 'magma-var',
      event: 'unexpected_error',
      status: 502,
      meta: extractErrorDetails(err)
    })
    throw createError({
      statusCode: 502,
      statusMessage: 'Gagal mengambil laporan Gunung Merapi dari server MAGMA.'
    })
  }

  const syncedAtIso = new Date().toISOString()

  if (rawCachedReportId && rawCachedReportId === official.reportId) {
    recordTelemetryEvent({ type: 'ai_outcome', outcome: 'cacheHit' })
    return {
      status: 'unchanged',
      official,
      skipAi: true,
      syncedAtIso
    }
  }

  let aiCacheHit = false
  const explanation = await simplifyMerapiReport(
    official,
    {
      baseUrl: process.env.AI_BASE_URL || String(config.aiBaseUrl || ''),
      apiKey: process.env.AI_API_KEY || String(config.aiApiKey || ''),
      model: process.env.AI_MODEL || String(config.aiModel || '')
    },
    {
      onCacheHit: () => {
        aiCacheHit = true
      }
    }
  )

  const isFullAiSuccess = explanation.source === 'ai' && explanation.guidance.source === 'ai'
  recordTelemetryEvent({
    type: 'ai_outcome',
    outcome: aiCacheHit ? 'cacheHit' : isFullAiSuccess ? 'success' : 'fallback'
  })

  return {
    status: 'ok',
    official,
    explanation,
    syncedAtIso
  }
})
