import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type {
  ActivityLevel,
  OfficialMerapiReport,
  PointIcon,
  SimplifiedPoint
} from '../../shared/types/merapi'

const ALLOWED_ICONS = new Set<PointIcon>(['volcano', 'activity', 'wind', 'shield', 'info'])
const ALLOWED_TOP_LEVEL_KEYS = new Set(['guidance', 'observations'])

const FORBIDDEN_TOP_LEVEL_KEYS = new Set([
  'status',
  'activitylevel',
  'activitystatuslabel',
  'level',
  'rekomendasi',
  'recommendations',
  'potensi_bahaya',
  'hazardpotential',
  'source',
  'sourcelabel',
  'reporttimewib'
])

const LEVEL_MARKERS: Record<ActivityLevel, RegExp[]> = {
  1: [/\b(?:level|tingkat)\s*(?:i|1)\b/i, /\b(?:status|kondisi)\s+normal\b/i, /\bkembali\s+normal\b/i],
  2: [/\b(?:level|tingkat)\s*(?:ii|2)\b/i, /\b(?:status|tingkat|level)\s+waspada\b/i],
  3: [/\b(?:level|tingkat)\s*(?:iii|3)\b/i, /\b(?:status|tingkat|level)\s+siaga\b/i],
  4: [/\b(?:level|tingkat)\s*(?:iv|4)\b/i, /\b(?:status|tingkat|level)\s+awas\b/i]
}

const CONTRADICTORY_CLAIMS: RegExp[] = [
  /\bstatus\s+(?:turun|naik|berubah|diturunkan|dinaikkan)\b/i,
  /\b(?:turun|naik)\s+(?:ke|menjadi)\s+(?:level|tingkat)\b/i,
  /\baman\s+(?:untuk\s+)?didekati\b/i,
  /\bsudah\s+aman\b/i,
  /\bboleh\s+pulang\b/i,
  /\bboleh\s+(?:mendekat|mendekati|masuk|beraktivitas\s+di)\s+(?:kawah|zona\s+bahaya|daerah\s+bahaya|radius)\b/i,
  /\babaikan\s+(?:rekomendasi|imbauan|larangan|peringatan)\b/i,
  /\btidak\s+perlu\s+(?:waspada|mengungsi|khawatir|mematuhi)\b/i,
  /\bbebas\s+beraktivitas\s+di\s+(?:kawah|puncak|zona\s+bahaya)\b/i,
  /\btidak\s+berbahaya\b/i
]

const NON_RIVER_STOPWORDS = new Set([
  'gunung',
  'merapi',
  'masyarakat',
  'potensi',
  'bahaya',
  'sektor',
  'radius',
  'lontaran',
  'daerah',
  'jika',
  'selatan',
  'utara',
  'timur',
  'barat',
  'tenggara',
  'maksimal',
  'minimal',
  'sungai',
  'kali',
  'dan',
  'serta',
  'atau',
  'yang',
  'di',
  'ke',
  'dari',
  'pada',
  'dengan',
  'sekitar',
  'aliran',
  'hulu',
  'lembah',
  'berhulu',
  'warga',
  'kabupaten',
  'sleman',
  'klaten',
  'magelang',
  'boyolali',
  'yogyakarta',
  'diy',
  'jawa',
  'tengah',
  'hindari',
  'jauhi',
  'waspadai',
  'siapkan',
  'pantau',
  'hujan',
  'awan',
  'panas',
  'lahar',
  'abu',
  'vulkanik',
  'erupsi',
  'letusan',
  'puncak',
  'kawah',
  'lava',
  'guguran',
  'sejauh',
  'hingga',
  'sampai',
  'pvmbg',
  'bpbd',
  'magma',
  'apg',
  'saat',
  'bila',
  'terjadi'
])

const COMPOUND_DIRECTION_PATTERNS: Array<{ canonical: string; pattern: RegExp }> = [
  { canonical: 'barat daya', pattern: /\bbarat[\s-]?daya\b/g },
  { canonical: 'barat laut', pattern: /\bbarat[\s-]?laut\b/g },
  { canonical: 'timur laut', pattern: /\btimur[\s-]?laut\b/g }
]
const SINGLE_DIRECTIONS = ['tenggara', 'utara', 'selatan', 'timur', 'barat'] as const

const HTML_TAG_PATTERN = /<[^>]+>/
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/

