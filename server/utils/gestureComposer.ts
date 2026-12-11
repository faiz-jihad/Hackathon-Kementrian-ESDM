import type { BisindoGestureEntry } from '../../shared/types/bisindo'
import type {
  ComposedBisindoSequence,
  ComposedFallbackItem,
  ComposedPlaybackClip,
  SemanticInterpretationPayload,
  SemanticMessageItem,
} from '../../shared/types/interpreter'
import { defaultBisindoDictionary, isGestureApprovedAndPlayable } from './bisindoDictionary'

const TRANSITION_IN_SECONDS = 0.25
const NEUTRAL_GAP_SECONDS = 0.2

const composedSequenceStore = new Map<string, ComposedBisindoSequence>()

function resolveBestApprovedMatch(
  conceptId: string,
  library: BisindoGestureEntry[],
  preferredVariant?: string
): {
  entry: BisindoGestureEntry | null
  candidateStatus: BisindoGestureEntry['validation_status'] | 'missing'
  fallbackRefVideo: string | null
  fallbackVariant: string
  reason: string
} {
  const sameConcept = library.filter(
    (item) => item.concept_id.toUpperCase() === conceptId.toUpperCase()
  )

  if (sameConcept.length === 0) {
    return {
      entry: null,
      candidateStatus: 'missing',
      fallbackRefVideo: null,
      fallbackVariant: preferredVariant || 'pending_validation',
      reason: `Konsep "${conceptId}" belum terdaftar di kamus BISINDO.`,
    }
  }

  const approvedCandidates = sameConcept.filter((item) => isGestureApprovedAndPlayable(item))
  if (approvedCandidates.length > 0) {
    if (preferredVariant?.trim()) {
      const normPref = preferredVariant.trim().toLowerCase()
      const exactVariant = approvedCandidates.find(
        (c) =>
          c.regional_variant.toLowerCase() === normPref ||
          c.region.toLowerCase() === normPref
      )
      if (exactVariant) {
        return {
          entry: exactVariant,
          candidateStatus: 'approved',
          fallbackRefVideo: exactVariant.reference_video,
          fallbackVariant: exactVariant.regional_variant,
          reason: '',
        }
      }
    }

    const firstApproved = approvedCandidates[0]!
    return {
      entry: firstApproved,
      candidateStatus: 'approved',
      fallbackRefVideo: firstApproved.reference_video,
      fallbackVariant: firstApproved.regional_variant,
      reason: '',
    }
  }

  // Pick most descriptive unapproved candidate for honest reference metadata (NEVER playback)
  const firstCandidate = sameConcept[0]!
  return {
    entry: null,
    candidateStatus: firstCandidate.validation_status,
    fallbackRefVideo: firstCandidate.reference_video,
    fallbackVariant: firstCandidate.regional_variant,
    reason: firstCandidate.animation
      ? `Entri "${firstCandidate.phrase}" berstatus "${firstCandidate.validation_status}" — belum disetujui komunitas Tuli untuk pemutaran.`
      : `Klip animasi GLB tervalidasi untuk konsep "${conceptId}" belum tersedia; menampilkan fallback teks/video jujur.`,
  }
}

