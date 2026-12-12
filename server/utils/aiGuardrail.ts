import type {
  ActivityLevel,
  OfficialMerapiReport,
  PointIcon,
  SimplifiedPoint
} from '../../shared/types/merapi'

const ALLOWED_ICONS = new Set<PointIcon>(['volcano', 'activity', 'wind', 'shield', 'info'])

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
  1: [/\blevel\s*(?:i|1)\b/i, /\bstatus\s+normal\b/i],
  2: [/\blevel\s*(?:ii|2)\b/i, /\bwaspada\b/i],
  3: [/\blevel\s*(?:iii|3)\b/i, /\bsiaga\b/i],
  4: [/\blevel\s*(?:iv|4)\b/i, /\bawas\b/i]
}

const CONTRADICTORY_CLAIMS: RegExp[] = [
  /\bstatus\s+(?:turun|naik|berubah|diturunkan|dinaikkan)\b/i,
  /\b(?:turun|naik)\s+(?:ke|menjadi)\s+level\b/i,
  /\baman\s+(?:untuk\s+)?didekati\b/i,
  /\bboleh\s+(?:mendekat|mendekati|masuk|beraktivitas\s+di)\s+(?:kawah|zona\s+bahaya|daerah\s+bahaya|radius)\b/i,
  /\babaikan\s+(?:rekomendasi|imbauan|larangan|peringatan)\b/i,
  /\btidak\s+perlu\s+(?:waspada|mengungsi|khawatir|mematuhi)\b/i,
  /\bbebas\s+beraktivitas\s+di\s+(?:kawah|puncak|zona\s+bahaya)\b/i,
  /\btidak\s+berbahaya\b/i
]

export type GuardrailValidationResult =
  | { ok: true; points: SimplifiedPoint[] }
  | { ok: false; reason: string }

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim()
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return fenceMatch?.[1] ? fenceMatch[1].trim() : trimmed
}

function countSentences(text: string): number {
  const segments = text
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
  }

  if (!Array.isArray(obj.points) || obj.points.length === 0 || obj.points.length > 5) {
    return { ok: false, reason: 'Jumlah poin penjelasan AI harus antara 1 sampai 5.' }
  }

  const validatedPoints: SimplifiedPoint[] = []

  for (const rawPoint of obj.points) {
    if (!rawPoint || typeof rawPoint !== 'object' || Array.isArray(rawPoint)) {
      return { ok: false, reason: 'Format item poin AI tidak valid.' }
    }

    const point = rawPoint as Record<string, unknown>
    const icon = typeof point.icon === 'string' ? (point.icon.trim() as PointIcon) : 'info'
    const normalizedIcon: PointIcon = ALLOWED_ICONS.has(icon) ? icon : 'info'

    if (typeof point.label !== 'string' || typeof point.text !== 'string') {
      return { ok: false, reason: 'Field label atau text pada poin AI tidak valid.' }
    }

    const label = point.label.trim()
    const text = point.text.trim()

    if (!label || !text) {
      return { ok: false, reason: 'Label atau isi poin AI tidak boleh kosong.' }
    }

    if (label.length > 90 || text.length > 300) {
      return { ok: false, reason: 'Panjang kalimat poin AI melebihi batas ringkas.' }
    }

    if (countSentences(text) > 2) {
      return { ok: false, reason: 'Setiap poin AI maksimal 2 kalimat ringkas.' }
    }

    const combined = `${label} ${text}`
    if (containsConflictingLevel(combined, official.activityLevel)) {
      return {
        ok: false,
        reason: 'Keluaran AI menyebut level aktivitas yang berbeda dari status resmi PVMBG.'
      }
    }

    if (CONTRADICTORY_CLAIMS.some((pattern) => pattern.test(combined))) {
      return {
        ok: false,
        reason: 'Keluaran AI mengandung klaim yang bertentangan dengan rekomendasi resmi PVMBG.'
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
