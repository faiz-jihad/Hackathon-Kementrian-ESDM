import type {
  BisindoGestureEntry,
  BisindoSequenceMapping,
  BisindoSequenceSegment,
  BisindoUnavailablePhrase,
} from '../types/bisindo'
import type { AiExplanationPayload, OfficialMerapiReport } from '../types/merapi'

export function extractTargetPhrasesForReport(
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null
): string[] {
  const phrases: string[] = ['INFORMASI TERBARU', 'STATUS MERAPI']

  const statusUpper = report.activityStatus.toUpperCase()
  if (statusUpper.includes('AWAS') || report.activityLevel === 4) {
    phrases.push('AWAS', 'AKTIVITAS MENINGKAT')
  } else if (statusUpper.includes('SIAGA') || report.activityLevel === 3) {
    phrases.push('SIAGA', 'AKTIVITAS MENINGKAT')
  } else if (statusUpper.includes('WASPADA') || report.activityLevel === 2) {
    phrases.push('WASPADA', 'AKTIVITAS MENINGKAT')
  } else {
    phrases.push('NORMAL')
  }

  const combinedText = [
    ...report.officialRecommendations,
    report.hazardPotential,
    explanation?.rekomendasiResmi || '',
  ]
    .join(' ')
    .toUpperCase()

  if (
    combinedText.includes('DILARANG') ||
    combinedText.includes('TIDAK MELAKUKAN KEGIATAN') ||
    combinedText.includes('POTENSI BAHAYA')
  ) {
    phrases.push('HINDARI KAWASAN BERBAHAYA')
  }

  phrases.push('IKUTI REKOMENDASI', 'PERHATIKAN INFORMASI PETUGAS')
  return Array.from(new Set(phrases))
}

export function contextualizePhraseSubtitle(
  phrase: string,
  defaultSubtitle: string,
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null
): string {
  switch (phrase) {
    case 'INFORMASI TERBARU':
      return `Informasi terbaru ${report.volcanoName} (${report.publishedAtWib}).`
    case 'STATUS MERAPI':
      return `Status resmi ${report.volcanoName} dari ${report.sourceAttribution}.`
    case 'NORMAL':
    case 'WASPADA':
    case 'SIAGA':
    case 'AWAS':
      return `${report.volcanoName} berada pada status resmi ${report.activityStatus}.`
    case 'AKTIVITAS MENINGKAT':
      return (
        explanation?.apaYangTerjadi ||
        report.visualOther ||
        report.visualSummary ||
        defaultSubtitle
      )
    case 'HINDARI KAWASAN BERBAHAYA':
      return report.hazardPotential || defaultSubtitle
    case 'IKUTI REKOMENDASI':
      return report.officialRecommendations[0] || defaultSubtitle
    case 'PERHATIKAN INFORMASI PETUGAS':
      return (
        report.officialRecommendations[1] ||
        'Perhatikan arahan dan informasi resmi dari petugas PVMBG / BPPTKG.'
      )
    default:
      return defaultSubtitle
  }
}

export function buildClientFallbackSequenceMapping(
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null,
  library: BisindoGestureEntry[] = []
): BisindoSequenceMapping {
  const targetPhrases = extractTargetPhrasesForReport(report, explanation)
  const sequenceSegments: BisindoSequenceSegment[] = []
  const unavailablePhrases: BisindoUnavailablePhrase[] = []

  targetPhrases.forEach((phrase, index) => {
    const matched = library.find((g) => g.phrase.toUpperCase() === phrase.toUpperCase())
    const subtitle = contextualizePhraseSubtitle(
      phrase,
      matched?.subtitle || `Informasi resmi ${phrase.toLowerCase()}.`,
      report,
      explanation
    )
    const status = matched?.validation_status || 'draft'

    sequenceSegments.push({
      id: matched?.id || `bisindo_draft_${index + 1}`,
      phrase,
      animation: matched?.animation || null,
      durationSeconds: matched?.durationSeconds || 2.5,
      order: index + 1,
      subtitle,
      validation_status: status,
      isValidated: false,
    })

    unavailablePhrases.push({
      phrase,
      subtitle,
      validation_status: status,
      reason: 'Pratinjau berdasar data laporan (menunggu klip .glb tervalidasi komunitas Tuli).',
    })
  })

  return {
    reportId: report.id,
    avatarModelUrl: '/models/humanforge/body.glb',
    approvedClips: [],
    sequenceSegments,
    unavailablePhrases,
    hasValidatedSequence: false,
    statusSummaryText: `Siap memutar pratinjau ${sequenceSegments.length} segmen dari data laporan ${report.activityStatus} (status gestur masih draft / belum validasi BISINDO).`,
  }
}

