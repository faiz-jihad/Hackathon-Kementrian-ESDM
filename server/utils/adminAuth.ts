import { timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

export function requireAdminAuth(event: H3Event): void {
  const config = useRuntimeConfig()
  const expectedCode = String(config.adminAccessCode || '').trim()

  if (!expectedCode) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Akses admin belum dikonfigurasi pada server (NUXT_ADMIN_ACCESS_CODE).',
    })
  }

  const providedCode = String(getHeader(event, 'x-admin-code') || '').trim()
  const expectedBuf = Buffer.from(expectedCode, 'utf8')
  const providedBuf = Buffer.from(providedCode, 'utf8')

  if (
    expectedBuf.length === 0 ||
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Kode akses admin tidak valid.',
    })
  }
}

