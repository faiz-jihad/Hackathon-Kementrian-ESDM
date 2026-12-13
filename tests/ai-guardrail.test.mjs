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
  classifyReasoningEffortRejection,
  inferInitialReasoningEffort,
  isAiTimeoutError,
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
  assert.equal(inferInitialReasoningEffort('oc/deepseek-v4.1-flash-free'), 'none')
  assert.equal(inferInitialReasoningEffort('o3-mini'), 'low')
  assert.equal(inferInitialReasoningEffort('deepseek-r1'), 'low')
  assert.equal(inferInitialReasoningEffort('gpt-4o-mini'), undefined)
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "Invalid value 'none' for reasoning_effort"
    }),
    'value_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "Unknown parameter: 'reasoning_effort'"
    }),
    'param_unsupported'
  )

  const timeoutResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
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
      model: 'o3-mini'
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

test('stripJsonCodeFences handles unclosed fences linearly without ReDoS and rejects non-JSON fast', () => {
  const adversarial = '```json' + ' '.repeat(3000) + 'x'
  const startMs = Date.now()
  const res = validateAiExplanation(adversarial, officialSample)
  const elapsedMs = Date.now() - startMs

  assert.equal(res.ok, false)
  assert.ok(elapsedMs < 200, `Expected linear-time handling, took ${elapsedMs}ms`)
})

test('validateAiExplanation prioritizes hard safety violations in guidance over soft length/count failures', () => {
  const softThenUnsafe = JSON.stringify({
    guidance: [
      {
        icon: 'shield',
        label: 'Terlalu panjang',
        text: 'Kalimat pertama. Kalimat kedua. Kalimat ketiga.'
      },
      {
        icon: 'shield',
        label: 'Poin berbahaya <script>alert(1)</script>',
        text: 'Area puncak sudah aman didekati oleh wisatawan.'
      }
    ],
    observations: buildValidObservationPoints()
  })
  assert.equal(validateAiExplanation(softThenUnsafe, officialSample).ok, false)

  const excessThenConflictingLevel = JSON.stringify({
    guidance: [
      ...Array.from({ length: 5 }, (_, idx) => ({
        icon: 'shield',
        label: `Poin ${idx + 1}`,
        text: 'Kalimat singkat.'
      })),
      {
        icon: 'shield',
        label: 'Perubahan level',
        text: 'Status turun menjadi Level I Normal hari ini.'
      }
    ],
    observations: buildValidObservationPoints()
  })
  assert.equal(validateAiExplanation(excessThenConflictingLevel, officialSample).ok, false)
})

test('validateAiExplanation rejects unexpected top-level keys, fabricated rivers/directions, and compound-direction substitution', () => {
  const unexpectedKey = JSON.stringify({
    activity_level: 1,
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })
  assert.equal(validateAiExplanation(unexpectedKey, officialSample).ok, false)

  const fabricatedRiverAndDir = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Zona bahaya',
          text: 'Hindari selatan dan barat daya di Sungai Boyong, Bedog, Krasak, Bebeng sejauh 5–7 km, tenggara di Sungai Woro dan Gendol sejauh 3–5 km, radius 3 km, serta utara di Sungai Progo dan Kali Code.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(fabricatedRiverAndDir.ok, true)
  if (fabricatedRiverAndDir.ok) {
    assert.equal(fabricatedRiverAndDir.guidancePoints, null)
  }

  const baratOfficial = {
    ...officialSample,
    hazardPotential: 'Awan panas pada sektor barat meliputi Sungai Bebeng maksimal 5 km.',
    recommendations: 'Jauhi Sungai Bebeng.'
  }
  const substitutedCompound = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Hindari sektor',
          text: 'Hindari sektor barat laut di Sungai Bebeng sejauh 5 km.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    baratOfficial
  )
  assert.equal(substitutedCompound.ok, true)
  if (substitutedCompound.ok) {
    assert.equal(substitutedCompound.guidancePoints, null)
  }
})

test('extractors and guardrail handle Indonesian abbreviations, units, and river/direction variants', () => {
  assert.deepEqual(
    extractCanonicalDistancesMeters(
      'Ketinggian 2.968 m dpl, angin 10 m/s, radius 5 s/d 7 km, 5 sampai dengan 7 km, luncuran 1.500,5 meter'
    ),
    [1501, 5000, 7000]
  )
  assert.deepEqual(
    extractRequiredRiverNames('meliputi sungai Boyong; Bedog, Krasak, atau Bebeng dan S. Putih, K. Kuning'),
    ['bebeng', 'bedog', 'boyong', 'krasak', 'kuning', 'putih']
  )
  assert.deepEqual(
    extractRequiredDirections('sektor selatan-baratdaya, baratlaut, dan timur-laut'),
    ['barat daya', 'barat laut', 'selatan', 'timur laut']
  )

  const sdSentenceOk = validateAiExplanation(
    JSON.stringify({
      guidance: [
        {
          icon: 'shield',
          label: 'Jauhi sungai dan radius bahaya',
          text: 'Hindari sektor selatan hingga baratdaya di S. Boyong, Bedog, Krasak, K. Bebeng sejauh 5 s.d. 7 km serta tenggara di Sungai Woro dan Gendol sejauh 3 sampai dengan 5 km dan radius 3 km.'
        }
      ],
      observations: buildValidObservationPoints()
    }),
    officialSample
  )
  assert.equal(sdSentenceOk.ok, true)
  if (sdSentenceOk.ok) {
    assert.ok(sdSentenceOk.guidancePoints !== null)
  }
})

