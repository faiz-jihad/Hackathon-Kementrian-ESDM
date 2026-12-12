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
  const baseUrl =
    process.env.MAGMA_API_BASE_URL ||
    String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api')

  try {
    const tile = await getWmsTile({ baseUrl, layer, x, y })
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
