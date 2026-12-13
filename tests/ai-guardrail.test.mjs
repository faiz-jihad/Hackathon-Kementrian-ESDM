import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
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
  extractAllowedReasoningEffortsFromError,
  inferInitialReasoningEffort,
  isAiTimeoutError,
  parseModelCatalogReasoningMetadata,
  rankReasoningEfforts,
  resetAiExplanationCacheForTesting,
  selectLowestReasoningEfforts,
  simplifyMerapiReport
} from '../server/utils/aiSimplifier.ts'
import { buildStaticFallbackExplanation } from '../server/utils/fallbackTemplates.ts'

const officialSample = SIMULATION_MERAPI_BUNDLE.official

afterEach(() => {
  resetAiExplanationCacheForTesting()
})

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
  /** @type {(1 | 2 | 3 | 4)[]} */
  const levels = [1, 2, 3, 4]
  for (const level of levels) {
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
  assert.equal(inferInitialReasoningEffort('deepseek/deepseek-r1:free'), 'low')
  assert.equal(inferInitialReasoningEffort('openai/o3:nitro'), 'low')
  assert.equal(inferInitialReasoningEffort('qwen/qwq-32b'), 'low')
  assert.equal(inferInitialReasoningEffort('deepseek-reasoner'), 'low')
  assert.equal(inferInitialReasoningEffort('claude-3-7-sonnet'), 'none')
  assert.equal(inferInitialReasoningEffort('o3-mini'), 'low')
  assert.equal(inferInitialReasoningEffort('deepseek-r1'), 'low')
  assert.equal(inferInitialReasoningEffort('gpt-4o-mini'), undefined)
  assert.equal(inferInitialReasoningEffort(''), undefined)
  assert.equal(inferInitialReasoningEffort('   '), undefined)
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
  assert.equal(capturedBody?.max_completion_tokens, 1500)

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

test('simplifyMerapiReport falls back from max_completion_tokens to legacy max_tokens and caches provider capability', async () => {
  /** @type {Array<Record<string, unknown>>} */
  const capturedBodies = []
  let callCount = 0
  const legacyConfig = {
    baseUrl: 'https://legacy-ai.example/v1',
    apiKey: 'test-key',
    model: 'legacy-chat-model'
  }
  const createLegacyClient = () => ({
    chat: {
      completions: {
        create: async (body) => {
          callCount += 1
          capturedBodies.push({ ...body })
          if ('max_completion_tokens' in body) {
            const err = new Error("Unsupported parameter: 'max_completion_tokens' is not supported.")
            err.status = 400
            err.param = 'max_completion_tokens'
            err.code = 'unsupported_parameter'
            throw err
          }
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

  const firstResult = await simplifyMerapiReport(officialSample, legacyConfig, {
    createClient: createLegacyClient
  })

  assert.equal(callCount, 2)
  assert.equal(firstResult.source, 'ai')
  assert.equal(firstResult.guidance.source, 'ai')
  assert.equal(capturedBodies[0]?.max_completion_tokens, 1500)
  assert.equal(capturedBodies[0]?.max_tokens, undefined)
  assert.equal(capturedBodies[1]?.max_completion_tokens, undefined)
  assert.equal(capturedBodies[1]?.max_tokens, 1500)

  // Subsequent report with the same provider/model uses cached legacy max_tokens directly.
  const secondReport = {
    ...officialSample,
    reportId: 'merapi-legacy-max-tokens-cache-check'
  }
  const secondResult = await simplifyMerapiReport(secondReport, legacyConfig, {
    createClient: createLegacyClient
  })

  assert.equal(callCount, 3)
  assert.equal(secondResult.source, 'ai')
  assert.equal(capturedBodies[2]?.max_completion_tokens, undefined)
  assert.equal(capturedBodies[2]?.max_tokens, 1500)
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

test('classifyReasoningEffortRejection distinguishes parameter, value, OpenRouter metadata, and unrelated 400/422 errors', () => {
  assert.equal(classifyReasoningEffortRejection(null), null)
  assert.equal(classifyReasoningEffortRejection('error'), null)
  assert.equal(
    classifyReasoningEffortRejection({
      status: 500,
      message: "Invalid value 'none' for reasoning_effort"
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 429,
      message: 'Rate limit reached for reasoning_effort requests'
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: 'Invalid temperature'
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      param: 'temperature',
      message: 'temperature is not supported for reasoning models'
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: 'Maximum context length exceeded including reasoning tokens'
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 422,
      error: {
        param: 'reasoning_effort',
        message: 'not supported'
      }
    }),
    'param_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "Unknown field: 'reasoningEffort'"
    }),
    'param_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "Unsupported parameter: 'reasoning_effort'",
      error: { code: 'unsupported_parameter' }
    }),
    'param_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "reasoning_effort 'none' is not supported for this model",
      param: 'reasoning_effort',
      error: { code: 'unsupported_value' }
    }),
    'value_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: "Value 'none' for reasoning_effort is not supported"
    }),
    'value_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      error: {
        message: 'Provider returned error',
        code: 400,
        metadata: {
          raw: JSON.stringify({
            error: {
              message: "Invalid value 'none' for reasoning_effort",
              code: 'unsupported_value'
            }
          })
        }
      }
    }),
    'value_unsupported'
  )
})

