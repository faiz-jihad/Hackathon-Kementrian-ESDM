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
const REASONING_EXPANDED_MAX_COMPLETION_TOKENS = 4000
const LEGACY_MAX_TOKENS_KEY = 'max_tokens'
const MODEL_CATALOG_SUCCESS_TTL_MS = 10 * 60 * 1000
const MODEL_CATALOG_FAILURE_TTL_MS = 60 * 1000
const MODEL_CATALOG_TIMEOUT_MAX_MS = 1500
const MODEL_CATALOG_TIMEOUT_MIN_MS = 200
const MAX_MODEL_CATALOG_ENTRIES = 10

export const KNOWN_REASONING_EFFORT_ORDER = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max'
] as const

export type DynamicReasoningEffort = string

const REASONING_EFFORT_RANK_TABLE: Record<string, number> = {
  none: 0,
  off: 0,
  disabled: 0,
  zero: 0,
  '0': 0,
  no: 0,
  minimal: 1,
  min: 1,
  minimum: 1,
  lowest: 1,
  tiny: 1,
  very_low: 1,
  xlow: 1,
  low: 2,
  light: 2,
  fast: 2,
  small: 2,
  brief: 2,
  medium: 3,
  med: 3,
  moderate: 3,
  normal: 3,
  balanced: 3,
  standard: 3,
  default: 3,
  high: 4,
  deep: 4,
  heavy: 4,
  large: 4,
  xhigh: 5,
  very_high: 5,
  extra_high: 5,
  higher: 5,
  max: 6,
  maximum: 6,
  highest: 6,
  ultra: 6
}