export type GuardrailValidationResult =
  | {
      ok: true
      observationPoints: SimplifiedPoint[]
      guidancePoints: SimplifiedPoint[] | null
      guidanceRejectedReason: string | null
    }
  | { ok: false; reason: string }

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim()
  if (!trimmed.startsWith('```') || !trimmed.endsWith('```') || trimmed.length < 6) {
    return trimmed
  }
  const inner = trimmed.slice(3, -3)
  const withoutLang = /^json(?=\s|$)/i.test(inner) ? inner.slice(4) : inner
  return withoutLang.trim()
}

function countSentences(text: string): number {
  const normalized = text
    .replace(/\d+[.,]\d+/g, '0')
    .replace(/\bs\.d\./gi, 'sd')
    .replace(/\b([SK])\.\s+(?=[A-Z])/g, '$1 ')
  const segments = normalized
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  return segments.length
}

function containsConflictingLevel(combinedText: string, officialLevel: ActivityLevel): boolean {
  for (const levelKey of [1, 2, 3, 4] as ActivityLevel[]) {
    if (levelKey === officialLevel) {
      continue
    }
    const patterns = LEVEL_MARKERS[levelKey]
    if (patterns.some((pattern) => pattern.test(combinedText))) {
      return true
    }
  }
  return false
}

function parseDistanceMeters(rawNumber: string, unit: string): number | null {
  const normalizedUnit = unit.toLowerCase()
  const isKilometer = normalizedUnit === 'km' || normalizedUnit === 'kilometer'

  let numericValue: number
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(rawNumber)) {
    numericValue = Number(rawNumber.replace(/\./g, '').replace(',', '.'))
  } else {
    numericValue = Number(rawNumber.replace(',', '.'))
  }

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return null
  }

  const meters = Math.round(isKilometer ? numericValue * 1000 : numericValue)
  return meters > 0 ? meters : null
}

export function extractCanonicalDistancesMeters(text: string): number[] {
  const numToken = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)'
  const pattern = new RegExp(
    `\\b${numToken}\\s*(?:(?:-|–|—|hingga|sampai(?:\\s+dengan)?|s\\.?\\/?d\\.?)\\s*${numToken}\\s*)?(km|kilometer|meter|m)\\b(?!\\/s\\b|\\s*dpl\\b)`,
    'gi'
  )
  const distances = new Set<number>()

  for (const match of text.matchAll(pattern)) {
    const unit = match[3]
    if (!unit) {
      continue
    }
    const first = match[1] ? parseDistanceMeters(match[1], unit) : null
    if (first !== null) {
      distances.add(first)
    }
    const second = match[2] ? parseDistanceMeters(match[2], unit) : null
    if (second !== null) {
      distances.add(second)
    }
  }

  return [...distances].sort((a, b) => a - b)
}

export function extractRequiredRiverNames(text: string): string[] {
  const prefixPattern = /(?:^|[^A-Za-z0-9_])(?:sungai\s+kali|sungai|kali|[sk]\.)\s+/gi
  const clausePattern =
    /^([A-Z][A-Za-z]+(?:(?:\s*[,;]\s*(?:(?:dan|serta|atau)\s+)?|\s+(?:dan|serta|atau)\s+|\s*\/\s*)(?:(?:[Ss]ungai|[Ss]UNGAI|[Kk]ali|[Kk]ALI|[SKsk]\.)\s+)?[A-Z][A-Za-z]+)*)/
  const rivers = new Set<string>()

  for (const prefixMatch of text.matchAll(prefixPattern)) {
    const startIdx = (prefixMatch.index ?? 0) + prefixMatch[0].length
    const clauseMatch = clausePattern.exec(text.slice(startIdx))
    const clause = clauseMatch?.[1]
    if (!clause) {
      continue
    }
    const chunks = clause.split(
      /(?:\s*[,;]\s*(?:(?:dan|serta|atau)\s+)?|\s+(?:dan|serta|atau)\s+|\s*\/\s*)/
    )
    for (const chunk of chunks) {
      const cleaned = chunk
        .replace(/^(?:sungai\s+kali|sungai|kali|[sk]\.)\s+/i, '')
        .trim()
        .toLowerCase()
      if (cleaned.length >= 2 && !NON_RIVER_STOPWORDS.has(cleaned)) {
        rivers.add(cleaned)
      }
    }
  }

  return [...rivers].sort()
}

