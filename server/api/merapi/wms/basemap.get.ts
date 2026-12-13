import { getBasemapTile, isWithinMerapiGrid } from '../../../utils/wmsCache'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const xRaw = typeof query.x === 'string' ? query.x.trim() : ''
  const yRaw = typeof query.y === 'string' ? query.y.trim() : ''

  if (!/^-?\d+$/.test(xRaw) || !/^-?\d+$/.test(yRaw)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Koordinat tile x dan y harus berupa bilangan bulat.'
    })
  }

  const x = Number(xRaw)
  const y = Number(yRaw)

  if (!isWithinMerapiGrid(x, y)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Koordinat tile peta dasar berada di luar cakupan Merapi yang diizinkan.'
    })
  }

  try {
    const tile = await getBasemapTile({ x, y })
    const expiresMs = Date.parse(tile.expiresAtIso)
    const remainingSec = Number.isNaN(expiresMs)
      ? 0
      : Math.max(0, Math.floor((expiresMs - Date.now()) / 1000))

    setResponseHeader(event, 'Content-Type', tile.contentType)
    setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
    setResponseHeader(
      event,
      'Cache-Control',
      remainingSec > 0 ? `public, max-age=${remainingSec}, must-revalidate` : 'no-store'
    )
    setResponseHeader(event, 'X-Basemap-Provider', tile.provider)
    return Buffer.from(tile.buffer)
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gagal memuat tile peta dasar.'
    })
  }
})
