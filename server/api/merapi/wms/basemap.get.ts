import { getBasemapTile, isWithinMerapiGrid } from '../../../utils/wmsCache'
import { parseMerapiTileCoordinates, setWmsTileCacheHeaders } from '../../../utils/wmsHttp'

export default defineEventHandler(async (event) => {
  const { x, y } = parseMerapiTileCoordinates(getQuery(event))

  if (!isWithinMerapiGrid(x, y)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Koordinat tile peta dasar berada di luar cakupan Merapi yang diizinkan.'
    })
  }

  try {
    const tile = await getBasemapTile({ x, y })
    setWmsTileCacheHeaders(event, tile.contentType, tile.expiresAtIso)
    setResponseHeader(event, 'X-Basemap-Provider', tile.provider)
    return Buffer.from(tile.buffer)
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gagal memuat tile peta dasar.'
    })
  }
})
