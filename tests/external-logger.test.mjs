import assert from 'node:assert/strict'
import test from 'node:test'
import OpenAI from 'openai'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import {
  resetAiExplanationCacheForTesting,
  simplifyMerapiReport
} from '../server/utils/aiSimplifier.ts'
import {
  extractErrorDetails,
  logExternalEvent,
  readResponsePreviewForLog,
  resolveExternalLogFormat,
  resolveExternalLogLevel,
  sanitizeLogMeta,
  sanitizeUrlForLog,
  setExternalLogFormatForTesting,
  setExternalLogLevelForTesting,
  setExternalLoggerSinkForTesting,
  truncateForLog
} from '../server/utils/externalLogger.ts'
import {
  fetchLatestMerapiFromMagma,
  resetMagmaCacheForTesting
} from '../server/utils/magma.ts'
import { getBasemapTile, getWmsTile, resetWmsCacheForTesting } from '../server/utils/wmsCache.ts'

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
    'https://vsi.esdm.go.id/data/api/login/stakeholder?app_id=uuid&appId=u2&access_token=abc&secret_key=shh&layers=pmbgi:KRB_GA_2023_KSP'
  )
  assert.equal(safe, 'https://vsi.esdm.go.id/data/api/login/stakeholder?layers=pmbgi%3AKRB_GA_2023_KSP')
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
  setExternalLogFormatForTesting('json')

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
    assert.deepEqual(JSON.parse(records[0].serialized), records[0].parsed)

    setExternalLogLevelForTesting('silent')
    logExternalEvent({ level: 'error', service: 'ai', event: 'request_failed' })
    assert.equal(records.length, 1)
  } finally {
    setExternalLogFormatForTesting(null)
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
        model: 'o3-mini'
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
      layer: 'pmbgi:KRB_GA_2023_KSP',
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
    resetMagmaCacheForTesting()
    resetAiExplanationCacheForTesting()
    resetWmsCacheForTesting()
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})

test('extractErrorDetails captures upstream metadata, nested causes, and redacts inline secrets', () => {
  const longText = 'Upstream rejected request. ' + 'x'.repeat(350)
  const upstreamErr = Object.assign(new Error(longText), {
    status: 503,
    type: 'no_capacity',
    code: 'capacity_exhausted',
    requestID: 'req-abc-123',
    headers: new Headers({ 'retry-after': '12' }),
    error: {
      message: 'no available provider',
      type: 'no_capacity',
      source: 'inferhub',
      error_class: 'rate_limit'
    }
  })

  const details = extractErrorDetails(upstreamErr)
  assert.equal(details.errorName, 'Error')
  assert.equal(details.errorType, 'no_capacity')
  assert.equal(details.errorCode, 'capacity_exhausted')
  assert.equal(details.errorSource, 'inferhub')
  assert.equal(details.errorClass, 'rate_limit')
  assert.equal(details.requestId, 'req-abc-123')
  assert.equal(details.retryAfter, '12')
  assert.ok(typeof details.errorMessage === 'string' && details.errorMessage.length <= 300)
  assert.ok(details.errorMessage.endsWith('...'))

  const networkErr = Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error('getaddrinfo ENOTFOUND vsi.esdm.go.id'), {
      code: 'ENOTFOUND'
    })
  })
  const networkDetails = extractErrorDetails(networkErr)
  assert.equal(networkDetails.errorName, 'TypeError')
  assert.equal(networkDetails.errorMessage, 'fetch failed')
  assert.equal(networkDetails.causeName, 'Error')
  assert.equal(networkDetails.causeCode, 'ENOTFOUND')
  assert.equal(networkDetails.causeMessage, 'getaddrinfo ENOTFOUND vsi.esdm.go.id')

  const inlineSecretMsg =
    'Auth failed api_key=supersecret123 sk-1234567890abcdef rc_live_abcdef1234 AIzaSyDummyKeyValue1234567890 Bearer jwt.token.val'
  const redactedDetails = extractErrorDetails(new Error(inlineSecretMsg))
  const sanitizedObj = sanitizeLogMeta({ msg: inlineSecretMsg })
  for (const val of [redactedDetails.errorMessage, sanitizedObj.msg]) {
    assert.ok(!String(val).includes('supersecret123'))
    assert.ok(!String(val).includes('sk-1234567890abcdef'))
    assert.ok(!String(val).includes('rc_live_abcdef1234'))
    assert.ok(!String(val).includes('AIzaSyDummyKeyValue1234567890'))
    assert.ok(!String(val).includes('jwt.token.val'))
  }
})

