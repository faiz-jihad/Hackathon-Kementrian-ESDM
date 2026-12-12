import assert from 'node:assert/strict'
import test from 'node:test'
import {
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

test('sanitizeTtsSpeechText strips XML angle brackets, control chars, and normalizes ampersand', () => {
  const input = '  Gunung <Merapi> &amp; hujan\u0007\n  abu   <script>alert(1)</script>  '
  const cleaned = sanitizeTtsSpeechText(input)

  assert.equal(cleaned.includes('<'), false)
  assert.equal(cleaned.includes('>'), false)
  assert.equal(cleaned.includes('\u0007'), false)
  assert.ok(cleaned.includes('Gunung Merapi dan amp; hujan abu script alert(1) /script'))
})

test('isValidEdgeTtsVoice only allows configured Indonesian neural voices', () => {
  assert.equal(isValidEdgeTtsVoice('id-ID-GadisNeural'), true)
  assert.equal(isValidEdgeTtsVoice('id-ID-ArdiNeural'), true)
  assert.equal(isValidEdgeTtsVoice('en-US-AriaNeural'), false)
  assert.equal(isValidEdgeTtsVoice(''), false)
  assert.equal(isValidEdgeTtsVoice(null), false)
})

test('synthesizeIndonesianSpeech validates inputs, caches audio, deduplicates concurrent calls, and logs tts events', async () => {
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
      () => synthesizeIndonesianSpeech({ text: '   <>  ' }),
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

    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'synthesize_success'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'cache_hit'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'empty_audio'))
    assert.ok(loggedEvents.some((entry) => entry.service === 'tts' && entry.event === 'timeout'))
  } finally {
    setExternalLoggerSinkForTesting(null)
    setExternalLogLevelForTesting(null)
    resetEdgeTtsCacheForTesting()
  }
})
