import type { OllamaHealthStatus } from '../../shared/types/interpreter'

export const OLLAMA_SYSTEM_PROMPT = `You are an official volcanic report simplification assistant for Inclusive Merapi Assistant.

Your task is to simplify official MAGMA Indonesia reports into short, clear Indonesian messages for Deaf users.

You must:
1. Preserve all official facts.
2. Preserve the official volcanic alert level exactly.
3. Never invent evacuation instructions.
4. Never change the meaning of official recommendations.
5. Never infer missing information.
6. Use simple, concise Indonesian.
7. Separate facts from explanations.
8. Produce semantic concepts suitable for a human-validated BISINDO translation system.
9. Never generate hand movements, sign language gestures, or animation instructions.
10. If information is ambiguous, explicitly mark it as uncertain.

The official MAGMA report is the sole authority for volcanic status and recommendations.`

export interface OllamaRuntimeSettings {
  baseUrl: string
  model: string
  timeoutMs: number
}

export type OllamaFetchFn = (
  url: string,
  init: {
    method: 'GET' | 'POST'
    headers?: Record<string, string>
    body?: string
    signal?: AbortSignal
  }
) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<unknown>
  text?: () => Promise<string>
}>

function defaultFetchImpl(): OllamaFetchFn {
  return async (url, init) => {
    const res = await fetch(url, init)
    return {
      ok: res.ok,
      status: res.status,
      json: () => res.json(),
      text: () => res.text(),
    }
  }
}

export function getOllamaRuntimeSettings(): OllamaRuntimeSettings {
  let configBase = ''
  let configModel = ''
  let configTimeout = 0

  try {
    if (typeof useRuntimeConfig === 'function') {
      const cfg = useRuntimeConfig() as Record<string, unknown>
      configBase = String(cfg.ollamaBaseUrl || '').trim()
      configModel = String(cfg.ollamaModel || '').trim()
      configTimeout = Number(cfg.ollamaTimeout || 0)
    }
  } catch {
    // Fallback cleanly outside Nuxt Nitro context (e.g., node:test)
  }

  const baseUrl = (
    configBase ||
    process.env.NUXT_OLLAMA_BASE_URL ||
    process.env.OLLAMA_BASE_URL ||
    'http://127.0.0.1:11434'
  )
    .trim()
    .replace(/\/+$/, '')

  const model = (
    configModel ||
    process.env.NUXT_OLLAMA_MODEL ||
    process.env.OLLAMA_MODEL ||
    'qwen3:8b'
  ).trim()

  const rawTimeout =
    configTimeout ||
    Number(process.env.NUXT_OLLAMA_TIMEOUT || process.env.OLLAMA_TIMEOUT || 60000)

  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout >= 1000 ? rawTimeout : 60000

  return {
    baseUrl,
    model,
    timeoutMs,
  }
}

export function selectMatchingInstalledModel(
  installedModels: string[],
  preferredModel: string
): string | null {
  if (installedModels.length === 0) {
    return null
  }

  const pref = preferredModel.trim()
  if (pref) {
    const exact = installedModels.find((m) => m === pref)
    if (exact) return exact

    const baseName = pref.split(':')[0] || ''
    if (baseName) {
      const sameFamily = installedModels.find((m) => m.split(':')[0] === baseName)
      if (sameFamily) return sameFamily
    }
  }

  return installedModels[0] ?? null
}

