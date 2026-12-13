import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import {
  setExternalLogLevelForTesting,
  setExternalLoggerSinkForTesting
} from '../server/utils/externalLogger.ts'
import {
  BASEMAP_MAX_CONCURRENT_UPSTREAM,
  MAX_WMS_TILE_BYTES,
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

beforeEach(() => {
  resetWmsCacheForTesting()
})

afterEach(() => {
  resetWmsCacheForTesting()
  setExternalLoggerSinkForTesting(null)
  setExternalLogLevelForTesting(null)
})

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

  // Reject non-PNG MIME, non-exact PNG subtype, corrupt PNG bytes, 0-byte body, and oversized responses.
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

  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response(pngBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/png+xml' }
        }),
      now: () => t0
    })
  )

  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        }),
      now: () => t0
    })
  )

  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response(new Uint8Array(0), {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        }),
      now: () => t0
    })
  )

  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2131,
      fetchImpl: async () =>
        new Response(pngBytes, {
          status: 200,
          headers: {
            'Content-Type': 'image/png',
            'Content-Length': String(MAX_WMS_TILE_BYTES + 1)
          }
        }),
      now: () => t0
    })
  )

  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2131,
      fetchImpl: async () => {
        const oversizeStream = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(MAX_WMS_TILE_BYTES + 1))
            controller.close()
          }
        })
        return new Response(oversizeStream, {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        })
      },
      now: () => t0
    })
  )

  // Invalid baseUrl must be rejected even when cached for this (layer, x, y).
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'http://insecure.example.com/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3304,
      y: 2133,
      now: () => t0 + WMS_CACHE_TTL_MS + 1000
    })
  )
})