test('simplifyMerapiReport deduplicates concurrent in-flight requests, triggers onCacheHit on full success, and cleans up after fallback', async () => {
  resetAiExplanationCacheForTesting()
  let calls = 0
  let releaseGate = null
  const gate = new Promise((resolve) => {
    releaseGate = resolve
  })

  const clientFactory = () => ({
    chat: {
      completions: {
        create: async () => {
          calls += 1
          await gate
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

  let firstHits = 0
  let secondHits = 0
  const p1 = simplifyMerapiReport(officialSample, config, {
    createClient: clientFactory,
    onCacheHit: () => {
      firstHits += 1
    }
  })
  const p2 = simplifyMerapiReport(officialSample, config, {
    createClient: clientFactory,
    onCacheHit: () => {
      secondHits += 1
    }
  })
  releaseGate()

  const [first, second] = await Promise.all([p1, p2])
  assert.equal(calls, 1)
  assert.equal(firstHits, 0)
  assert.equal(secondHits, 1)
  assert.equal(first.source, 'ai')
  assert.equal(second.source, 'ai')
  assert.deepEqual(first, second)

  // Failed/fallback wave must clean up inFlightSimplifications so the next request retries AI.
  resetAiExplanationCacheForTesting()
  let failCalls = 0
  let releaseFailGate = null
  const failGate = new Promise((resolve) => {
    releaseFailGate = resolve
  })
  let failHits = 0

  const failingClient = () => ({
    chat: {
      completions: {
        create: async () => {
          failCalls += 1
          await failGate
          throw Object.assign(new Error('Upstream error'), { status: 500 })
        }
      }
    }
  })

  const f1 = simplifyMerapiReport(officialSample, config, {
    createClient: failingClient,
    onCacheHit: () => {
      failHits += 1
    }
  })
  const f2 = simplifyMerapiReport(officialSample, config, {
    createClient: failingClient,
    onCacheHit: () => {
      failHits += 1
    }
  })
  releaseFailGate()

  const [resF1, resF2] = await Promise.all([f1, f2])
  assert.equal(failCalls, 1)
  assert.equal(failHits, 0)
  assert.equal(resF1.source, 'fallback-template')
  assert.equal(resF2.source, 'fallback-template')

  const recovered = await simplifyMerapiReport(officialSample, config, {
    createClient: () => ({
      chat: {
        completions: {
          create: async () => {
            failCalls += 1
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
  })
  assert.equal(failCalls, 2)
  assert.equal(recovered.source, 'ai')
  assert.equal(recovered.guidance.source, 'ai')
})

test('simplifyMerapiReport dynamically adapts reasoning_effort across 3-step downgrades, non-retryable errors, aborted signals, and bounded cache', async () => {
  resetAiExplanationCacheForTesting()
  const validPayload = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })

  // Case 1: Hybrid model rejects 'none' -> downgrades to 'minimal', succeeds, and caches 'minimal'.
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
  assert.deepEqual(hybridEfforts, ['none', 'minimal'])

  const secondHybrid = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-202612130600' },
    hybridConfig,
    { createClient: hybridClient }
  )
  assert.equal(secondHybrid.source, 'ai')
  assert.deepEqual(hybridEfforts, ['none', 'minimal', 'minimal'])

  // Case 2: 4-step downgrade ('none' -> 'minimal' -> 'low' -> omitted) when all values are rejected.
  resetAiExplanationCacheForTesting()
  const multiStepEfforts = []
  const multiStepClient = () => ({
    chat: {
      completions: {
        create: async (body) => {
          multiStepEfforts.push(
            Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted'
          )
          if (
            body.reasoning_effort === 'none' ||
            body.reasoning_effort === 'minimal' ||
            body.reasoning_effort === 'low'
          ) {
            const err = new Error(
              `Value '${body.reasoning_effort}' is not supported for reasoning_effort`
            )
            err.status = 422
            throw err
          }
          return { choices: [{ message: { content: validPayload } }] }
        }
      }
    }
  })

  const multiStepConfig = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'deepseek-v3-thinking'
  }

  const firstMultiStep = await simplifyMerapiReport(officialSample, multiStepConfig, {
    createClient: multiStepClient
  })
  assert.equal(firstMultiStep.source, 'ai')
  assert.deepEqual(multiStepEfforts, ['none', 'minimal', 'low', 'omitted'])

  const secondMultiStep = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-202612130601' },
    multiStepConfig,
    { createClient: multiStepClient }
  )
  assert.equal(secondMultiStep.source, 'ai')
  assert.deepEqual(multiStepEfforts, ['none', 'minimal', 'low', 'omitted', 'omitted'])

  // Case 3: Low-reasoning model ('low' -> omitted).
  resetAiExplanationCacheForTesting()
  const lowEfforts = []
  const lowClient = () => ({
    chat: {
      completions: {
        create: async (body) => {
          lowEfforts.push(Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted')
          if (Object.hasOwn(body, 'reasoning_effort')) {
            const err = new Error("Unsupported parameter: 'reasoning_effort'")
            err.status = 400
            throw err
          }
          return { choices: [{ message: { content: validPayload } }] }
        }
      }
    }
  })
  const lowConfig = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'o3-mini'
  }
  const lowResult = await simplifyMerapiReport(officialSample, lowConfig, {
    createClient: lowClient
  })
  assert.equal(lowResult.source, 'ai')
  assert.deepEqual(lowEfforts, ['low', 'omitted'])

  // Case 4: Unrelated HTTP 400 / HTTP 500 does not retry or poison modelReasoningEffortCache.
  resetAiExplanationCacheForTesting()
  const nonRetryCalls = []
  const nonRetryConfig = {
    baseUrl: 'https://ai.example/v1',
    apiKey: 'test-key',
    model: 'gpt-5-custom'
  }
  const unrelatedFail = await simplifyMerapiReport(officialSample, nonRetryConfig, {
    createClient: () => ({
      chat: {
        completions: {
          create: async (body) => {
            nonRetryCalls.push(body.reasoning_effort)
            const err = new Error('temperature is not supported for reasoning models')
            err.status = 400
            err.param = 'temperature'
            throw err
          }
        }
      }
    })
  })
  assert.equal(unrelatedFail.source, 'fallback-template')
  assert.deepEqual(nonRetryCalls, ['none'])

  const afterUnrelatedFail = await simplifyMerapiReport(officialSample, nonRetryConfig, {
    createClient: () => ({
      chat: {
        completions: {
          create: async (body) => {
            nonRetryCalls.push(body.reasoning_effort)
            return { choices: [{ message: { content: validPayload } }] }
          }
        }
      }
    })
  })
  assert.equal(afterUnrelatedFail.source, 'ai')
  assert.deepEqual(nonRetryCalls, ['none', 'none'])

  // Case 5: APIUserAbortError caused by our attempt timeout signal is classified as timeout.
  resetAiExplanationCacheForTesting()
  const abortedTimeoutResult = await simplifyMerapiReport(officialSample, nonRetryConfig, {
    timeoutMs: 30,
    createClient: () => ({
      chat: {
        completions: {
          create: (_body, requestOptions) =>
            new Promise((_resolve, reject) => {
              const signal = requestOptions?.signal
              if (signal?.aborted) {
                reject(new OpenAI.APIUserAbortError({ message: 'Request was aborted.' }))
                return
              }
              signal?.addEventListener(
                'abort',
                () => reject(new OpenAI.APIUserAbortError({ message: 'Request was aborted.' })),
                { once: true }
              )
            })
        }
      }
    })
  })
  assert.equal(abortedTimeoutResult.source, 'fallback-template')
  assert.equal(abortedTimeoutResult.fallbackReason, 'Layanan AI melebihi batas waktu 10 detik.')

  // Case 6: Bounded modelReasoningEffortCache (50 entries) evicts oldest only when inserting new keys.
  resetAiExplanationCacheForTesting()
  let evictedModelAttempts = 0
  let keptModelAttempts = 0

  await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-CACHE-M1' },
    { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: 'deepseek-cap-1' },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              evictedModelAttempts += 1
              if (body.reasoning_effort === 'none') {
                const err = new Error("Invalid value 'none' for reasoning_effort")
                err.status = 400
                throw err
              }
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(evictedModelAttempts, 2)

  for (let i = 2; i <= 50; i += 1) {
    await simplifyMerapiReport(
      { ...officialSample, reportId: `MER-CACHE-M${i}` },
      { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: `deepseek-cap-${i}` },
      {
        createClient: () => ({
          chat: {
            completions: {
              create: async (body) => {
                if (i === 3 && body.reasoning_effort === 'none') {
                  const err = new Error("Invalid value 'none' for reasoning_effort")
                  err.status = 400
                  throw err
                }
                return { choices: [{ message: { content: validPayload } }] }
              }
            }
          }
        })
      }
    )
  }

  // Re-inserting an existing key ('deepseek-cap-2') at capacity 50 must not evict 'deepseek-cap-1'.
  await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-CACHE-REFRESH-2' },
    { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: 'deepseek-cap-2' },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              keptModelAttempts += 1
              assert.equal(body.reasoning_effort, 'none')
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(keptModelAttempts, 1)

  // 'deepseek-cap-1' should still be cached at 'minimal' (1 call instead of 2) after refreshing 'deepseek-cap-2'.
  await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-CACHE-CHECK-1' },
    { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: 'deepseek-cap-1' },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              evictedModelAttempts += 1
              assert.equal(body.reasoning_effort, 'minimal')
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(evictedModelAttempts, 3)

  // Adding a 51st distinct model ('deepseek-cap-51') evicts the LRU entry ('deepseek-cap-3', since 1 & 2 were refreshed).
  let cap3Reprobed = 0
  await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-CACHE-M51' },
    { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: 'deepseek-cap-51' },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async () => ({ choices: [{ message: { content: validPayload } }] })
          }
        }
      })
    }
  )
  await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-CACHE-CHECK-3' },
    { baseUrl: 'https://ai.example/v1', apiKey: 'k', model: 'deepseek-cap-3' },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              cap3Reprobed += 1
              if (body.reasoning_effort === 'none') {
                const err = new Error("Invalid value 'none' for reasoning_effort")
                err.status = 400
                throw err
              }
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(cap3Reprobed, 2)
})