async function fetchWithTimeout(
  fetchImpl: OllamaFetchFn,
  url: string,
  init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
  timeoutMs: number
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function inspectOllamaHealth(options?: {
  settings?: Partial<OllamaRuntimeSettings>
  fetchImpl?: OllamaFetchFn
}): Promise<OllamaHealthStatus> {
  const defaults = getOllamaRuntimeSettings()
  const settings: OllamaRuntimeSettings = {
    baseUrl: (options?.settings?.baseUrl || defaults.baseUrl).replace(/\/+$/, ''),
    model: options?.settings?.model || defaults.model,
    timeoutMs: options?.settings?.timeoutMs || defaults.timeoutMs,
  }
  const fetchImpl = options?.fetchImpl || defaultFetchImpl()
  const probeTimeout = Math.min(3500, settings.timeoutMs)

  try {
    const tagsRes = await fetchWithTimeout(
      fetchImpl,
      `${settings.baseUrl}/api/tags`,
      { method: 'GET' },
      probeTimeout
    )
    if (!tagsRes.ok) {
      return {
        reachable: false,
        base_url: settings.baseUrl,
        configured_model: settings.model,
        active_model: null,
        installed_models: [],
        timeout_ms: settings.timeoutMs,
        version: null,
        error: `Ollama /api/tags merespons HTTP ${tagsRes.status}.`,
      }
    }

    const tagsData = (await tagsRes.json()) as {
      models?: Array<{ name?: string; model?: string }>
    }
    const installedModels = (tagsData?.models || [])
      .map((m) => String(m.name || m.model || '').trim())
      .filter(Boolean)

    let version: string | null = null
    try {
      const verRes = await fetchWithTimeout(
        fetchImpl,
        `${settings.baseUrl}/api/version`,
        { method: 'GET' },
        2000
      )
      if (verRes.ok) {
        const verJson = (await verRes.json()) as { version?: string }
        version = typeof verJson?.version === 'string' ? verJson.version : null
      }
    } catch {
      // Optional version probe failure does not break health response
    }

    const activeModel = selectMatchingInstalledModel(installedModels, settings.model)
    return {
      reachable: true,
      base_url: settings.baseUrl,
      configured_model: settings.model,
      active_model: activeModel,
      installed_models: installedModels,
      timeout_ms: settings.timeoutMs,
      version,
      error:
        installedModels.length === 0
          ? 'Daemon Ollama aktif, namun belum ada model terpasang (/api/tags kosong).'
          : null,
    }
  } catch (err) {
    return {
      reachable: false,
      base_url: settings.baseUrl,
      configured_model: settings.model,
      active_model: null,
      installed_models: [],
      timeout_ms: settings.timeoutMs,
      version: null,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server Ollama lokal.',
    }
  }
}

export async function callOllamaChatJson(options: {
  userPrompt: string
  systemPrompt?: string
  temperature?: number
  retries?: number
  settings?: Partial<OllamaRuntimeSettings>
  fetchImpl?: OllamaFetchFn
}): Promise<{
  ok: boolean
  content: string | null
  modelUsed: string | null
  error?: string
}> {
  const defaults = getOllamaRuntimeSettings()
  const settings: OllamaRuntimeSettings = {
    baseUrl: (options.settings?.baseUrl || defaults.baseUrl).replace(/\/+$/, ''),
    model: options.settings?.model || defaults.model,
    timeoutMs: options.settings?.timeoutMs || defaults.timeoutMs,
  }
  const fetchImpl = options.fetchImpl || defaultFetchImpl()

  const health = await inspectOllamaHealth({ settings, fetchImpl })
  if (!health.reachable) {
    return {
      ok: false,
      content: null,
      modelUsed: null,
      error: health.error || 'Ollama tidak terjangkau.',
    }
  }

  if (!health.active_model) {
    return {
      ok: false,
      content: null,
      modelUsed: null,
      error: 'Tidak ada model Ollama yang terpasang di server lokal.',
    }
  }

  const maxAttempts = Math.max(1, (options.retries ?? 1) + 1)
  let lastError = 'Permintaan Ollama gagal.'

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const chatRes = await fetchWithTimeout(
        fetchImpl,
        `${settings.baseUrl}/api/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: health.active_model,
            stream: false,
            format: 'json',
            options: {
              temperature: options.temperature ?? 0.2,
            },
            messages: [
              {
                role: 'system',
                content: options.systemPrompt || OLLAMA_SYSTEM_PROMPT,
              },
              {
                role: 'user',
                content: options.userPrompt,
              },
            ],
          }),
        },
        settings.timeoutMs
      )

      if (!chatRes.ok) {
        lastError = `Ollama /api/chat mengembalikan HTTP ${chatRes.status}.`
        if (chatRes.status >= 400 && chatRes.status < 500 && chatRes.status !== 408 && chatRes.status !== 429) {
          break
        }
        continue
      }

      const payload = (await chatRes.json()) as {
        message?: { content?: string }
        response?: string
      }
      const rawContent = payload?.message?.content || payload?.response || ''
      if (!rawContent.trim()) {
        lastError = 'Respons Ollama kosong.'
        continue
      }

      return {
        ok: true,
        content: rawContent.trim(),
        modelUsed: health.active_model,
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Timeout atau kesalahan koneksi Ollama.'
    }
  }

  return {
    ok: false,
    content: null,
    modelUsed: health.active_model,
    error: lastError,
  }
}
