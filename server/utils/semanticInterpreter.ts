import type {
  NormalizedMagmaSnapshot,
  SemanticInterpretationPayload,
  SemanticMessageItem,
  SemanticMessagePriority,
} from '../../shared/types/interpreter'
import type { OfficialMerapiReport } from '../../shared/types/merapi'
import {
  callOllamaChatJson,
  type OllamaFetchFn,
  type OllamaRuntimeSettings,
  OLLAMA_SYSTEM_PROMPT,
} from './ollama'

const LEVEL_TO_KEYWORD: Record<1 | 2 | 3 | 4, 'NORMAL' | 'WASPADA' | 'SIAGA' | 'AWAS'> = {
  1: 'NORMAL',
  2: 'WASPADA',
  3: 'SIAGA',
  4: 'AWAS',
}

const VALID_PRIORITIES: SemanticMessagePriority[] = ['critical', 'high', 'normal', 'low']

const FORBIDDEN_UNSAFE_PHRASES = [
  'akan meletus',
  'diprediksi meletus',
  'diperkirakan erupsi',
  'pasti meletus',
  'status akan naik',
  'status akan turun',
  'evakuasi massal sekarang',
  'segera mengungsi sekarang',
  'gerakkan tangan',
  'pose jari',
  'rotasi tulang',
]

export function normalizeReportToMagmaSnapshot(
  report: OfficialMerapiReport
): NormalizedMagmaSnapshot {
  const level = ([1, 2, 3, 4].includes(report.activityLevel)
    ? report.activityLevel
    : 3) as 1 | 2 | 3 | 4

  return {
    volcano: 'Merapi',
    alert_level: level,
    alert_keyword: LEVEL_TO_KEYWORD[level],
    activity_status_label: report.activityStatus,
    report_date: report.reportDate,
    report_time: report.publishedAtWib || report.periodLabel,
    volcanic_activity: [report.visualSummary, report.visualOther]
      .filter(Boolean)
      .join(' ')
      .trim(),
    observation_data: {
      visual: report.visualSummary || 'Tidak ada data visual tambahan.',
      visual_other: report.visualOther || '',
      climatology: report.climatologySummary || 'Tidak tercatat.',
      seismic: Array.isArray(report.seismicSummary) ? report.seismicSummary : [],
      hazard_potential: report.hazardPotential || 'Tidak tersedia pada laporan.',
    },
    official_recommendations: Array.isArray(report.officialRecommendations)
      ? report.officialRecommendations
      : [],
    source_url: report.officialUrl || 'https://magma.esdm.go.id/',
    source_report_id: report.id || report.noticenumber,
    source_attribution: report.sourceAttribution || 'MAGMA Indonesia, PVMBG',
  }
}

function parseStrictJsonObject(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  return JSON.parse(cleaned)
}

function normalizeAlertToken(value: string): string {
  const upper = value.toUpperCase()
  if (upper.includes('AWAS')) return 'AWAS'
  if (upper.includes('SIAGA')) return 'SIAGA'
  if (upper.includes('WASPADA')) return 'WASPADA'
  if (upper.includes('NORMAL')) return 'NORMAL'
  return upper.trim()
}

function checkTextSafetyAgainstMagma(
  snapshot: NormalizedMagmaSnapshot,
  text: string
): string | null {
  const lower = text.toLowerCase()

  for (const phrase of FORBIDDEN_UNSAFE_PHRASES) {
    if (lower.includes(phrase)) {
      return `Output AI mengandung frasa terlarang: "${phrase}".`
    }
  }

  // Reject if LLM mentions a different official volcanic alert level
  const allKeywords = ['NORMAL', 'WASPADA', 'SIAGA', 'AWAS']
  for (const kw of allKeywords) {
    if (kw === snapshot.alert_keyword) continue
    const levelRegex = new RegExp(`(?:level|status)\\s+(?:i{1,3}|iv|[1-4])?\\s*\\(?${kw.toLowerCase()}\\)?`, 'i')
    if (levelRegex.test(text)) {
      return `Output AI menyebut status ${kw} yang bertentangan dengan status resmi MAGMA (${snapshot.alert_keyword}).`
    }
  }

  return null
}