test('externalLogger supports pretty formatting and respects LOG_FORMAT and NODE_ENV defaults', () => {
  const prevFormat = process.env.LOG_FORMAT
  const prevNodeEnv = process.env.NODE_ENV
  const records = []
  setExternalLoggerSinkForTesting((level, serialized, parsed) => {
    records.push({ level, serialized, parsed })
  })

  try {
    delete process.env.LOG_FORMAT
    process.env.NODE_ENV = 'development'
    assert.equal(resolveExternalLogFormat(), 'pretty')

    process.env.NODE_ENV = 'production'
    assert.equal(resolveExternalLogFormat(), 'json')

    process.env.LOG_FORMAT = 'PRETTY'
    assert.equal(resolveExternalLogFormat(), 'pretty')

    setExternalLogLevelForTesting('info')
    logExternalEvent({
      level: 'error',
      service: 'ai',
      event: 'request_failed',
      status: 503,
      durationMs: 483,
      meta: {
        model: 'cb/deepseek-v4.1-flash-sg',
        errorName: 'Error',
        errorType: 'no_capacity',
        errorMessage: '503 no available provider',
        target: 'https://api.inferhub.dev/v1'
      }
    })

    assert.equal(records.length, 1)
    assert.ok(records[0].serialized.startsWith('[external:ai] ERROR request_failed | status=503 | 483ms | '))
    assert.ok(records[0].serialized.includes('model=cb/deepseek-v4.1-flash-sg'))
    assert.ok(records[0].serialized.includes('errorType=no_capacity'))
    assert.ok(records[0].serialized.includes('errorMessage="503 no available provider"'))
    assert.ok(!records[0].serialized.includes('errorName=Error'))
  } finally {
    if (prevFormat === undefined) {
      delete process.env.LOG_FORMAT
    } else {
      process.env.LOG_FORMAT = prevFormat
    }
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = prevNodeEnv
    }
    setExternalLogFormatForTesting(null)
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})

test('simplifyMerapiReport logs upstream error metadata and guardrail raw previews', async () => {
  const records = []
  setExternalLoggerSinkForTesting((_level, serialized, parsed) => {
    records.push({ serialized, parsed })
  })
  setExternalLogLevelForTesting('info')
  setExternalLogFormatForTesting('pretty')

  try {
    resetAiExplanationCacheForTesting()
    await simplifyMerapiReport(
      SIMULATION_MERAPI_BUNDLE.official,
      {
        baseUrl: 'https://ai.example/v1',
        apiKey: 'rc_live_secretvalue999',
        model: 'deepseek-v4.1-flash'
      },
      {
        createClient: () => ({
          chat: {
            completions: {
              create: async () => {
                throw Object.assign(
                  new Error('402 Insufficient balance for the estimated cost of this request.'),
                  {
                    status: 402,
                    type: 'insufficient_quota',
                    error: { type: 'insufficient_quota', message: 'Insufficient balance' }
                  }
                )
              }
            }
          }
        })
      }
    )

    resetAiExplanationCacheForTesting()
    await simplifyMerapiReport(
      SIMULATION_MERAPI_BUNDLE.official,
      {
        baseUrl: 'https://ai.example/v1',
        apiKey: 'rc_live_secretvalue999',
        model: 'deepseek-v4.1-flash'
      },
      {
        createClient: () => ({
          chat: {
            completions: {
              create: async () => ({
                choices: [{ message: { content: 'Maaf, saya tidak bisa memproses JSON saat ini.' } }]
              })
            }
          }
        })
      }
    )

    assert.equal(records.length, 2)
    assert.equal(records[0].parsed.event, 'request_failed')
    assert.equal(records[0].parsed.status, 402)
    assert.equal(records[0].parsed.errorType, 'insufficient_quota')
    assert.ok(String(records[0].parsed.errorMessage).includes('Insufficient balance'))
    assert.ok(records[0].serialized.includes('errorType=insufficient_quota'))

    assert.equal(records[1].parsed.event, 'guardrail_rejected')
    assert.equal(records[1].parsed.rawLength, 46)
    assert.ok(String(records[1].parsed.rawPreview).includes('Maaf, saya tidak bisa'))
    assert.ok(!records[0].serialized.includes('rc_live_secretvalue999'))

    resetAiExplanationCacheForTesting()
    await simplifyMerapiReport(
      SIMULATION_MERAPI_BUNDLE.official,
      {
        baseUrl: 'https://ai.example/v1',
        apiKey: 'rc_live_secretvalue999',
        model: 'deepseek-v4.1-flash'
      },
      {
        createClient: () => ({
          chat: {
            completions: {
              create: async () => ({
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        guidance: [
                          {
                            icon: 'shield',
                            label: 'Ringkasan sk-secret1234567890',
                            text: 'Jauhi area bahaya.'
                          }
                        ],
                        observations: [
                          {
                            icon: 'volcano',
                            label: 'Asap kawah',
                            text: 'Terlihat asap putih tipis dari puncak gunung.'
                          }
                        ]
                      })
                    }
                  }
                ]
              })
            }
          }
        })
      }
    )

    assert.equal(records.length, 4)
    assert.equal(records[2].parsed.event, 'guardrail_guidance_rejected')
    assert.ok(!records[2].serialized.includes('sk-secret1234567890'))
    assert.equal(records[3].parsed.event, 'simplify_success')
    assert.equal(records[3].parsed.guidanceSource, 'official-fallback')
  } finally {
    resetAiExplanationCacheForTesting()
    setExternalLogFormatForTesting(null)
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})