test('rankReasoningEfforts and selectLowestReasoningEfforts pick lowest and second-lowest efforts across diverse naming schemes', () => {
  assert.deepEqual(
    selectLowestReasoningEfforts(['max', 'xhigh', 'high', 'medium', 'low', 'minimal'], {
      mandatory: true
    }),
    ['minimal', 'low']
  )
  assert.deepEqual(
    selectLowestReasoningEfforts(['high', 'medium', 'none'], { mandatory: false }),
    ['none', 'medium']
  )
  assert.deepEqual(
    selectLowestReasoningEfforts(['high', 'medium', 'none'], { mandatory: true }),
    ['medium', 'high']
  )
  assert.deepEqual(selectLowestReasoningEfforts(['xhigh', 'high', 'medium']), ['medium', 'high'])
  assert.deepEqual(
    selectLowestReasoningEfforts(['none', 'minimal', 'low', 'medium', 'high']),
    ['none', 'minimal']
  )
  assert.deepEqual(selectLowestReasoningEfforts(['max', 'high', 'low', 'nano']), ['nano', 'low'])
  assert.deepEqual(selectLowestReasoningEfforts(['off', 'brief', 'deep']), ['off', 'brief'])
  assert.deepEqual(
    selectLowestReasoningEfforts(['off', 'brief', 'deep'], { mandatory: true }),
    ['brief', 'deep']
  )
  assert.deepEqual(rankReasoningEfforts(['high', 'low', 'LOW', '  ', 'medium']), [
    'low',
    'medium',
    'high'
  ])
  assert.deepEqual(selectLowestReasoningEfforts(['tier1', 'tier2', 'tier3']), ['tier1', 'tier2'])
})

