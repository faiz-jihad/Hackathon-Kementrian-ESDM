import type { AdminStatusSummary, OfficialMerapiReport } from '../../shared/types/merapi'
import { SIMULATION_MERAPI_REPORT } from '../../app/data/simulationReport'
import { getLastAiStatus } from './ai'

const MAGMA_TIMEOUT_MS = 8000
const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes (>= 3s rate-limit rule)
const MIN_REFRESH_COOLDOWN_MS = 15 * 1000 // Hard guard against < 3s polling even with forceRefresh

interface MagmaApiVarItem {
  gunung_api?: {
    code?: string
    nama?: string
    deskripsi?: string
    status?: number
    elevation?: number
  }
  laporan_terakhir?: {
    noticenumber?: string
    tanggal?: string
    dibuat_oleh?: string
    visual?: {
      deskripsi?: string
      lainnya?: string
      foto?: string
    }
    klimatologi?: {
      deskripsi?: string
    }
    gempa?: {
      deskripsi?: string[] | string
    }
    rekomendasi?: string
  }
  url?: string
  share?: {
    url?: string
    description?: string
    photo?: string
  }
}

const STATUS_LABELS: Record<number, string> = {
  1: 'Level I (Normal)',
  2: 'Level II (Waspada)',
  3: 'Level III (Siaga)',
  4: 'Level IV (Awas)',
}

const syncLogs: AdminStatusSummary['recentLogs'] = []
let cachedReports: OfficialMerapiReport[] = []
let lastFetchMs = 0
let lastSyncAt: string | null = null
let lastSyncStatus: AdminStatusSummary['lastSyncStatus'] = 'idle'
let lastSyncMessage = 'Belum ada sinkronisasi.'
let rateLimitedUntilMs = 0

function pushLog(event: string, status: 'ok' | 'warn' | 'error', detail: string) {
  syncLogs.unshift({
    timestamp: new Date().toISOString(),
    event,
    status,
    detail,
  })
  if (syncLogs.length > 25) {
    syncLogs.length = 25
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/Â°/g, '°')
    .replace(/&deg;/gi, '°')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/g, "'")
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+\./g, '.')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractPeriodAndTimestamp(item: MagmaApiVarItem): {
  periodLabel: string
  publishedAtWib: string
} {
  const tanggal = item.laporan_terakhir?.tanggal || ''
  const shareDesc = item.share?.description || ''
  const match = shareDesc.match(/pukul\s+([0-9:–-]+\s*WIB)/i)
  const periodLabel = match?.[1]?.trim() || 'Laporan 6 Jam'
  const notice = item.laporan_terakhir?.noticenumber || ''
  const hhmm = notice.length >= 12 ? `${notice.slice(8, 10)}:${notice.slice(10, 12)}` : '00:00'

  return {
    periodLabel,
    publishedAtWib: tanggal ? `${tanggal} ${hhmm} WIB (${periodLabel})` : periodLabel,
  }
}

function splitHazardAndRecommendations(rawRekomendasi: string): {
  hazardPotential: string
  recommendations: string[]
} {
  const lines = rawRekomendasi
    .split(/\r?\n/)
    .map((line) => line.replace(/^\d+\.\s*/, '').trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return {
      hazardPotential: 'Tidak ada keterangan tambahan dari laporan resmi.',
      recommendations: ['Ikuti rekomendasi resmi PVMBG melalui MAGMA Indonesia.'],
    }
  }

  const hazardLineIndex = lines.findIndex((l) => l.toLowerCase().includes('potensi bahaya'))
  const hazardPotential =
    hazardLineIndex >= 0
      ? lines[hazardLineIndex] || lines[0] || ''
      : lines[0] || 'Lihat rekomendasi resmi PVMBG.'

  const recommendations = lines.filter((_, idx) => idx !== hazardLineIndex)
  return {
    hazardPotential,
    recommendations: recommendations.length > 0 ? recommendations : lines,
  }
}

