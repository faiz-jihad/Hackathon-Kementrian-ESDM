import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EMPTY_OPTIONAL_TEXT,
  MagmaUpstreamError,
  decodeSafeHtmlEntities,
  fetchLatestMerapiFromMagma,
  formatMagmaReporter,
  normalizeMagmaVarItem,
  resetMagmaCacheForTesting
} from '../server/utils/magma.ts'
import {
  setExternalLogLevelForTesting,
  setExternalLoggerSinkForTesting
} from '../server/utils/externalLogger.ts'

function createSampleVarItem(overrides = {}) {
  return {
    gunung_api: {
      code: 'MER',
      nama: 'Merapi',
      status: 3,
      ...(overrides.gunung_api ?? {})
    },
    laporan_terakhir: {
      noticenumber: '202612120600',
      tanggal: '2026-12-12',
      dibuat_oleh: 'Petugas Pos Merapi',
      visual: {
        deskripsi: 'Gunung api terlihat jelas. Asap kawah putih tinggi 50 meter.',
        lainnya: 'Guguran lava 3 kali ke barat daya.',
        ...(overrides.visual ?? {})
      },
      klimatologi: {
        deskripsi: 'Cuaca cerah, suhu 19.0-24.0&deg;C.',
        ...(overrides.klimatologi ?? {})
      },
      gempa: {
        deskripsi: ['12 kali gempa Guguran dengan amplitudo 5.0-22.0 mm.'],
        ...(overrides.gempa ?? {})
      },
      rekomendasi: 'Masyarakat agar tidak beraktivitas di daerah potensi bahaya.',
      ...(overrides.laporan_terakhir ?? {})
    },
    share: {
      url: 'https://magma.esdm.go.id/volcano/activity-report/test/detail',
      description:
        'Laporan 6 Jam Aktivitas Gunung Api Merapi. Tanggal 2026-12-12 pukul 00:00-06:00 WIB.',
      ...(overrides.share ?? {})
    }
  }
}

test('normalizeMagmaVarItem preserves official fields verbatim and formats WIB time', () => {
  const item = createSampleVarItem()
  const report = normalizeMagmaVarItem(item, 'Aliran awan panas dan guguran lava')

  assert.equal(report.reportId, 'MER-202612120600')
  assert.equal(report.volcanoName, 'Gunung Merapi')
  assert.equal(report.activityLevel, 3)
  assert.equal(report.activityStatusLabel, 'Level III (Siaga)')
  assert.equal(report.recommendations, item.laporan_terakhir.rekomendasi)
  assert.equal(report.hazardPotential, 'Aliran awan panas dan guguran lava')
  assert.equal(report.reportTimeWib, '12 Desember 2026, 00:00–06:00 WIB')
  assert.equal(report.sourceLabel, 'MAGMA Indonesia, PVMBG')
  assert.equal(report.technicalNarration.climatology, 'Cuaca cerah, suhu 19.0-24.0°C.')
  assert.match(report.technicalNarration.fullOfficialText, /^Pengamatan Visual:/m)
  assert.match(
    report.technicalNarration.fullOfficialText,
    /^Keterangan Visual Lainnya: Guguran lava 3 kali ke barat daya\.$/m
  )
  assert.match(report.technicalNarration.fullOfficialText, /^Klimatologi:/m)
  assert.match(report.technicalNarration.fullOfficialText, /^Pengamatan Kegempaan:/m)
  assert.doesNotMatch(report.technicalNarration.fullOfficialText, /Waktu Laporan:/)
  assert.doesNotMatch(report.technicalNarration.fullOfficialText, /Rekomendasi Resmi PVMBG:/)
})

test('normalizeMagmaVarItem uses explicit fallback label when optional fields are empty', () => {
  const item = createSampleVarItem({
    visual: { deskripsi: 'Teramati asap tipis.', lainnya: '   ' },
    klimatologi: { deskripsi: '' }
  })
  const report = normalizeMagmaVarItem(item, null)

  assert.equal(report.hazardPotential, EMPTY_OPTIONAL_TEXT)
  assert.equal(report.technicalNarration.visualOther, EMPTY_OPTIONAL_TEXT)
  assert.equal(report.technicalNarration.climatology, EMPTY_OPTIONAL_TEXT)
  assert.doesNotMatch(report.technicalNarration.fullOfficialText, /Keterangan Visual Lainnya:/)
})

