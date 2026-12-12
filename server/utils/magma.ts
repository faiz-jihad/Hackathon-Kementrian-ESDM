import type { ActivityLevel, OfficialMerapiReport } from '../../shared/types/merapi'

export const MERAPI_CODE = 'MER'
export const MAGMA_TIMEOUT_MS = 8000
export const MIN_POLL_COOLDOWN_MS = 3000
export const SERVER_REPORT_CACHE_TTL_MS = 60_000
export const LOCATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const STALE_REPORT_MS = 24 * 60 * 60 * 1000
export const EMPTY_OPTIONAL_TEXT = 'Tidak ada keterangan tambahan dari laporan resmi'
export const SOURCE_LABEL = 'MAGMA Indonesia, PVMBG'
export const DISCLAIMER_TEXT = 'Aplikasi ini bukan kanal peringatan resmi PVMBG.'

const MERAPI_LAT = '-7.542'
const MERAPI_LNG = '110.442'
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
]

export class MagmaUpstreamError extends Error {
  statusCode: number
  retryAfterSeconds?: number

  constructor(message: string, statusCode = 502, retryAfterSeconds?: number) {
    super(message)
    this.name = 'MagmaUpstreamError'
    this.statusCode = statusCode
    this.retryAfterSeconds = retryAfterSeconds
  }
}

interface ReportCacheEntry {
  report: OfficialMerapiReport
  fetchedAtMs: number
}

interface LocationCacheEntry {
  remark: string | null
  fetchedAtMs: number
}

let cachedReport: ReportCacheEntry | null = null
let cachedLocation: LocationCacheEntry | null = null
let lastUpstreamCallMs = 0
let rateLimitUntilMs = 0

export function resetMagmaCacheForTesting(): void {
  cachedReport = null
  cachedLocation = null
  lastUpstreamCallMs = 0
  rateLimitUntilMs = 0
}

export function statusNumberToLabel(level: ActivityLevel): string {
  switch (level) {
    case 1:
      return 'Level I (Normal)'
    case 2:
      return 'Level II (Waspada)'
    case 3:
      return 'Level III (Siaga)'
    case 4:
      return 'Level IV (Awas)'
  }
}

export function decodeSafeHtmlEntities(text: string): string {
  return text
    .replace(/&deg;/gi, '°')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

export function formatDateIndonesian(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) {
    return dateStr
  }
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])
  const monthName = INDONESIAN_MONTHS[monthIndex]
  if (!monthName || day < 1 || day > 31) {
    return dateStr
  }
  return `${day} ${monthName} ${year}`
}

