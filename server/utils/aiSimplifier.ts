import { createHash } from 'node:crypto'
import OpenAI from 'openai'
import type { ChatCompletionCreateParamsNonStreaming } from 'openai/resources/chat/completions'
import type { OfficialMerapiReport, SimplifiedExplanation } from '../../shared/types/merapi'
import { validateAiExplanation } from './aiGuardrail.ts'
import {
  createExternalTimer,
  extractErrorDetails,
  logExternalEvent,
  sanitizeUrlForLog,
  truncateForLog
} from './externalLogger.ts'
import {
  buildOfficialGuidanceFallback,
  buildStaticFallbackExplanation
} from './fallbackTemplates.ts'

export const AI_TIMEOUT_MS = 10_000
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const ALLOWED_REASONING_EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high'])

type AllowedReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high'

const SYSTEM_PROMPT = [
  'Anda adalah asisten penyederhana bahasa resmi vulkanologi menjadi bahasa Indonesia sehari-hari yang jelas untuk warga sekitar Gunung Merapi, termasuk penyandang Tuli dan netra.',
  'ATURAN KETAT:',
  '1. Jawab langsung dengan JSON valid tanpa pengantar apa pun, memakai format persis:',
  '{"guidance":[{"icon":"volcano|activity|wind|shield|info","label":"Judul singkat","text":"1-2 kalimat sederhana."}],"observations":[{"icon":"volcano|activity|wind|shield|info","label":"Judul singkat","text":"1-2 kalimat sederhana."}]}',
  '2. Bagian "guidance" (2-4 poin) HANYA menyederhanakan Potensi Bahaya & Rekomendasi Resmi PVMBG menjadi bahasa tindakan yang jelas. WAJIB mempertahankan seluruh angka jarak/radius (km/meter), seluruh nama sungai/kali, dan seluruh arah sektor persis seperti data resmi. DILARANG mengulang level/status aktivitas atau detail pengamatan.',
  '3. Bagian "observations" (2-4 poin) HANYA menyederhanakan pengamatan visual, cuaca, dan kegempaan beserta arti istilah vulkanologi. DILARANG mengulang level/status aktivitas, zona bahaya, nama sungai/radius dari rekomendasi, atau memberi saran/imbauan warga.',
  '4. DILARANG mengubah, menebak, atau menyebutkan level/status aktivitas yang berbeda dari fakta resmi, dan DILARANG membuat anjuran yang bertentangan dengan rekomendasi resmi PVMBG.',
  '5. Setiap poin maksimal 2 kalimat ringkas.'
].join('\n')

const MAX_EXPLANATION_CACHE_ENTRIES = 50
const validatedExplanationCache = new Map<string, SimplifiedExplanation>()

export function resetAiExplanationCacheForTesting(): void {
  validatedExplanationCache.clear()
}

export interface AiSimplifierConfig {
  baseUrl: string
  apiKey: string
  model: string
  reasoningEffort?: string
}

export interface AiChatClient {
  chat: {
    completions: {
      create: (
        body: ChatCompletionCreateParamsNonStreaming,
        options?: { signal?: AbortSignal }
      ) => Promise<{
        choices?: Array<{ message?: { content?: string | null } | null }>
      }>
    }
  }
}

export interface SimplifyOptions {
  onCacheHit?: () => void
  createClient?: (opts: {
    baseURL: string
    apiKey: string
    timeout: number
    maxRetries: number
  }) => AiChatClient
}

function buildExplanationCacheKey(official: OfficialMerapiReport): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        official.reportId,
        official.activityLevel,
        official.hazardPotential,
        official.recommendations,
        official.technicalNarration.fullOfficialText
      ])
    )
    .digest('hex')
}

function isValidAiBaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol === 'https:') {
      return true
    }
    return parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

