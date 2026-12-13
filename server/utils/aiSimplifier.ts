import { createHash } from 'node:crypto'
import OpenAI from 'openai'
import type { ChatCompletionCreateParamsNonStreaming } from 'openai/resources/chat/completions'
import type { OfficialMerapiReport, SimplifiedExplanation } from '#shared/types/merapi'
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
const LOW_REASONING_MODEL_PATTERN =
  /(?:^|[\/_.:@-])(?:o1|o3|o4|deepseek-r1|deepseek-reasoner|r1|qwq)(?:$|[\/_.:@-])/i
const HYBRID_REASONING_MODEL_PATTERN =
  /deepseek|gemini-2\.5|gemini-3|gpt-5|qwen-?3|thinking|reasoner|claude-3[.-]7|claude-4|sonnet-4|opus-4|haiku-4/i
const REASONING_PARAM_NAME_PATTERN = /^reasoning(?:[._]?effort)?$/i
const MAX_COMPLETION_TOKENS_PARAM_PATTERN = /^max_completion_tokens$/i
const MAX_COMPLETION_TOKENS = 1500
const LEGACY_MAX_TOKENS_KEY = 'max_tokens'

export type DynamicReasoningEffort = 'none' | 'low'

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
const MAX_MODEL_CAPABILITY_ENTRIES = 50
const MIN_RETRY_BUDGET_MS = 500
const validatedExplanationCache = new Map<string, SimplifiedExplanation>()
const inFlightSimplifications = new Map<string, Promise<SimplifiedExplanation>>()
const modelReasoningEffortCache = new Map<string, DynamicReasoningEffort | null>()
const modelLegacyMaxTokensCache = new Set<string>()

export function resetAiExplanationCacheForTesting(): void {
  validatedExplanationCache.clear()
  inFlightSimplifications.clear()
  modelReasoningEffortCache.clear()
  modelLegacyMaxTokensCache.clear()
}

export interface AiSimplifierConfig {
  baseUrl: string
  apiKey: string
  model: string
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
  timeoutMs?: number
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

/** Infer the fastest reasoning_effort compatible with a model so completions stay under 10s. */
export function inferInitialReasoningEffort(model: string): DynamicReasoningEffort | undefined {
  const cleaned = model.trim()
  if (!cleaned) {
    return undefined
  }
  if (LOW_REASONING_MODEL_PATTERN.test(cleaned)) {
    return 'low'
  }
  if (HYBRID_REASONING_MODEL_PATTERN.test(cleaned)) {
    return 'none'
  }
  return undefined
}

interface ApiParamRejectionContext {
  explicitParam: string | undefined
  normalizedCodes: string[]
  parts: string
}

function extractApiParamRejectionContext(
  err: unknown,
  paramPattern: RegExp
): ApiParamRejectionContext | null {
  if (!err || typeof err !== 'object') {
    return null
  }

  const errObj = err as {
    status?: unknown
    message?: unknown
    param?: unknown
    code?: unknown
    error?: {
      message?: unknown
      param?: unknown
      code?: unknown
      metadata?: { raw?: unknown } | null
    } | null
  }
  const nestedError = errObj.error && typeof errObj.error === 'object' ? errObj.error : null
  const status = typeof errObj.status === 'number' ? errObj.status : undefined

  if (status !== 400 && status !== 422) {
    return null
  }

  const explicitParam = [errObj.param, nestedError?.param].find(
    (item): item is string => typeof item === 'string' && item.trim().length > 0
  )
  if (explicitParam && !paramPattern.test(explicitParam.trim())) {
    return null
  }

  const rawMetadata =
    nestedError?.metadata && typeof nestedError.metadata === 'object'
      ? nestedError.metadata.raw
      : undefined

  const parts = [
    errObj.message,
    errObj.param,
    errObj.code,
    nestedError?.message,
    nestedError?.param,
    nestedError?.code,
    rawMetadata
  ]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .join(' ')
    .toLowerCase()

  const normalizedCodes = [errObj.code, nestedError?.code]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().toLowerCase())

  return {
    explicitParam,
    normalizedCodes,
    parts
  }
}

