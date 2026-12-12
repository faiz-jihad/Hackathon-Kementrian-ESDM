import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type { MerapiReportBundle, SimplifiedPoint } from '../../shared/types/merapi'
import { hasSimplifiedGuidancePoints } from '../composables/useOfficialReportPresentation.ts'

export const DEFAULT_TTS_CHUNK_MAX_LENGTH = 180

export interface TtsVoiceDescriptor {
  voiceURI: string
  name: string
  lang: string
  localService: boolean
  default?: boolean
}

const HIGH_QUALITY_INDONESIAN_VOICE_HINT = /\b(?:natural|neural|google\s+bahasa\s+indonesia|gadis|ardi|online)\b/i
const INDONESIAN_NAME_HINT = /\b(?:indonesia|indonesian|bahasa indonesia)\b/i

function ensureSentenceEnding(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) {
    return ''
  }
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

function formatPointBlocks(points: SimplifiedPoint[]): string[] {
  return points.map((point, index) => {
    const cleanLabel = point.label.trim().replace(/[.:]+$/, '')
    const cleanText = ensureSentenceEnding(point.text)
    return `Poin ${index + 1}, ${cleanLabel}. ${cleanText}`
  })
}

function formatRecommendationBlocks(rawRecommendations: string): string[] {
  return rawRecommendations
    .split(/\r?\n/)
    .map((line) => ensureSentenceEnding(line))
    .filter(Boolean)
}

/**
 * Normalize Indonesian volcanology text so Web Speech voices read acronyms,
 * Roman numerals, time ranges, units, and dash ranges naturally.
 */
