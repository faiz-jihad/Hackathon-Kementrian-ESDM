import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'
import {
  EDGE_TTS_CACHE_TTL_MS,
  EDGE_TTS_MAX_AUDIO_BYTES,
  EDGE_TTS_MAX_CACHE_ENTRIES,
  EDGE_TTS_MAX_IN_FLIGHT,
  EDGE_TTS_MAX_RAW_TEXT_LENGTH,
  EDGE_TTS_MAX_TEXT_LENGTH,
  EdgeTtsError,
  isValidEdgeTtsVoice,
  resetEdgeTtsCacheForTesting,
  sanitizeTtsSpeechText,
  synthesizeIndonesianSpeech
} from '../server/utils/edgeTts.ts'
import {
  setExternalLogLevelForTesting,
  setExternalLoggerSinkForTesting
} from '../server/utils/externalLogger.ts'

test('sanitizeTtsSpeechText strips XML angle brackets, illegal XML chars, unpaired surrogates, and normalizes ampersand', () => {
  const input =
    '  Gunung <Merapi> &amp; hujan\u0007\uFFFE\uFFFF\n  abu \uD800  <script>alert(1)</script>  '
  const cleaned = sanitizeTtsSpeechText(input)

  assert.equal(cleaned.includes('<'), false)
  assert.equal(cleaned.includes('>'), false)
  assert.equal(cleaned.includes('\u0007'), false)
  assert.equal(cleaned.includes('\uFFFE'), false)
  assert.equal(cleaned.includes('\uFFFF'), false)
  assert.equal(cleaned.includes('\uD800'), false)
  assert.ok(cleaned.includes('Gunung Merapi dan amp; hujan abu script alert(1) /script'))
})

test('isValidEdgeTtsVoice only allows configured Indonesian neural voices', () => {
  assert.equal(isValidEdgeTtsVoice('id-ID-GadisNeural'), true)
  assert.equal(isValidEdgeTtsVoice('id-ID-ArdiNeural'), true)
  assert.equal(isValidEdgeTtsVoice('en-US-AriaNeural'), false)
  assert.equal(isValidEdgeTtsVoice(''), false)
  assert.equal(isValidEdgeTtsVoice(null), false)
})

test('synthesizeIndonesianSpeech validates inputs, deduplicates concurrent calls, and handles errors cleanly', async () => {
  resetEdgeTtsCacheForTesting()
  const loggedEvents = []
  setExternalLogLevelForTesting('debug')
  setExternalLoggerSinkForTesting((_level, _line, entry) => {
    loggedEvents.push(entry)
  })

  try {
    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: 'Halo', voice: 'en-US-JennyNeural' }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: null }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: 12345 }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: '   <>  ' }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: ' '.repeat(EDGE_TTS_MAX_RAW_TEXT_LENGTH + 1) }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    await assert.rejects(
      () => synthesizeIndonesianSpeech({ text: 'a'.repeat(EDGE_TTS_MAX_TEXT_LENGTH + 1) }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 400
    )

    let synthesisCount = 0
    const mockAudio = Buffer.from([0x49, 0x44, 0x33, 0x04])

    const defaultVoiceResult = await synthesizeIndonesianSpeech({
      text: 'Status default suara Ardi.',
      reportId: 'MER-TEST-DEFAULT',
      synthesizeImpl: async () => mockAudio
    })
    assert.equal(defaultVoiceResult.voice, 'id-ID-ArdiNeural')
    assert.equal(defaultVoiceResult.cacheHit, false)

    const [first, second] = await Promise.all([
      synthesizeIndonesianSpeech({
        text: 'Gunung Merapi Level 3, Siaga.',
        voice: 'id-ID-ArdiNeural',
        reportId: 'MER-TEST-1',
        synthesizeImpl: async () => {
          synthesisCount += 1
          await new Promise((resolve) => setTimeout(resolve, 15))
          return mockAudio
        }
      }),
      synthesizeIndonesianSpeech({
        text: 'Gunung Merapi Level 3, Siaga.',
        voice: 'id-ID-ArdiNeural',
        reportId: 'MER-TEST-1',
        synthesizeImpl: async () => {
          synthesisCount += 1
          return mockAudio
        }
      })
    ])

    assert.equal(synthesisCount, 1)
    assert.equal(first.voice, 'id-ID-ArdiNeural')
    assert.equal(first.cacheHit, false)
    assert.equal(second.cacheHit, true)
    assert.deepEqual(first.audio, mockAudio)
    assert.deepEqual(second.audio, mockAudio)

    const third = await synthesizeIndonesianSpeech({
      text: 'Gunung Merapi Level 3, Siaga.',
      voice: 'id-ID-ArdiNeural',
      reportId: 'MER-TEST-1',
      synthesizeImpl: async () => {
        synthesisCount += 1
        return mockAudio
      }
    })
    assert.equal(synthesisCount, 1)
    assert.equal(third.cacheHit, true)

    await assert.rejects(
      () =>
        synthesizeIndonesianSpeech({
          text: 'Audio kosong test.',
          synthesizeImpl: async () => Buffer.alloc(0)
        }),
      (err) =>
        err instanceof EdgeTtsError &&
        err.statusCode === 502 &&
        err.message === 'Layanan audio sementara tidak tersedia.'
    )

    await assert.rejects(
      () =>
        synthesizeIndonesianSpeech({
          text: 'Audio terlalu besar test.',
          synthesizeImpl: async () => Buffer.alloc(EDGE_TTS_MAX_AUDIO_BYTES + 1)
        }),
      (err) =>
        err instanceof EdgeTtsError &&
        err.statusCode === 502 &&
        err.message === 'Layanan audio sementara tidak tersedia.'
    )

    const timeoutErr = new Error('Request timed out')
    timeoutErr.name = 'TimeoutError'
    await assert.rejects(
      () =>
        synthesizeIndonesianSpeech({
          text: 'Audio timeout test.',
          synthesizeImpl: async () => {
            throw timeoutErr
          }
        }),
      (err) =>
        err instanceof EdgeTtsError &&
        err.statusCode === 504 &&
        err.message === 'Layanan audio sementara tidak tersedia.'
    )

    await assert.rejects(
      () =>
        synthesizeIndonesianSpeech({
          text: 'Audio upstream error retryable.',
          synthesizeImpl: async () => {
            throw new Error('ECONNRESET raw secret detail')
          }
        }),
      (err) =>
        err instanceof EdgeTtsError &&
        err.statusCode === 502 &&
        err.message === 'Layanan audio sementara tidak tersedia.'
    )

    const recovered = await synthesizeIndonesianSpeech({
      text: 'Audio upstream error retryable.',
      synthesizeImpl: async () => mockAudio
    })
    assert.equal(recovered.cacheHit, false)
    assert.deepEqual(recovered.audio, mockAudio)

    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'synthesize_success'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'cache_hit'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'empty_audio'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'oversized_audio'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'timeout'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'request_failed'))
  } finally {
    setExternalLoggerSinkForTesting(null)
    setExternalLogLevelForTesting(null)
    resetEdgeTtsCacheForTesting()
  }
})

