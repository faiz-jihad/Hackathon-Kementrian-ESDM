import type {
  BisindoApprovedClip,
  BisindoGestureEntry,
  BisindoSequenceMapping,
  BisindoSequenceSegment,
  BisindoUnavailablePhrase,
  BisindoValidationChecklist,
  BisindoValidationStatus,
  BisindoValidatorMetadata,
} from '../../shared/types/bisindo'
import type { AiExplanationPayload, OfficialMerapiReport } from '../../shared/types/merapi'
import {
  contextualizePhraseSubtitle,
  extractTargetPhrasesForReport,
} from '../../shared/utils/bisindoSequence'
import {
  defaultBisindoDictionary,
  isGestureApprovedAndPlayable,
} from './bisindoDictionary'

export function getBisindoGestureLibrary(): BisindoGestureEntry[] {
  return defaultBisindoDictionary.list()
}

export { extractTargetPhrasesForReport, isGestureApprovedAndPlayable }

export function mapReportToBisindoSequence(
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null,
  library?: BisindoGestureEntry[],
  avatarModelUrl: string | null = '/models/humanforge/body.glb'
): BisindoSequenceMapping {
  const entries = library || defaultBisindoDictionary.list()
  const targetPhrases = extractTargetPhrasesForReport(report, explanation)
  const approvedClips: BisindoApprovedClip[] = []
  const sequenceSegments: BisindoSequenceSegment[] = []
  const unavailablePhrases: BisindoUnavailablePhrase[] = []

  let orderCounter = 1
  for (const phrase of targetPhrases) {
    const entry = entries.find((g) => g.phrase.toUpperCase() === phrase.toUpperCase())
    const subtitle = contextualizePhraseSubtitle(
      phrase,
      entry?.subtitle || `Informasi ${phrase.toLowerCase()}.`,
      report,
      explanation
    )

    if (!entry) {
      sequenceSegments.push({
        id: `bisindo_unregistered_${orderCounter}`,
        phrase,
        animation: null,
        durationSeconds: 2.5,
        order: orderCounter,
        subtitle,
        validation_status: 'draft',
        isValidated: false,
      })
      unavailablePhrases.push({
        phrase,
        subtitle,
        validation_status: 'draft',
        reason: 'Belum ada entri gestur untuk frasa ini.',
      })
      orderCounter += 1
      continue
    }

    const approved = isGestureApprovedAndPlayable(entry)
    sequenceSegments.push({
      id: entry.id,
      concept_id: entry.concept_id,
      phrase: entry.phrase,
      animation: approved ? entry.animation : null,
      durationSeconds: entry.durationSeconds || 2.5,
      order: orderCounter,
      subtitle,
      validation_status: entry.validation_status,
      isValidated: approved,
      non_manual_markers: entry.non_manual_markers,
      regional_variant: entry.regional_variant,
    })

    if (approved && entry.animation) {
      approvedClips.push({
        id: entry.id,
        concept_id: entry.concept_id,
        phrase: entry.phrase,
        animation: entry.animation,
        durationSeconds: entry.durationSeconds,
        order: orderCounter,
        subtitle,
        non_manual_markers: entry.non_manual_markers,
        regional_variant: entry.regional_variant,
      })
    } else {
      unavailablePhrases.push({
        concept_id: entry.concept_id,
        phrase: entry.phrase,
        subtitle,
        validation_status: entry.validation_status,
        reference_video: entry.reference_video,
        reason: entry.animation
          ? `Status validasi "${entry.validation_status}" — menunggu persetujuan komunitas Tuli / penutur BISINDO.`
          : 'Klip animasi 3D (.glb) tervalidasi belum tersedia; menampilkan fallback teks/video jujur.',
      })
    }
    orderCounter += 1
  }

  const hasValidatedSequence = approvedClips.length > 0 && unavailablePhrases.length === 0
  const statusSummaryText = hasValidatedSequence
    ? `${approvedClips.length} segmen BISINDO tervalidasi siap diputar.`
    : approvedClips.length > 0
      ? `${approvedClips.length} segmen BISINDO tervalidasi & ${unavailablePhrases.length} segmen menggunakan fallback teks untuk laporan ${report.activityStatus}.`
      : `Belum ada klip GLB tervalidasi komunitas Tuli untuk ${sequenceSegments.length} segmen laporan ${report.activityStatus}; menampilkan fallback bahasa Indonesia sederhana.`

  return {
    reportId: report.id,
    avatarModelUrl,
    approvedClips,
    sequenceSegments,
    unavailablePhrases,
    hasValidatedSequence,
    statusSummaryText,
  }
}

export function updateGestureValidation(input: {
  id: string
  validation_status: BisindoValidationStatus
  region?: string
  animation?: string | null
  reference_video?: string | null
  validator?: BisindoValidatorMetadata | null
  checklist?: Partial<BisindoValidationChecklist>
}): { ok: boolean; error?: string; entry?: BisindoGestureEntry } {
  return defaultBisindoDictionary.update(input.id, input)
}