test('normalizeMagmaVarItem rejects incomplete reports missing required official fields', () => {
  const missingRec = createSampleVarItem({
    laporan_terakhir: { rekomendasi: '   ' }
  })
  assert.throws(() => normalizeMagmaVarItem(missingRec), MagmaUpstreamError)

  const invalidStatus = createSampleVarItem({
    gunung_api: { status: 9 }
  })
  assert.throws(() => normalizeMagmaVarItem(invalidStatus), MagmaUpstreamError)

  const boolStatus = createSampleVarItem({
    gunung_api: { status: true }
  })
  assert.throws(() => normalizeMagmaVarItem(boolStatus), MagmaUpstreamError)

  const invalidDate = createSampleVarItem({
    laporan_terakhir: { tanggal: '2026-02-31' }
  })
  assert.throws(() => normalizeMagmaVarItem(invalidDate), MagmaUpstreamError)
})

test('decodeSafeHtmlEntities decodes safe text entities without HTML parsing', () => {
  assert.equal(decodeSafeHtmlEntities('Suhu 20&deg;C &amp; angin tenang&nbsp;'), 'Suhu 20°C & angin tenang')
})

test('formatMagmaReporter deduplicates and formats hash-delimited MAGMA reporter names', () => {
  assert.equal(formatMagmaReporter('Tri Mujiyanta#Tri Mujiyanta'), 'Tri Mujiyanta')
  assert.equal(formatMagmaReporter('Andi#Budi#andi# '), 'Andi, Budi')
  assert.equal(formatMagmaReporter('   '), EMPTY_OPTIONAL_TEXT)
  assert.equal(formatMagmaReporter(null), EMPTY_OPTIONAL_TEXT)
})

test('fetchLatestMerapiFromMagma validates token, parses response, and honors 429', async () => {
  resetMagmaCacheForTesting()

  await assert.rejects(
    () =>
      fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: ''
      }),
    (err) => err instanceof MagmaUpstreamError && err.statusCode === 503
  )

  await assert.rejects(
    () =>
      fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: 'tok-valid',
        tokenExpiresAt: '2025-01-01',
        now: () => Date.UTC(2026, 0, 1)
      }),
    (err) => err instanceof MagmaUpstreamError && err.statusCode === 503
  )

  let calls = 0
  const mockFetch = async (url) => {
    calls += 1
    if (String(url).includes('/v2/volcano/var/MER')) {
      return new Response(JSON.stringify({ data: [createSampleVarItem()] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }
    return new Response(
      JSON.stringify({ data: { volcano: { remark: 'Guguran lava dan awan panas' } } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const report = await fetchLatestMerapiFromMagma({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    token: 'tok-valid',
    tokenExpiresAt: '2028-04-09',
    fetchImpl: mockFetch,
    now: () => Date.UTC(2026, 11, 12)
  })
  assert.equal(report.reportId, 'MER-202612120600')
  assert.equal(calls, 2)

  // Cached hit should avoid upstream fetch
  const cachedReport = await fetchLatestMerapiFromMagma({
    baseUrl: 'https://vsi.esdm.go.id/data/api',
    token: 'tok-valid',
    fetchImpl: async () => {
      throw new Error('Should not be called while cached')
    },
    now: () => Date.UTC(2026, 11, 12) + 5000
  })
  assert.equal(cachedReport.reportId, report.reportId)

  resetMagmaCacheForTesting()
  const nowMs = Date.UTC(2026, 11, 12, 0, 0, 0)
  const retryDate = new Date(nowMs + 120_000).toUTCString()
  await assert.rejects(
    () =>
      fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: 'tok-valid',
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
            status: 429,
            headers: { 'Retry-After': retryDate }
          }),
        now: () => nowMs
      }),
    (err) => err instanceof MagmaUpstreamError && err.statusCode === 429 && err.retryAfterSeconds === 120
  )

  resetMagmaCacheForTesting()
  await assert.rejects(
    () =>
      fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: 'tok-valid',
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
            status: 429,
            headers: { 'Retry-After': '45' }
          }),
        now: () => Date.UTC(2026, 11, 12)
      }),
    (err) => err instanceof MagmaUpstreamError && err.statusCode === 429 && err.retryAfterSeconds === 45
  )
})

