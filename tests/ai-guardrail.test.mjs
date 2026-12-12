import assert from 'node:assert/strict'
import test from 'node:test'
import OpenAI from 'openai'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import {
  extractCanonicalDistancesMeters,
  extractRequiredDirections,
  extractRequiredRiverNames,
  validateAiExplanation
} from '../server/utils/aiGuardrail.ts'
import {
  isAiTimeoutError,
  normalizeReasoningEffort,
  resetAiExplanationCacheForTesting,
  simplifyMerapiReport
} from '../server/utils/aiSimplifier.ts'
import { buildStaticFallbackExplanation } from '../server/utils/fallbackTemplates.ts'

const officialSample = SIMULATION_MERAPI_BUNDLE.official

function buildValidGuidancePoints() {
  return [
    {
      icon: 'shield',
      label: 'Jauhi sungai dan radius bahaya',
      text: 'Hindari sektor selatan hingga barat daya di Sungai Boyong, Bedog, Krasak, dan Bebeng sejauh 5 sampai 7 km, serta sektor tenggara meliputi Sungai Woro dan Gendol sejauh 3–5 km. Lontaran letusan juga bisa mencapai radius 3 km.'
    },
    {
      icon: 'wind',
      label: 'Waspadai lahar dan abu vulkanik',
      text: 'Waspadai banjir lahar saat hujan di sekitar gunung dan siapkan masker untuk abu vulkanik.'
    }
  ]
}

function buildValidObservationPoints() {
  return [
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
      icon: 'wind',
      label: 'Angin lemah ke arah barat',
      text: 'Cuaca cerah hingga berawan dengan angin lemah mengarah ke barat.'
    }
  ]
}

test('extractors parse distances, rivers, and directions accurately', () => {
  assert.deepEqual(
    extractCanonicalDistancesMeters('maksimal 5–7 km, 3-5 km, lontaran radius 3 km, luncuran 1.500 meter'),
    [1500, 3000, 5000, 7000]
  )
  assert.deepEqual(extractCanonicalDistancesMeters('1,5 km dan amplitudo 3–28 mm'), [1500])

  assert.deepEqual(
    extractRequiredRiverNames(officialSample.hazardPotential),
    ['bebeng', 'bedog', 'boyong', 'gendol', 'krasak', 'woro']
  )

  assert.deepEqual(
    extractRequiredDirections(officialSample.hazardPotential),
    ['barat daya', 'selatan', 'tenggara']
  )
})

test('validateAiExplanation accepts valid two-section JSON, fenced JSON, and metric equivalents', () => {
  const validJson = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })

  const res1 = validateAiExplanation(validJson, officialSample)
  assert.equal(res1.ok, true)
  if (res1.ok) {
    assert.equal(res1.guidancePoints?.length, 2)
    assert.equal(res1.observationPoints.length, 3)
    assert.equal(res1.guidanceRejectedReason, null)
  }

  const res2 = validateAiExplanation(`\`\`\`json\n${validJson}\n\`\`\``, officialSample)
  assert.equal(res2.ok, true)
  if (res2.ok) {
    assert.ok(res2.guidancePoints !== null)
  }

  const customReport = {
    ...officialSample,
    hazardPotential: 'Guguran lava ke barat daya sejauh 1.500 meter di Kali Bebeng.',
    recommendations: 'Jauhi area sejauh 1.500 meter.'
  }
  const equivalentMetersJson = JSON.stringify({
    guidance: [
      {
        icon: 'shield',
        label: 'Jauhi Kali Bebeng',
        text: 'Hindari jalur barat daya di Kali Bebeng sejauh 1,5 km dari puncak.'
      }
    ],
    observations: [
      {
        icon: 'volcano',
        label: 'Guguran lava teramati',
        text: 'Luncuran lava terjadi sebanyak 4 kali dengan suhu sekitar 19.0°C dan warga diminta tetap waspada.'
      }
    ]
  })
  const equivRes = validateAiExplanation(equivalentMetersJson, customReport)
  assert.equal(equivRes.ok, true)
  if (equivRes.ok) {
    assert.ok(equivRes.guidancePoints !== null)
  }
})