export function parseWibPeriod(
  tanggal: string,
  noticenumber: string,
  shareDescription?: string
): { reportTimeWib: string; reportPublishedAtIso: string } {
  const formattedDate = formatDateIndonesian(tanggal)

  if (typeof shareDescription === 'string') {
    const periodMatch = /pukul\s+(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})\s*WIB/i.exec(shareDescription)
    if (periodMatch) {
      const endTime = periodMatch[2]
      const isoTime = endTime === '24:00' ? '23:59:59' : `${endTime}:00`
      return {
        reportTimeWib: `${formattedDate}, ${periodMatch[1]}–${periodMatch[2]} WIB`,
        reportPublishedAtIso: `${tanggal}T${isoTime}+07:00`
      }
    }
  }

  const noticeMatch = /(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(noticenumber.trim())
  if (noticeMatch) {
    const hh = noticeMatch[4]
    const mm = noticeMatch[5]
    const timeLabel = `${hh}:${mm} WIB`
    const isoTime = hh === '24' ? '23:59:59' : `${hh}:${mm}:00`
    return {
      reportTimeWib: `${formattedDate}, ${timeLabel}`,
      reportPublishedAtIso: `${tanggal}T${isoTime}+07:00`
    }
  }

  return {
    reportTimeWib: `${formattedDate} (WIB)`,
    reportPublishedAtIso: `${tanggal}T00:00:00+07:00`
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function parseOptionalText(value: unknown): string {
  if (!isNonEmptyString(value)) {
    return EMPTY_OPTIONAL_TEXT
  }
  const decoded = decodeSafeHtmlEntities(value)
  return decoded.length > 0 ? decoded : EMPTY_OPTIONAL_TEXT
}

export function validateMagmaBaseUrl(rawBaseUrl: string): string {
  const cleaned = rawBaseUrl.trim().replace(/\/+$/, '')
  const parsed = new URL(cleaned)
  if (parsed.search || parsed.hash) {
    throw new Error('Base URL MAGMA tidak boleh berisi query atau fragment.')
  }
  const isHttps = parsed.protocol === 'https:'
  const isLoopback = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
  if (!isHttps && !isLoopback) {
    throw new Error('Base URL MAGMA harus menggunakan HTTPS.')
  }
  return cleaned
}

export function isTokenExpired(expiresAt: string, nowMs = Date.now()): boolean {
  if (!expiresAt.trim()) {
    return false
  }
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(
      expiresAt.trim()
    )
  if (!match) {
    return true
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hasTime = match[4] !== undefined
  let expiryMs: number
  if (!hasTime) {
    expiryMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0)
  } else {
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = Number(match[6])
    const tz = match[7] || ''
    if (hour === 0 && minute === 0 && second === 0 && !tz) {
      expiryMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0)
    } else if (tz) {
      expiryMs = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${tz}`)
    } else {
      expiryMs = Date.UTC(year, month - 1, day, hour, minute, second)
    }
  }
  return Number.isNaN(expiryMs) || nowMs >= expiryMs
}

export function normalizeMagmaVarItem(rawItem: unknown, locationRemark?: string | null): OfficialMerapiReport {
  if (!rawItem || typeof rawItem !== 'object') {
    throw new MagmaUpstreamError('Struktur respons MAGMA tidak valid.', 502)
  }

  const item = rawItem as Record<string, unknown>
  const gunung = item.gunung_api as Record<string, unknown> | undefined
  const laporan = item.laporan_terakhir as Record<string, unknown> | undefined
  const share = item.share as Record<string, unknown> | undefined

  if (!gunung || typeof gunung !== 'object' || !laporan || typeof laporan !== 'object') {
    throw new MagmaUpstreamError('Data gunung api atau laporan terakhir dari MAGMA tidak lengkap.', 502)
  }

  if (!isNonEmptyString(gunung.nama)) {
    throw new MagmaUpstreamError('Nama gunung pada respons MAGMA tidak tersedia.', 502)
  }

  const statusNum = Number(gunung.status)
  if (!Number.isInteger(statusNum) || statusNum < 1 || statusNum > 4) {
    throw new MagmaUpstreamError('Level aktivitas gunung api dari MAGMA tidak valid.', 502)
  }
  const activityLevel = statusNum as ActivityLevel

  if (!isNonEmptyString(laporan.tanggal) || !isNonEmptyString(laporan.noticenumber)) {
    throw new MagmaUpstreamError('Tanggal atau nomor laporan MAGMA tidak lengkap.', 502)
  }

  if (!isNonEmptyString(laporan.rekomendasi)) {
    throw new MagmaUpstreamError('Rekomendasi resmi PVMBG dari MAGMA kosong.', 502)
  }

  const visualObj = (laporan.visual as Record<string, unknown> | undefined) ?? {}
  const klimObj = (laporan.klimatologi as Record<string, unknown> | undefined) ?? {}
  const gempaObj = (laporan.gempa as Record<string, unknown> | undefined) ?? {}

  const rawVisual = isNonEmptyString(visualObj.deskripsi) ? decodeSafeHtmlEntities(visualObj.deskripsi) : ''
  const rawGempaList = Array.isArray(gempaObj.deskripsi)
    ? gempaObj.deskripsi.filter(isNonEmptyString).map((entry) => decodeSafeHtmlEntities(entry))
    : []

  if (!rawVisual && rawGempaList.length === 0) {
    throw new MagmaUpstreamError('Uraian pengamatan visual dan kegempaan MAGMA kosong.', 502)
  }

  const rawNama = gunung.nama.trim()
  const volcanoName = rawNama.toLowerCase().startsWith('gunung') ? rawNama : `Gunung ${rawNama}`
  const volcanoCode = isNonEmptyString(gunung.code) ? gunung.code.trim().toUpperCase() : MERAPI_CODE
  const noticeNumber = laporan.noticenumber.trim()
  const reportDate = laporan.tanggal.trim()
  const shareDescription = isNonEmptyString(share?.description) ? share.description : undefined
  const { reportTimeWib, reportPublishedAtIso } = parseWibPeriod(reportDate, noticeNumber, shareDescription)

  const visualText = rawVisual || EMPTY_OPTIONAL_TEXT
  const visualOtherText = parseOptionalText(visualObj.lainnya)
  const climatologyText = parseOptionalText(klimObj.deskripsi)
  const seismicityList = rawGempaList.length > 0 ? rawGempaList : [EMPTY_OPTIONAL_TEXT]
  const recommendations = laporan.rekomendasi.trim()
  const activityStatusLabel = statusNumberToLabel(activityLevel)

  const cleanedLocationRemark = isNonEmptyString(locationRemark)
    ? decodeSafeHtmlEntities(locationRemark)
    : EMPTY_OPTIONAL_TEXT

  const fullOfficialText = [
    `${volcanoName} — ${activityStatusLabel}`,
    `Waktu Laporan: ${reportTimeWib}`,
    '',
    'Pengamatan Visual:',
    visualText,
    `Keterangan Visual Lainnya: ${visualOtherText}`,
    '',
    'Klimatologi:',
    climatologyText,
    '',
    'Pengamatan Kegempaan:',
    ...seismicityList.map((entry) => `- ${entry}`),
    '',
    'Rekomendasi Resmi PVMBG:',
    recommendations
  ].join('\n')

  return {
    reportId: `${volcanoCode}-${noticeNumber}`,
    noticeNumber,
    volcanoCode,
    volcanoName,
    activityLevel,
    activityStatusLabel,
    hazardPotential: cleanedLocationRemark,
    recommendations,
    sourceLabel: SOURCE_LABEL,
    disclaimer: DISCLAIMER_TEXT,
    reportDate,
    reportTimeWib,
    reportPublishedAtIso,
    reporter: isNonEmptyString(laporan.dibuat_oleh) ? laporan.dibuat_oleh.trim() : EMPTY_OPTIONAL_TEXT,
    officialShareUrl: isNonEmptyString(share?.url) ? share.url.trim() : 'https://magma.esdm.go.id/',
    technicalNarration: {
      visual: visualText,
      visualOther: visualOtherText,
      climatology: climatologyText,
      seismicity: seismicityList,
      fullOfficialText
    }
  }
}

function extractFirstVarItem(payload: unknown): unknown {
  if (Array.isArray(payload)) {
    return payload[0]
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>
    if (Array.isArray(obj.data)) {
      return obj.data[0]
    }
    if (obj.gunung_api && obj.laporan_terakhir) {
      return obj
    }
  }
  return null
}

function parseRetryAfterSeconds(headerVal: string | null): number {
  if (!headerVal) {
    return 60
  }
  const numeric = Number(headerVal.trim())
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.ceil(numeric)
  }
  return 60
}

async function fetchLocationHazardRemark(
  baseUrl: string,
  fetchImpl: typeof fetch,
  nowMs: number
): Promise<string | null> {
  if (cachedLocation && nowMs - cachedLocation.fetchedAtMs < LOCATION_CACHE_TTL_MS) {
    return cachedLocation.remark
  }

  try {
    const url = `${baseUrl}/public/geohazard/my-location?lat=${MERAPI_LAT}&lng=${MERAPI_LNG}`
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000)
    })
    if (!response.ok) {
      return cachedLocation?.remark ?? null
    }
    const json = (await response.json()) as {
      data?: { volcano?: { remark?: string | null } | null }
    }
    const remark = isNonEmptyString(json?.data?.volcano?.remark)
      ? `Area rawan Merapi: ${decodeSafeHtmlEntities(json.data.volcano.remark)}.`
      : null
    cachedLocation = { remark, fetchedAtMs: nowMs }
    return remark
  } catch {
    return cachedLocation?.remark ?? null
  }
}

export interface FetchMagmaOptions {
  baseUrl: string
  token: string
  tokenExpiresAt?: string
  forceRefresh?: boolean
  fetchImpl?: typeof fetch
  now?: () => number
}

export async function fetchLatestMerapiFromMagma(options: FetchMagmaOptions): Promise<OfficialMerapiReport> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? (() => Date.now())
  const nowMs = now()

  if (!options.token || !options.token.trim()) {
    throw new MagmaUpstreamError('Token akses MAGMA API belum dikonfigurasi di server.', 503)
  }

  if (options.tokenExpiresAt && isTokenExpired(options.tokenExpiresAt, nowMs)) {
    throw new MagmaUpstreamError('Token akses MAGMA API di server sudah kedaluwarsa.', 503)
  }

  const baseUrl = validateMagmaBaseUrl(options.baseUrl)

  if (
    cachedReport &&
    !options.forceRefresh &&
    nowMs - cachedReport.fetchedAtMs < SERVER_REPORT_CACHE_TTL_MS
  ) {
    return cachedReport.report
  }

  if (nowMs < rateLimitUntilMs) {
    if (cachedReport && nowMs - cachedReport.fetchedAtMs < STALE_REPORT_MS) {
      return cachedReport.report
    }
    const remainingSec = Math.max(1, Math.ceil((rateLimitUntilMs - nowMs) / 1000))
    throw new MagmaUpstreamError(
      'Batas permintaan MAGMA API tercapai. Silakan coba lagi beberapa saat lagi.',
      429,
      remainingSec
    )
  }

  if (cachedReport && nowMs - lastUpstreamCallMs < MIN_POLL_COOLDOWN_MS) {
    return cachedReport.report
  }

  lastUpstreamCallMs = nowMs

  let response: Response
  try {
    response = await fetchImpl(`${baseUrl}/v2/volcano/var/${MERAPI_CODE}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${options.token.trim()}`
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(MAGMA_TIMEOUT_MS)
    })
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    throw new MagmaUpstreamError(
      isTimeout
        ? 'Permintaan ke MAGMA API melebihi batas waktu 8 detik.'
        : 'Gagal menghubungi server MAGMA Indonesia.',
      isTimeout ? 504 : 502
    )
  }

  if (response.status === 429) {
    const retryAfter = parseRetryAfterSeconds(response.headers.get('retry-after'))
    rateLimitUntilMs = nowMs + retryAfter * 1000
    throw new MagmaUpstreamError(
      'MAGMA API membatasi laju permintaan sementara.',
      429,
      retryAfter
    )
  }

  if (!response.ok) {
    throw new MagmaUpstreamError(
      `MAGMA API mengembalikan status HTTP ${response.status}.`,
      response.status >= 500 ? 502 : 503
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new MagmaUpstreamError('Respons JSON dari MAGMA API tidak dapat dibaca.', 502)
  }

  const firstItem = extractFirstVarItem(payload)
  if (!firstItem) {
    throw new MagmaUpstreamError('Belum ada laporan aktivitas Gunung Merapi dari MAGMA API.', 502)
  }

  const locationRemark = await fetchLocationHazardRemark(baseUrl, fetchImpl, nowMs)
  const normalized = normalizeMagmaVarItem(firstItem, locationRemark)

  cachedReport = {
    report: normalized,
    fetchedAtMs: nowMs
  }

  return normalized
}
