import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAGMA_TOKEN_BLOB_PATH,
  MagmaTokenRefreshError,
  clearInMemoryMagmaToken,
  isVercelBlobConfigured,
  refreshMagmaToken,
  resetMagmaTokenStoreForTesting,
  resolveActiveMagmaToken,
  verifyCronAuthorization
} from '../server/utils/magmaTokenStore.ts'
import { setExternalLogLevelForTesting } from '../server/utils/externalLogger.ts'

const SAMPLE_APP_ID = '11111111-2222-3333-4444-555555555555'
const SAMPLE_BASE_URL = 'https://vsi.esdm.go.id/data/api'

function createInMemoryBlob(initialValue = null) {
  const store = new Map()
  if (initialValue !== null) {
    store.set(MAGMA_TOKEN_BLOB_PATH, JSON.stringify(initialValue))
  }

  return {
    store,
    putCalls: 0,
    getCalls: 0,
    async get(pathname) {
      this.getCalls += 1
      const raw = store.get(pathname)
      if (typeof raw !== 'string') {
        return null
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(raw))
          controller.close()
        }
      })
      return { statusCode: 200, stream }
    },
    async put(pathname, body) {
      this.putCalls += 1
      store.set(pathname, body)
      return { pathname }
    }
  }
}

test('verifyCronAuthorization validates Bearer token with constant-time check', () => {
  assert.equal(verifyCronAuthorization('Bearer my-secret-value-123', 'my-secret-value-123'), true)
  assert.equal(verifyCronAuthorization('bearer my-secret-value-123', 'my-secret-value-123'), true)
  assert.equal(verifyCronAuthorization('Bearer wrong-secret-val1', 'my-secret-value-123'), false)
  assert.equal(verifyCronAuthorization('Bearer short', 'my-secret-value-123'), false)
  assert.equal(verifyCronAuthorization('Basic my-secret-value-123', 'my-secret-value-123'), false)
  assert.equal(verifyCronAuthorization(undefined, 'my-secret-value-123'), false)
  assert.equal(verifyCronAuthorization('Bearer anything', ''), false)
  assert.equal(verifyCronAuthorization('Bearer anything', undefined), false)
})

test('isVercelBlobConfigured detects BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID', () => {
  assert.equal(isVercelBlobConfigured({}), false)
  assert.equal(isVercelBlobConfigured({ BLOB_STORE_ID: '   ' }), false)
  assert.equal(isVercelBlobConfigured({ BLOB_STORE_ID: 'store_123' }), true)
  assert.equal(isVercelBlobConfigured({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc' }), true)
})

test('refreshMagmaToken skips login when Blob already has a valid non-expired token', async () => {
  resetMagmaTokenStoreForTesting()
  setExternalLogLevelForTesting('silent')
  try {
    const nowMs = Date.parse('2026-12-13T10:00:00Z')
    const blob = createInMemoryBlob({
      token: 'existing-blob-token',
      expiredAt: '2026-12-13 00:00:00',
      updatedAtIso: '2026-12-13T00:06:00.000Z'
    })
    let fetchCalls = 0

    const result = await refreshMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      blobImpl: blob,
      fetchImpl: async () => {
        fetchCalls += 1
        throw new Error('should not fetch')
      },
      now: () => nowMs
    })

    assert.equal(result.status, 'skipped_valid')
    assert.equal(result.expiredAt, '2026-12-13 00:00:00')
    assert.equal(result.persistedToBlob, true)
    assert.equal(fetchCalls, 0)
    assert.equal(blob.putCalls, 0)
  } finally {
    setExternalLogLevelForTesting(null)
  }
})

test('refreshMagmaToken skips login when env token is valid and seeds empty Blob', async () => {
  resetMagmaTokenStoreForTesting()
  setExternalLogLevelForTesting('silent')
  try {
    const nowMs = Date.parse('2026-12-13T10:00:00Z')
    const blob = createInMemoryBlob(null)
    let fetchCalls = 0

    const result = await refreshMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      fallbackEnvToken: 'env-token-valid',
      fallbackEnvExpiresAt: '2026-12-13 00:00:00',
      blobImpl: blob,
      fetchImpl: async () => {
        fetchCalls += 1
        throw new Error('should not fetch')
      },
      now: () => nowMs
    })

    assert.equal(result.status, 'skipped_valid')
    assert.equal(result.persistedToBlob, true)
    assert.equal(fetchCalls, 0)
    assert.equal(blob.putCalls, 1)
    const saved = JSON.parse(blob.store.get(MAGMA_TOKEN_BLOB_PATH))
    assert.equal(saved.token, 'env-token-valid')
  } finally {
    setExternalLogLevelForTesting(null)
  }
})