test('readResponsePreviewForLog reads bounded text/JSON bodies and skips binary payloads', async () => {
  const longJson = JSON.stringify({ error: 'bad request', detail: 'z'.repeat(300) })
  const jsonRes = new Response(longJson, {
    status: 400,
    headers: { 'Content-Type': 'application/json' }
  })
  const preview = await readResponsePreviewForLog(jsonRes, 200)
  assert.ok(typeof preview === 'string' && preview.length <= 200)
  assert.ok(preview.endsWith('...'))
  assert.ok(preview.includes('bad request'))

  const pngRes = new Response(new Uint8Array([137, 80, 78, 71]), {
    status: 500,
    headers: { 'Content-Type': 'image/png' }
  })
  assert.equal(await readResponsePreviewForLog(pngRes, 200), undefined)

  const svgRes = new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', {
    status: 500,
    headers: { 'Content-Type': 'image/svg+xml' }
  })
  assert.equal(await readResponsePreviewForLog(svgRes, 200), undefined)

  const docxRes = new Response('binary-docx-payload', {
    status: 500,
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
  })
  assert.equal(await readResponsePreviewForLog(docxRes, 200), undefined)

  const octetRes = new Response('{"secret":"nope"}', {
    status: 500,
    headers: { 'Content-Type': 'application/octet-stream; filename="a.json"' }
  })
  assert.equal(await readResponsePreviewForLog(octetRes, 200), undefined)

  const ogcXmlRes = new Response('<ServiceExceptionReport><ServiceException>Layer missing</ServiceException></ServiceExceptionReport>', {
    status: 400,
    headers: { 'Content-Type': 'application/vnd.ogc.se_xml; charset=UTF-8' }
  })
  const ogcPreview = await readResponsePreviewForLog(ogcXmlRes, 200)
  assert.ok(ogcPreview && ogcPreview.includes('Layer missing'))

  const stalledStream = new ReadableStream({
    start() {
      // Never enqueue or close to simulate a stalling upstream body.
    }
  })
  const stalledRes = new Response(stalledStream, {
    status: 502,
    headers: { 'Content-Type': 'text/plain' }
  })
  const tStart = Date.now()
  const stalledPreview = await readResponsePreviewForLog(stalledRes, 200, 30)
  assert.equal(stalledPreview, undefined)
  assert.ok(Date.now() - tStart < 500)
})

test('sanitizeString and truncateForLog redact JSON/Basic/JWT secrets before truncating and preserve surrogate pairs', () => {
  const jsonSecrets = '{"api_key":"secret123","token":"tok456","msg":"ok"}'
  const sanitizedJson = sanitizeLogMeta({ body: jsonSecrets }).body
  assert.ok(!String(sanitizedJson).includes('secret123'))
  assert.ok(!String(sanitizedJson).includes('tok456'))

  const basicAndJwt =
    'Authorization: Basic dXNlcjpwYXNzMTIz token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
  const details = extractErrorDetails(new Error(basicAndJwt))
  assert.ok(!String(details.errorMessage).includes('dXNlcjpwYXNzMTIz'))
  assert.ok(!String(details.errorMessage).includes('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV'))

  // Secret spanning across truncation boundary must be redacted before slicing.
  const boundarySecret = 'Error prefix ' + 'a'.repeat(40) + ' sk-1234567890abcdef123456'
  const truncated = truncateForLog(boundarySecret, 65)
  assert.ok(!truncated.includes('sk-123456'))
  assert.ok(truncated.includes('[REDACTED]') || truncated.length <= 65)

  // Surrogate pair boundary check: emoji takes 2 UTF-16 code units.
  const emojiText = 'abc😀def'
  const cutAtEmoji = truncateForLog(emojiText, 7)
  assert.ok(!/[\uD800-\uDBFF]$/.test(cutAtEmoji.replace(/\.\.\.$/, '')))
})

