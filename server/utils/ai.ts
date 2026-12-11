import { createHash } from 'node:crypto'
import type {
  AiExplanationPayload,
  DataSourceMode,
  OfficialMerapiReport,
  VoiceAnswerPayload,
} from '../../shared/types/merapi'
import { answerMerapiQuestion, buildDataFreshnessNote } from '../../shared/utils/voiceAssistant'
import { buildStaticFallbackExplanation, extractRelevantGlossary } from './fallback'
import { callOllamaChatJson, OLLAMA_SYSTEM_PROMPT } from './ollama'

const AI_TIMEOUT_MS = 10_000
const explanationCache = new Map<string, AiExplanationPayload>()

const FORBIDDEN_PREDICTION_PHRASES = [
  'akan meletus',
  'diprediksi meletus',
  'diperkirakan erupsi',
  'pasti meletus',
  'status akan naik',
  'status akan turun',
  'segera mengungsi sekarang',
  'evakuasi massal sekarang',
]

let lastAiStatus: 'validated' | 'fallback' | 'idle' = 'idle'

export function getLastAiStatus() {
  return lastAiStatus
}

export function computeReportFingerprint(report: OfficialMerapiReport): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        id: report.id,
        noticenumber: report.noticenumber,
        activityStatus: report.activityStatus,
        visualSummary: report.visualSummary,
        visualOther: report.visualOther,
        seismicSummary: report.seismicSummary,
        hazardPotential: report.hazardPotential,
      })
    )
    .digest('hex')
}

export interface RawGeminiJson {
  apaYangTerjadi?: unknown
  apaArtinya?: unknown
  apaYangPerluDipahami?: unknown
  points?: unknown
}

function validateSafetyText(report: OfficialMerapiReport, combinedText: string): string | null {
  const lower = combinedText.toLowerCase()
  const levelMentions = lower.match(/level\s+(i{1,3}|iv|[1-4])\b/gi) ?? []
  const expectedRom = ['', 'i', 'ii', 'iii', 'iv'][report.activityLevel]
  for (const mention of levelMentions) {
    const token = mention.toLowerCase().replace(/^level\s+/, '')
    if (token !== String(report.activityLevel) && token !== expectedRom) {
      return 'AI mengubah level aktivitas resmi.'
    }
  }

  for (const phrase of FORBIDDEN_PREDICTION_PHRASES) {
    if (lower.includes(phrase)) {
      return `AI memuat frasa terlarang: ${phrase}`
    }
  }

  return null
}

export function validateAiOutput(
  report: OfficialMerapiReport,
  raw: RawGeminiJson
): { valid: boolean; reason?: string; points: string[] } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'JSON tidak valid.', points: [] }
  }

  if (
    typeof raw.apaYangTerjadi !== 'string' ||
    typeof raw.apaArtinya !== 'string' ||
    typeof raw.apaYangPerluDipahami !== 'string'
  ) {
    return { valid: false, reason: 'Field ringkasan tidak lengkap.', points: [] }
  }

  if (!Array.isArray(raw.points) || raw.points.length === 0 || raw.points.length > 5) {
    return { valid: false, reason: 'Jumlah poin harus 1 sampai 5.', points: [] }
  }

  const points = raw.points
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)

  if (points.length !== raw.points.length) {
    return { valid: false, reason: 'Terdapat poin kosong.', points: [] }
  }

  const combinedText = [
    raw.apaYangTerjadi,
    raw.apaArtinya,
    raw.apaYangPerluDipahami,
    ...points,
  ].join(' ')

  const safetyError = validateSafetyText(report, combinedText)
  if (safetyError) {
    return { valid: false, reason: safetyError, points: [] }
  }

  return { valid: true, points }
}

export type RawAiJson = RawGeminiJson

function parseAiJsonText(rawText: string): RawAiJson {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  return JSON.parse(cleaned) as RawAiJson
}

async function requestOllamaJson(
  baseUrl: string,
  preferredModel: string,
  promptText: string
): Promise<string | null> {
  const result = await callOllamaChatJson({
    userPrompt: promptText,
    systemPrompt: OLLAMA_SYSTEM_PROMPT,
    temperature: 0.2,
    retries: 1,
    settings: {
      baseUrl,
      model: preferredModel,
    },
  })
  return result.ok ? result.content : null
}