test('refreshMagmaToken logs in and persists to Blob when stored token is expired', async () => {
  resetMagmaTokenStoreForTesting()
  setExternalLogLevelForTesting('silent')
  try {
    const nowMs = Date.parse('2026-12-14T00:05:00Z')
    const blob = createInMemoryBlob({
      token: 'stale-token',
      expiredAt: '2026-12-13 00:00:00',
      updatedAtIso: '2026-12-13T00:05:00.000Z'
    })

    let requestedUrl = ''
    let requestedMethod = ''
    const result = await refreshMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      blobImpl: blob,
      fetchImpl: async (url, init) => {
        requestedUrl = String(url)
        requestedMethod = init?.method ?? ''
        return new Response(
          JSON.stringify({
            token: 'fresh-magma-token-xyz',
            expired_at: '2026-12-14 00:00:00',
            days_remaining: 1
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      },
      now: () => nowMs
    })

    assert.equal(requestedMethod, 'POST')
    assert.ok(requestedUrl.startsWith(`${SAMPLE_BASE_URL}/login/stakeholder?`))
    assert.equal(result.status, 'refreshed')
    assert.equal(result.expiredAt, '2026-12-14 00:00:00')
    assert.equal(result.persistedToBlob, true)
    assert.equal(blob.putCalls, 1)

    const saved = JSON.parse(blob.store.get(MAGMA_TOKEN_BLOB_PATH))
    assert.equal(saved.token, 'fresh-magma-token-xyz')
    assert.equal(saved.expiredAt, '2026-12-14 00:00:00')

    // Subsequent forced refresh within 1 hour is blocked by MAGMA 1/hr login cooldown when !force,
    // while non-forced refresh returns skipped_valid cleanly.
    const second = await refreshMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      blobImpl: blob,
      fetchImpl: async () => {
        throw new Error('should not re-login')
      },
      now: () => nowMs + 60_000
    })
    assert.equal(second.status, 'skipped_valid')
  } finally {
    setExternalLogLevelForTesting(null)
  }
})

