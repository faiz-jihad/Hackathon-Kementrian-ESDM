import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type { ActivityLevel, OfficialMerapiReport } from '../../shared/types/merapi'
import {
  createExternalTimer,
  extractErrorDetails,
  logExternalEvent,
  readResponsePreviewForLog,
  sanitizeUrlForLog
} from './externalLogger.ts'

export const MERAPI_CODE = 'MER'
export const MAGMA_TIMEOUT_MS = 8000
export const MIN_POLL_COOLDOWN_MS = 3000
export const SERVER_REPORT_CACHE_TTL_MS = 60_000
export const LOCATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000
export const STALE_REPORT_MS = 24 * 60 * 60 * 1000
export { EMPTY_OPTIONAL_TEXT }
export const SOURCE_LABEL = 'MAGMA Indonesia, PVMBG'
export const DISCLAIMER_TEXT = 'Aplikasi ini bukan kanal peringatan resmi PVMBG.'

const MERAPI_LAT = '-7.542'
const MERAPI_LNG = '110.442'
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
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
let inFlightReportPromise: Promise<OfficialMerapiReport> | null = null

export function resetMagmaCacheForTesting(): void {
  cachedReport = null
  cachedLocation = null
  lastUpstreamCallMs = 0
  rateLimitUntilMs = 0
  inFlightReportPromise = null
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

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const check = new Date(Date.UTC(year, month - 1, day))
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

export function formatDateIndonesian(dateStr: string): string {
  const match = DATE_PATTERN.exec(dateStr.trim())
  if (!match) {
    return dateStr
  }
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])
  const monthName = INDONESIAN_MONTHS[monthIndex]
  if (!monthName || !isValidCalendarDate(year, monthIndex + 1, day)) {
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
  if (!isValidCalendarDate(year, month, day)) {
    return true
  }

  const hasTime = match[4] !== undefined
  let expiryMs: number
  if (!hasTime) {
    expiryMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0)
  } else {
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = Number(match[6])
    if (hour > 23 || minute > 59 || second > 59) {
      return true
    }

    const tz = match[7] || ''
    if (tz && tz !== 'Z') {
      const tzHours = Number(tz.slice(1, 3))
      const tzMinutes = Number(tz.slice(4, 6))
      if (tzHours > 23 || tzMinutes > 59) {
        return true
      }
    }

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

function parseActivityLevel(rawStatus: unknown): ActivityLevel | null {
  if (typeof rawStatus === 'number') {
    return Number.isInteger(rawStatus) && rawStatus >= 1 && rawStatus <= 4
      ? (rawStatus as ActivityLevel)
      : null
  }
  if (typeof rawStatus === 'string' && /^[1-4]$/.test(rawStatus.trim())) {
    return Number(rawStatus.trim()) as ActivityLevel
  }
  return null
}

export function formatMagmaReporter(raw: unknown): string {
  if (!isNonEmptyString(raw)) {
    return EMPTY_OPTIONAL_TEXT
  }
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of raw.split('#')) {
    const cleaned = part.trim()
    if (!cleaned) {
      continue
    }
    const key = cleaned.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      names.push(cleaned)
    }
  }
  return names.length > 0 ? names.join(', ') : EMPTY_OPTIONAL_TEXT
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

  const activityLevel = parseActivityLevel(gunung.status)
  if (activityLevel === null) {
    throw new MagmaUpstreamError('Level aktivitas gunung api dari MAGMA tidak valid.', 502)
  }

  if (!isNonEmptyString(laporan.tanggal) || !isNonEmptyString(laporan.noticenumber)) {
    throw new MagmaUpstreamError('Tanggal atau nomor laporan MAGMA tidak lengkap.', 502)
  }

  const dateMatch = DATE_PATTERN.exec(laporan.tanggal.trim())
  if (
    !dateMatch ||
    !isValidCalendarDate(Number(dateMatch[1]), Number(dateMatch[2]), Number(dateMatch[3]))
  ) {
    throw new MagmaUpstreamError('Format tanggal laporan MAGMA tidak valid.', 502)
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

  // Status, report time, and recommendations are rendered as separate locked fields,
  // so this text only carries the observation sections to avoid repeating them.
  const fullOfficialText = [
    'Pengamatan Visual:',
    visualText,
    ...(visualOtherText === EMPTY_OPTIONAL_TEXT ? [] : [`Keterangan Visual Lainnya: ${visualOtherText}`]),
    '',
    'Klimatologi:',
    climatologyText,
    '',
    'Pengamatan Kegempaan:',
    ...seismicityList.map((entry) => `- ${entry}`)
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
    reporter: formatMagmaReporter(laporan.dibuat_oleh),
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

export function parseRetryAfterSeconds(headerVal: string | null, nowMs = Date.now()): number {
  if (!headerVal || !headerVal.trim()) {
    return 60
  }
  const trimmed = headerVal.trim()
  const numeric = Number(trimmed)
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.ceil(numeric)
  }
  const dateMs = Date.parse(trimmed)
  if (!Number.isNaN(dateMs)) {
    return Math.max(1, Math.ceil((dateMs - nowMs) / 1000))
  }
  return 60
}

async function fetchLocationHazardRemark(
  baseUrl: string,
  fetchImpl: typeof fetch,
  nowMs: number,
  timeoutMs: number
): Promise<string | null> {
  if (cachedLocation && nowMs - cachedLocation.fetchedAtMs < LOCATION_CACHE_TTL_MS) {
    logExternalEvent({
      level: 'debug',
      service: 'magma-location',
      event: 'cache_hit',
      meta: { hasRemark: Boolean(cachedLocation.remark) }
    })
    return cachedLocation.remark
  }
  if (timeoutMs <= 250) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-location',
      event: 'skipped_low_budget',
      meta: { remainingBudgetMs: timeoutMs }
    })
    return cachedLocation?.remark ?? null
  }

  const url = `${baseUrl}/public/geohazard/my-location?lat=${MERAPI_LAT}&lng=${MERAPI_LNG}`
  const target = sanitizeUrlForLog(url)
  const timer = createExternalTimer()
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.min(4000, timeoutMs))
    })
    if (response.status === 401 || response.status === 403) {
      const durationMs = timer.elapsedMs()
      const responsePreview = await readResponsePreviewForLog(response)
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'http_error',
        status: response.status,
        durationMs,
        meta: {
          target,
          reason: response.status === 401 ? 'expired_or_invalid_token' : 'forbidden_token',
          hint: 'Run `npm run magma:gettoken` to refresh MAGMA_API_TOKEN.',
          ...(responsePreview ? { responsePreview } : {})
        }
      })
      throw new MagmaUpstreamError(
        response.status === 401
          ? 'Token akses MAGMA API di server tidak valid atau sudah kedaluwarsa. Jalankan `npm run magma:gettoken` untuk memperbarui token.'
          : 'Akses ke MAGMA API ditolak (HTTP 403). Periksa kredensial dan token MAGMA API di server.',
        503
      )
    }

    if (!response.ok) {
      const durationMs = timer.elapsedMs()
      const responsePreview = await readResponsePreviewForLog(response)
      logExternalEvent({
        level: 'warn',
        service: 'magma-location',
        event: 'fetch_http_error',
        status: response.status,
        durationMs,
        meta: {
          target,
          ...(responsePreview ? { responsePreview } : {})
        }
      })
      return cachedLocation?.remark ?? null
    }
    const json = (await response.json()) as {
      data?: { volcano?: { remark?: string | null } | null }
    }
    const remark = isNonEmptyString(json?.data?.volcano?.remark)
      ? `Area rawan Merapi: ${decodeSafeHtmlEntities(json.data.volcano.remark)}.`
      : null
    cachedLocation = { remark, fetchedAtMs: nowMs }
    logExternalEvent({
      level: 'info',
      service: 'magma-location',
      event: 'fetch_success',
      status: response.status,
      durationMs: timer.elapsedMs(),
      meta: { target, hasRemark: Boolean(remark) }
    })
    return remark
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')
    logExternalEvent({
      level: 'warn',
      service: 'magma-location',
      event: isTimeout ? 'timeout' : 'request_failed',
      durationMs: timer.elapsedMs(),
      meta: {
        target,
        ...extractErrorDetails(err)
      }
    })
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
    logExternalEvent({
      level: 'warn',
      service: 'magma-var',
      event: 'auth_invalid',
      status: 503,
      meta: { reason: 'missing_token' }
    })
    throw new MagmaUpstreamError('Token akses MAGMA API belum dikonfigurasi di server.', 503)
  }

  if (options.tokenExpiresAt && isTokenExpired(options.tokenExpiresAt, nowMs)) {
    logExternalEvent({
      level: 'warn',
      service: 'magma-var',
      event: 'auth_invalid',
      status: 503,
      meta: {
        reason: 'expired_token',
        hint: 'Run `npm run magma:gettoken` to refresh MAGMA_API_TOKEN.'
      }
    })
    throw new MagmaUpstreamError(
      'Token akses MAGMA API di server sudah kedaluwarsa. Jalankan `npm run magma:gettoken` untuk memperbarui token.',
      503
    )
  }

  const baseUrl = validateMagmaBaseUrl(options.baseUrl)

  if (
    cachedReport &&
    !options.forceRefresh &&
    nowMs - cachedReport.fetchedAtMs < SERVER_REPORT_CACHE_TTL_MS
  ) {
    logExternalEvent({
      level: 'debug',
      service: 'magma-var',
      event: 'cache_hit',
      meta: { reportId: cachedReport.report.reportId }
    })
    return cachedReport.report
  }

  if (nowMs < rateLimitUntilMs) {
    if (cachedReport && nowMs - cachedReport.fetchedAtMs < STALE_REPORT_MS) {
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'rate_limit_served_cache',
        meta: { reportId: cachedReport.report.reportId }
      })
      return cachedReport.report
    }
    const remainingSec = Math.max(1, Math.ceil((rateLimitUntilMs - nowMs) / 1000))
    logExternalEvent({
      level: 'warn',
      service: 'magma-var',
      event: 'rate_limit_blocked',
      status: 429,
      meta: { retryAfterSeconds: remainingSec }
    })
    throw new MagmaUpstreamError(
      'Batas permintaan MAGMA API tercapai. Silakan coba lagi beberapa saat lagi.',
      429,
      remainingSec
    )
  }

  if (inFlightReportPromise) {
    logExternalEvent({
      level: 'debug',
      service: 'magma-var',
      event: 'inflight_dedup'
    })
    return inFlightReportPromise
  }

  if (lastUpstreamCallMs > 0 && nowMs - lastUpstreamCallMs < MIN_POLL_COOLDOWN_MS) {
    if (cachedReport) {
      logExternalEvent({
        level: 'debug',
        service: 'magma-var',
        event: 'cooldown_served_cache',
        meta: { reportId: cachedReport.report.reportId }
      })
      return cachedReport.report
    }
    const waitSec = Math.max(1, Math.ceil((MIN_POLL_COOLDOWN_MS - (nowMs - lastUpstreamCallMs)) / 1000))
    logExternalEvent({
      level: 'warn',
      service: 'magma-var',
      event: 'cooldown_blocked',
      status: 429,
      meta: { retryAfterSeconds: waitSec }
    })
    throw new MagmaUpstreamError(
      'Permintaan ke MAGMA API terlalu cepat. Harap tunggu minimal 3 detik.',
      429,
      waitSec
    )
  }

  lastUpstreamCallMs = nowMs
  const startedWallMs = Date.now()
  const varUrl = `${baseUrl}/v2/volcano/var/${MERAPI_CODE}`
  const target = sanitizeUrlForLog(varUrl)

  const runFetch = async (): Promise<OfficialMerapiReport> => {
    const timer = createExternalTimer()
    let response: Response
    try {
      response = await fetchImpl(varUrl, {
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
      logExternalEvent({
        level: isTimeout ? 'warn' : 'error',
        service: 'magma-var',
        event: isTimeout ? 'timeout' : 'network_error',
        status: isTimeout ? 504 : 502,
        durationMs: timer.elapsedMs(),
        meta: {
          target,
          ...extractErrorDetails(err)
        }
      })
      throw new MagmaUpstreamError(
        isTimeout
          ? 'Permintaan ke MAGMA API melebihi batas waktu 8 detik.'
          : 'Gagal menghubungi server MAGMA Indonesia.',
        isTimeout ? 504 : 502
      )
    }

    if (response.status >= 300 && response.status < 400) {
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'redirect_rejected',
        status: response.status,
        durationMs: timer.elapsedMs(),
        meta: { target }
      })
      throw new MagmaUpstreamError('Server MAGMA mengembalikan redirect yang tidak diizinkan.', 502)
    }

    if (response.status === 429) {
      const retryAfter = parseRetryAfterSeconds(response.headers.get('retry-after'), nowMs)
      rateLimitUntilMs = nowMs + retryAfter * 1000
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'rate_limited',
        status: 429,
        durationMs: timer.elapsedMs(),
        meta: { target, retryAfterSeconds: retryAfter }
      })
      throw new MagmaUpstreamError(
        'MAGMA API membatasi laju permintaan sementara.',
        429,
        retryAfter
      )
    }

    if (response.status === 401 || response.status === 403) {
      const durationMs = timer.elapsedMs()
      const responsePreview = await readResponsePreviewForLog(response)
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'http_error',
        status: response.status,
        durationMs,
        meta: {
          target,
          reason: response.status === 401 ? 'expired_or_invalid_token' : 'forbidden_token',
          hint: 'Run `npm run magma:gettoken` to refresh MAGMA_API_TOKEN.',
          ...(responsePreview ? { responsePreview } : {})
        }
      })
      throw new MagmaUpstreamError(
        response.status === 401
          ? 'Token akses MAGMA API di server tidak valid atau sudah kedaluwarsa. Jalankan `npm run magma:gettoken` untuk memperbarui token.'
          : 'Akses ke MAGMA API ditolak (HTTP 403). Periksa kredensial dan token MAGMA API di server.',
        503
      )
    }

    if (!response.ok) {
      const durationMs = timer.elapsedMs()
      const responsePreview = await readResponsePreviewForLog(response)
      logExternalEvent({
        level: response.status >= 500 ? 'error' : 'warn',
        service: 'magma-var',
        event: 'http_error',
        status: response.status,
        durationMs,
        meta: {
          target,
          ...(responsePreview ? { responsePreview } : {})
        }
      })
      throw new MagmaUpstreamError(
        `MAGMA API mengembalikan status HTTP ${response.status}.`,
        response.status >= 500 ? 502 : 503
      )
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch (err) {
      logExternalEvent({
        level: 'error',
        service: 'magma-var',
        event: 'invalid_json',
        status: response.status,
        durationMs: timer.elapsedMs(),
        meta: {
          target,
          ...extractErrorDetails(err)
        }
      })
      throw new MagmaUpstreamError('Respons JSON dari MAGMA API tidak dapat dibaca.', 502)
    }

    const firstItem = extractFirstVarItem(payload)
    if (!firstItem) {
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'empty_payload',
        status: response.status,
        durationMs: timer.elapsedMs(),
        meta: { target }
      })
      throw new MagmaUpstreamError('Belum ada laporan aktivitas Gunung Merapi dari MAGMA API.', 502)
    }

    const varDurationMs = timer.elapsedMs()
    const elapsedMs = Math.max(0, Date.now() - startedWallMs)
    const remainingBudgetMs = Math.max(0, MAGMA_TIMEOUT_MS - elapsedMs)
    const locationRemark = await fetchLocationHazardRemark(baseUrl, fetchImpl, nowMs, remainingBudgetMs)
    let normalized: OfficialMerapiReport
    try {
      normalized = normalizeMagmaVarItem(firstItem, locationRemark)
    } catch (err) {
      logExternalEvent({
        level: 'warn',
        service: 'magma-var',
        event: 'schema_invalid',
        status: 502,
        durationMs: varDurationMs,
        meta: {
          target,
          reason: err instanceof Error ? err.message : 'Schema tidak valid'
        }
      })
      throw err
    }

    cachedReport = {
      report: normalized,
      fetchedAtMs: nowMs
    }

    logExternalEvent({
      level: 'info',
      service: 'magma-var',
      event: 'fetch_success',
      status: response.status,
      durationMs: varDurationMs,
      meta: {
        target,
        reportId: normalized.reportId,
        activityLevel: normalized.activityLevel
      }
    })

    return normalized
  }

  inFlightReportPromise = runFetch().finally(() => {
    inFlightReportPromise = null
  })

  return inFlightReportPromise
}