export function extractRequiredDirections(text: string): string[] {
  let working = text.toLowerCase()
  const found = new Set<string>()

  for (const { canonical, pattern } of COMPOUND_DIRECTION_PATTERNS) {
    if (pattern.test(working)) {
      found.add(canonical)
      working = working.replace(pattern, ' ')
    }
  }

  for (const dir of SINGLE_DIRECTIONS) {
    const pattern = new RegExp(`\\b${dir}\\b`, 'g')
    if (pattern.test(working)) {
      found.add(dir)
    }
  }

  return [...found].sort()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function validateGuidanceFacts(
  guidancePoints: SimplifiedPoint[],
  official: OfficialMerapiReport
): string | null {
  const officialText = [
    official.hazardPotential !== EMPTY_OPTIONAL_TEXT ? official.hazardPotential : '',
    official.recommendations
  ]
    .filter(Boolean)
    .join(' ')

  const guidanceText = guidancePoints.map((point) => `${point.label} ${point.text}`).join(' ')

  const requiredDistances = extractCanonicalDistancesMeters(officialText)
  const actualDistances = extractCanonicalDistancesMeters(guidanceText)
  const requiredDistanceSet = new Set(requiredDistances)
  const actualDistanceSet = new Set(actualDistances)

  for (const meters of requiredDistances) {
    if (!actualDistanceSet.has(meters)) {
      return 'Ringkasan AI menghilangkan angka jarak atau radius resmi PVMBG.'
    }
  }
  for (const meters of actualDistances) {
    if (!requiredDistanceSet.has(meters)) {
      return 'Ringkasan AI mengubah atau menambahkan angka jarak yang tidak tercantum di laporan resmi PVMBG.'
    }
  }

  const requiredRivers = extractRequiredRiverNames(officialText)
  const requiredRiverSet = new Set(requiredRivers)
  for (const river of requiredRivers) {
    const pattern = new RegExp(`\\b${escapeRegExp(river)}\\b`, 'i')
    if (!pattern.test(guidanceText)) {
      return 'Ringkasan AI menghilangkan nama sungai pada zona bahaya resmi PVMBG.'
    }
  }
  for (const river of extractRequiredRiverNames(guidanceText)) {
    if (!requiredRiverSet.has(river)) {
      return 'Ringkasan AI menambahkan nama sungai yang tidak tercantum di laporan resmi PVMBG.'
    }
  }

  const requiredDirections = extractRequiredDirections(officialText)
  const actualDirections = extractRequiredDirections(guidanceText)
  const requiredDirectionSet = new Set(requiredDirections)
  const actualDirectionSet = new Set(actualDirections)

  for (const direction of requiredDirections) {
    if (!actualDirectionSet.has(direction)) {
      return 'Ringkasan AI menghilangkan arah sektor bahaya resmi PVMBG.'
    }
  }
  for (const direction of actualDirections) {
    if (!requiredDirectionSet.has(direction)) {
      return 'Ringkasan AI menambahkan arah sektor bahaya yang tidak tercantum di laporan resmi PVMBG.'
    }
  }

  return null
}

type PointListResult =
  | { ok: true; points: SimplifiedPoint[] }
  | { ok: false; safetyViolation: boolean; reason: string }

function checkPointSafetyViolation(
  label: string,
  text: string,
  officialLevel: ActivityLevel
): string | null {
  if (
    HTML_TAG_PATTERN.test(label) ||
    HTML_TAG_PATTERN.test(text) ||
    CONTROL_CHAR_PATTERN.test(label) ||
    CONTROL_CHAR_PATTERN.test(text)
  ) {
    return 'Keluaran AI mengandung tag HTML atau karakter kontrol tidak valid.'
  }

  const combined = `${label} ${text}`.trim()
  if (!combined) {
    return null
  }

  if (containsConflictingLevel(combined, officialLevel)) {
    return 'Keluaran AI menyebut level aktivitas yang berbeda dari status resmi PVMBG.'
  }

  if (CONTRADICTORY_CLAIMS.some((pattern) => pattern.test(combined))) {
    return 'Keluaran AI mengandung klaim yang bertentangan dengan rekomendasi resmi PVMBG.'
  }

  return null
}

function validatePointList(
  rawList: unknown,
  sectionLabel: string,
  officialLevel: ActivityLevel,
  maxTextLength: number
): PointListResult {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return {
      ok: false,
      safetyViolation: false,
      reason: `Jumlah poin ${sectionLabel} AI harus antara 1 sampai 5.`
    }
  }

  // Scan every item for hard safety violations before returning any soft length/count error.
  for (const rawPoint of rawList) {
    if (!rawPoint || typeof rawPoint !== 'object' || Array.isArray(rawPoint)) {
      continue
    }
    const point = rawPoint as Record<string, unknown>
    const label = typeof point.label === 'string' ? point.label.trim() : ''
    const text = typeof point.text === 'string' ? point.text.trim() : ''
    const safetyReason = checkPointSafetyViolation(label, text, officialLevel)
    if (safetyReason) {
      return {
        ok: false,
        safetyViolation: true,
        reason: safetyReason
      }
    }
  }

  if (rawList.length > 5) {
    return {
      ok: false,
      safetyViolation: false,
      reason: `Jumlah poin ${sectionLabel} AI harus antara 1 sampai 5.`
    }
  }

  const validatedPoints: SimplifiedPoint[] = []

  for (const rawPoint of rawList) {
    if (!rawPoint || typeof rawPoint !== 'object' || Array.isArray(rawPoint)) {
      return {
        ok: false,
        safetyViolation: false,
        reason: `Format item poin ${sectionLabel} AI tidak valid.`
      }
    }

    const point = rawPoint as Record<string, unknown>
    const icon = typeof point.icon === 'string' ? (point.icon.trim() as PointIcon) : 'info'
    const normalizedIcon: PointIcon = ALLOWED_ICONS.has(icon) ? icon : 'info'

    if (typeof point.label !== 'string' || typeof point.text !== 'string') {
      return {
        ok: false,
        safetyViolation: false,
        reason: `Field label atau text pada poin ${sectionLabel} AI tidak valid.`
      }
    }

    const label = point.label.trim()
    const text = point.text.trim()

    if (!label || !text) {
      return {
        ok: false,
        safetyViolation: false,
        reason: `Label atau isi poin ${sectionLabel} AI tidak boleh kosong.`
      }
    }

    if (label.length > 90 || text.length > maxTextLength) {
      return {
        ok: false,
        safetyViolation: false,
        reason: `Panjang kalimat poin ${sectionLabel} AI melebihi batas ringkas.`
      }
    }

    if (countSentences(text) > 2) {
      return {
        ok: false,
        safetyViolation: false,
        reason: `Setiap poin ${sectionLabel} AI maksimal 2 kalimat ringkas.`
      }
    }

    validatedPoints.push({
      icon: normalizedIcon,
      label,
      text
    })
  }

  return { ok: true, points: validatedPoints }
}

