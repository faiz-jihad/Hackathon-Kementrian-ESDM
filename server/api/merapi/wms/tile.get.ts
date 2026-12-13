import { SOURCE_LABEL } from '../../../utils/magma'
import { getWmsTile, isAllowedWmsLayer, isWithinMerapiGrid } from '../../../utils/wmsCache'
import { parseMerapiTileCoordinates, setWmsTileCacheHeaders } from '../../../utils/wmsHttp'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const layer = typeof query.layer === 'string' ? query.layer.trim() : ''
  const { x, y } = parseMerapiTileCoordinates(query)

  if (!isAllowedWmsLayer(layer) || !isWithinMerapiGrid(x, y)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Layer atau koordinat tile WMS berada di luar cakupan Merapi yang diizinkan.'
    })
  }

  const config = useRuntimeConfig(event)
  const baseUrl =
    process.env.MAGMA_API_BASE_URL ||
    String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api')

  try {
    const tile = await getWmsTile({ baseUrl, layer, x, y })
    setWmsTileCacheHeaders(event, tile.contentType, tile.expiresAtIso)
    setResponseHeader(event, 'X-Merapi-Source', SOURCE_LABEL)
    setResponseHeader(event, 'X-Merapi-Updated-At', tile.fetchedAtIso)
    setResponseHeader(event, 'X-Merapi-Expires-At', tile.expiresAtIso)
    return Buffer.from(tile.buffer)
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gagal memuat tile peta WMS MAGMA.'
    })
  }
})