test('getWmsTile deduplicates concurrent requests, throttles concurrency without slot overshoot, and cleans up failed in-flight promises', async () => {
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

  // Concurrency limiter caps parallel fetches at WMS_MAX_CONCURRENT_UPSTREAM (3) without barging overshoot.
  resetWmsCacheForTesting()
  let active = 0
  let maxActive = 0
  let started = 0
  let wmsCompleted = 0
  const pendingResolvers = []
  const throttledFetch = async () => {
    started += 1
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => pendingResolvers.push(resolve))
    active -= 1
    return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
  }
  const requests = [3302, 3303, 3304, 3305].map((x) =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x,
      y: 2133,
      fetchImpl: throttledFetch,
      now: () => t0
    }).finally(() => {
      wmsCompleted += 1
    })
  )
  while (pendingResolvers.length < 3) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  assert.equal(started, 3)
  assert.equal(active, 3)

  // Release one slot while synchronously queueing a 5th request to ensure no slot overshoot occurs.
  pendingResolvers.shift()()
  requests.push(
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3306,
      y: 2133,
      fetchImpl: throttledFetch,
      now: () => t0
    }).finally(() => {
      wmsCompleted += 1
    })
  )
  while (started < 4) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  assert.equal(started, 4)
  assert.equal(active, 3)

  while (wmsCompleted < 5) {
    if (pendingResolvers.length > 0) {
      pendingResolvers.shift()()
    }
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  await Promise.all(requests)
  assert.equal(started, 5)
  assert.equal(maxActive, WMS_MAX_CONCURRENT_UPSTREAM)

  // Retry once on HTTP 500, fetch TimeoutError, and mid-body stream errors; do NOT retry 302, 403, or 429;
  // verify inFlightTiles cleanup allows subsequent calls to succeed.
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

  let midBodyCalls = 0
  const recoveredMidBody = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3304,
    y: 2134,
    retryDelayMs: 0,
    fetchImpl: async () => {
      midBodyCalls += 1
      if (midBodyCalls === 1) {
        const stalledStream = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([137, 80, 78, 71]))
            controller.error(new DOMException('Mid-body timeout', 'TimeoutError'))
          }
        })
        return new Response(stalledStream, {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        })
      }
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  assert.equal(midBodyCalls, 2)
  assert.equal(recoveredMidBody.fromCache, false)

  let redirectCalls = 0
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2132,
      retryDelayMs: 0,
      fetchImpl: async () => {
        redirectCalls += 1
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } })
      },
      now: () => t0
    })
  )
  assert.equal(redirectCalls, 1)

  let rateLimitedCalls = 0
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3302,
      y: 2134,
      retryDelayMs: 0,
      fetchImpl: async () => {
        rateLimitedCalls += 1
        return new Response('Too many requests', { status: 429, headers: { 'Retry-After': '10' } })
      },
      now: () => t0
    })
  )
  assert.equal(rateLimitedCalls, 1)

  let exhaustedCalls = 0
  await assert.rejects(() =>
    getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:KRB_GA_2023_KSP',
      x: 3306,
      y: 2135,
      retryDelayMs: 0,
      fetchImpl: async () => {
        exhaustedCalls += 1
        return new Response('Server error', { status: 500 })
      },
      now: () => t0
    })
  )
  assert.equal(exhaustedCalls, 2)

  // After exhaustion, inFlightTiles must be cleaned up so a subsequent call retries upstream.
  let postFailureCalls = 0
  const postFailureRecovered = await getWmsTile({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    layer: 'pmbgi:KRB_GA_2023_KSP',
    x: 3306,
    y: 2135,
    retryDelayMs: 0,
    fetchImpl: async () => {
      postFailureCalls += 1
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  assert.equal(postFailureCalls, 1)
  assert.equal(postFailureRecovered.fromCache, false)
})

test('getBasemapTile caches OSM PNG, expires after 24h, deduplicates, limits concurrency, falls back to Esri, and validates payloads', async () => {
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

  // Caching + 24h TTL expiration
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

  const osmRefreshed = await getBasemapTile({
    x: 3304,
    y: 2133,
    fetchImpl: async () => {
      osmCalls += 1
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0 + WMS_CACHE_TTL_MS + 1000
  })
  assert.equal(osmRefreshed.fromCache, false)
  assert.equal(osmCalls, 2)

  // Concurrent in-flight deduplication
  let dedupCalls = 0
  let releaseBasemapGate = null
  const basemapGate = new Promise((resolve) => {
    releaseBasemapGate = resolve
  })
  const b1 = getBasemapTile({
    x: 3303,
    y: 2133,
    fetchImpl: async () => {
      dedupCalls += 1
      await basemapGate
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  const b2 = getBasemapTile({
    x: 3303,
    y: 2133,
    fetchImpl: async () => {
      dedupCalls += 1
      return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    },
    now: () => t0
  })
  releaseBasemapGate()
  const [br1, br2] = await Promise.all([b1, b2])
  assert.equal(dedupCalls, 1)
  assert.deepEqual(br1.buffer, pngBytes)
  assert.deepEqual(br2.buffer, pngBytes)

  // Redirect on OSM falls back cleanly to Esri World Topo JPEG.
  const visitedProviders = []
  const fallbackResult = await getBasemapTile({
    x: 3305,
    y: 2134,
    fetchImpl: async (url) => {
      visitedProviders.push(String(url))
      if (String(url).includes('tile.openstreetmap.org')) {
        return new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } })
      }
      return new Response(jpegBytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    },
    now: () => t0
  })
  assert.equal(fallbackResult.provider, 'esri')
  assert.equal(fallbackResult.contentType, 'image/jpeg')
  assert.equal(visitedProviders.length, 2)

  // Reject HTML, subtype mismatch, MIME/magic-byte mismatch, 0-byte, and oversize streams across both providers,
  // and verify inFlightBasemapTiles cleanup recovers on subsequent request.
  const invalidPayloadFactories = [
    () => new Response('<html>Blocked</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    () => new Response(jpegBytes, { status: 200, headers: { 'Content-Type': 'image/jpeg2000' } }),
    () => new Response(jpegBytes, { status: 200, headers: { 'Content-Type': 'image/png' } }),
    () => new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }),
    () => new Response(new Uint8Array(0), { status: 200, headers: { 'Content-Type': 'image/png' } }),
    () =>
      new Response(pngBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(MAX_WMS_TILE_BYTES + 1) }
      }),
    () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(MAX_WMS_TILE_BYTES + 1))
            controller.close()
          }
        }),
        { status: 200, headers: { 'Content-Type': 'image/png' } }
      )
  ]

  for (const createInvalidResponse of invalidPayloadFactories) {
    const attemptUrls = []
    await assert.rejects(() =>
      getBasemapTile({
        x: 3302,
        y: 2131,
        fetchImpl: async (url) => {
          attemptUrls.push(String(url))
          return createInvalidResponse()
        },
        now: () => t0
      })
    )
    assert.equal(attemptUrls.length, 2)
    assert.ok(attemptUrls[0].includes('tile.openstreetmap.org'))
    assert.ok(attemptUrls[1].includes('arcgisonline.com'))
  }

  // Subsequent valid request for same failed (3302, 2131) succeeds cleanly.
  const recoveredBasemap = await getBasemapTile({
    x: 3302,
    y: 2131,
    fetchImpl: async () => new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } }),
    now: () => t0
  })
  assert.equal(recoveredBasemap.provider, 'osm')

  // Concurrency limiter caps parallel basemap fetches at BASEMAP_MAX_CONCURRENT_UPSTREAM (4).
  resetWmsCacheForTesting()
  let bmActive = 0
  let bmMaxActive = 0
  let bmStarted = 0
  let bmCompleted = 0
  const bmResolvers = []
  const bmPromises = [3302, 3303, 3304, 3305, 3306].map((x) =>
    getBasemapTile({
      x,
      y: 2135,
      fetchImpl: async () => {
        bmStarted += 1
        bmActive += 1
        bmMaxActive = Math.max(bmMaxActive, bmActive)
        await new Promise((resolve) => bmResolvers.push(resolve))
        bmActive -= 1
        return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
      },
      now: () => t0
    }).finally(() => {
      bmCompleted += 1
    })
  )
  while (bmResolvers.length < 4) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  assert.equal(bmStarted, 4)
  assert.equal(bmActive, 4)
  while (bmCompleted < 5) {
    if (bmResolvers.length > 0) {
      bmResolvers.shift()()
    }
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  await Promise.all(bmPromises)
  assert.equal(bmStarted, 5)
  assert.equal(bmMaxActive, BASEMAP_MAX_CONCURRENT_UPSTREAM)
})