test('classifyReasoningEffortRejection and extractAllowedReasoningEffortsFromError handle mandatory reasoning and allowed-value enums', async () => {
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      error: {
        message: 'Reasoning is mandatory for this endpoint and cannot be disabled.',
        code: 400
      }
    }),
    'value_unsupported'
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      param: 'temperature',
      message: 'temperature is not supported for reasoning models'
    }),
    null
  )
  assert.equal(
    classifyReasoningEffortRejection({
      status: 400,
      message: 'Maximum context length exceeded including reasoning tokens'
    }),
    null
  )

  assert.deepEqual(
    extractAllowedReasoningEffortsFromError({
      status: 400,
      message: "Invalid reasoning_effort 'none'. Value must be one of: 'medium', 'high'. Received 'none'"
    }),
    ['medium', 'high']
  )
  assert.deepEqual(
    extractAllowedReasoningEffortsFromError({
      status: 400,
      error: {
        message: 'Provider returned error',
        metadata: {
          raw: JSON.stringify({
            error: {
              message: 'Unsupported value; allowed values are minimal, low, or medium'
            }
          })
        }
      }
    }),
    ['minimal', 'low', 'medium']
  )

  resetAiExplanationCacheForTesting()
  const validPayload = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })
  const tried = []
  const result = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'test-key',
      model: 'deepseek-custom-enum'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              tried.push(body.reasoning_effort ?? 'omitted')
              if (body.reasoning_effort === 'none') {
                const err = new Error(
                  "Invalid reasoning_effort 'none'. Value must be one of: 'high', 'medium'. Received 'none'"
                )
                err.status = 400
                throw err
              }
              if (body.reasoning_effort === 'medium') {
                const err = new Error("Value 'medium' for reasoning_effort is not supported")
                err.status = 400
                throw err
              }
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )

  assert.equal(result.source, 'ai')
  assert.deepEqual(tried, ['none', 'medium', 'high'])
})