export function normalizeReasoningEffort(raw?: string): AllowedReasoningEffort | undefined {
  const cleaned = raw?.trim().toLowerCase()
  if (!cleaned || !ALLOWED_REASONING_EFFORTS.has(cleaned)) {
    return undefined
  }
  return cleaned as AllowedReasoningEffort
}

export function isAiTimeoutError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== 'object' || depth > 4) {
    return false
  }
  if (err instanceof OpenAI.APIConnectionTimeoutError) {
    return true
  }
  const maybeErr = err as { name?: unknown; message?: unknown; cause?: unknown }
  const name = typeof maybeErr.name === 'string' ? maybeErr.name : ''
  const message = typeof maybeErr.message === 'string' ? maybeErr.message : ''
  if (
    name === 'APIConnectionTimeoutError' ||
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    /timed?\s*out/i.test(message)
  ) {
    return true
  }
  if (maybeErr.cause && maybeErr.cause !== err) {
    return isAiTimeoutError(maybeErr.cause, depth + 1)
  }
  return false
}

export async function simplifyMerapiReport(
  official: OfficialMerapiReport,
  config: AiSimplifierConfig,
  options: SimplifyOptions = {}
): Promise<SimplifiedExplanation> {
  const cacheKey = buildExplanationCacheKey(official)
  const cached = validatedExplanationCache.get(cacheKey)
  if (cached) {
    options.onCacheHit?.()
    logExternalEvent({
      level: 'debug',
      service: 'ai',
      event: 'cache_hit',
      meta: { reportId: official.reportId }
    })
    return cached
  }

  const baseUrl = config.baseUrl?.trim() ?? ''
  const apiKey = config.apiKey?.trim() ?? ''
  const model = config.model?.trim() ?? ''

  if (!baseUrl || !apiKey || !model) {
    logExternalEvent({
      level: 'warn',
      service: 'ai',
      event: 'config_invalid',
      meta: {
        reportId: official.reportId,
        reason: 'missing_config',
        missingFields: [
          !baseUrl ? 'AI_BASE_URL' : null,
          !apiKey ? 'AI_API_KEY' : null,
          !model ? 'AI_MODEL' : null
        ].filter(Boolean)
      }
    })
    return buildStaticFallbackExplanation(official, 'Konfigurasi endpoint AI server belum lengkap.')
  }

  if (!isValidAiBaseUrl(baseUrl)) {
    logExternalEvent({
      level: 'warn',
      service: 'ai',
      event: 'config_invalid',
      meta: {
        reportId: official.reportId,
        reason: 'unsafe_base_url',
        target: sanitizeUrlForLog(baseUrl)
      }
    })
    return buildStaticFallbackExplanation(official, 'AI_BASE_URL tidak valid atau tidak aman.')
  }

  const client = options.createClient
    ? options.createClient({
        baseURL: baseUrl,
        apiKey,
        timeout: AI_TIMEOUT_MS,
        maxRetries: 0
      })
    : new OpenAI({
        baseURL: baseUrl,
        apiKey,
        timeout: AI_TIMEOUT_MS,
        maxRetries: 0
      })

  const technicalPrompt = [
    `Status Resmi Terkunci (referensi saja, jangan diulang atau diubah): ${official.activityStatusLabel}`,
    '',
    'DATA BAGIAN 2 — Ringkas menjadi "guidance" (pertahankan semua jarak/radius, nama sungai, dan arah sektor):',
    `- Potensi Bahaya Resmi: ${official.hazardPotential}`,
    `- Rekomendasi Resmi PVMBG:\n${official.recommendations}`,
    '',
    'DATA BAGIAN 3 — Ringkas menjadi "observations" (khusus pengamatan & arti istilah, tanpa mengulang status atau rekomendasi):',
    `- Pengamatan visual: ${official.technicalNarration.visual}`,
    `- Keterangan visual lainnya: ${official.technicalNarration.visualOther}`,
    `- Kondisi cuaca/klimatologi: ${official.technicalNarration.climatology}`,
    `- Catatan kegempaan:\n${official.technicalNarration.seismicity.map((item) => `  * ${item}`).join('\n')}`
  ].join('\n')

  const reasoningEffort = normalizeReasoningEffort(config.reasoningEffort)
  const requestBody: ChatCompletionCreateParamsNonStreaming = {
    model,
    temperature: 0.2,
    max_tokens: 1500,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: technicalPrompt }
    ],
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {})
  }

  const target = sanitizeUrlForLog(baseUrl)
  const timer = createExternalTimer()

  try {
    const completion = await client.chat.completions.create(requestBody, {
      signal: AbortSignal.timeout(AI_TIMEOUT_MS)
    })

    const rawContent = completion.choices?.[0]?.message?.content ?? ''
    const check = validateAiExplanation(rawContent, official)

    if (!check.ok) {
      logExternalEvent({
        level: 'warn',
        service: 'ai',
        event: 'guardrail_rejected',
        durationMs: timer.elapsedMs(),
        meta: {
          target,
          model,
          ...(reasoningEffort ? { reasoningEffort } : {}),
          reportId: official.reportId,
          reason: check.reason,
          rawLength: rawContent.length,
          rawPreview: truncateForLog(rawContent, 200)
        }
      })
      return buildStaticFallbackExplanation(official, check.reason)
    }

    const guidance = check.guidancePoints
      ? {
          source: 'ai' as const,
          notice: null,
          points: check.guidancePoints
        }
      : buildOfficialGuidanceFallback()

    if (!check.guidancePoints) {
      logExternalEvent({
        level: 'warn',
        service: 'ai',
        event: 'guardrail_guidance_rejected',
        durationMs: timer.elapsedMs(),
        meta: {
          target,
          model,
          ...(reasoningEffort ? { reasoningEffort } : {}),
          reportId: official.reportId,
          reason: check.guidanceRejectedReason ?? 'Panduan AI gagal validasi fakta.',
          rawLength: rawContent.length,
          rawPreview: truncateForLog(rawContent, 200)
        }
      })
    }

    const validExplanation: SimplifiedExplanation = {
      reportId: official.reportId,
      source: 'ai',
      fallbackReason: check.guidanceRejectedReason,
      notice: null,
      guidance,
      points: check.observationPoints,
      generatedAtIso: new Date().toISOString()
    }

    if (check.guidancePoints) {
      if (validatedExplanationCache.size >= MAX_EXPLANATION_CACHE_ENTRIES) {
        const oldestKey = validatedExplanationCache.keys().next().value
        if (oldestKey) {
          validatedExplanationCache.delete(oldestKey)
        }
      }
      validatedExplanationCache.set(cacheKey, validExplanation)
    }

    logExternalEvent({
      level: 'info',
      service: 'ai',
      event: 'simplify_success',
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        model,
        ...(reasoningEffort ? { reasoningEffort } : {}),
        reportId: official.reportId,
        guidanceSource: guidance.source,
        guidancePointsCount: guidance.points.length,
        pointsCount: check.observationPoints.length
      }
    })
    return validExplanation
  } catch (err) {
    const timedOut = isAiTimeoutError(err)
    const errObj = err as { status?: unknown } | null
    const errStatus =
      typeof errObj?.status === 'number' && Number.isFinite(errObj.status)
        ? errObj.status
        : undefined
    logExternalEvent({
      level: timedOut ? 'warn' : 'error',
      service: 'ai',
      event: timedOut ? 'timeout' : 'request_failed',
      durationMs: timer.elapsedMs(),
      ...(errStatus !== undefined ? { status: errStatus } : {}),
      meta: {
        target,
        model,
        ...(reasoningEffort ? { reasoningEffort } : {}),
        reportId: official.reportId,
        ...extractErrorDetails(err)
      }
    })
    return buildStaticFallbackExplanation(
      official,
      timedOut
        ? 'Layanan AI melebihi batas waktu 10 detik.'
        : 'Layanan AI sementara tidak dapat dihubungi.'
    )
  }
}