const MANDATORY_REASONING_PATTERN =
  /\breasoning\b.{0,40}\b(?:mandatory|required|cannot be disabled|can't be disabled|must be enabled)\b/i

const ALLOWED_EFFORT_STOPWORDS = new Set([
  'or',
  'and',
  'is',
  'are',
  'for',
  'of',
  'the',
  'a',
  'an',
  'value',
  'values',
  'effort',
  'efforts',
  'reasoning',
  'reasoning_effort',
  'reasoningeffort',
  'null',
  'string',
  'enum',
  'received',
  'got',
  'invalid',
  'unsupported',
  'one',
  'be',
  'must',
  'allowed',
  'supported',
  'valid',
  'expected',
  'parameter',
  'param',
  'field',
  'model',
  'this'
])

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
interface ModelCatalogCacheEntry {
  models: Map<string, ModelReasoningMetadata | null> | null
  expiresAtMs: number
}

const validatedExplanationCache = new Map<string, SimplifiedExplanation>()
const inFlightSimplifications = new Map<string, Promise<SimplifiedExplanation>>()
const modelReasoningEffortCache = new Map<string, DynamicReasoningEffort | null>()
const modelLegacyMaxTokensCache = new Set<string>()
const modelExpandedMaxTokensCache = new Set<string>()
const modelCatalogCache = new Map<string, ModelCatalogCacheEntry>()
const inFlightModelCatalogFetches = new Map<
  string,
  Promise<Map<string, ModelReasoningMetadata | null> | null>
>()

export function resetAiExplanationCacheForTesting(): void {
  validatedExplanationCache.clear()
  inFlightSimplifications.clear()
  modelReasoningEffortCache.clear()
  modelLegacyMaxTokensCache.clear()
  modelExpandedMaxTokensCache.clear()
  modelCatalogCache.clear()
  inFlightModelCatalogFetches.clear()
}

export interface AiSimplifierConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface ModelReasoningMetadata {
  supportsReasoningEffort: boolean
  mandatory: boolean
  supportedEfforts: string[]
}

export interface AiChatCompletion {
  choices?: Array<{
    finish_reason?: string | null
    message?: {
      content?: string | null
      reasoning?: string | null
      reasoning_details?: unknown
    } | null
  }>
  usage?: {
    completion_tokens?: number
    completion_tokens_details?: {
      reasoning_tokens?: number
    } | null
  } | null
}

export interface AiChatClient {
  chat: {
    completions: {
      create: (
        body: ChatCompletionCreateParamsNonStreaming,
        options?: { signal?: AbortSignal }
      ) => Promise<AiChatCompletion>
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
  fetchModelMetadata?: (params: {
    baseUrl: string
    apiKey: string
    model: string
    signal: AbortSignal
  }) => Promise<ModelReasoningMetadata | null>
}

function normalizeEffortToken(effort: string): string {
  return effort.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function getReasoningEffortRank(effort: string): number | undefined {
  return REASONING_EFFORT_RANK_TABLE[normalizeEffortToken(effort)]
}

/**
 * Rank reasoning effort names from lowest reasoning cost to highest.
 * Handles ascending, descending, partial, and custom model-specific effort names.
 */
export function rankReasoningEfforts(
  efforts: readonly string[],
  options?: { mandatory?: boolean }
): string[] {
  const deduped: string[] = []
  const seen = new Set<string>()
  const mandatory = options?.mandatory === true

  for (const raw of efforts) {
    if (typeof raw !== 'string') {
      continue
    }
    const trimmed = raw.trim()
    if (!trimmed) {
      continue
    }
    const normalized = trimmed.toLowerCase()
    if (seen.has(normalized)) {
      continue
    }
    const knownRank = getReasoningEffortRank(trimmed)
    if (mandatory && knownRank === 0) {
      continue
    }
    seen.add(normalized)
    deduped.push(trimmed)
  }

  if (deduped.length <= 1) {
    return deduped
  }

  let firstKnownRank: number | undefined
  let lastKnownRank: number | undefined
  for (const item of deduped) {
    const rank = getReasoningEffortRank(item)
    if (rank !== undefined) {
      if (firstKnownRank === undefined) {
        firstKnownRank = rank
      }
      lastKnownRank = rank
    }
  }

  const oriented =
    firstKnownRank !== undefined && lastKnownRank !== undefined && firstKnownRank > lastKnownRank
      ? [...deduped].reverse()
      : [...deduped]

  const knownRanks = oriented.map((item) => getReasoningEffortRank(item))
  const hasAnyKnown = knownRanks.some((r) => r !== undefined)

  const effectiveRanks = oriented.map((_item, idx) => {
    const known = knownRanks[idx]
    if (known !== undefined) {
      return known
    }
    if (!hasAnyKnown) {
      return idx
    }
    let prevKnown: number | undefined
    for (let p = idx - 1; p >= 0; p -= 1) {
      if (knownRanks[p] !== undefined) {
        prevKnown = knownRanks[p]
        break
      }
    }
    let nextKnown: number | undefined
    for (let n = idx + 1; n < knownRanks.length; n += 1) {
      if (knownRanks[n] !== undefined) {
        nextKnown = knownRanks[n]
        break
      }
    }
    if (prevKnown !== undefined && nextKnown !== undefined) {
      return (prevKnown + nextKnown) / 2
    }
    if (nextKnown !== undefined) {
      return nextKnown - 0.5
    }
    if (prevKnown !== undefined) {
      return prevKnown + 0.5
    }
    return idx
  })

  return oriented
    .map((value, idx) => ({ value, rank: effectiveRanks[idx] ?? idx }))
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.value)
}

/** Select up to `maxCandidates` (default 2) lowest-effort reasoning candidates. */
export function selectLowestReasoningEfforts(
  efforts: readonly string[],
  options?: { mandatory?: boolean; maxCandidates?: number }
): string[] {
  const maxCandidates = Math.max(0, options?.maxCandidates ?? 2)
  return rankReasoningEfforts(efforts, { mandatory: options?.mandatory }).slice(0, maxCandidates)
}

export function parseModelCatalogReasoningMetadata(
  payload: unknown
): Map<string, ModelReasoningMetadata | null> {
  const result = new Map<string, ModelReasoningMetadata | null>()
  const entries = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)
      ? (payload as { data: unknown[] }).data
      : []

  for (const rawEntry of entries) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      continue
    }
    const entry = rawEntry as Record<string, unknown>
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    if (!id) {
      continue
    }

    const hasSupportedParams = Array.isArray(entry.supported_parameters)
    const rawReasoning = entry.reasoning
    const hasReasoningObj =
      rawReasoning !== null && typeof rawReasoning === 'object' && !Array.isArray(rawReasoning)
    const hasExplicitNullReasoningWithParams =
      Object.hasOwn(entry, 'reasoning') && rawReasoning === null && hasSupportedParams

    if (!hasSupportedParams && !hasReasoningObj && !hasExplicitNullReasoningWithParams) {
      result.set(id, null)
      continue
    }

    const supportedParams = hasSupportedParams
      ? (entry.supported_parameters as unknown[])
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().toLowerCase())
      : []

    const reasoningObj = hasReasoningObj ? (rawReasoning as Record<string, unknown>) : null
    const supportedEfforts =
      reasoningObj && Array.isArray(reasoningObj.supported_efforts)
        ? reasoningObj.supported_efforts
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        : []

    const mandatory = reasoningObj?.mandatory === true
    const hasReasoningEffortParam = supportedParams.includes('reasoning_effort')
    const supportsReasoningEffort = supportedEfforts.length > 0 || hasReasoningEffortParam

    result.set(id, {
      supportsReasoningEffort,
      mandatory,
      supportedEfforts
    })
  }

  return result
}

