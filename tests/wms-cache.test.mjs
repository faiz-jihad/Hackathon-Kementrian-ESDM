import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WMS_CACHE_TTL_MS,
  WMS_GRID_BOUNDS,
  WMS_MAX_CONCURRENT_UPSTREAM,
  buildEsriBasemapUrl,
  buildOsmBasemapUrl,
  buildWmsTileUrl,
  getBasemapTile,
  getWmsMeta,
  getWmsTile,
  isAllowedWmsLayer,
  isWithinMerapiGrid,
  resetWmsCacheForTesting,
  tileToWebMercatorBbox
} from '../server/utils/wmsCache.ts'

test('WMS layer allowlist and Merapi 5x5 grid bounds enforce strict limits', () => {
  assert.equal(isAllowedWmsLayer('pmbgi:KRB_GA_2023_KSP'), true)
  assert.equal(isAllowedWmsLayer('pmbgi:ga_rek'), false)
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
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0
  })
  assert.equal(first.fromCache, false)
  assert.equal(fetchCount, 1)

  const second = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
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
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3304,
    y: 2133,
    fetchImpl: mockFetch,
    now: () => t0
  })

  const third = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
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
      layer: 'pmbgi:KRB_GA_2023_KSP',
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

test('getWmsTile deduplicates concurrent requests, throttles concurrency, and retries transient failures once', async () => {
  resetWmsCacheForTesting()
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const t0 = Date.UTC(2026, 11, 13, 0, 0, 0)

  // Concurrent requests for the same tile deduplicate to 1 upstream call.
  let sameTileCalls = 0
  let releaseGate = null
  const gate = new Promise((resolve) => {
    releaseGate = resolve
  })
  const dedupFetch = async () => {
    sameTileCalls += 1
    await gate
    return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
  }
  const p1 = getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3304,
    y: 2133,
    fetchImpl: dedupFetch,
    now: () => t0
  })
  const p2 = getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3304,
    y: 2133,
    fetchImpl: dedupFetch,
    now: () => t0
  })
  releaseGate()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(sameTileCalls, 1)
  assert.deepEqual(r1.buffer, pngBytes)
  assert.deepEqual(r2.buffer, pngBytes)

  // Concurrency limiter caps parallel upstream fetches at WMS_MAX_CONCURRENT_UPSTREAM (3).
  resetWmsCacheForTesting()
  let active = 0
  let maxActive = 0
  const throttledFetch = async () => {
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => setTimeout(resolve, 10))
    active -= 1
    return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
  }
  await Promise.all(
    [3302, 3303, 3304, 3305, 3306].map((x) =>
      getWmsTile({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        layer: 'pmbgi:KRB_GA_2023_KSP',
        x,
        y: 2133,
        fetchImpl: throttledFetch,
        now: () => t0
      })
    )
  )
  assert.ok(maxActive <= WMS_MAX_CONCURRENT_UPSTREAM)

  // Retry once on transient HTTP 500 and timeout, but never retry HTTP 403.
  resetWmsCacheForTesting()
  let retry500Calls = 0
  const recovered500 = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3303,
    y: 2132,
    retryDelayMs: 0,
    fetchImpl: async () => {
      retry500Calls += 1
      if (retry500Calls === 1) {
        return new Response('Busy', { status: 500 })
      }
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  assert.equal(retry500Calls, 2)
  assert.equal(recovered500.fromCache, false)

  let retryTimeoutCalls = 0
  const recoveredTimeout = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3305,
    y: 2134,
    retryDelayMs: 0,
    fetchImpl: async () => {
      retryTimeoutCalls += 1
      if (retryTimeoutCalls === 1) {
        throw new DOMException('Timed out', 'TimeoutError')
      }
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  assert.equal(retryTimeoutCalls, 2)
  assert.equal(recoveredTimeout.fromCache, false)

  let forbiddenCalls = 0
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3306,
      y: 2135,
      retryDelayMs: 0,
      fetchImpl: async () => {
        forbiddenCalls += 1
        return new Response('Forbidden', { status: 403 })
      },
      now: () => t0
    })
  )
  assert.equal(forbiddenCalls, 1)
})

test('getBasemapTile caches OSM PNG, falls back to Esri JPEG, validates image payloads, and enforces bounds', async () => {
  resetWmsCacheForTesting()
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
  const t0 = Date.UTC(2026, 11, 13, 0, 0, 0)

  assert.equal(buildOsmBasemapUrl(3304, 2133), 'https://tile.openstreetmap.org/12/3304/2133.png')
  assert.equal(
    buildEsriBasemapUrl(3304, 2133),
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/12/2133/3304'
  )

  await assert.rejects(() =>
    getBasemapTile({
      x: WMS_GRID_BOUNDS.minX - 1,
      y: 2133,
      fetchImpl: async () => new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    })
  )

  let osmCalls = 0
  const osmFirst = await getBasemapTile({
    x: 3304,
    y: 2133,
    fetchImpl: async (url) => {
      osmCalls += 1
      assert.ok(String(url).includes('tile.openstreetmap.org'))
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  assert.equal(osmFirst.provider, 'osm')
  assert.equal(osmFirst.fromCache, false)
  assert.equal(osmCalls, 1)

  const osmCached = await getBasemapTile({
    x: 3304,
    y: 2133,
    fetchImpl: async () => {
      throw new Error('Should not fetch cached basemap tile')
    },
    now: () => t0 + 60_000
  })
  assert.equal(osmCached.fromCache, true)
  assert.equal(osmCached.provider, 'osm')

  // When OSM fails with 503, fall back cleanly to Esri World Topo JPEG.
  const visitedProviders = []
  const fallbackResult = await getBasemapTile({
    x: 3305,
    y: 2134,
    fetchImpl: async (url) => {
      visitedProviders.push(String(url))
      if (String(url).includes('tile.openstreetmap.org')) {
        return new Response('Service Unavailable', { status: 503 })
      }
      return new Response(jpegBytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    },
    now: () => t0
  })
  assert.equal(fallbackResult.provider, 'esri')
  assert.equal(fallbackResult.contentType, 'image/jpeg')
  assert.equal(visitedProviders.length, 2)

  // Reject HTML / corrupt payloads from all providers.
  await assert.rejects(() =>
    getBasemapTile({
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response('<html>Blocked</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' }
        }),
      now: () => t0
    })
  )
})