export function normalizeMagmaVarItem(item: MagmaApiVarItem): OfficialMerapiReport | null {
  const noticenumber = item.laporan_terakhir?.noticenumber?.trim()
  const tanggal = item.laporan_terakhir?.tanggal?.trim()
  const statusNum = Number(item.gunung_api?.status || 0)

  if (!noticenumber || !tanggal || statusNum < 1 || statusNum > 4) {
    return null
  }

  const level = statusNum as 1 | 2 | 3 | 4
  const { periodLabel, publishedAtWib } = extractPeriodAndTimestamp(item)
  const { hazardPotential, recommendations } = splitHazardAndRecommendations(
    item.laporan_terakhir?.rekomendasi || ''
  )

  const seismicRaw = item.laporan_terakhir?.gempa?.deskripsi
  const seismicSummary = Array.isArray(seismicRaw)
    ? seismicRaw.map((s) => decodeHtmlEntities(String(s))).filter(Boolean)
    : typeof seismicRaw === 'string' && seismicRaw.trim()
      ? [decodeHtmlEntities(seismicRaw)]
      : []

  return {
    id: `MER-${noticenumber}`,
    noticenumber,
    volcanoName: 'Gunung Merapi',
    volcanoCode: 'MER',
    region: 'Boyolali, Daerah Istimewa Yogyakarta dan Jawa Tengah',
    elevationMeters: Number(item.gunung_api?.elevation || 2968),
    activityLevel: level,
    activityStatus: STATUS_LABELS[level] || 'Level III (Siaga)',
    reportDate: tanggal,
    periodLabel,
    publishedAtWib,
    author: item.laporan_terakhir?.dibuat_oleh || 'Pengamat Gunung Api PVMBG',
    visualSummary: decodeHtmlEntities(item.laporan_terakhir?.visual?.deskripsi || ''),
    visualOther: decodeHtmlEntities(item.laporan_terakhir?.visual?.lainnya || ''),
    climatologySummary: decodeHtmlEntities(item.laporan_terakhir?.klimatologi?.deskripsi || ''),
    seismicSummary,
    hazardPotential,
    officialRecommendations: recommendations,
    officialUrl: item.share?.url || 'https://magma.esdm.go.id/',
    photoUrl: item.laporan_terakhir?.visual?.foto || item.share?.photo || null,
    sourceAttribution: 'MAGMA Indonesia, PVMBG',
    disclaimer:
      'Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia.',
  }
}

export async function fetchMerapiReports(options?: {
  forceRefresh?: boolean
  startDate?: string
  endDate?: string
}): Promise<{
  reports: OfficialMerapiReport[]
  dataMode: 'live' | 'cache' | 'simulation'
  fetchedAt: string
}> {
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const config = useRuntimeConfig()
  const baseUrl = String(config.magmaApiBaseUrl || 'https://vsi.esdm.go.id/data/api').replace(/\/+$/, '')
  const token = String(config.magmaApiToken || '').trim()

  const hasDateFilter = Boolean(options?.startDate && options?.endDate)

  if (
    !hasDateFilter &&
    cachedReports.length > 0 &&
    (nowMs - lastFetchMs < MIN_REFRESH_COOLDOWN_MS || (!options?.forceRefresh && nowMs - lastFetchMs < CACHE_TTL_MS))
  ) {
    return {
      reports: cachedReports,
      dataMode: 'cache',
      fetchedAt: lastSyncAt || nowIso,
    }
  }

  if (!token) {
    lastSyncAt = nowIso
    lastSyncStatus = 'fallback'
    lastSyncMessage = 'Token MAGMA belum tersedia di .env; menampilkan data simulasi.'
    pushLog('MAGMA Sync', 'warn', lastSyncMessage)
    return {
      reports: [SIMULATION_MERAPI_REPORT],
      dataMode: 'simulation',
      fetchedAt: nowIso,
    }
  }

  if (nowMs < rateLimitedUntilMs) {
    if (cachedReports.length > 0) {
      return {
        reports: cachedReports,
        dataMode: 'cache',
        fetchedAt: lastSyncAt || nowIso,
      }
    }
    return {
      reports: [SIMULATION_MERAPI_REPORT],
      dataMode: 'simulation',
      fetchedAt: nowIso,
    }
  }

  const endpoint = hasDateFilter
    ? `${baseUrl}/v2/volcano/var/filter?code=MER&start_date=${encodeURIComponent(options!.startDate!)}&end_date=${encodeURIComponent(options!.endDate!)}`
    : `${baseUrl}/v2/volcano/var/MER`

  try {
    const response = await $fetch<{ data?: MagmaApiVarItem[] }>(endpoint, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      timeout: MAGMA_TIMEOUT_MS,
      onResponseError({ response: errRes }) {
        if (errRes.status === 429) {
          const retryAfter = Number(errRes.headers.get('retry-after') || 60)
          rateLimitedUntilMs = Date.now() + Math.max(3, retryAfter) * 1000
        }
      },
    })

    const rawItems = Array.isArray(response?.data) ? response.data : []
    const normalized = rawItems
      .map((item) => normalizeMagmaVarItem(item))
      .filter((item): item is OfficialMerapiReport => item !== null)

    if (normalized.length === 0) {
      throw new Error('Respons MAGMA API tidak memuat laporan Merapi yang lengkap.')
    }

    if (!hasDateFilter) {
      cachedReports = normalized
      lastFetchMs = nowMs
    }
    lastSyncAt = nowIso
    lastSyncStatus = 'ok'
    lastSyncMessage = `Sinkronisasi berhasil (${normalized.length} laporan Gunung Merapi).`
    pushLog('MAGMA Sync', 'ok', lastSyncMessage)

    return {
      reports: normalized,
      dataMode: 'live',
      fetchedAt: nowIso,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menghubungi MAGMA API.'
    lastSyncAt = nowIso
    lastSyncStatus = 'error'
    lastSyncMessage = message
    pushLog('MAGMA Sync', 'error', message)

    if (cachedReports.length > 0) {
      return {
        reports: cachedReports,
        dataMode: 'cache',
        fetchedAt: nowIso,
      }
    }

    return {
      reports: [SIMULATION_MERAPI_REPORT],
      dataMode: 'simulation',
      fetchedAt: nowIso,
    }
  }
}