test('refreshMagmaToken enforces 1h cooldown and 429 Retry-After and rejects redirects/401/invalid JSON', async () => {
  resetMagmaTokenStoreForTesting()
  setExternalLogLevelForTesting('silent')
  try {
    const nowMs = Date.parse('2026-12-14T00:05:00Z')
    const blob = createInMemoryBlob(null)

    await assert.rejects(
      () =>
        refreshMagmaToken({
          baseUrl: SAMPLE_BASE_URL,
          appId: SAMPLE_APP_ID,
          secretKey: 'super-secret',
          blobImpl: blob,
          fetchImpl: async () => new Response('', { status: 302 }),
          now: () => nowMs
        }),
      (err) => err instanceof MagmaTokenRefreshError && err.statusCode === 502
    )

    await assert.rejects(
      () =>
        refreshMagmaToken({
          baseUrl: SAMPLE_BASE_URL,
          appId: SAMPLE_APP_ID,
          secretKey: 'super-secret',
          blobImpl: blob,
          fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
          now: () => nowMs
        }),
      (err) => err instanceof MagmaTokenRefreshError && err.statusCode === 503
    )

    await assert.rejects(
      () =>
        refreshMagmaToken({
          baseUrl: SAMPLE_BASE_URL,
          appId: SAMPLE_APP_ID,
          secretKey: 'super-secret',
          blobImpl: blob,
          fetchImpl: async () => new Response('{bad-json', { status: 200 }),
          now: () => nowMs
        }),
      (err) => err instanceof MagmaTokenRefreshError && err.statusCode === 502
    )

    let callsAfter429 = 0
    await assert.rejects(
      () =>
        refreshMagmaToken({
          baseUrl: SAMPLE_BASE_URL,
          appId: SAMPLE_APP_ID,
          secretKey: 'super-secret',
          blobImpl: blob,
          fetchImpl: async () =>
            new Response('Too many requests', {
              status: 429,
              headers: { 'retry-after': '120' }
            }),
          now: () => nowMs
        }),
      (err) => err instanceof MagmaTokenRefreshError && err.statusCode === 429 && err.retryAfterSeconds === 120
    )

    await assert.rejects(
      () =>
        refreshMagmaToken({
          baseUrl: SAMPLE_BASE_URL,
          appId: SAMPLE_APP_ID,
          secretKey: 'super-secret',
          blobImpl: blob,
          fetchImpl: async () => {
            callsAfter429 += 1
            return new Response('{}', { status: 200 })
          },
          now: () => nowMs + 30_000
        }),
      (err) => err instanceof MagmaTokenRefreshError && err.statusCode === 429
    )
    assert.equal(callsAfter429, 0)
  } finally {
    setExternalLogLevelForTesting(null)
  }
})

test('resolveActiveMagmaToken prioritizes memory -> Blob -> env -> guarded auto-refresh fallback', async () => {
  resetMagmaTokenStoreForTesting()
  setExternalLogLevelForTesting('silent')
  try {
    const day1Ms = Date.parse('2026-12-13T10:00:00Z')
    const blob = createInMemoryBlob({
      token: 'blob-token-day1',
      expiredAt: '2026-12-13 00:00:00',
      updatedAtIso: '2026-12-13T00:05:00.000Z'
    })

    // Reads from Blob and caches in memory.
    const first = await resolveActiveMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      fallbackEnvToken: 'env-token-old',
      fallbackEnvExpiresAt: '2026-12-12 00:00:00',
      blobImpl: blob,
      now: () => day1Ms
    })
    assert.equal(first.token, 'blob-token-day1')
    assert.equal(blob.getCalls, 1)

    // Second call hits in-memory cache without re-reading Blob.
    const second = await resolveActiveMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      blobImpl: blob,
      now: () => day1Ms + 1000
    })
    assert.equal(second.token, 'blob-token-day1')
    assert.equal(blob.getCalls, 1)

    // Clearing in-memory cache forces re-read from Blob.
    clearInMemoryMagmaToken()
    const third = await resolveActiveMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      blobImpl: blob,
      now: () => day1Ms + 2000
    })
    assert.equal(third.token, 'blob-token-day1')
    assert.equal(blob.getCalls, 2)

    // Next day (past 2026-12-14 00:00 UTC): Blob token expired -> triggers fallback refresh & updates Blob.
    const day2Ms = Date.parse('2026-12-14T00:02:00Z')
    const fourth = await resolveActiveMagmaToken({
      baseUrl: SAMPLE_BASE_URL,
      appId: SAMPLE_APP_ID,
      secretKey: 'super-secret',
      fallbackEnvToken: 'env-token-old',
      fallbackEnvExpiresAt: '2026-12-12 00:00:00',
      blobImpl: blob,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            token: 'auto-refreshed-day2',
            expired_at: '2026-12-14 00:00:00'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        ),
      now: () => day2Ms
    })
    assert.equal(fourth.token, 'auto-refreshed-day2')
    assert.equal(fourth.tokenExpiresAt, '2026-12-14 00:00:00')
    assert.equal(blob.putCalls, 1)
  } finally {
    setExternalLogLevelForTesting(null)
  }
})