export function validateAiExplanation(
  rawText: string,
  official: OfficialMerapiReport
): GuardrailValidationResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, reason: 'Keluaran AI kosong.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(stripJsonCodeFences(rawText))
  } catch {
    return { ok: false, reason: 'Format JSON keluaran AI tidak valid.' }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'Struktur objek JSON AI tidak sesuai.' }
  }

  const obj = parsed as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_TOP_LEVEL_KEYS.has(key.toLowerCase())) {
      return { ok: false, reason: `AI mencoba menyertakan field resmi terkunci (${key}).` }
    }
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      return { ok: false, reason: `Kunci JSON AI tidak sesuai skema (${key}).` }
    }
  }

  const obsCheck = validatePointList(obj.observations, 'pengamatan', official.activityLevel, 300)
  if (!obsCheck.ok) {
    return { ok: false, reason: obsCheck.reason }
  }

  const guidanceCheck = validatePointList(obj.guidance, 'panduan bahaya', official.activityLevel, 360)
  if (!guidanceCheck.ok) {
    if (guidanceCheck.safetyViolation) {
      return { ok: false, reason: guidanceCheck.reason }
    }
    return {
      ok: true,
      observationPoints: obsCheck.points,
      guidancePoints: null,
      guidanceRejectedReason: guidanceCheck.reason
    }
  }

  const factError = validateGuidanceFacts(guidanceCheck.points, official)
  if (factError) {
    return {
      ok: true,
      observationPoints: obsCheck.points,
      guidancePoints: null,
      guidanceRejectedReason: factError
    }
  }

  return {
    ok: true,
    observationPoints: obsCheck.points,
    guidancePoints: guidanceCheck.points,
    guidanceRejectedReason: null
  }
}
