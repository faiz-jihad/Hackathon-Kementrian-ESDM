import type {
  AiExplanationPayload,
  DataSourceMode,
  OfficialMerapiReport,
  VoiceAnswerPayload,
} from '../types/merapi'

export const SAMPLE_VOICE_COMMANDS = [
  'Bagaimana kondisi Merapi sekarang?',
  'Jelaskan laporan terbaru.',
  'Apa rekomendasi resmi?',
  'Apa arti status Siaga?',
  'Bacakan informasi Merapi.',
] as const

const LEVEL_MEANINGS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Level I (Normal) berarti aktivitas gunung api berada pada kondisi dasar dan tidak menunjukkan peningkatan gejala erupsi.',
  2: 'Level II (Waspada) berarti terjadi peningkatan aktivitas vulkanik atau seismik di atas normal sehingga masyarakat perlu meningkatkan kewaspadaan di sekitar puncak.',
  3: 'Level III (Siaga) berarti aktivitas vulkanik berpotensi menimbulkan bahaya guguran lava, awan panas, atau lontaran material di sektor yang ditetapkan PVMBG, sehingga zona bahaya dilarang dimasuki.',
  4: 'Level IV (Awas) berarti aktivitas gunung api berada pada tingkat bahaya tertinggi dan memerlukan kewaspadaan penuh sesuai arahan resmi PVMBG dan otoritas kebencanaan.',
}

export function buildDataFreshnessNote(
  dataMode: DataSourceMode,
  publishedAtWib: string,
  fetchedAt?: string
): string {
  if (dataMode === 'simulation') {
    return `Menggunakan contoh data simulasi (laporan contoh ${publishedAtWib}), bukan pembaruan langsung.`
  }
  if (dataMode === 'cache') {
    return `Perangkat sedang offline. Menggunakan laporan tersimpan dari cache lokal (terbit ${publishedAtWib}).`
  }
  const syncLabel = fetchedAt ? 'sudah disinkronkan daring' : 'data resmi terbaru'
  return `Data resmi ${syncLabel} · Terbit ${publishedAtWib}.`
}