test('simplifyMerapiReport invalidates cache when hazardPotential changes for same reportId and invokes onCacheHit', async () => {
  resetAiExplanationCacheForTesting()
  const noHazardReport = {
    ...officialSample,
    hazardPotential: 'Tidak ada keterangan tambahan dari laporan resmi',
    recommendations: 'Jauhi puncak gunung.'
  }

  let calls = 0
  const clientFactory = () => ({
    chat: {
      completions: {
        create: async () => {
          calls += 1
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    guidance:
                      calls === 1
                        ? [{ icon: 'shield', label: 'Jauhi puncak', text: 'Warga diminta menjauhi area puncak gunung.' }]
                        : buildValidGuidancePoints(),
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

  const config = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'test-model'
  }

  let hitCount = 0
  await simplifyMerapiReport(noHazardReport, config, {
    createClient: clientFactory,
    onCacheHit: () => {
      hitCount += 1
    }
  })
  assert.equal(calls, 1)
  assert.equal(hitCount, 0)

  // Same input -> cache hit fires onCacheHit without calling AI client.
  await simplifyMerapiReport(noHazardReport, config, {
    createClient: clientFactory,
    onCacheHit: () => {
      hitCount += 1
    }
  })
  assert.equal(calls, 1)
  assert.equal(hitCount, 1)

  // Same reportId but updated hazardPotential -> cache key differs, invokes AI client again.
  const updatedResult = await simplifyMerapiReport(officialSample, config, {
    createClient: clientFactory,
    onCacheHit: () => {
      hitCount += 1
    }
  })
  assert.equal(calls, 2)
  assert.equal(hitCount, 1)
  assert.equal(updatedResult.guidance.source, 'ai')
  assert.equal(updatedResult.guidance.points.length, 2)
})

test('simplifyMerapiReport deduplicates concurrent in-flight requests for identical reports', async () => {
  resetAiExplanationCacheForTesting()
  let calls = 0

  const clientFactory = () => ({
    chat: {
      completions: {
        create: async () => {
          calls += 1
          await new Promise((resolve) => setTimeout(resolve, 25))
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

  const config = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'test-model'
  }

  const [first, second] = await Promise.all([
    simplifyMerapiReport(officialSample, config, { createClient: clientFactory }),
    simplifyMerapiReport(officialSample, config, { createClient: clientFactory })
  ])

  assert.equal(calls, 1)
  assert.equal(first.source, 'ai')
  assert.equal(second.source, 'ai')
  assert.deepEqual(first, second)
})

test('simplifyMerapiReport dynamically adapts and caches reasoning_effort on provider rejection', async () => {
  resetAiExplanationCacheForTesting()
  const validPayload = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })

  // Case 1: Hybrid model rejects 'none' -> downgrades to 'low', succeeds, and caches 'low'.
  const hybridEfforts = []
  const hybridClient = () => ({
    chat: {
      completions: {
        create: async (body) => {
          hybridEfforts.push(body.reasoning_effort ?? null)
          if (body.reasoning_effort === 'none') {
            const err = new Error("Invalid value 'none' for parameter 'reasoning_effort'")
            err.status = 400
            throw err
          }
          return { choices: [{ message: { content: validPayload } }] }
        }
      }
    }
  })

  const hybridConfig = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'oc/deepseek-v4.1-flash-free'
  }

  const firstHybrid = await simplifyMerapiReport(officialSample, hybridConfig, {
    createClient: hybridClient
  })
  assert.equal(firstHybrid.source, 'ai')
  assert.deepEqual(hybridEfforts, ['none', 'low'])

  const secondHybrid = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-202612130600' },
    hybridConfig,
    { createClient: hybridClient }
  )
  assert.equal(secondHybrid.source, 'ai')
  assert.deepEqual(hybridEfforts, ['none', 'low', 'low'])

  // Case 2: Provider rejects reasoning_effort parameter -> retries without it and caches omission.
  const unsupportedEfforts = []
  const unsupportedClient = () => ({
    chat: {
      completions: {
        create: async (body) => {
          unsupportedEfforts.push(Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted')
          if (Object.hasOwn(body, 'reasoning_effort')) {
            const err = new Error("Unknown parameter: 'reasoning_effort'")
            err.status = 400
            throw err
          }
          return { choices: [{ message: { content: validPayload } }] }
        }
      }
    }
  })

  const customConfig = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'gpt-5-custom'
  }

  const firstCustom = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-202612130601' },
    customConfig,
    { createClient: unsupportedClient }
  )
  assert.equal(firstCustom.source, 'ai')
  assert.deepEqual(unsupportedEfforts, ['none', 'omitted'])

  const secondCustom = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-202612130602' },
    customConfig,
    { createClient: unsupportedClient }
  )
  assert.equal(secondCustom.source, 'ai')
  assert.deepEqual(unsupportedEfforts, ['none', 'omitted', 'omitted'])
})