function verifyRecommendationsAgainstMagma(
  snapshot: NormalizedMagmaSnapshot,
  rawRecs: unknown
): { ok: boolean; reason?: string; recommendations: string[] } {
  if (!Array.isArray(rawRecs)) {
    return {
      ok: false,
      reason: 'Field recommendations harus berupa array.',
      recommendations: snapshot.official_recommendations,
    }
  }

  const candidateRecs = rawRecs
    .map((r) => (typeof r === 'string' ? r.trim() : ''))
    .filter(Boolean)

  // Check none of the AI strings introduce ungrounded evacuation commands
  const magmaHaystack = snapshot.official_recommendations.join(' ').toLowerCase()
  for (const rec of candidateRecs) {
    const rLower = rec.toLowerCase()
    if (
      (rLower.includes('evakuasi') || rLower.includes('mengungsi')) &&
      !magmaHaystack.includes('evakuasi') &&
      !magmaHaystack.includes('mengungsi')
    ) {
      return {
        ok: false,
        reason: 'AI menambahkan instruksi evakuasi yang tidak ada di laporan resmi MAGMA.',
        recommendations: snapshot.official_recommendations,
      }
    }
  }

  // Always preserve exact authoritative PVMBG official recommendations
  return {
    ok: true,
    recommendations:
      snapshot.official_recommendations.length > 0
        ? snapshot.official_recommendations
        : candidateRecs,
  }
}

export function validateSemanticModelOutput(
  snapshot: NormalizedMagmaSnapshot,
  rawObj: unknown
): {
  valid: boolean
  reason?: string
  summaryId?: string
  semanticMessages?: SemanticMessageItem[]
  recommendations?: string[]
  unsupportedConcepts?: string[]
} {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { valid: false, reason: 'JSON interpretasi bukan objek valid.' }
  }

  const obj = rawObj as Record<string, unknown>

  // 1. Verify volcano name
  const volcanoStr = typeof obj.volcano === 'string' ? obj.volcano.trim() : ''
  if (!volcanoStr || !volcanoStr.toLowerCase().includes('merapi')) {
    return { valid: false, reason: 'Nama gunung api pada JSON tidak sesuai (harus Merapi).' }
  }

  // 2. Verify official_status against MAGMA (NEVER trust model-generated source_verified)
  const officialStatusObj = obj.official_status as Record<string, unknown> | undefined
  const modelStatusValue =
    officialStatusObj && typeof officialStatusObj.value === 'string'
      ? officialStatusObj.value.trim()
      : ''

  if (!modelStatusValue || normalizeAlertToken(modelStatusValue) !== snapshot.alert_keyword) {
    return {
      valid: false,
      reason: `Status resmi AI ("${modelStatusValue || 'kosong'}") tidak cocok dengan data MAGMA ("${snapshot.alert_keyword}").`,
    }
  }

  // 3. Verify summary_id
  const summaryId = typeof obj.summary_id === 'string' ? obj.summary_id.trim() : ''
  if (!summaryId || summaryId.length < 12) {
    return { valid: false, reason: 'summary_id tidak lengkap atau terlalu pendek.' }
  }

  const summarySafetyError = checkTextSafetyAgainstMagma(snapshot, summaryId)
  if (summarySafetyError) {
    return { valid: false, reason: summarySafetyError }
  }

  // 4. Verify semantic_messages
  if (!Array.isArray(obj.semantic_messages) || obj.semantic_messages.length === 0) {
    return { valid: false, reason: 'semantic_messages wajib berisi minimal 1 konsep semantik.' }
  }

  const semanticMessages: SemanticMessageItem[] = []
  for (const rawItem of obj.semantic_messages) {
    if (!rawItem || typeof rawItem !== 'object') {
      return { valid: false, reason: 'Item semantic_messages tidak valid.' }
    }
    const item = rawItem as Record<string, unknown>
    const conceptId = typeof item.concept_id === 'string' ? item.concept_id.trim().toUpperCase() : ''
    const meaning = typeof item.meaning === 'string' ? item.meaning.trim() : ''
    const rawPriority = typeof item.priority === 'string' ? item.priority.trim().toLowerCase() : 'normal'
    const priority = (
      VALID_PRIORITIES.includes(rawPriority as SemanticMessagePriority) ? rawPriority : 'normal'
    ) as SemanticMessagePriority

    if (!conceptId || !/^[A-Z0-9_]{3,64}$/.test(conceptId) || !meaning) {
      return {
        valid: false,
        reason: `Konsep semantik tidak valid: ${conceptId || '(kosong)'}.`,
      }
    }

    const itemSafetyErr = checkTextSafetyAgainstMagma(snapshot, meaning)
    if (itemSafetyErr) {
      return { valid: false, reason: itemSafetyErr }
    }

    semanticMessages.push({ concept_id: conceptId, meaning, priority })
  }

  // 5. Verify recommendations against MAGMA source
  const recCheck = verifyRecommendationsAgainstMagma(snapshot, obj.recommendations)
  if (!recCheck.ok) {
    return { valid: false, reason: recCheck.reason }
  }

  const unsupportedConcepts = Array.isArray(obj.unsupported_concepts)
    ? obj.unsupported_concepts
        .map((c) => (typeof c === 'string' ? c.trim() : ''))
        .filter(Boolean)
    : []

  return {
    valid: true,
    summaryId,
    semanticMessages,
    recommendations: recCheck.recommendations,
    unsupportedConcepts,
  }
}

