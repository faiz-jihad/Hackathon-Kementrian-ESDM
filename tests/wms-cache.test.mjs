import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WMS_CACHE_TTL_MS,
  WMS_GRID_BOUNDS,
  buildWmsTileUrl,
  getWmsMeta,
  getWmsTile,
  isAllowedWmsLayer,
  isWithinMerapiGrid,
  resetWmsCacheForTesting,
  tileToWebMercatorBbox
} from '../server/utils/wmsCache.ts'

test('WMS layer allowlist and Merapi 5x5 grid bounds enforce strict limits', () => {
  assert.equal(isAllowedWmsLayer('pmbgi:KRB_GA_2023_KSP'), true)
  assert.equal(isAllowedWmsLayer('pmbgi:ga_rek'), true)
  assert.equal(isAllowedWmsLayer('pmbgi:krb_tsunami_indonesia'), false)

  assert.equal(isWithinMerapiGrid(WMS_GRID_BOUNDS.centerX, WMS_GRID_BOUNDS.centerY), true)
  assert.equal(isWithinMerapiGrid(WMS_GRID_BOUNDS.minX - 1, WMS_GRID_BOUNDS.centerY), false)
  assert.equal(isWithinMerapiGrid(WMS_GRID_BOUNDS.centerX, WMS_GRID_BOUNDS.maxY + 1), false)
})

test('buildWmsTileUrl constructs compliant EPSG:3857 WMS 1.1.1 GetMap URL', () => {
  const bbox = tileToWebMercatorBbox(12, 3304, 2133)
  assert.equal(bbox.split(',').length, 4)

  const url = buildWmsTileUrl('https://vsi.esdm.go.id/data/api', 'pmbgi:KRB_GA_2023_KSP', 3304, 2133)
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('service'), 'WMS')
  assert.equal(parsed.searchParams.get('request'), 'GetMap')
  assert.equal(parsed.searchParams.get('layers'), 'pmbgi:KRB_GA_2023_KSP')
  assert.equal(parsed.searchParams.get('srs'), 'EPSG:3857')
  assert.equal(parsed.searchParams.get('tiled'), 'true')
  assert.equal(parsed.searchParams.get('width'), '256')
  assert.equal(parsed.searchParams.get('height'), '256')
})

test('getWmsTile caches valid tiles for 24 hours and expires them cleanly', async () => {
  resetWmsCacheForTesting()
  let fetchCount = 0
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

  const mockFetch = async () => {
    fetchCount += 1
    return new Response(pngBytes, {
      status: 200,
      headers: { 'Content-Type': 'image/png' }
    })
  }

  const t0 = Date.UTC(2026, 11, 12, 0, 0, 0)
  const first = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:ga_rek',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0
  })
  assert.equal(first.fromCache, false)
  assert.equal(fetchCount, 1)

  const second = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:ga_rek',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0 + 60_000
  })
  assert.equal(second.fromCache, true)
  assert.equal(fetchCount, 1)

  const meta = getWmsMeta(t0 + 60_000)
  assert.equal(meta.sourceLabel, 'MAGMA Indonesia, PVMBG')
  assert.equal(meta.isExpired, false)
  assert.ok(meta.lastUpdatedWib?.endsWith('WIB'))

  const expiredMeta = getWmsMeta(t0 + WMS_CACHE_TTL_MS + 500)
  assert.equal(expiredMeta.isExpired, true)

  // Re-populate and verify expired entry triggers fresh upstream fetch after 24h TTL
  await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:ga_rek',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0
  })

  const third = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:ga_rek',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0 + WMS_CACHE_TTL_MS + 1000
  })
  assert.equal(third.fromCache, false)
  assert.equal(fetchCount, 3)

  // Reject non-PNG MIME or invalid PNG magic bytes
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:ga_rek',
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response('<svg onload="alert(1)"/>', {
          status: 200,
          headers: { 'Content-Type': 'image/svg+xml' }
        }),
      now: () => t0
    })
  )
})