test('parseModelCatalogReasoningMetadata and fetchModelMetadata drive lowest-effort selection cleanly', async () => {
  const catalog = parseModelCatalogReasoningMetadata({
    data: [
      {
        id: 'meta/muse-ember-1.1:free',
        supported_parameters: ['max_tokens', 'reasoning', 'reasoning_effort', 'temperature'],
        reasoning: {
          mandatory: true,
          supported_efforts: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal'],
          default_effort: 'max'
        }
      },
      {
        id: 'vendor/non-reasoning',
        supported_parameters: ['max_tokens', 'temperature'],
        reasoning: null
      },
      {
        id: 'openai/gpt-4o-mini'
      }
    ]
  })
  assert.deepEqual(catalog.get('meta/muse-ember-1.1:free'), {
    supportsReasoningEffort: true,
    mandatory: true,
    supportedEfforts: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal']
  })
  assert.deepEqual(catalog.get('vendor/non-reasoning'), {
    supportsReasoningEffort: false,
    mandatory: false,
    supportedEfforts: []
  })
  assert.equal(catalog.get('openai/gpt-4o-mini'), null)

  const validPayload = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })

  // Case A: Picks 'minimal' on attempt 1, falls back to second-lowest 'low' if 'minimal' is rejected.
  resetAiExplanationCacheForTesting()
  const effortsFromMetadata = []
  const metaResult = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'meta/muse-ember-1.1:free'
    },
    {
      fetchModelMetadata: async () => ({
        supportsReasoningEffort: true,
        mandatory: true,
        supportedEfforts: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal']
      }),
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              effortsFromMetadata.push(body.reasoning_effort ?? 'omitted')
              if (body.reasoning_effort === 'minimal') {
                const err = new Error("Value 'minimal' for reasoning_effort is not supported")
                err.status = 400
                throw err
              }
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(metaResult.source, 'ai')
  assert.deepEqual(effortsFromMetadata, ['minimal', 'low'])

  // Case B: Omits reasoning_effort when supportsReasoningEffort is false.
  resetAiExplanationCacheForTesting()
  const nonReasoningEfforts = []
  const nonReasoningRes = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'vendor/non-reasoning'
    },
    {
      fetchModelMetadata: async () => ({
        supportsReasoningEffort: false,
        mandatory: false,
        supportedEfforts: []
      }),
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              nonReasoningEfforts.push(
                Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted'
              )
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(nonReasoningRes.source, 'ai')
  assert.deepEqual(nonReasoningEfforts, ['omitted'])

  // Case C: Metadata lookup error falls back gracefully to heuristics.
  resetAiExplanationCacheForTesting()
  const fallbackMetaEfforts = []
  const fallbackMetaRes = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'o3-mini'
    },
    {
      fetchModelMetadata: async () => {
        throw new Error('Metadata service down')
      },
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              fallbackMetaEfforts.push(body.reasoning_effort ?? 'omitted')
              return { choices: [{ message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(fallbackMetaRes.source, 'ai')
  assert.deepEqual(fallbackMetaEfforts, ['low'])
})

test('simplifyMerapiReport recovers from empty content caused by reasoning token exhaustion', async () => {
  const validPayload = JSON.stringify({
    guidance: buildValidGuidancePoints(),
    observations: buildValidObservationPoints()
  })

  // Case 1: Unknown reasoning model returns empty content at default effort -> steps down 'none' -> 'minimal'.
  resetAiExplanationCacheForTesting()
  const seenCalls = []
  const unknownModelRes = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'vendor/new-mandatory-reasoning-model'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              seenCalls.push({
                effort: Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted',
                maxTokens: body.max_completion_tokens
              })
              if (!Object.hasOwn(body, 'reasoning_effort')) {
                return {
                  choices: [{ finish_reason: 'length', message: { content: null } }],
                  usage: {
                    completion_tokens: 1500,
                    completion_tokens_details: { reasoning_tokens: 1498 }
                  }
                }
              }
              if (body.reasoning_effort === 'none') {
                const err = new Error('Reasoning is mandatory for this endpoint and cannot be disabled.')
                err.status = 400
                throw err
              }
              return { choices: [{ finish_reason: 'stop', message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(unknownModelRes.source, 'ai')
  assert.deepEqual(seenCalls, [
    { effort: 'omitted', maxTokens: 1500 },
    { effort: 'none', maxTokens: 1500 },
    { effort: 'minimal', maxTokens: 1500 }
  ])

  // Subsequent report uses cached 'minimal' directly without repeating truncation.
  const cachedFollowUp = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-TRUNCATION-FOLLOWUP' },
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'vendor/new-mandatory-reasoning-model'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              seenCalls.push({
                effort: Object.hasOwn(body, 'reasoning_effort') ? body.reasoning_effort : 'omitted',
                maxTokens: body.max_completion_tokens
              })
              return { choices: [{ finish_reason: 'stop', message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(cachedFollowUp.source, 'ai')
  assert.deepEqual(seenCalls[3], { effort: 'minimal', maxTokens: 1500 })

  // Case 2: Model at 'low' exhausts 1500 tokens on reasoning -> expands max_completion_tokens to 4000 and caches it.
  resetAiExplanationCacheForTesting()
  const expandedCalls = []
  const expandedRes = await simplifyMerapiReport(
    officialSample,
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'o3-mini'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              expandedCalls.push({
                effort: body.reasoning_effort,
                maxTokens: body.max_completion_tokens
              })
              if (body.max_completion_tokens === 1500) {
                return {
                  choices: [{ finish_reason: 'length', message: { content: null } }],
                  usage: {
                    completion_tokens: 1500,
                    completion_tokens_details: { reasoning_tokens: 1498 }
                  }
                }
              }
              return { choices: [{ finish_reason: 'stop', message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(expandedRes.source, 'ai')
  assert.deepEqual(expandedCalls, [
    { effort: 'low', maxTokens: 1500 },
    { effort: 'low', maxTokens: 4000 }
  ])

  const secondExpandedRes = await simplifyMerapiReport(
    { ...officialSample, reportId: 'MER-EXPANDED-FOLLOWUP' },
    {
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'test-key',
      model: 'o3-mini'
    },
    {
      createClient: () => ({
        chat: {
          completions: {
            create: async (body) => {
              expandedCalls.push({
                effort: body.reasoning_effort,
                maxTokens: body.max_completion_tokens
              })
              return { choices: [{ finish_reason: 'stop', message: { content: validPayload } }] }
            }
          }
        }
      })
    }
  )
  assert.equal(secondExpandedRes.source, 'ai')
  assert.deepEqual(expandedCalls[2], { effort: 'low', maxTokens: 4000 })
})