export function buildFallbackSemanticInterpretation(
  report: OfficialMerapiReport,
  notes: string[] = []
): SemanticInterpretationPayload {
  const snapshot = normalizeReportToMagmaSnapshot(report)
  const alertConceptId = `ALERT_LEVEL_${snapshot.alert_keyword}`

  const latestObservation = [
    snapshot.observation_data.visual_other || snapshot.observation_data.visual,
    snapshot.observation_data.seismic.length > 0
      ? `Tercatat ${snapshot.observation_data.seismic[0]}`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim()

  const actionableRecommendation =
    snapshot.official_recommendations.find((r) =>
      /masyarakat|warga|tidak melakukan|dilarang|hindari|waspadai/i.test(r)
    ) ||
    snapshot.official_recommendations[0] ||
    'Ikuti rekomendasi resmi PVMBG.'

  // Focus strictly on concise latest-report facts (no generic boilerplate segments)
  const messages: SemanticMessageItem[] = [
    {
      concept_id: alertConceptId,
      meaning: `Status terbaru Gunung Merapi: ${snapshot.activity_status_label} (${snapshot.report_time}).`,
      priority: 'critical',
    },
    {
      concept_id: 'VOLCANIC_ACTIVITY',
      meaning:
        latestObservation ||
        'Pemantauan visual dan kegempaan Gunung Merapi terus berlangsung.',
      priority: 'high',
    },
  ]

  if (snapshot.observation_data.hazard_potential) {
    messages.push({
      concept_id: 'HAZARD_AREA_WARNING',
      meaning: snapshot.observation_data.hazard_potential,
      priority: snapshot.alert_level >= 3 ? 'critical' : 'high',
    })
  }

  if (snapshot.official_recommendations.length > 0) {
    messages.push({
      concept_id: 'OFFICIAL_RECOMMENDATION',
      meaning: actionableRecommendation,
      priority: 'critical',
    })
  }

  return {
    volcano: snapshot.volcano,
    official_status: {
      value: snapshot.alert_keyword,
      level: snapshot.alert_level,
      activity_status_label: snapshot.activity_status_label,
      source_verified: true,
    },
    report_time: snapshot.report_time || null,
    summary_id: `${snapshot.activity_status_label} (${snapshot.report_time}). ${latestObservation} ${actionableRecommendation}`.trim(),
    semantic_messages: messages,
    recommendations: snapshot.official_recommendations,
    unsupported_concepts: [],
    source_report_id: snapshot.source_report_id,
    source_url: snapshot.source_url,
    source_attribution: snapshot.source_attribution,
    validation_status: 'fallback',
    interpreter_mode: 'fallback',
    model_used: null,
    guardrail_notes:
      notes.length > 0
        ? notes
        : ['Menggunakan generator semantik terstruktur berbasis data resmi terbaru MAGMA.'],
    generated_at: new Date().toISOString(),
  }
}

export function buildSemanticInterpreterPrompt(snapshot: NormalizedMagmaSnapshot): string {
  return `Ringkas laporan resmi MAGMA Indonesia berikut menjadi pesan semantik JSON untuk sistem terjemahan BISINDO tervalidasi.

KONSEP SEMANTIK STANDAR YANG TERSEDIA (pilih hanya yang relevan dan faktual):
- VOLCANO_STATUS
- ALERT_LEVEL_NORMAL
- ALERT_LEVEL_WASPADA
- ALERT_LEVEL_SIAGA
- ALERT_LEVEL_AWAS
- VOLCANIC_ACTIVITY
- HAZARD_AREA_WARNING
- OFFICIAL_RECOMMENDATION
- FOLLOW_OFFICER_GUIDANCE
- REPORT_UPDATED

SKEMA JSON WAJIB (balas HANYA objek JSON valid tanpa markdown):
{
  "volcano": "Merapi",
  "official_status": {
    "value": "${snapshot.alert_keyword}",
    "source_verified": true
  },
  "report_time": ${JSON.stringify(snapshot.report_time)},
  "summary_id": "1-3 kalimat bahasa Indonesia sederhana yang akurat dan memisahkan fakta dari penjelasan.",
  "semantic_messages": [
    {
      "concept_id": "VOLCANO_STATUS",
      "meaning": "Penjelasan fakta konsep ini.",
      "priority": "critical"
    }
  ],
  "recommendations": ${JSON.stringify(snapshot.official_recommendations)},
  "unsupported_concepts": [],
  "source_report_id": ${JSON.stringify(snapshot.source_report_id)},
  "validation_status": "pending"
}

DATA RESMI MAGMA INDONESIA (${snapshot.source_attribution}):
- Gunung Api: ${snapshot.volcano}
- Status Resmi: ${snapshot.activity_status_label} (${snapshot.alert_keyword})
- Waktu Terbit: ${snapshot.report_time}
- Aktivitas Visual: ${snapshot.observation_data.visual} ${snapshot.observation_data.visual_other}
- Klimatologi: ${snapshot.observation_data.climatology}
- Kegempaan: ${snapshot.observation_data.seismic.join('; ') || 'Tidak ada catatan kegempaan tambahan'}
- Potensi Bahaya: ${snapshot.observation_data.hazard_potential}
- Rekomendasi Resmi PVMBG: ${snapshot.official_recommendations.join(' | ')}
- ID Sumber: ${snapshot.source_report_id}`
}

export async function interpretMagmaReportToSemantic(
  report: OfficialMerapiReport,
  options?: {
    settings?: Partial<OllamaRuntimeSettings>
    fetchImpl?: OllamaFetchFn
    retries?: number
  }
): Promise<SemanticInterpretationPayload> {
  const snapshot = normalizeReportToMagmaSnapshot(report)
  const prompt = buildSemanticInterpreterPrompt(snapshot)

  const ollamaResult = await callOllamaChatJson({
    userPrompt: prompt,
    systemPrompt: OLLAMA_SYSTEM_PROMPT,
    temperature: 0.2,
    retries: options?.retries ?? 1,
    settings: options?.settings,
    fetchImpl: options?.fetchImpl,
  })

  if (!ollamaResult.ok || !ollamaResult.content) {
    return buildFallbackSemanticInterpretation(report, [
      ollamaResult.error || 'Ollama tidak tersedia; memakai fallback deterministik MAGMA.',
    ])
  }

  try {
    const parsed = parseStrictJsonObject(ollamaResult.content)
    const validation = validateSemanticModelOutput(snapshot, parsed)
    if (!validation.valid || !validation.semanticMessages || !validation.summaryId) {
      return buildFallbackSemanticInterpretation(report, [
        `Output Ollama ditolak guardrail: ${validation.reason || 'Skema tidak valid.'}`,
      ])
    }

    // Backend independently enforces MAGMA alert level, source_report_id, report_time, and source_verified
    const ensureHasReportUpdated = validation.semanticMessages.some(
      (m) => m.concept_id === 'REPORT_UPDATED'
    )
    const finalMessages = ensureHasReportUpdated
      ? validation.semanticMessages
      : [
          ...validation.semanticMessages,
          {
            concept_id: 'REPORT_UPDATED',
            meaning: `Laporan resmi ${snapshot.report_time} (${snapshot.source_attribution}).`,
            priority: 'normal' as const,
          },
        ]

    return {
      volcano: snapshot.volcano,
      official_status: {
        value: snapshot.alert_keyword,
        level: snapshot.alert_level,
        activity_status_label: snapshot.activity_status_label,
        source_verified: true, // Strictly verified by backend against MAGMA, never copied from LLM
      },
      report_time: snapshot.report_time || null,
      summary_id: validation.summaryId,
      semantic_messages: finalMessages,
      recommendations: validation.recommendations || snapshot.official_recommendations,
      unsupported_concepts: validation.unsupportedConcepts || [],
      source_report_id: snapshot.source_report_id,
      source_url: snapshot.source_url,
      source_attribution: snapshot.source_attribution,
      validation_status: 'verified',
      interpreter_mode: 'ollama',
      model_used: ollamaResult.modelUsed,
      guardrail_notes: [
        `Terverifikasi terhadap sumber MAGMA Indonesia (${snapshot.source_report_id}).`,
      ],
      generated_at: new Date().toISOString(),
    }
  } catch {
    return buildFallbackSemanticInterpretation(report, [
      'Output JSON dari Ollama gagal di-parse; menggunakan fallback terstruktur MAGMA.',
    ])
  }
}