test('validateAiExplanation rejects malformed JSON, empty/excess points, and long multi-sentence text', () => {
  assert.equal(validateAiExplanation('not-json', officialSample).ok, false)
  assert.equal(
    validateAiExplanation(JSON.stringify({ guidance: buildValidGuidancePoints(), observations: [] }), officialSample).ok,
    false
  )

  const sixPoints = Array.from({ length: 6 }, (_, idx) => ({
    icon: 'info',
    label: `Poin ${idx + 1}`,
    text: 'Kalimat singkat.'
  }))
  assert.equal(
    validateAiExplanation(
      JSON.stringify({ guidance: buildValidGuidancePoints(), observations: sixPoints }),
      officialSample
    ).ok,
    false
  )

  const threeSentences = {
    guidance: buildValidGuidancePoints(),
    observations: [
      {
        icon: 'info',
        label: 'Terlalu panjang',
        text: 'Kalimat pertama. Kalimat kedua. Kalimat ketiga.'
      }
    ]
  }
  assert.equal(validateAiExplanation(JSON.stringify(threeSentences), officialSample).ok, false)
})

test('validateAiExplanation rejects official field injection, status alteration, and unsafe advice in either section', () => {
  const injected = JSON.stringify({
    status: 'Level I Normal',
    guidance: buildValidGuidancePoints(),
    observations: [{ icon: 'info', label: 'Ringkasan', text: 'Asap terlihat di puncak.' }]
  })
  assert.equal(validateAiExplanation(injected, officialSample).ok, false)

  const wrongLevelObs = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: [
      {
        icon: 'volcano',
        label: 'Status gunung',
        text: 'Saat ini Merapi sudah turun menjadi Level II Waspada.'
      }
    ]
  })
  assert.equal(validateAiExplanation(wrongLevelObs, officialSample).ok, false)

  const unsafeAdviceGuidance = JSON.stringify({
    guidance: [
      {
        icon: 'shield',
        label: 'Aktivitas warga',
        text: 'Area puncak sudah aman didekati oleh wisatawan.'
      }
    ],
    observations: buildValidObservationPoints()
  })
  assert.equal(validateAiExplanation(unsafeAdviceGuidance, officialSample).ok, false)

  const htmlTagInjection = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: [
      {
        icon: 'info',
        label: 'Info <script>alert(1)</script>',
        text: 'Asap kawah terlihat.'
      }
    ]
  })
  assert.equal(validateAiExplanation(htmlTagInjection, officialSample).ok, false)
})

test('validateAiExplanation triggers partial guidance fallback when distances, rivers, or directions are omitted or altered', () => {
  const missingDistance = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Jauhi sungai',
          text: 'Hindari selatan dan barat daya di Sungai Boyong, Bedog, Krasak, Bebeng serta tenggara di Sungai Woro dan Gendol (3–5 km).'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(missingDistance.ok, true)
  if (missingDistance.ok) {
    assert.equal(missingDistance.guidancePoints, null)
    assert.ok(missingDistance.guidanceRejectedReason)
    assert.equal(missingDistance.observationPoints.length, 3)
  }

  const alteredDistance = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Jauhi sungai',
          text: 'Hindari selatan dan barat daya di Sungai Boyong, Bedog, Krasak, Bebeng sejauh 5–10 km, serta tenggara Sungai Woro dan Gendol sejauh 3–5 km dan radius 3 km.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(alteredDistance.ok, true)
  if (alteredDistance.ok) {
    assert.equal(alteredDistance.guidancePoints, null)
  }

  const missingRiver = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Jauhi sungai',
          text: 'Hindari selatan dan barat daya di Sungai Boyong, Bedog, Krasak sejauh 5–7 km, serta tenggara Sungai Woro dan Gendol sejauh 3–5 km. Lontaran dapat mencapai radius 3 km.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(missingRiver.ok, true)
  if (missingRiver.ok) {
    assert.equal(missingRiver.guidancePoints, null)
  }

  const missingDirection = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Jauhi sungai',
          text: 'Hindari sektor selatan di Sungai Boyong, Bedog, Krasak, Bebeng sejauh 5–7 km, serta sektor tenggara di Sungai Woro dan Gendol sejauh 3–5 km dan radius 3 km.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(missingDirection.ok, true)
  if (missingDirection.ok) {
    assert.equal(missingDirection.guidancePoints, null)
  }
})