test('fetchLatestMerapiFromMagma handles expired tokens, 401/403 var auth errors, and public location non-2xx gracefully', async () => {
  resetMagmaCacheForTesting()
  const logs = []
  setExternalLogLevelForTesting('debug')
  setExternalLoggerSinkForTesting((_level, _line, entry) => {
    logs.push(entry)
  })

  try {
    await assert.rejects(
      () =>
        fetchLatestMerapiFromMagma({
          baseUrl: 'https://vsi.esdm.go.id/data/api',
          token: 'secret-locally-expired-token',
          tokenExpiresAt: '2025-01-01',
          now: () => Date.UTC(2026, 0, 1)
        }),
      (err) =>
        err instanceof MagmaUpstreamError &&
        err.statusCode === 503 &&
        err.message.includes('kedaluwarsa') &&
        !err.message.includes('npm run')
    )

    resetMagmaCacheForTesting()
    await assert.rejects(
      () =>
        fetchLatestMerapiFromMagma({
          baseUrl: 'https://vsi.esdm.go.id/data/api',
          token: 'secret-expired-token-value',
          fetchImpl: async () =>
            new Response(JSON.stringify({ message: 'Unauthenticated.' }), {
              status: 401,
              headers: { 'Content-Type': 'application/json' }
            }),
          now: () => Date.UTC(2026, 11, 13)
        }),
      (err) =>
        err instanceof MagmaUpstreamError &&
        err.statusCode === 503 &&
        err.message.includes('kedaluwarsa') &&
        !err.message.includes('npm run')
    )

    resetMagmaCacheForTesting()
    await assert.rejects(
      () =>
        fetchLatestMerapiFromMagma({
          baseUrl: 'https://vsi.esdm.go.id/data/api',
          token: 'secret-forbidden-token-value',
          fetchImpl: async () =>
            new Response(JSON.stringify({ message: 'Forbidden' }), {
              status: 403,
              headers: { 'Content-Type': 'application/json' }
            }),
          now: () => Date.UTC(2026, 11, 13) + 10_000
        }),
      (err) =>
        err instanceof MagmaUpstreamError &&
        err.statusCode === 503 &&
        err.message.includes('HTTP 403') &&
        !err.message.includes('MAGMA API di server')
    )

    // Public my-location endpoint returning 401/403 must degrade gracefully without logging magma-var auth errors.
    for (const locStatus of [401, 403]) {
      resetMagmaCacheForTesting()
      const beforeCount = logs.length
      const report = await fetchLatestMerapiFromMagma({
        baseUrl: 'https://vsi.esdm.go.id/data/api',
        token: 'tok-valid-for-var',
        fetchImpl: async (url) => {
          if (String(url).includes('/v2/volcano/var/MER')) {
            return new Response(JSON.stringify({ data: [createSampleVarItem()] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' }
            })
          }
          return new Response(JSON.stringify({ message: `Location HTTP ${locStatus}` }), {
            status: locStatus,
            headers: { 'Content-Type': 'application/json' }
          })
        },
        now: () => Date.UTC(2026, 11, 13) + 20_000 + locStatus
      })
      assert.equal(report.hazardPotential, EMPTY_OPTIONAL_TEXT)
      const slice = logs.slice(beforeCount)
      assert.equal(
        slice.some((entry) => entry.service === 'magma-var' && entry.event === 'http_error'),
        false
      )
      const locError = slice.find(
        (entry) => entry.service === 'magma-location' && entry.event === 'fetch_http_error'
      )
      assert.ok(locError)
      assert.equal(locError.status, locStatus)
    }

    const expiredLocalLog = logs.find(
      (entry) => entry.service === 'magma-var' && entry.event === 'auth_invalid'
    )
    assert.ok(expiredLocalLog)
    assert.equal(expiredLocalLog.reason, 'expired_token')
    assert.ok(String(expiredLocalLog.hint).includes('npm run magma:gettoken'))

    const authLogs = logs.filter(
      (entry) =>
        entry.service === 'magma-var' &&
        entry.event === 'http_error' &&
        (entry.status === 401 || entry.status === 403)
    )
    assert.equal(authLogs.length, 2)
    assert.equal(authLogs[0].status, 401)
    assert.equal(authLogs[0].reason, 'expired_or_invalid_token')
    assert.ok(String(authLogs[0].hint).includes('npm run magma:gettoken'))
    assert.ok(String(authLogs[0].responsePreview).includes('Unauthenticated'))
    assert.equal(authLogs[1].status, 403)
    assert.equal(authLogs[1].reason, 'forbidden_token')
    assert.ok(String(authLogs[1].hint).includes('npm run magma:gettoken'))
    assert.ok(String(authLogs[1].responsePreview).includes('Forbidden'))

    const serializedLogs = JSON.stringify(logs)
    assert.equal(serializedLogs.includes('secret-locally-expired-token'), false)
    assert.equal(serializedLogs.includes('secret-expired-token-value'), false)
    assert.equal(serializedLogs.includes('secret-forbidden-token-value'), false)
  } finally {
    setExternalLoggerSinkForTesting(null)
    setExternalLogLevelForTesting(null)
    resetMagmaCacheForTesting()
  }
})
