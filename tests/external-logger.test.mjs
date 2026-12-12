import assert from 'node:assert/strict'
import test from 'node:test'
import OpenAI from 'openai'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import {
  resetAiExplanationCacheForTesting,
  simplifyMerapiReport
} from '../server/utils/aiSimplifier.ts'
import {
  logExternalEvent,
  resolveExternalLogLevel,
  sanitizeLogMeta,
  sanitizeUrlForLog,
  setExternalLogLevelForTesting,
  setExternalLoggerSinkForTesting
} from '../server/utils/externalLogger.ts'
import {
  fetchLatestMerapiFromMagma,
  resetMagmaCacheForTesting
} from '../server/utils/magma.ts'
import { getWmsTile, resetWmsCacheForTesting } from '../server/utils/wmsCache.ts'

test('externalLogger redacts sensitive keys, Bearer tokens, newlines, and circular objects', () => {
  const circular = { name: 'node' }
  circular.self = circular
  const sharedSibling = { region: 'Merapi' }

  const cleaned = sanitizeLogMeta({
    apiKey: 'sk-secret-123',
    authorization: 'Bearer top-secret-jwt',
    token: 'magma-tok-999',
    nested: {
      secret_key: 'xyz',
      safe: 'Bearer abc123\nline2'
    },
    first: sharedSibling,
    second: sharedSibling,
    circular,
    event: 'user_supplied_field'
  })

  assert.equal(cleaned.apiKey, '[REDACTED]')
  assert.equal(cleaned.authorization, '[REDACTED]')
  assert.equal(cleaned.token, '[REDACTED]')
  assert.equal(cleaned.nested.secret_key, '[REDACTED]')
  assert.equal(cleaned.nested.safe, 'Bearer [REDACTED] line2')
  assert.deepEqual(cleaned.first, { region: 'Merapi' })
  assert.deepEqual(cleaned.second, { region: 'Merapi' })
  assert.equal(cleaned.circular.self, '[CIRCULAR]')
  assert.equal(cleaned.meta_event, 'user_supplied_field')
})

test('sanitizeUrlForLog removes sensitive query params and rejects invalid URLs', () => {
  const safe = sanitizeUrlForLog(
    'https://vsi.esdm.go.id/data/api/login/stakeholder?app_id=uuid&appId=u2&access_token=abc&secret_key=shh&layers=pmbgi:ga_rek'
  )
  assert.equal(safe, 'https://vsi.esdm.go.id/data/api/login/stakeholder?layers=pmbgi%3Aga_rek')
  assert.equal(sanitizeUrlForLog('not a url'), '[invalid-url]')

  const prevLevel = process.env.LOG_LEVEL
  try {
    process.env.LOG_LEVEL = 'constructor'
    assert.equal(resolveExternalLogLevel(), 'info')
  } finally {
    if (prevLevel === undefined) {
      delete process.env.LOG_LEVEL
    } else {
      process.env.LOG_LEVEL = prevLevel
    }
  }
})

test('externalLogger respects level filtering and emits structured JSON records', () => {
  const records = []
  setExternalLoggerSinkForTesting((level, serialized, parsed) => {
    records.push({ level, serialized, parsed })
  })

  try {
    setExternalLogLevelForTesting('info')
    logExternalEvent({ level: 'debug', service: 'ai', event: 'cache_hit' })
    logExternalEvent({
      level: 'info',
      service: 'magma-var',
      event: 'fetch_success',
      status: 200,
      durationMs: 125
    })
    assert.equal(records.length, 1)
    assert.equal(records[0].parsed.scope, 'external')
    assert.equal(records[0].parsed.service, 'magma-var')
    assert.equal(records[0].parsed.status, 200)
    assert.equal(records[0].parsed.durationMs, 125)

    setExternalLogLevelForTesting('silent')
    logExternalEvent({ level: 'error', service: 'ai', event: 'request_failed' })
    assert.equal(records.length, 1)
  } finally {
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})

test('MAGMA, AI, and WMS integrations emit structured external logs without leaking secrets', async () => {
  const records = []
  setExternalLoggerSinkForTesting((_level, serialized, parsed) => {
    records.push({ serialized, parsed })
  })
  setExternalLogLevelForTesting('debug')

  const secretToken = 'magma-secret-token-should-not-leak'
  const secretAiKey = 'sk-ai-secret-should-not-leak'

  try {
    resetMagmaCacheForTesting()
    resetAiExplanationCacheForTesting()
    resetWmsCacheForTesting()

    await fetchLatestMerapiFromMagma({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      token: secretToken,
      fetchImpl: async (url) => {
        if (String(url).includes('/v2/volcano/var/MER')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  gunung_api: { code: 'MER', nama: 'Merapi', status: 3 },
                  laporan_terakhir: {
                    noticenumber: '202612120600',
                    tanggal: '2026-12-12',
                    dibuat_oleh: 'Petugas',
                    visual: { deskripsi: 'Teramati asap putih.' },
                    rekomendasi: 'Tetap patuhi zona bahaya PVMBG.'
                  }
                }
              ]
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({ data: { volcano: { remark: 'Awan panas guguran' } } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
    })

    await simplifyMerapiReport(
      SIMULATION_MERAPI_BUNDLE.official,
      {
        baseUrl: 'https://ai.example/v1',
        apiKey: secretAiKey,
        model: 'test-model',
        reasoningEffort: 'low'
      },
      {
        createClient: () => ({
          chat: {
            completions: {
              create: async () => {
                throw new OpenAI.APIConnectionTimeoutError()
              }
            }
          }
        })
      }
    )

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])
    await getWmsTile({
      baseUrl: 'https://vsi.esdm.go.id/data/api',
      layer: 'pmbgi:ga_rek',
      x: 3304,
      y: 2133,
      fetchImpl: async () =>
        new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    })

    const services = new Set(records.map((r) => r.parsed.service))
    assert.ok(services.has('magma-var'))
    assert.ok(services.has('magma-location'))
    assert.ok(services.has('ai'))
    assert.ok(services.has('magma-wms'))

    const events = new Set(records.map((r) => `${r.parsed.service}:${r.parsed.event}`))
    assert.ok(events.has('magma-var:fetch_success'))
    assert.ok(events.has('magma-location:fetch_success'))
    assert.ok(events.has('ai:timeout'))
    assert.ok(events.has('magma-wms:tile_fetched'))

    for (const rec of records) {
      assert.ok(!rec.serialized.includes(secretToken))
      assert.ok(!rec.serialized.includes(secretAiKey))
    }
  } finally {
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})