export function normalizeIndonesianSpeechText(rawText: string): string {
  const collapsed = rawText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (!collapsed) {
    return ''
  }

  return collapsed
    .replace(/awan panas guguran\s*\(\s*APG\s*\)/gi, 'awan panas guguran')
    .replace(/kawasan rawan bencana\s*\(\s*KRB\s*\)/gi, 'kawasan rawan bencana')
    .replace(/\bAPG\b/g, 'awan panas guguran')
    .replace(/\bKRB\b/g, 'Kawasan Rawan Bencana')
    .replace(/\bMAGMA\b/g, 'Magma')
    .replace(/\bPVMBG\b/g, 'P V M B G')
    .replace(/\bBPPTKG\b/g, 'B P P T K G')
    .replace(/\bESDM\b/g, 'E S D M')
    .replace(/\bLevel\s+IV\b/gi, 'Level 4')
    .replace(/\bLevel\s+III\b/gi, 'Level 3')
    .replace(/\bLevel\s+II\b/gi, 'Level 2')
    .replace(/\bLevel\s+I\b/gi, 'Level 1')
    .replace(/\b(Level\s+[1-4])\s*\(([^)]+)\)/gi, '$1, $2')
    .replace(
      /(?:\bpukul\s+)?(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})\s*WIB\b/gi,
      'pukul $1 sampai $2 Waktu Indonesia Barat'
    )
    .replace(/(?:\bpukul\s+)?(\d{1,2}:\d{2})\s*WIB\b/gi, 'pukul $1 Waktu Indonesia Barat')
    .replace(/\s*\(\s*WIB\s*\)/gi, ', Waktu Indonesia Barat')
    .replace(/\bWIB\b/g, 'Waktu Indonesia Barat')
    .replace(/\bWITA\b/g, 'Waktu Indonesia Tengah')
    .replace(/\bWIT\b/g, 'Waktu Indonesia Timur')
    .replace(/(?<![\d-])(\d+(?:[.,]\d+)?)\s*[–—-]\s*(\d+(?:[.,]\d+)?)(?![\d-])/g, '$1 sampai $2')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+–\s+/g, ', ')
    .replace(/([A-Za-zÀ-ÿ])–([A-Za-zÀ-ÿ])/g, '$1 hingga $2')
    .replace(/(\d)\s*°\s*C\b/gi, '$1 derajat Celsius')
    .replace(/(\d)\s*°/g, '$1 derajat')
    .replace(/(\d)\s*mdpl\b/gi, '$1 meter di atas permukaan laut')
    .replace(/(\d)\s*km\b/gi, '$1 kilometer')
    .replace(/(\d)\s*mm\b/gi, '$1 milimeter')
    .replace(/(\d)\s*cm\b/gi, '$1 sentimeter')
    .replace(/(\d)\s*m\b/g, '$1 meter')
    .replace(/(\d)\s*%/g, '$1 persen')
    .replace(
      /(^|[:;,.!?]\s*|\s+)\(([^)]+)\)(?=\s+[A-Za-zÀ-ÿ0-9])/g,
      (_, prefix: string, inner: string) =>
        prefix === '' || /[:;,.!?]\s*$/.test(prefix) ? `${prefix}${inner}, ` : `, ${inner}, `
    )
    .replace(/(^|[:;,.!?]\s*|\s+)\(([^)]+)\)/g, (_, prefix: string, inner: string) =>
      prefix === '' || /[:;,.!?]\s*$/.test(prefix) ? `${prefix}${inner}` : `, ${inner}`
    )
    .replace(/,\s*,+/g, ',')
    .replace(/,\s*\./g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function packSegments(segments: string[], limit: number): string[] {
  const packed: string[] = []
  let buffer = ''

  for (const segment of segments) {
    const cleaned = segment.trim()
    if (!cleaned) {
      continue
    }
    if (!buffer) {
      buffer = cleaned
    } else if (buffer.length + 1 + cleaned.length <= limit) {
      buffer = `${buffer} ${cleaned}`
    } else {
      packed.push(buffer)
      buffer = cleaned
    }
  }

  if (buffer) {
    packed.push(buffer)
  }

  return packed
}

function splitLongSentence(sentence: string, limit: number): string[] {
  const clauses = sentence
    .split(/(?<=[,;:])\s+(?=\S)/)
    .map((part) => part.trim())
    .filter(Boolean)

  if (clauses.length > 1) {
    const result: string[] = []
    let buffer = ''

    const flushBuffer = () => {
      if (buffer) {
        result.push(buffer)
        buffer = ''
      }
    }

    for (const clause of clauses) {
      if (clause.length > limit) {
        flushBuffer()
        result.push(...packSegments(clause.split(/\s+/), limit))
        continue
      }
      if (!buffer) {
        buffer = clause
      } else if (buffer.length + 1 + clause.length <= limit) {
        buffer = `${buffer} ${clause}`
      } else {
        flushBuffer()
        buffer = clause
      }
    }
    flushBuffer()
    return result
  }

  return packSegments(sentence.split(/\s+/), limit)
}

/**
 * Split Indonesian narration into bounded chunks along sentence and clause boundaries
 * to prevent Chromium's long-utterance cutoff while keeping numbered list items intact.
 */
export function splitIndonesianSpeechChunks(
  text: string,
  maxLength = DEFAULT_TTS_CHUNK_MAX_LENGTH
): string[] {
  const trimmed = text.trim()
  if (!trimmed) {
    return []
  }

  const limit = Math.max(40, Math.floor(maxLength))
  const rawSentences = trimmed
    .split(/(?<=[.!?])\s+(?=\S)/)
    .map((part) => part.trim())
    .filter(Boolean)

  const sentences: string[] = []
  for (let i = 0; i < rawSentences.length; i += 1) {
    const current = rawSentences[i]
    if (/^\d+\.$/.test(current) && i + 1 < rawSentences.length) {
      sentences.push(`${current} ${rawSentences[i + 1]}`)
      i += 1
    } else {
      sentences.push(current)
    }
  }

  const chunks: string[] = []
  let buffer = ''

  const flushBuffer = () => {
    if (buffer) {
      chunks.push(buffer)
      buffer = ''
    }
  }

  for (const sentence of sentences) {
    if (sentence.length > limit) {
      flushBuffer()
      chunks.push(...splitLongSentence(sentence, limit))
      continue
    }

    if (!buffer) {
      buffer = sentence
    } else if (buffer.length + 1 + sentence.length <= limit) {
      buffer = `${buffer} ${sentence}`
    } else {
      flushBuffer()
      buffer = sentence
    }
  }

  flushBuffer()
  return chunks
}

/** Build ordered, normalized, chunked Indonesian speech segments for a report bundle. */
export function buildMerapiSpeechChunks(
  bundle: MerapiReportBundle,
  maxLength = DEFAULT_TTS_CHUNK_MAX_LENGTH
): string[] {
  const { official, explanation } = bundle
  const hasSimplifiedGuidance = hasSimplifiedGuidancePoints(explanation)

  const hazardText = official.hazardPotential?.trim() ?? ''
  const hasHazard = Boolean(hazardText && hazardText !== EMPTY_OPTIONAL_TEXT)
  const recommendationBlocks = formatRecommendationBlocks(official.recommendations)

  const sectionTwoBlocks = hasSimplifiedGuidance
    ? [
        'Bahaya dan langkah aman, ringkasan dari laporan resmi PVMBG.',
        ...formatPointBlocks(explanation.guidance.points)
      ]
    : [
        ...(hasHazard ? [`Potensi bahaya resmi: ${ensureSentenceEnding(hazardText)}`] : []),
        ...(recommendationBlocks.length > 0
          ? ['Rekomendasi resmi PVMBG.', ...recommendationBlocks]
          : [])
      ]

  const observationNotice = explanation.notice?.trim()
    ? [ensureSentenceEnding(explanation.notice)]
    : []

  const rawBlocks = [
    `${official.volcanoName}. Status resmi saat ini: ${official.activityStatusLabel}.`,
    ...sectionTwoBlocks,
    'Kondisi gunung hari ini.',
    ...observationNotice,
    ...formatPointBlocks(explanation.points),
    `Sumber data: ${official.sourceLabel}. Waktu laporan: ${official.reportTimeWib}.`,
    ensureSentenceEnding(official.disclaimer)
  ]

  const chunks: string[] = []
  for (const block of rawBlocks) {
    const normalized = normalizeIndonesianSpeechText(block)
    if (!normalized) {
      continue
    }
    chunks.push(...splitIndonesianSpeechChunks(normalized, maxLength))
  }

  return chunks
}

/** Build the complete normalized Indonesian speech text for server neural TTS synthesis. */
export function buildMerapiSpeechText(bundle: MerapiReportBundle): string {
  return buildMerapiSpeechChunks(bundle, 1000).join(' ')
}

/** Synchronous FNV-1a 32-bit hex hash to validate cached audio matches the active report text. */
export function computeTtsTextHash(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function normalizeVoiceLang(lang: string): string {
  return lang.trim().replace(/_/g, '-').toLowerCase()
}

export function isIndonesianVoice(voice: TtsVoiceDescriptor): boolean {
  const lang = normalizeVoiceLang(voice.lang || '')
  if (
    lang === 'id' ||
    lang.startsWith('id-') ||
    lang === 'in-id' ||
    lang === 'ind' ||
    lang.startsWith('ind-')
  ) {
    return true
  }
  return INDONESIAN_NAME_HINT.test(voice.name || '')
}

function scoreIndonesianVoice(voice: TtsVoiceDescriptor, isOnline: boolean): number {
  const lang = normalizeVoiceLang(voice.lang || '')
  let score = 0

  if (lang === 'id-id' || lang === 'in-id') {
    score += 40
  } else if (lang === 'id' || lang.startsWith('id-') || lang === 'ind' || lang.startsWith('ind-')) {
    score += 25
  } else {
    score += 10
  }

  if (isOnline) {
    if (HIGH_QUALITY_INDONESIAN_VOICE_HINT.test(voice.name || '')) {
      score += 30
    }
    if (voice.localService) {
      score += 15
    }
  } else {
    score += voice.localService ? 50 : -40
  }

  if (voice.default) {
    score += 5
  }

  return score
}

/** Return Indonesian voices sorted by suitability for the current connectivity state. */
export function getIndonesianVoices<T extends TtsVoiceDescriptor>(
  voices: readonly T[],
  isOnline = true
): T[] {
  return voices
    .filter((voice) => isIndonesianVoice(voice))
    .slice()
    .sort((a, b) => {
      const scoreDiff = scoreIndonesianVoice(b, isOnline) - scoreIndonesianVoice(a, isOnline)
      if (scoreDiff !== 0) {
        return scoreDiff
      }
      const nameDiff = a.name.localeCompare(b.name, 'id')
      if (nameDiff !== 0) {
        return nameDiff
      }
      return a.voiceURI.localeCompare(b.voiceURI)
    })
}

export function pickPreferredIndonesianVoice<T extends TtsVoiceDescriptor>(
  voices: readonly T[],
  options: { isOnline: boolean; preferredVoiceURI?: string | null }
): {
  voice: T | null
  indonesianVoices: T[]
  fellBackToLocal: boolean
} {
  const indonesianVoices = getIndonesianVoices(voices, options.isOnline)
  const preferredURI = options.preferredVoiceURI?.trim() || ''

  if (preferredURI) {
    const preferred = indonesianVoices.find((voice) => voice.voiceURI === preferredURI)
    if (preferred) {
      if (options.isOnline || preferred.localService) {
        return {
          voice: preferred,
          indonesianVoices,
          fellBackToLocal: false
        }
      }
      const localFallback = indonesianVoices.find((voice) => voice.localService)
      if (localFallback) {
        return {
          voice: localFallback,
          indonesianVoices,
          fellBackToLocal: true
        }
      }
    }
  }

  return {
    voice: indonesianVoices[0] ?? null,
    indonesianVoices,
    fellBackToLocal: false
  }
}