export async function getMerapiReportById(id: string): Promise<{
  report: OfficialMerapiReport | null
  dataMode: 'live' | 'cache' | 'simulation'
  fetchedAt: string
}> {
  const existing = cachedReports.find((r) => r.id === id || r.noticenumber === id)
  if (existing) {
    return {
      report: existing,
      dataMode: 'cache',
      fetchedAt: lastSyncAt || new Date().toISOString(),
    }
  }

  const bundle = await fetchMerapiReports()
  const found =
    bundle.reports.find((r) => r.id === id || r.noticenumber === id) ||
    (id === SIMULATION_MERAPI_REPORT.id ? SIMULATION_MERAPI_REPORT : null)

  return {
    report: found,
    dataMode: bundle.dataMode,
    fetchedAt: bundle.fetchedAt,
  }
}

export function getAdminStatusSummary(): AdminStatusSummary {
  const config = useRuntimeConfig()
  const token = String(config.magmaApiToken || '').trim()
  const aiProvider = String(config.aiProvider || 'ollama').trim().toLowerCase()
  const ollamaBaseUrl = String(config.ollamaBaseUrl || '').trim()
  const ollamaModel = String(config.ollamaModel || 'qwen2.5:3b').trim()
  const geminiKey = String(config.geminiApiKey || '').trim()

  const ollamaConfigured = aiProvider === 'ollama' && Boolean(ollamaBaseUrl)
  const geminiConfigured = aiProvider === 'gemini' && geminiKey.length > 0
  const aiProviderConfigured = ollamaConfigured || geminiConfigured
  const aiProviderLabel = ollamaConfigured
    ? `Ollama Lokal (${ollamaModel})`
    : geminiConfigured
      ? 'Gemini API'
      : 'Template Fallback Statis'

  return {
    magmaConfigured: Boolean(config.magmaApiBaseUrl && token),
    tokenPresent: token.length > 0,
    tokenExpiresAt: String(config.magmaApiTokenExpiresAt || 'Belum diketahui'),
    cacheHit: cachedReports.length > 0,
    lastSyncAt,
    lastSyncStatus,
    lastSyncMessage,
    cachedReportCount: cachedReports.length,
    aiProviderConfigured,
    aiProviderLabel,
    aiLastStatus: getLastAiStatus(),
    recentLogs: syncLogs,
  }
}
