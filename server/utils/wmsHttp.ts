import { createError, setResponseHeader, type H3Event } from 'h3'

export function parseMerapiTileCoordinates(query: Record<string, unknown>): {
  x: number
  y: number
} {
  const xRaw = typeof query.x === 'string' ? query.x.trim() : ''
  const yRaw = typeof query.y === 'string' ? query.y.trim() : ''

  if (!/^-?\d+$/.test(xRaw) || !/^-?\d+$/.test(yRaw)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Koordinat tile x dan y harus berupa bilangan bulat.'
    })
  }

  return {
    x: Number(xRaw),
    y: Number(yRaw)
  }
}

export function setWmsTileCacheHeaders(
  event: H3Event,
  contentType: string,
  expiresAtIso: string
): void {
  const expiresMs = Date.parse(expiresAtIso)
  const remainingSec = Number.isNaN(expiresMs)
    ? 0
    : Math.max(0, Math.floor((expiresMs - Date.now()) / 1000))

  setResponseHeader(event, 'Content-Type', contentType)
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(
    event,
    'Cache-Control',
    remainingSec > 0 ? `public, max-age=${remainingSec}, must-revalidate` : 'no-store'
  )
}
