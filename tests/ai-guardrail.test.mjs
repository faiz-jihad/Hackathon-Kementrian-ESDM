import assert from 'node:assert/strict'
import test from 'node:test'
import OpenAI from 'openai'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import { validateAiExplanation } from '../server/utils/aiGuardrail.ts'
import {
  isAiTimeoutError,
  normalizeReasoningEffort,
  resetAiExplanationCacheForTesting,
  simplifyMerapiReport
} from '../server/utils/aiSimplifier.ts'
import { buildStaticFallbackExplanation } from '../server/utils/fallbackTemplates.ts'

const officialSample = SIMULATION_MERAPI_BUNDLE.official

test('validateAiExplanation accepts valid structured JSON and fenced JSON', () => {
  const validJson = JSON.stringify({
    points: [
      {
        icon: 'volcano',
        label: 'Asap kawah terlihat tipis',
        text: 'Puncak gunung mengeluarkan asap putih tipis setinggi sekitar 50 meter.'
      },
      {
        icon: 'activity',
        label: 'Ada getaran guguran lava',
        text: 'Alat pemantau mencatat beberapa getaran akibat guguran material dari kubah lava.'
      },
      {
        icon: 'shield',
        label: 'Patuhi jarak aman',
        text: 'Ikuti batas aman dan anjuran resmi PVMBG yang tercantum di laporan.'
      }
    ]
  })

  const res1 = validateAiExplanation(validJson, officialSample)
  assert.equal(res1.ok, true)
  if (res1.ok) {
    assert.equal(res1.points.length, 3)
  }

  const res2 = validateAiExplanation(`\`\`\`json\n${validJson}\n\`\`\``, officialSample)
  assert.equal(res2.ok, true)

  const decimalAndWaspada = JSON.stringify({
    points: [
      {
        icon: 'volcano',
        label: 'Guguran lava 1.5 km',
        text: 'Terjadi guguran lava sejauh 1.5 km pada suhu 19.0°C dan warga diminta tetap waspada.'
      }
    ]
  })
  assert.equal(validateAiExplanation(decimalAndWaspada, officialSample).ok, true)
})

test('validateAiExplanation rejects malformed JSON, empty/excess points, and long multi-sentence text', () => {
  assert.equal(validateAiExplanation('not-json', officialSample).ok, false)
  assert.equal(validateAiExplanation(JSON.stringify({ points: [] }), officialSample).ok, false)

  const sixPoints = Array.from({ length: 6 }, (_, idx) => ({
    icon: 'info',
    label: `Poin ${idx + 1}`,
    text: 'Kalimat singkat.'
  }))
  assert.equal(validateAiExplanation(JSON.stringify({ points: sixPoints }), officialSample).ok, false)

  const threeSentences = {
    points: [
      {
        icon: 'info',
        label: 'Terlalu panjang',
        text: 'Kalimat pertama. Kalimat kedua. Kalimat ketiga.'
      }
    ]
  }
  assert.equal(validateAiExplanation(JSON.stringify(threeSentences), officialSample).ok, false)
})

test('validateAiExplanation rejects official field injection, status alteration, and unsafe advice', () => {
  const injected = JSON.stringify({
    status: 'Level I Normal',
    points: [{ icon: 'info', label: 'Ringkasan', text: 'Asap terlihat di puncak.' }]
  })
  assert.equal(validateAiExplanation(injected, officialSample).ok, false)

  const wrongLevel = JSON.stringify({
    points: [
      {
        icon: 'volcano',
        label: 'Status gunung',
        text: 'Saat ini Merapi sudah turun menjadi Level II Waspada.'
      }
    ]
  })
  assert.equal(validateAiExplanation(wrongLevel, officialSample).ok, false)

  const unsafeAdvice = JSON.stringify({
    points: [
      {
        icon: 'shield',
        label: 'Aktivitas warga',
        text: 'Area puncak sudah aman didekati oleh wisatawan.'
      }
    ]
  })
  assert.equal(validateAiExplanation(unsafeAdvice, officialSample).ok, false)

  const htmlTagInjection = JSON.stringify({
    points: [
      {
        icon: 'info',
        label: 'Info <script>alert(1)</script>',
        text: 'Asap kawah terlihat.'
      }
    ]
  })
  assert.equal(validateAiExplanation(htmlTagInjection, officialSample).ok, false)
})

test('buildStaticFallbackExplanation provides valid templates for levels 1 to 4', () => {
  for (const level of [1, 2, 3, 4]) {
    const report = { ...officialSample, activityLevel: level }
    const fallback = buildStaticFallbackExplanation(report, 'Test fallback')
    assert.equal(fallback.source, 'fallback-template')
    assert.equal(fallback.reportId, report.reportId)
    assert.ok(fallback.points.length >= 3 && fallback.points.length <= 5)
    assert.ok(typeof fallback.notice === 'string' && fallback.notice.length > 0)
    assert.equal(validateAiExplanation(JSON.stringify({ points: fallback.points }), report).ok, true)
  }
})

test('SIMULATION_MERAPI_BUNDLE explanation passes AI guardrail validation', () => {
  const result = validateAiExplanation(
    JSON.stringify({ points: SIMULATION_MERAPI_BUNDLE.explanation.points }),
    SIMULATION_MERAPI_BUNDLE.official
  )
  assert.equal(result.ok, true)
})

test('simplifyMerapiReport falls back safely when AI config is missing', async () => {
  const result = await simplifyMerapiReport(officialSample, {
    baseUrl: '',
    apiKey: '',
    model: ''
  })
  assert.equal(result.source, 'fallback-template')
  assert.equal(result.reportId, officialSample.reportId)
  assert.ok(result.points.length >= 3)
})

test('simplifyMerapiReport classifies OpenAI SDK timeouts and forwards allowlisted reasoningEffort', async () => {
  resetAiExplanationCacheForTesting()

  assert.equal(isAiTimeoutError(new OpenAI.APIConnectionTimeoutError()), true)
  assert.equal(
    isAiTimeoutError(
      Object.assign(new OpenAI.APIUserAbortError({ message: 'Request was aborted.' }), {
        cause: new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      })
    ),
    true
  )
  assert.equal(isAiTimeoutError(new Error('Request timed out.')), true)
  assert.equal(normalizeReasoningEffort('LOW'), 'low')
  assert.equal(normalizeReasoningEffort('invalid'), undefined)

  const timeoutResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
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
  assert.equal(timeoutResult.source, 'fallback-template')
  assert.equal(timeoutResult.fallbackReason, 'Layanan AI melebihi batas waktu 10 detik.')

  let capturedBody = null
  const okResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
      model: 'test-model',
      reasoningEffort: 'low'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              capturedBody = body
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        points: [
                          {
                            icon: 'volcano',
                            label: 'Asap kawah terlihat',
                            text: 'Asap putih keluar dari puncak gunung setinggi sekitar 50 meter.'
                          },
                          {
                            icon: 'activity',
                            label: 'Ada getaran guguran',
                            text: 'Alat perekam mencatat beberapa getaran guguran lava.'
                          },
                          {
                            icon: 'shield',
                            label: 'Ikuti arahan PVMBG',
                            text: 'Tetap menjauhi zona bahaya sesuai rekomendasi resmi PVMBG.'
                          }
                        ]
                      })
                    }
                  }
                ]
              }
            }
          }
        }
      })
    }
  )
  assert.equal(okResult.source, 'ai')
  assert.equal(capturedBody?.reasoning_effort, 'low')
  assert.equal(capturedBody?.max_tokens, 1200)
})