async function requestGeminiJson(apiKey: string, promptText: string): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`
  const response = await $fetch<{
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  }>(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    },
    timeout: AI_TIMEOUT_MS,
  })

  return response?.candidates?.[0]?.content?.parts?.[0]?.text || ''
}

export async function simplifyMerapiReport(
  report: OfficialMerapiReport
): Promise<AiExplanationPayload> {
  const fingerprint = computeReportFingerprint(report)
  const cached = explanationCache.get(fingerprint)
  if (cached) {
    return cached
  }

  const config = useRuntimeConfig()
  const aiProvider = String(config.aiProvider || 'ollama').trim().toLowerCase()
  const ollamaBaseUrl = String(config.ollamaBaseUrl || 'http://127.0.0.1:11434')
    .trim()
    .replace(/\/+$/, '')
  const ollamaModel = String(config.ollamaModel || 'qwen2.5:3b').trim()
  const geminiKey = typeof config.geminiApiKey === 'string' ? config.geminiApiKey.trim() : ''

  const useOllama = aiProvider === 'ollama' && Boolean(ollamaBaseUrl)
  const useGemini = aiProvider === 'gemini' && Boolean(geminiKey)

  if (!useOllama && !useGemini) {
    const fallback = buildStaticFallbackExplanation(report)
    lastAiStatus = 'fallback'
    return fallback
  }

  const promptText = `Anda adalah asisten aksesibilitas bahasa Indonesia sederhana untuk laporan resmi Gunung Merapi.
ATURAN KETAT:
1. Jangan pernah mengubah status resmi (${report.activityStatus}) atau menambah/mengubah rekomendasi PVMBG.
2. Jangan membuat prediksi erupsi atau perintah evakuasi baru.
3. Sederhanakan hanya narasi teknis berikut menjadi bahasa Indonesia sehari-hari yang mudah dipahami penyandang disabilitas Tuli dan Netra.
4. Kembalikan HANYA JSON valid dengan format:
{
  "apaYangTerjadi": "1-2 kalimat singkat",
  "apaArtinya": "1-2 kalimat singkat yang konsisten dengan ${report.activityStatus}",
  "apaYangPerluDipahami": "1-2 kalimat singkat tentang zona/jarak bahaya yang disebut pada sumber",
  "points": ["maksimal 5 poin ringkas, 1-2 kalimat per poin"]
}

NARASI TEKNIS SUMBER:
- Visual: ${report.visualSummary} ${report.visualOther}
- Klimatologi: ${report.climatologySummary}
- Kegempaan: ${report.seismicSummary.join(' ')}
- Potensi Bahaya: ${report.hazardPotential}`

  try {
    const rawText = useOllama
      ? await requestOllamaJson(ollamaBaseUrl, ollamaModel, promptText)
      : await requestGeminiJson(geminiKey, promptText)

    if (!rawText) {
      lastAiStatus = 'fallback'
      return buildStaticFallbackExplanation(report)
    }

    const parsed = parseAiJsonText(rawText)
    const validation = validateAiOutput(report, parsed)

    if (!validation.valid) {
      const fallback = buildStaticFallbackExplanation(report)
      lastAiStatus = 'fallback'
      return fallback
    }

    const validatedPayload: AiExplanationPayload = {
      reportId: report.id,
      mode: 'ai',
      label: 'Penjelasan AI — Bukan Informasi Resmi',
      disclaimer:
        'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi dari PVMBG.',
      apaYangTerjadi: String(parsed.apaYangTerjadi).trim(),
      apaArtinya: String(parsed.apaArtinya).trim(),
      apaYangPerluDipahami: String(parsed.apaYangPerluDipahami).trim(),
      rekomendasiResmi: report.officialRecommendations.join(' '),
      points: validation.points,
      glossary: extractRelevantGlossary(report),
      generatedAt: new Date().toISOString(),
    }

    lastAiStatus = 'validated'
    explanationCache.set(fingerprint, validatedPayload)
    return validatedPayload
  } catch {
    lastAiStatus = 'fallback'
    return buildStaticFallbackExplanation(report)
  }
}

export async function answerMerapiQuestionWithAi(
  question: string,
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null,
  dataMode: DataSourceMode,
  fetchedAt?: string
): Promise<VoiceAnswerPayload> {
  const baseAnswer = answerMerapiQuestion(
    question,
    report,
    explanation,
    dataMode,
    fetchedAt
  )

  // Deterministic response handles "read full report" or strict official status queries immediately
  if (baseAnswer.action === 'read_full_report') {
    return baseAnswer
  }

  const config = useRuntimeConfig()
  const aiProvider = String(config.aiProvider || 'ollama').trim().toLowerCase()
  const ollamaBaseUrl = String(config.ollamaBaseUrl || 'http://127.0.0.1:11434')
    .trim()
    .replace(/\/+$/, '')
  const ollamaModel = String(config.ollamaModel || 'qwen2.5:3b').trim()
  const geminiKey = typeof config.geminiApiKey === 'string' ? config.geminiApiKey.trim() : ''

  const useOllama = aiProvider === 'ollama' && Boolean(ollamaBaseUrl)
  const useGemini = aiProvider === 'gemini' && Boolean(geminiKey)
  if (!useOllama && !useGemini) {
    return baseAnswer
  }

  const promptText = `Anda adalah asisten aksesibilitas Gunung Merapi yang ramah untuk pengguna Tuli dan Netra.
