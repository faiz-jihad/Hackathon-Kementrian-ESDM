import { extractErrorDetails, logExternalEvent } from '../../utils/externalLogger'
import {
  MagmaTokenRefreshError,
  refreshMagmaToken,
  verifyCronAuthorization
} from '../../utils/magmaTokenStore'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const cronSecret = process.env.CRON_SECRET || String(config.cronSecret || '')
  const authHeader = getHeader(event, 'authorization')

  if (!verifyCronAuthorization(authHeader, cronSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized'
    })
  }

  const query = getQuery(event)
  const force = query.force === '1' || query.force === 'true'

  try {
    return await refreshMagmaToken({
      baseUrl:
        process.env.MAGMA_API_BASE_URL ||
        String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api'),
      appId: process.env.MAGMA_APP_ID || String(config.magmaAppId || ''),
      secretKey: process.env.MAGMA_SECRET_KEY || String(config.magmaSecretKey || ''),
      fallbackEnvToken: process.env.MAGMA_API_TOKEN || String(config.magmaApiToken || ''),
      fallbackEnvExpiresAt:
        process.env.MAGMA_API_TOKEN_EXPIRES_AT || String(config.magmaApiTokenExpiresAt || ''),
      force
    })
  } catch (err) {
    if (err instanceof MagmaTokenRefreshError) {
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
      service: 'magma-auth',
      event: 'unexpected_error',
      status: 500,
      meta: extractErrorDetails(err)
    })
    throw createError({
      statusCode: 500,
      statusMessage: 'Gagal memperbarui token MAGMA API di server.'
    })
  }
})