function setModelCatalogCacheEntry(
  normalizedBaseUrl: string,
  models: Map<string, ModelReasoningMetadata | null> | null,
  ttlMs: number
): void {
  if (modelCatalogCache.has(normalizedBaseUrl)) {
    modelCatalogCache.delete(normalizedBaseUrl)
  } else if (modelCatalogCache.size >= MAX_MODEL_CATALOG_ENTRIES) {
    const oldestKey = modelCatalogCache.keys().next().value
    if (oldestKey) {
      modelCatalogCache.delete(oldestKey)
    }
  }
  modelCatalogCache.set(normalizedBaseUrl, {
    models,
    expiresAtMs: Date.now() + ttlMs
  })
}

async function fetchModelsCatalog(params: {
  baseUrl: string
  apiKey: string
  model: string
  target: string
  reportId: string
  timeoutMs: number
}): Promise<Map<string, ModelReasoningMetadata | null> | null> {
  const normalizedBaseUrl = params.baseUrl.replace(/\/+$/, '')
  const cached = modelCatalogCache.get(normalizedBaseUrl)
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.models
  }

  const existingInFlight = inFlightModelCatalogFetches.get(normalizedBaseUrl)
  if (existingInFlight) {
    return existingInFlight
  }

  const promise = (async (): Promise<Map<string, ModelReasoningMetadata | null> | null> => {
    try {
      const response = await fetch(`${normalizedBaseUrl}/models`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${params.apiKey}`
        },
        signal: AbortSignal.timeout(params.timeoutMs)
      })
      if (!response.ok) {
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'model_metadata_unavailable',
          status: response.status,
          meta: {
            target: params.target,
            model: params.model,
            reportId: params.reportId
          }
        })
        setModelCatalogCacheEntry(normalizedBaseUrl, null, MODEL_CATALOG_FAILURE_TTL_MS)
        return null
      }
      const payload = await response.json()
      const parsed = parseModelCatalogReasoningMetadata(payload)
      const ttlMs = parsed.size > 0 ? MODEL_CATALOG_SUCCESS_TTL_MS : MODEL_CATALOG_FAILURE_TTL_MS
      setModelCatalogCacheEntry(normalizedBaseUrl, parsed, ttlMs)
      return parsed
    } catch (err) {
      logExternalEvent({
        level: 'debug',
        service: 'ai',
        event: 'model_metadata_unavailable',
        meta: {
          target: params.target,
          model: params.model,
          reportId: params.reportId,
          ...extractErrorDetails(err)
        }
      })
      setModelCatalogCacheEntry(normalizedBaseUrl, null, MODEL_CATALOG_FAILURE_TTL_MS)
      return null
    } finally {
      inFlightModelCatalogFetches.delete(normalizedBaseUrl)
    }
  })()

  inFlightModelCatalogFetches.set(normalizedBaseUrl, promise)
  return promise
}

async function resolveModelReasoningMetadata(params: {
  baseUrl: string
  apiKey: string
  model: string
  target: string
  reportId: string
  remainingBudgetMs: number
  options: SimplifyOptions
}): Promise<ModelReasoningMetadata | null> {
  if (params.options.createClient && !params.options.fetchModelMetadata) {
    return null
  }

  const metadataTimeoutMs = Math.min(
    MODEL_CATALOG_TIMEOUT_MAX_MS,
    Math.max(MODEL_CATALOG_TIMEOUT_MIN_MS, Math.floor(params.remainingBudgetMs / 3))
  )

  if (params.options.fetchModelMetadata) {
    try {
      return await params.options.fetchModelMetadata({
        baseUrl: params.baseUrl,
        apiKey: params.apiKey,
        model: params.model,
        signal: AbortSignal.timeout(metadataTimeoutMs)
      })
    } catch (err) {
      logExternalEvent({
        level: 'debug',
        service: 'ai',
        event: 'model_metadata_unavailable',
        meta: {
          target: params.target,
          model: params.model,
          reportId: params.reportId,
          ...extractErrorDetails(err)
        }
      })
      return null
    }
  }

  const catalog = await fetchModelsCatalog({
    baseUrl: params.baseUrl,
    apiKey: params.apiKey,
    model: params.model,
    target: params.target,
    reportId: params.reportId,
    timeoutMs: metadataTimeoutMs
  })
  return catalog?.get(params.model) ?? null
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

function isMandatoryReasoningRejection(err: unknown): boolean {
  return collectErrorTextSources(err).some((text) => MANDATORY_REASONING_PATTERN.test(text))
}

function collectErrorTextSources(err: unknown): string[] {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && err.trim() ? [err.trim()] : []
  }
  const errObj = err as {
    message?: unknown
    error?: {
      message?: unknown
      metadata?: { raw?: unknown } | null
    } | null
  }
  const nestedError = errObj.error && typeof errObj.error === 'object' ? errObj.error : null
  const rawMetadata =
    nestedError?.metadata && typeof nestedError.metadata === 'object'
      ? nestedError.metadata.raw
      : undefined

  const sources = [errObj.message, nestedError?.message, rawMetadata].filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0
  )

  if (typeof rawMetadata === 'string' && rawMetadata.trim().startsWith('{')) {
    try {
      const parsedRaw = JSON.parse(rawMetadata) as {
        message?: unknown
        error?: { message?: unknown } | null
      }
      if (typeof parsedRaw?.message === 'string' && parsedRaw.message.trim()) {
        sources.push(parsedRaw.message)
      }
      if (typeof parsedRaw?.error?.message === 'string' && parsedRaw.error.message.trim()) {
        sources.push(parsedRaw.error.message)
      }
    } catch {
      // Ignore non-JSON raw metadata.
    }
  }

  return sources
}

const ALLOWED_VALUES_PHRASE_PATTERN =
  /\b(?:must be one of|one of|allowed values|supported values|valid values|expected(?:\s+one of)?)(?:\s+(?:are|include|for\s+[a-z0-9_.-]+))?\s*[:=]?\s*/gi
const QUOTED_EFFORT_TOKEN_PATTERN = /'([^']{1,30})'|"([^"]{1,30})"|`([^`]{1,30})`/g
const VALID_EFFORT_TOKEN_PATTERN = /^[a-z0-9][a-z0-9_-]{0,23}$/i

/** Extract allowed reasoning effort values from provider 400/422 error messages, ranked lowest-first. */
export function extractAllowedReasoningEffortsFromError(err: unknown): string[] {
  const sources = collectErrorTextSources(err)
  if (sources.length === 0) {
    return []
  }

  const collected: string[] = []
  for (const source of sources) {
    ALLOWED_VALUES_PHRASE_PATTERN.lastIndex = 0
    for (const match of source.matchAll(ALLOWED_VALUES_PHRASE_PATTERN)) {
      const startIdx = (match.index ?? 0) + match[0].length
      const bounded = source.slice(startIdx, startIdx + 200)
      const stopMatch = /(?:\.(?!\d)\s|\n|;|\b(?:received|got)\b)/i.exec(bounded)
      const clause = stopMatch ? bounded.slice(0, stopMatch.index) : bounded

      const quotedTokens: string[] = []
      QUOTED_EFFORT_TOKEN_PATTERN.lastIndex = 0
      for (const qMatch of clause.matchAll(QUOTED_EFFORT_TOKEN_PATTERN)) {
        const token = qMatch[1] ?? qMatch[2] ?? qMatch[3] ?? ''
        if (token) {
          quotedTokens.push(token)
        }
      }

      const rawTokens =
        quotedTokens.length > 0 ? quotedTokens : clause.split(/[\s,|/\[\](){}"']+/)

      for (const rawToken of rawTokens) {
        const cleaned = rawToken.trim().replace(/\.+$/, '')
        if (!cleaned || !VALID_EFFORT_TOKEN_PATTERN.test(cleaned)) {
          continue
        }
        const lower = cleaned.toLowerCase()
        if (ALLOWED_EFFORT_STOPWORDS.has(lower)) {
          continue
        }
        if (/^\d+$/.test(cleaned) && cleaned !== '0') {
          continue
        }
        collected.push(cleaned)
      }
    }
  }

  return rankReasoningEfforts(collected)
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
  if (MANDATORY_REASONING_PATTERN.test(parts)) {
    return 'value_unsupported'
  }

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
    /['"]?(?:none|minimal|low|medium|high|xhigh|max)['"]?\s+(?:is\s+)?(?:not supported|unsupported|invalid)|(?:not supported|unsupported|invalid)\s+(?:value\s+)?['"]?(?:none|minimal|low|medium|high|xhigh|max)['"]?/.test(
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

function rememberBoundedModelFlag(cache: Set<string>, capabilityKey: string): void {
  if (cache.has(capabilityKey)) {
    cache.delete(capabilityKey)
  } else if (cache.size >= MAX_MODEL_CAPABILITY_ENTRIES) {
    const oldestKey = cache.values().next().value
    if (oldestKey) {
      cache.delete(oldestKey)
    }
  }
  cache.add(capabilityKey)
}

function buildCompletionRequestBody(options: {
  model: string
  technicalPrompt: string
  reasoningEffort: DynamicReasoningEffort | undefined
  useLegacyMaxTokens: boolean
  maxTokens: number
}): ChatCompletionCreateParamsNonStreaming {
  const tokenLimitFields = options.useLegacyMaxTokens
    ? { [LEGACY_MAX_TOKENS_KEY]: options.maxTokens }
    : { max_completion_tokens: options.maxTokens }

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

function isEmptyReasoningTruncatedCompletion(completion: AiChatCompletion): boolean {
  const choice = completion.choices?.[0]
  const message = choice?.message
  const content = typeof message?.content === 'string' ? message.content.trim() : ''
  if (content.length > 0) {
    return false
  }

  const finishReason =
    typeof choice?.finish_reason === 'string' ? choice.finish_reason.toLowerCase() : ''
  const reasoningTokens = completion.usage?.completion_tokens_details?.reasoning_tokens ?? 0
  const hasReasoningText =
    typeof message?.reasoning === 'string' && message.reasoning.trim().length > 0
  const hasReasoningDetails = Array.isArray(message?.reasoning_details)
    ? message.reasoning_details.length > 0
    : Boolean(message?.reasoning_details)

  return finishReason === 'length' || reasoningTokens > 0 || hasReasoningText || hasReasoningDetails
}

const NO_CANDIDATE = Symbol('no_candidate')

function effortKey(effort: DynamicReasoningEffort | undefined): string {
  return effort ?? ''
}

function popNextUntriedCandidate(
  queue: Array<DynamicReasoningEffort | undefined>,
  triedEfforts: Set<string>
): DynamicReasoningEffort | undefined | typeof NO_CANDIDATE {
  while (queue.length > 0) {
    const candidate = queue.shift()
    if (!triedEfforts.has(effortKey(candidate))) {
      return candidate
    }
  }
  return NO_CANDIDATE
}

function buildInitialEffortQueue(
  model: string,
  capabilityKey: string,
  metadata: ModelReasoningMetadata | null
): Array<DynamicReasoningEffort | undefined> {
  if (modelReasoningEffortCache.has(capabilityKey)) {
    return [modelReasoningEffortCache.get(capabilityKey) ?? undefined]
  }

  if (metadata) {
    if (!metadata.supportsReasoningEffort) {
      return [undefined]
    }
    if (metadata.supportedEfforts.length > 0) {
      return [
        ...selectLowestReasoningEfforts(metadata.supportedEfforts, {
          mandatory: metadata.mandatory,
          maxCandidates: 2
        }),
        undefined
      ]
    }
    return metadata.mandatory
      ? ['minimal', 'low', undefined]
      : ['none', 'minimal', 'low', undefined]
  }

  const inferred = inferInitialReasoningEffort(model)
  if (inferred === 'none') {
    return ['none', 'minimal', 'low', undefined]
  }
  if (inferred === 'low') {
    return ['low', undefined]
  }
  return [undefined]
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
  effortQueue: Array<DynamicReasoningEffort | undefined>
  requestState: {
    currentEffort: DynamicReasoningEffort | undefined
    lastAttemptSignal: AbortSignal | null
  }
}): Promise<AiChatCompletion> {
  let useLegacyMaxTokens = modelLegacyMaxTokensCache.has(options.capabilityKey)
  let maxTokens = modelExpandedMaxTokensCache.has(options.capabilityKey)
    ? REASONING_EXPANDED_MAX_COMPLETION_TOKENS
    : MAX_COMPLETION_TOKENS

  const triedEfforts = new Set<string>()
  let lastCompletion: AiChatCompletion | null = null

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const remainingBudgetMs = options.effectiveTimeoutMs - (Date.now() - options.startedAtMs)
    if (attempt > 0 && remainingBudgetMs <= MIN_RETRY_BUDGET_MS) {
      break
    }

    triedEfforts.add(effortKey(options.requestState.currentEffort))

    const requestBody = buildCompletionRequestBody({
      model: options.model,
      technicalPrompt: options.technicalPrompt,
      reasoningEffort: options.requestState.currentEffort,
      useLegacyMaxTokens,
      maxTokens
    })

    try {
      const attemptSignal = AbortSignal.timeout(Math.max(1, remainingBudgetMs))
      options.requestState.lastAttemptSignal = attemptSignal
      const completion = await options.client.chat.completions.create(requestBody, {
        signal: attemptSignal
      })

      if (!isEmptyReasoningTruncatedCompletion(completion)) {
        setModelCapabilityCache(options.capabilityKey, options.requestState.currentEffort ?? null)
        return completion
      }

      lastCompletion = completion

      if (options.requestState.currentEffort === undefined) {
        for (const fallbackEffort of ['none', 'minimal', 'low']) {
          if (
            !triedEfforts.has(effortKey(fallbackEffort)) &&
            !options.effortQueue.includes(fallbackEffort)
          ) {
            options.effortQueue.push(fallbackEffort)
          }
        }
        const nextEffort = popNextUntriedCandidate(options.effortQueue, triedEfforts)
        if (nextEffort !== NO_CANDIDATE && nextEffort !== undefined) {
          options.requestState.currentEffort = nextEffort
          // Cache proactively so even if this retry runs out of budget, the next request starts low.
          setModelCapabilityCache(options.capabilityKey, nextEffort)
          logExternalEvent({
            level: 'debug',
            service: 'ai',
            event: 'reasoning_empty_content_fallback',
            meta: {
              target: options.target,
              model: options.model,
              reportId: options.reportId,
              nextEffort
            }
          })
          continue
        }
      }

      if (maxTokens < REASONING_EXPANDED_MAX_COMPLETION_TOKENS) {
        maxTokens = REASONING_EXPANDED_MAX_COMPLETION_TOKENS
        rememberBoundedModelFlag(modelExpandedMaxTokensCache, options.capabilityKey)
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'reasoning_token_budget_expanded',
          meta: {
            target: options.target,
            model: options.model,
            reportId: options.reportId,
            maxTokens,
            ...(options.requestState.currentEffort
              ? { reasoningEffort: options.requestState.currentEffort }
              : {})
          }
        })
        continue
      }

      return lastCompletion
    } catch (err) {
      if (!useLegacyMaxTokens && isMaxCompletionTokensRejection(err)) {
        useLegacyMaxTokens = true
        rememberBoundedModelFlag(modelLegacyMaxTokensCache, options.capabilityKey)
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
      if (rejection === 'param_unsupported' && options.requestState.currentEffort !== undefined) {
        options.effortQueue.length = 0
        if (triedEfforts.has(effortKey(undefined))) {
          throw err
        }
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

      if (rejection === 'value_unsupported' && options.requestState.currentEffort !== undefined) {
        const mandatory =
          options.requestState.currentEffort === 'none' || isMandatoryReasoningRejection(err)
        if (mandatory) {
          for (let i = options.effortQueue.length - 1; i >= 0; i -= 1) {
            const item = options.effortQueue[i]
            if (item !== undefined && getReasoningEffortRank(item) === 0) {
              options.effortQueue.splice(i, 1)
            }
          }
        }

        const allowed = extractAllowedReasoningEffortsFromError(err)
        if (allowed.length > 0) {
          const untriedAllowed = allowed.filter((e) => !triedEfforts.has(effortKey(e)))
          const preferred = selectLowestReasoningEfforts(untriedAllowed, {
            mandatory,
            maxCandidates: 2
          })
          if (preferred.length > 0) {
            options.effortQueue.splice(
              0,
              options.effortQueue.length,
              ...preferred,
              ...(triedEfforts.has(effortKey(undefined)) ? [] : [undefined])
            )
          }
        }

        const nextCandidate = popNextUntriedCandidate(options.effortQueue, triedEfforts)
        if (nextCandidate === NO_CANDIDATE) {
          throw err
        }

        options.requestState.currentEffort = nextCandidate
        setModelCapabilityCache(options.capabilityKey, nextCandidate ?? null)
        logExternalEvent({
          level: 'debug',
          service: 'ai',
          event: 'reasoning_effort_fallback',
          meta: {
            target: options.target,
            model: options.model,
            reportId: options.reportId,
            nextEffort: nextCandidate ?? 'omitted'
          }
        })
        continue
      }

      throw err
    }
  }

  if (lastCompletion) {
    return lastCompletion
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
    const metadata = modelReasoningEffortCache.has(capabilityKey)
      ? null
      : await resolveModelReasoningMetadata({
          baseUrl,
          apiKey,
          model,
          target,
          reportId: official.reportId,
          remainingBudgetMs: Math.max(1, effectiveTimeoutMs - (Date.now() - startedAtMs)),
          options
        })

    const effortQueue = buildInitialEffortQueue(model, capabilityKey, metadata)
    const requestState: {
      currentEffort: DynamicReasoningEffort | undefined
      lastAttemptSignal: AbortSignal | null
    } = {
      currentEffort: effortQueue.shift(),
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
        effortQueue,
        requestState
      })

      const firstChoice = completion.choices?.[0]
      const rawContent = firstChoice?.message?.content ?? ''
      const check = validateAiExplanation(rawContent, official)

      if (!check.ok) {
        const finishReason =
          typeof firstChoice?.finish_reason === 'string' && firstChoice.finish_reason.trim()
            ? firstChoice.finish_reason.trim()
            : undefined
        const completionTokens =
          typeof completion.usage?.completion_tokens === 'number'
            ? completion.usage.completion_tokens
            : undefined
        const reasoningTokens =
          typeof completion.usage?.completion_tokens_details?.reasoning_tokens === 'number'
            ? completion.usage.completion_tokens_details.reasoning_tokens
            : undefined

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
            ...(finishReason ? { finishReason } : {}),
            ...(completionTokens !== undefined ? { completionTokens } : {}),
            ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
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
