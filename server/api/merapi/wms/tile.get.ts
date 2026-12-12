import { SOURCE_LABEL } from '../../../utils/magma'
import { getWmsTile, isAllowedWmsLayer, isWithinMerapiGrid } from '../../../utils/wmsCache'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const layer = typeof query.layer === 'string' ? query.layer.trim() : ''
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

  if (!isAllowedWmsLayer(layer) || !isWithinMerapiGrid(x, y)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Layer atau koordinat tile WMS berada di luar cakupan Merapi yang diizinkan.'
    })
  }

  const config = useRuntimeConfig(event)
  const baseUrl = String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api')

  try {
    const tile = await getWmsTile({ baseUrl, layer, x, y })
    setResponseHeader(event, 'Content-Type', tile.contentType)
    setResponseHeader(event, 'Cache-Control', 'public, max-age=86400')
    setResponseHeader(event, 'X-Merapi-Source', SOURCE_LABEL)
    setResponseHeader(event, 'X-Merapi-Updated-At', tile.fetchedAtIso)
    setResponseHeader(event, 'X-Merapi-Expires-At', tile.expiresAtIso)
    return Buffer.from(tile.buffer)
  } catch (err) {
    throw createError({
      statusCode: 502,
      statusMessage: err instanceof Error ? err.message : 'Gagal memuat tile peta WMS MAGMA.'
    })
  }
})