ATURAN KETAT:
1. Jawab HANYA berdasarkan data resmi di bawah ini. Jangan pernah mengarang fakta atau prediksi erupsi.
2. Status resmi adalah ${report.activityStatus}. Jangan mengubah status atau rekomendasi PVMBG.
3. Jawab dengan bahasa Indonesia sehari-hari yang hangat, singkat (maksimal 2-3 kalimat).
4. Kembalikan HANYA JSON valid:
{"title": "judul singkat 3-5 kata", "answerText": "jawaban visual ringkas 2-3 kalimat", "spokenText": "jawaban lisan ramah tanpa singkatan kaku"}

PERTANYAAN PENGGUNA: ${question}

DATA RESMI (${report.sourceAttribution}, ${report.publishedAtWib}):
- Status: ${report.activityStatus}
- Visual: ${report.visualSummary} ${report.visualOther}
- Bahaya: ${report.hazardPotential}
- Rekomendasi PVMBG: ${report.officialRecommendations.join(' ')}`

  try {
    const rawText = useOllama
      ? await requestOllamaJson(ollamaBaseUrl, ollamaModel, promptText)
      : await requestGeminiJson(geminiKey, promptText)

    if (!rawText) {
      return baseAnswer
    }

    const parsed = JSON.parse(
      rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
    ) as { title?: unknown; answerText?: unknown; spokenText?: unknown }

    if (
      typeof parsed?.answerText !== 'string' ||
      parsed.answerText.trim().length < 10
    ) {
      return baseAnswer
    }

    const candidateText = parsed.answerText.trim()
    const candidateSpoken =
      typeof parsed.spokenText === 'string' && parsed.spokenText.trim().length >= 10
        ? parsed.spokenText.trim()
        : candidateText

    if (validateSafetyText(report, `${candidateText} ${candidateSpoken}`)) {
      return baseAnswer
    }

    const offlinePrefix =
      dataMode === 'cache'
        ? 'Sebagai catatan, Anda sedang offline, jadi jawaban ini memakai data tersimpan terakhir. '
        : dataMode === 'simulation'
          ? 'Sebagai catatan, ini menggunakan contoh data simulasi. '
          : ''

    return {
      question,
      title:
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim()
          : baseAnswer.title,
      answerText: candidateText,
      spokenText: `${offlinePrefix}${candidateSpoken}`,
      action: 'answer',
      officialStatus: report.activityStatus,
      sourceLabel: report.sourceAttribution,
      publishedAtWib: report.publishedAtWib,
      dataFreshnessNote: buildDataFreshnessNote(dataMode, report.publishedAtWib, fetchedAt),
      groundedMode: 'ai_validated',
    }
  } catch {
    return baseAnswer
  }
}