test('extractErrorDetails walks nested causes, numeric codes, plain headers, and cross-realm error objects', () => {
  const deepErr = {
    name: '   ',
    message: 'Connection error.',
    code: 504,
    headers: { 'Retry-After': '30', 'X-Request-Id': 'req-plain-99' },
    cause: {
      name: 'TypeError',
      message: 'fetch failed',
      cause: {
        name: 'Error',
        code: 'ENOTFOUND',
        message: 'getaddrinfo ENOTFOUND api.example.com'
      }
    }
  }

  const details = extractErrorDetails(deepErr)
  assert.equal(details.errorName, 'UnknownError')
  assert.equal(details.errorCode, '504')
  assert.equal(details.retryAfter, '30')
  assert.equal(details.requestId, 'req-plain-99')
  assert.equal(details.causeName, 'Error')
  assert.equal(details.causeCode, 'ENOTFOUND')
  assert.equal(details.causeMessage, 'getaddrinfo ENOTFOUND api.example.com')

  const crossRealmErr = { name: 'CustomGatewayError', message: 'Upstream failed' }
  assert.equal(extractErrorDetails(crossRealmErr).errorName, 'CustomGatewayError')
})

test('MAGMA and WMS http_error logs include bounded responsePreview and contentType', async () => {
  const records = []
  setExternalLoggerSinkForTesting((_level, serialized, parsed) => {
    records.push({ serialized, parsed })
  })
  setExternalLogLevelForTesting('info')
  setExternalLogFormatForTesting('pretty')

  try {
    resetMagmaCacheForTesting()
    resetWmsCacheForTesting()

    await assert.rejects(() =>
      fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: 'tok-valid',
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Invalid token format' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          })
      })
    )

    resetMagmaCacheForTesting()
    await assert.rejects(
      () =>
        fetchLatestMerapiFromMagma({
          baseUrl: 'https://vsi.esdm.go.id/data/api',
          token: 'tok-valid',
          fetchImpl: async () =>
            new Response('Upstream gateway error', {
              status: 500,
              headers: { 'Content-Type': 'text/plain' }
            })
        }),
      (err) => err && err.statusCode === 502
    )

    let wmsAttempts = 0
    await assert.rejects(() =>
      getWmsTile({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        layer: 'pmbgi:KRB_GA_2023_KSP',
        x: 3304,
        y: 2133,
        retryDelayMs: 0,
        fetchImpl: async () => {
          wmsAttempts += 1
          return new Response('<ServiceException>Layer unknown</ServiceException>', {
            status: 500,
            headers: { 'Content-Type': 'application/vnd.ogc.se_xml' }
          })
        }
      })
    )
    assert.equal(wmsAttempts, 2)

    await getBasemapTile({
      x: 3304,
      y: 2133,
      fetchImpl: async (url) => {
        if (String(url).includes('tile.openstreetmap.org')) {
          return new Response('Upstream down', { status: 503 })
        }
        return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' }
        })
      }
    })

    await assert.rejects(() =>
      getBasemapTile({
        x: 3305,
        y: 2134,
        fetchImpl: async () => new Response('Blocked', { status: 403 })
      })
    )

    assert.equal(records.length, 5)
    assert.equal(records[0].parsed.service, 'magma-var')
    assert.equal(records[0].parsed.event, 'http_error')
    assert.equal(records[0].parsed.status, 401)
    assert.ok(String(records[0].parsed.responsePreview).includes('Invalid token format'))

    assert.equal(records[1].parsed.service, 'magma-var')
    assert.equal(records[1].parsed.event, 'http_error')
    assert.equal(records[1].parsed.level, 'error')
    assert.equal(records[1].parsed.status, 500)
    assert.ok(String(records[1].parsed.responsePreview).includes('Upstream gateway error'))

    assert.equal(records[2].parsed.service, 'magma-wms')
    assert.equal(records[2].parsed.event, 'http_error')
    assert.equal(records[2].parsed.status, 500)
    assert.equal(records[2].parsed.contentType, 'application/vnd.ogc.se_xml')
    assert.ok(String(records[2].parsed.responsePreview).includes('Layer unknown'))

    assert.equal(records[3].parsed.service, 'map-basemap')
    assert.equal(records[3].parsed.event, 'tile_fetched')
    assert.equal(records[3].parsed.provider, 'esri')
    assert.equal(records[3].parsed.status, 200)

    assert.equal(records[4].parsed.service, 'map-basemap')
    assert.equal(records[4].parsed.event, 'fetch_failed')
    assert.equal(records[4].parsed.level, 'warn')
    assert.equal(records[4].parsed.provider, 'esri')
  } finally {
    resetMagmaCacheForTesting()
    resetWmsCacheForTesting()
    setExternalLogFormatForTesting(null)
    setExternalLogLevelForTesting(null)
    setExternalLoggerSinkForTesting(null)
  }
})