test('buildStaticFallbackExplanation provides valid observation templates and official guidance fallback for levels 1 to 4', () => {
  for (const level of [1, 2, 3, 4]) {
    const report = { ...officialSample, activityLevel: level }
    const fallback = buildStaticFallbackExplanation(report, 'Test fallback')
    assert.equal(fallback.source, 'fallback-template')
    assert.equal(fallback.reportId, report.reportId)
    assert.equal(fallback.guidance.source, 'official-fallback')
    assert.deepEqual(fallback.guidance.points, [])
    assert.ok(typeof fallback.guidance.notice === 'string' && fallback.guidance.notice.length > 0)
    assert.ok(fallback.points.length >= 3 && fallback.points.length <= 5)
    assert.ok(typeof fallback.notice === 'string' && fallback.notice.length > 0)

    const validation = validateAiExplanation(
      JSON.stringify({
        guidance: buildValidGuidancePoints(),
        observations: fallback.points
      }),
      report
    )
    assert.equal(validation.ok, true)
  }
})

test('SIMULATION_MERAPI_BUNDLE guidance and observations pass AI guardrail validation', () => {
  const result = validateAiExplanation(
    JSON.stringify({
      guidance: SIMULATION_MERAPI_BUNDLE.explanation.guidance.points,
      observations: SIMULATION_MERAPI_BUNDLE.explanation.points
    }),
    SIMULATION_MERAPI_BUNDLE.official
  )
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.ok(result.guidancePoints !== null)
    assert.equal(result.guidanceRejectedReason, null)
  }
})

test('simplifyMerapiReport falls back safely when AI config is missing', async () => {
  resetAiExplanationCacheForTesting()
  const result = await simplifyMerapiReport(officialSample, {
    baseUrl: '',
    apiKey: '',
    model: ''
  })
  assert.equal(result.source, 'fallback-template')
  assert.equal(result.guidance.source, 'official-fallback')
  assert.equal(result.reportId, officialSample.reportId)
  assert.ok(result.points.length >= 3)
})

test('simplifyMerapiReport classifies timeouts, handles partial fallback without caching, and caches full AI success', async () => {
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
  assert.equal(timeoutResult.guidance.source, 'official-fallback')
  assert.equal(timeoutResult.fallbackReason, 'Layanan AI melebihi batas waktu 10 detik.')

  let partialCallCount = 0
  const partialResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
      model: 'test-model'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async () => {
              partialCallCount += 1
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        guidance: [
                          {
                            icon: 'shield',
                            label: 'Jauhi zona bahaya',
                            text: 'Jauhi area berbahaya di sekitar gunung.'
                          }
                        ],
                        observations: buildValidObservationPoints()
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
  assert.equal(partialCallCount, 1)
  assert.equal(partialResult.source, 'ai')
  assert.equal(partialResult.guidance.source, 'official-fallback')
  assert.equal(partialResult.points.length, 3)

  // Partial fallback must NOT be cached: next call invokes AI client again.
  let capturedBody = null
  let fullCallCount = 0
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
              fullCallCount += 1
              capturedBody = body
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        guidance: buildValidGuidancePoints(),
                        observations: buildValidObservationPoints()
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
  assert.equal(fullCallCount, 1)
  assert.equal(okResult.source, 'ai')
  assert.equal(okResult.guidance.source, 'ai')
  assert.equal(okResult.guidance.points.length, 2)
  assert.equal(capturedBody?.reasoning_effort, 'low')
  assert.equal(capturedBody?.max_tokens, 1500)

  // Full AI success IS cached: subsequent call does not invoke client.
  const cachedResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
      model: 'test-model'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async () => {
              throw new Error('Should not be called on cache hit')
            }
          }
        }
      })
    }
  )
  assert.equal(cachedResult.source, 'ai')
  assert.equal(cachedResult.guidance.source, 'ai')
})