test('synthesizeIndonesianSpeech enforces cache TTL expiration, LRU eviction with recency promotion, and in-flight cap', async () => {
  resetEdgeTtsCacheForTesting()
  const mockAudio = Buffer.from([0x49, 0x44, 0x33, 0x05])

  try {
    let nowMs = 1_000_000
    let calls = 0

    const firstTtl = await synthesizeIndonesianSpeech({
      text: 'Laporan TTL Merapi.',
      now: () => nowMs,
      synthesizeImpl: async () => {
        calls += 1
        return mockAudio
      }
    })
    assert.equal(firstTtl.cacheHit, false)
    assert.equal(calls, 1)

    nowMs += EDGE_TTS_CACHE_TTL_MS - 100
    const hitBeforeExpiry = await synthesizeIndonesianSpeech({
      text: 'Laporan TTL Merapi.',
      now: () => nowMs,
      synthesizeImpl: async () => {
        calls += 1
        return mockAudio
      }
    })
    assert.equal(hitBeforeExpiry.cacheHit, true)
    assert.equal(calls, 1)

    nowMs += 200
    const missAfterExpiry = await synthesizeIndonesianSpeech({
      text: 'Laporan TTL Merapi.',
      now: () => nowMs,
      synthesizeImpl: async () => {
        calls += 1
        return mockAudio
      }
    })
    assert.equal(missAfterExpiry.cacheHit, false)
    assert.equal(calls, 2)

    resetEdgeTtsCacheForTesting()
    let lruCalls = 0
    for (let i = 1; i <= EDGE_TTS_MAX_CACHE_ENTRIES; i += 1) {
      await synthesizeIndonesianSpeech({
        text: `Entri cache ke ${i}`,
        now: () => nowMs,
        synthesizeImpl: async () => {
          lruCalls += 1
          return mockAudio
        }
      })
    }
    assert.equal(lruCalls, EDGE_TTS_MAX_CACHE_ENTRIES)

    // Promote entry 1 so entry 2 becomes the least recently used.
    const promotedOne = await synthesizeIndonesianSpeech({
      text: 'Entri cache ke 1',
      now: () => nowMs,
      synthesizeImpl: async () => {
        lruCalls += 1
        return mockAudio
      }
    })
    assert.equal(promotedOne.cacheHit, true)
    assert.equal(lruCalls, EDGE_TTS_MAX_CACHE_ENTRIES)

    // Inserting entry 21 should evict entry 2, while entry 1 stays cached.
    await synthesizeIndonesianSpeech({
      text: `Entri cache ke ${EDGE_TTS_MAX_CACHE_ENTRIES + 1}`,
      now: () => nowMs,
      synthesizeImpl: async () => {
        lruCalls += 1
        return mockAudio
      }
    })

    const stillCachedOne = await synthesizeIndonesianSpeech({
      text: 'Entri cache ke 1',
      now: () => nowMs,
      synthesizeImpl: async () => {
        lruCalls += 1
        return mockAudio
      }
    })
    assert.equal(stillCachedOne.cacheHit, true)

    const evictedTwo = await synthesizeIndonesianSpeech({
      text: 'Entri cache ke 2',
      now: () => nowMs,
      synthesizeImpl: async () => {
        lruCalls += 1
        return mockAudio
      }
    })
    assert.equal(evictedTwo.cacheHit, false)

    resetEdgeTtsCacheForTesting()
    let releaseBlockers
    const blocker = new Promise((resolve) => {
      releaseBlockers = resolve
    })

    const inFlightPromises = []
    for (let i = 0; i < EDGE_TTS_MAX_IN_FLIGHT; i += 1) {
      inFlightPromises.push(
        synthesizeIndonesianSpeech({
          text: `Permintaan paralel ke ${i}`,
          synthesizeImpl: async () => {
            await blocker
            return mockAudio
          }
        })
      )
    }

    await assert.rejects(
      () =>
        synthesizeIndonesianSpeech({
          text: 'Permintaan kelebih batas',
          synthesizeImpl: async () => mockAudio
        }),
      (err) => err instanceof EdgeTtsError && err.statusCode === 429 && err.retryAfterSeconds === 5
    )

    releaseBlockers()
    await Promise.all(inFlightPromises)
  } finally {
    resetEdgeTtsCacheForTesting()
  }
})