export function composeGestureSequence(options: {
  reportId: string
  sourceReportId?: string | null
  semanticMessages: SemanticMessageItem[]
  dictionary?: BisindoGestureEntry[]
  regionalVariant?: string
  avatarModelUrl?: string
  saveToCache?: boolean
}): ComposedBisindoSequence {
  const library = options.dictionary || defaultBisindoDictionary.list()
  const regionalVariant = options.regionalVariant?.trim() || 'Yogyakarta / Jawa Tengah'
  const avatarModelUrl = options.avatarModelUrl || '/models/humanforge/body.glb'

  const playbackQueue: ComposedPlaybackClip[] = []
  const fallbackConcepts: ComposedFallbackItem[] = []
  const conflictWarnings: string[] = []
  const seenConcepts = new Set<string>()
  const seenAnimations = new Set<string>()

  let cursorSeconds = 0
  let clipOrder = 1
  let fallbackOrder = 1

  for (const msg of options.semanticMessages) {
    const conceptId = msg.concept_id.trim().toUpperCase()
    if (seenConcepts.has(conceptId)) {
      conflictWarnings.push(`Konsep duplikat "${conceptId}" dilewati agar antrean tidak bertabrakan.`)
      continue
    }
    seenConcepts.add(conceptId)

    const resolved = resolveBestApprovedMatch(conceptId, library, regionalVariant)
    if (!resolved.entry || !resolved.entry.animation || !resolved.entry.reference_video) {
      fallbackConcepts.push({
        order: fallbackOrder++,
        concept_id: conceptId,
        meaning: msg.meaning,
        priority: msg.priority,
        validation_status: resolved.candidateStatus,
        regional_variant: resolved.fallbackVariant,
        reference_video: resolved.fallbackRefVideo,
        reason: resolved.reason,
      })
      continue
    }

    const approved = resolved.entry
    const animPath = approved.animation!
    if (seenAnimations.has(animPath)) {
      conflictWarnings.push(
        `Aset animasi "${animPath}" muncul ganda pada konsep "${conceptId}"; disusun ulang dalam slot waktu berurutan.`
      )
    }
    seenAnimations.add(animPath)

    const duration = Math.max(0.8, approved.durationSeconds || 2.4)
    const startAt = Number(cursorSeconds.toFixed(2))
    const endAt = Number((startAt + duration).toFixed(2))

    playbackQueue.push({
      order: clipOrder++,
      concept_id: approved.concept_id,
      dictionary_entry_id: approved.id,
      phrase: approved.phrase,
      meaning: approved.meaning,
      regional_variant: approved.regional_variant,
      gloss_sequence: [...(approved.gloss_sequence || [])],
      non_manual_markers: { ...approved.non_manual_markers },
      animation: animPath,
      reference_video: approved.reference_video!,
      subtitle: msg.meaning || approved.subtitle,
      durationSeconds: duration,
      startAtSeconds: startAt,
      endAtSeconds: endAt,
      transitionInSeconds: playbackQueue.length > 0 ? TRANSITION_IN_SECONDS : 0,
      neutralGapSeconds: NEUTRAL_GAP_SECONDS,
      allow_phrase_level: approved.allow_phrase_level,
      version: approved.version || 1,
    })

    cursorSeconds = endAt + NEUTRAL_GAP_SECONDS
  }

  const totalDurationSeconds =
    playbackQueue.length > 0
      ? Number(playbackQueue[playbackQueue.length - 1]!.endAtSeconds.toFixed(2))
      : 0

  const hasApprovedPlayback = playbackQueue.length > 0
  const isFullyCovered = hasApprovedPlayback && fallbackConcepts.length === 0

  const statusSummary = isFullyCovered
    ? `${playbackQueue.length} konsep semantik tervalidasi BISINDO siap diputar pada avatar 3D.`
    : hasApprovedPlayback
      ? `${playbackQueue.length} konsep memiliki klip BISINDO tervalidasi; ${fallbackConcepts.length} konsep menggunakan fallback teks/video jujur.`
      : `Belum ada klip GLB BISINDO berstatus approved untuk ${fallbackConcepts.length} konsep laporan ini; menampilkan ringkasan bahasa Indonesia sederhana & fallback.`

  const sequence: ComposedBisindoSequence = {
    sequence_id: `seq_${options.reportId}`,
    report_id: options.reportId,
    source_report_id: options.sourceReportId ?? options.reportId,
    avatar_model_url: avatarModelUrl,
    regional_variant: regionalVariant,
    total_duration_seconds: totalDurationSeconds,
    has_approved_playback: hasApprovedPlayback,
    is_fully_covered: isFullyCovered,
    status_summary: statusSummary,
    playback_queue: playbackQueue,
    fallback_concepts: fallbackConcepts,
    conflict_warnings: conflictWarnings,
    composed_at: new Date().toISOString(),
  }

  if (options.saveToCache !== false) {
    composedSequenceStore.set(sequence.sequence_id, sequence)
    composedSequenceStore.set(options.reportId, sequence)
  }

  return sequence
}

export function composeFromInterpretation(
  interpretation: SemanticInterpretationPayload,
  options?: {
    dictionary?: BisindoGestureEntry[]
    regionalVariant?: string
    saveToCache?: boolean
  }
): ComposedBisindoSequence {
  return composeGestureSequence({
    reportId: interpretation.source_report_id || 'MER-LATEST',
    sourceReportId: interpretation.source_report_id,
    semanticMessages: interpretation.semantic_messages,
    dictionary: options?.dictionary,
    regionalVariant: options?.regionalVariant,
    saveToCache: options?.saveToCache,
  })
}

export function getCachedComposedSequence(id: string): ComposedBisindoSequence | null {
  return composedSequenceStore.get(id) || composedSequenceStore.get(`seq_${id}`) || null
}

export function getCachedSequenceCount(): number {
  const uniqueIds = new Set<string>()
  for (const seq of composedSequenceStore.values()) {
    uniqueIds.add(seq.sequence_id)
  }
  return uniqueIds.size
}