/** Detect HTTP 400/422 errors caused by unsupported reasoning_effort parameter or value. */
export function classifyReasoningEffortRejection(
  err: unknown
): 'param_unsupported' | 'value_unsupported' | null {
  const ctx = extractApiParamRejectionContext(err, REASONING_PARAM_NAME_PATTERN)
  if (!ctx) {
    return null
  }

  const { explicitParam, normalizedCodes, parts } = ctx
  const mentionsReasoningParam =
    (explicitParam && REASONING_PARAM_NAME_PATTERN.test(explicitParam.trim())) ||
    /\breasoning(?:[._\s-]?effort|\s+param(?:eter)?)\b|\breasoningeffort\b/i.test(parts)
  if (!mentionsReasoningParam) {
    return null
  }

  if (
    normalizedCodes.includes('unsupported_value') ||
    normalizedCodes.includes('invalid_enum_value') ||
    /\b(?:unsupported_value|invalid_enum_value)\b/.test(parts)
  ) {
    return 'value_unsupported'
  }
  if (
    normalizedCodes.includes('unsupported_parameter') ||
    normalizedCodes.includes('unknown_parameter') ||
    /\b(?:unsupported_parameter|unknown_parameter)\b/.test(parts)
  ) {
    return 'param_unsupported'
  }

  if (/\b(?:unknown|unrecognized|extra|not permitted|unexpected)\b/.test(parts)) {
    return 'param_unsupported'
  }

  if (
    /\b(?:value|enum|allowed|supported values|must be one of|expected)\b/.test(parts) ||
    /['"]?(?:none|low|medium|high|minimal)['"]?\s+(?:is\s+)?(?:not supported|unsupported|invalid)|(?:not supported|unsupported|invalid)\s+(?:value\s+)?['"]?(?:none|low|medium|high|minimal)['"]?/.test(
      parts
    )
  ) {
    return 'value_unsupported'
  }

  if (/\b(?:not supported|unsupported)\b/.test(parts)) {
    return 'param_unsupported'
  }

  return 'value_unsupported'
}

function isMaxCompletionTokensRejection(err: unknown): boolean {
  const ctx = extractApiParamRejectionContext(err, MAX_COMPLETION_TOKENS_PARAM_PATTERN)
  if (!ctx) {
    return false
  }

  const { parts } = ctx
  if (!/\bmax_completion_tokens\b/.test(parts)) {
    return false
  }

  return /\b(?:unsupported_parameter|unknown_parameter|unknown|unrecognized|extra|not permitted|unexpected|not supported|unsupported|invalid)\b/.test(
    parts
  )
}

function rememberLegacyMaxTokensModel(capabilityKey: string): void {
  if (modelLegacyMaxTokensCache.has(capabilityKey)) {
    modelLegacyMaxTokensCache.delete(capabilityKey)
  } else if (modelLegacyMaxTokensCache.size >= MAX_MODEL_CAPABILITY_ENTRIES) {
    const oldestKey = modelLegacyMaxTokensCache.values().next().value
    if (oldestKey) {
      modelLegacyMaxTokensCache.delete(oldestKey)
    }
  }
  modelLegacyMaxTokensCache.add(capabilityKey)
}

function buildCompletionRequestBody(options: {
  model: string
  technicalPrompt: string
  reasoningEffort: DynamicReasoningEffort | undefined
  useLegacyMaxTokens: boolean
}): ChatCompletionCreateParamsNonStreaming {
  const tokenLimitFields = options.useLegacyMaxTokens
    ? { [LEGACY_MAX_TOKENS_KEY]: MAX_COMPLETION_TOKENS }
    : { max_completion_tokens: MAX_COMPLETION_TOKENS }

  return {
    model: options.model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: options.technicalPrompt }
    ],
    ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
    ...tokenLimitFields
  } as ChatCompletionCreateParamsNonStreaming
}

async function requestAiCompletion(options: {
  client: AiChatClient
  model: string
  technicalPrompt: string
  capabilityKey: string
  target: string
  reportId: string
  effectiveTimeoutMs: number
  startedAtMs: number
  requestState: {
    currentEffort: DynamicReasoningEffort | undefined
    lastAttemptSignal: AbortSignal | null
  }
}): Promise<Awaited<ReturnType<AiChatClient['chat']['completions']['create']>>> {
  let useLegacyMaxTokens = modelLegacyMaxTokensCache.has(options.capabilityKey)

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const remainingBudgetMs = options.effectiveTimeoutMs - (Date.now() - options.startedAtMs)
    if (attempt > 0 && remainingBudgetMs <= MIN_RETRY_BUDGET_MS) {
      break
    }

    const requestBody = buildCompletionRequestBody({
      model: options.model,
      technicalPrompt: options.technicalPrompt,
      reasoningEffort: options.requestState.currentEffort,
      useLegacyMaxTokens
    })

    try {
      const attemptSignal = AbortSignal.timeout(Math.max(1, remainingBudgetMs))
      options.requestState.lastAttemptSignal = attemptSignal
      const completion = await options.client.chat.completions.create(requestBody, {
        signal: attemptSignal
      })
      setModelCapabilityCache(options.capabilityKey, options.requestState.currentEffort ?? null)
      return completion
    } catch (err) {
      if (!useLegacyMaxTokens && isMaxCompletionTokensRejection(err)) {
        useLegacyMaxTokens = true
        rememberLegacyMaxTokensModel(options.capabilityKey)
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'max_completion_tokens_fallback',
          meta: {
            target: options.target,
            model: options.model,
            reportId: options.reportId
          }
        })
        continue
      }

      const rejection = classifyReasoningEffortRejection(err)
      if (rejection === 'value_unsupported' && options.requestState.currentEffort === 'none') {
        options.requestState.currentEffort = 'low'
        setModelCapabilityCache(options.capabilityKey, 'low')
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'reasoning_effort_fallback',
          meta: {
            target: options.target,
            model: options.model,
            reportId: options.reportId,
            nextEffort: 'low'
          }
        })
        continue
      }

      if (rejection && options.requestState.currentEffort !== undefined) {
        options.requestState.currentEffort = undefined
        setModelCapabilityCache(options.capabilityKey, null)
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'reasoning_effort_fallback',
          meta: {
            target: options.target,
            model: options.model,
            reportId: options.reportId,
            nextEffort: 'omitted'
          }
        })
        continue
      }

      throw err
    }
  }

  throw new OpenAI.APIConnectionTimeoutError()
}