export function answerMerapiQuestion(
  rawQuestion: string,
  report: OfficialMerapiReport,
  explanation: AiExplanationPayload | null,
  dataMode: DataSourceMode,
  fetchedAt?: string
): VoiceAnswerPayload {
  const question = rawQuestion.trim()
  const q = question.toLowerCase()
  const freshness = buildDataFreshnessNote(dataMode, report.publishedAtWib, fetchedAt)

  const offlineVoicePrefix =
    dataMode === 'cache'
      ? 'Sebagai catatan, Anda sedang offline, jadi jawaban ini memakai data tersimpan terakhir. '
      : dataMode === 'simulation'
        ? 'Sebagai catatan, ini menggunakan contoh data simulasi. '
        : ''

  // 1. Read full report command
  if (
    /\b(bacakan|putar|dengarkan|dengar)\b/.test(q) &&
    /\b(merapi|laporan|informasi|semua|status)\b/.test(q)
  ) {
    const recText = report.officialRecommendations[0] || ''
    const summaryText =
      explanation?.apaYangTerjadi || report.visualOther || report.visualSummary
    const fullAnswer = `Status resmi ${report.volcanoName} saat ini ${report.activityStatus} (${report.publishedAtWib}). ${summaryText} ${recText}`

    return {
      question,
      title: 'Informasi Lengkap Merapi',
      answerText: fullAnswer,
      spokenText: `${offlineVoicePrefix}Halo, saya bacakan ringkasan informasi Gunung Merapi. Saat ini status resmi berada di ${report.activityStatus}, laporan terbit pada ${report.publishedAtWib}. ${summaryText} Rekomendasi resmi PVMBG: ${report.officialRecommendations.join(' ')}`,
      action: 'read_full_report',
      officialStatus: report.activityStatus,
      sourceLabel: report.sourceAttribution,
      publishedAtWib: report.publishedAtWib,
      dataFreshnessNote: freshness,
      groundedMode: 'official_template',
    }
  }

  // 2. Meaning of activity status ("Apa arti status Siaga?" / Level I-IV)
  if (
    /\b(arti|maksud|pengertian)\b/.test(q) ||
    /\b(siaga|waspada|awas|normal|level)\b/.test(q)
  ) {
    let targetLevel: 1 | 2 | 3 | 4 = report.activityLevel
    if (/\bnormal\b|level\s*1\b|level\s*i\b/.test(q)) targetLevel = 1
    else if (/\bwaspada\b|level\s*2\b|level\s*ii\b/.test(q)) targetLevel = 2
    else if (/\bsiaga\b|level\s*3\b|level\s*iii\b/.test(q)) targetLevel = 3
    else if (/\bawas\b|level\s*4\b|level\s*iv\b/.test(q)) targetLevel = 4

    const meaning = LEVEL_MEANINGS[targetLevel]
    const currentNote = `Saat ini status resmi ${report.volcanoName} adalah ${report.activityStatus}.`
    const answer = `${meaning} ${currentNote}`

    return {
      question,
      title: 'Arti Status Aktivitas Merapi',
      answerText: answer,
      spokenText: `${offlineVoicePrefix}${answer} Selalu ikuti arahan resmi dari PVMBG.`,
      action: 'answer',
      officialStatus: report.activityStatus,
      sourceLabel: report.sourceAttribution,
      publishedAtWib: report.publishedAtWib,
      dataFreshnessNote: freshness,
      groundedMode: 'official_template',
    }
  }

  // 3. Official recommendations / safety / hazard zone
  if (
    /\b(rekomendasi|saran|himbauan|imbauan|larangan|aman|bahaya|jarak|radius|sungai|kali)\b/.test(
      q
    )
  ) {
    const recList = report.officialRecommendations.join(' ')
    const answer = `Rekomendasi resmi PVMBG untuk status ${report.activityStatus}: ${recList} Potensi bahaya tercatat: ${report.hazardPotential}`

    return {
      question,
      title: 'Rekomendasi Resmi PVMBG',
      answerText: answer,
      spokenText: `${offlineVoicePrefix}Untuk status ${report.activityStatus}, berikut rekomendasi resmi dari PVMBG: ${recList} Terkait zona bahaya: ${report.hazardPotential}`,
      action: 'answer',
      officialStatus: report.activityStatus,
      sourceLabel: report.sourceAttribution,
      publishedAtWib: report.publishedAtWib,
      dataFreshnessNote: freshness,
      groundedMode: 'official_template',
    }
  }

  // 4. Explain latest report ("Jelaskan laporan terbaru")
  if (/\b(jelaskan|penjelasan|ringkas|ringkasan|maksudnya|isi laporan)\b/.test(q)) {
    const happening =
      explanation?.apaYangTerjadi || report.visualOther || report.visualSummary
    const meaning =
      explanation?.apaArtinya ||
      `Status resmi tetap ${report.activityStatus} sesuai laporan ${report.sourceAttribution}.`
    const understand =
      explanation?.apaYangPerluDipahami || report.hazardPotential

    const answer = `${happening} ${meaning} ${understand}`

    return {
      question,
      title: 'Penjelasan Laporan Terbaru',
      answerText: answer,
      spokenText: `${offlineVoicePrefix}Berikut penjelasan singkat laporan terbaru Gunung Merapi. ${happening} ${meaning} ${understand}`,
      action: 'answer',
      officialStatus: report.activityStatus,
      sourceLabel: report.sourceAttribution,
      publishedAtWib: report.publishedAtWib,
      dataFreshnessNote: freshness,
      groundedMode: 'official_template',
    }
  }

  // 5. General current condition or fallback grounded response
  const overview =
    explanation?.apaYangTerjadi || report.visualOther || report.visualSummary
  const mainRec =
    report.officialRecommendations[0] ||
    'Ikuti rekomendasi resmi keselamatan dari PVMBG.'
  const answer = `Kondisi ${report.volcanoName} berstatus resmi ${report.activityStatus} (${report.publishedAtWib}). ${overview} Rekomendasi utama: ${mainRec}`

  return {
    question,
    title: 'Kondisi Gunung Merapi Terkini',
    answerText: answer,
    spokenText: `${offlineVoicePrefix}Saat ini status resmi ${report.volcanoName} berada di ${report.activityStatus}, berdasarkan laporan ${report.publishedAtWib}. ${overview} Rekomendasi utama dari PVMBG: ${mainRec}`,
    action: 'answer',
    officialStatus: report.activityStatus,
    sourceLabel: report.sourceAttribution,
    publishedAtWib: report.publishedAtWib,
    dataFreshnessNote: freshness,
    groundedMode: 'official_template',
  }
}