function setModelCapabilityCache(
  capabilityKey: string,
  effort: DynamicReasoningEffort | null
): void {
  if (modelReasoningEffortCache.has(capabilityKey)) {
    modelReasoningEffortCache.delete(capabilityKey)
  } else if (modelReasoningEffortCache.size >= MAX_MODEL_CAPABILITY_ENTRIES) {
    const oldestKey = modelReasoningEffortCache.keys().next().value
    if (oldestKey) {
      modelReasoningEffortCache.delete(oldestKey)
    }
  }
  modelReasoningEffortCache.set(capabilityKey, effort)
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

  const inFlightKey = `${cacheKey}|${baseUrl}|${model}`
  const existingInFlight = inFlightSimplifications.get(inFlightKey)
  if (existingInFlight) {
    logExternalEvent({
      level: 'debug',
      service: 'ai',
      event: 'inflight_dedup',
      meta: { reportId: official.reportId }
    })
    return existingInFlight.then((result) => {
      if (result.source === 'ai' && result.guidance.source === 'ai') {
        options.onCacheHit?.()
      }
      return result
    })
  }

  const effectiveTimeoutMs = Math.max(1, Math.min(AI_TIMEOUT_MS, options.timeoutMs ?? AI_TIMEOUT_MS))
  const client = options.createClient
    ? options.createClient({
        baseURL: baseUrl,
        apiKey,
        timeout: effectiveTimeoutMs,
        maxRetries: 0
      })
    : new OpenAI({
        baseURL: baseUrl,
        apiKey,
        timeout: effectiveTimeoutMs,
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

  const capabilityKey = `${baseUrl}|${model}`
  const target = sanitizeUrlForLog(baseUrl)
  const timer = createExternalTimer()
  const startedAtMs = Date.now()

  const runSimplify = async (): Promise<SimplifiedExplanation> => {
    const requestState: {
      currentEffort: DynamicReasoningEffort | undefined
      lastAttemptSignal: AbortSignal | null
    } = {
      currentEffort: modelReasoningEffortCache.has(capabilityKey)
        ? (modelReasoningEffortCache.get(capabilityKey) ?? undefined)
        : inferInitialReasoningEffort(model),
      lastAttemptSignal: null
    }

    try {
      const completion = await requestAiCompletion({
        client,
        model,
        technicalPrompt,
        capabilityKey,
        target,
        reportId: official.reportId,
        effectiveTimeoutMs,
        startedAtMs,
        requestState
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
            ...(requestState.currentEffort ? { reasoningEffort: requestState.currentEffort } : {}),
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
            ...(requestState.currentEffort ? { reasoningEffort: requestState.currentEffort } : {}),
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
        if (validatedExplanationCache.has(cacheKey)) {
          validatedExplanationCache.delete(cacheKey)
        } else if (validatedExplanationCache.size >= MAX_EXPLANATION_CACHE_ENTRIES) {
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
          ...(requestState.currentEffort ? { reasoningEffort: requestState.currentEffort } : {}),
          reportId: official.reportId,
          guidanceSource: guidance.source,
          guidancePointsCount: guidance.points.length,
          pointsCount: check.observationPoints.length
        }
      })
      return validExplanation
    } catch (err) {
      const timedOut = isAiTimeoutError(err) || Boolean(requestState.lastAttemptSignal?.aborted)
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
          ...(requestState.currentEffort ? { reasoningEffort: requestState.currentEffort } : {}),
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

  const inFlightPromise = runSimplify().finally(() => {
    inFlightSimplifications.delete(inFlightKey)
  })
  inFlightSimplifications.set(inFlightKey, inFlightPromise)

  return inFlightPromise
}
