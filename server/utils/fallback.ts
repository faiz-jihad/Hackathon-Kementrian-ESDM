import type { AiExplanationPayload, OfficialMerapiReport } from '../../shared/types/merapi'

export const GLOSSARY_ITEMS: Array<{ term: string; meaning: string }> = [
  {
    term: 'Guguran Lava',
    meaning: 'Bongkahan batuan panas dari puncak atau kubah yang jatuh dan meluncur ke lereng gunung.',
  },
  {
    term: 'Awan Panas Guguran (APG)',
    meaning: 'Aliran campuran gas panas, abu, dan batu yang meluncur cepat menuruni lereng atau sungai.',
  },
  {
    term: 'Gempa Guguran',
    meaning: 'Getaran kecil di gunung yang terekam alat saat batuan atau lava runtuh di lereng.',
  },
  {
    term: 'Gempa Hybrid / Fase Banyak',
    meaning: 'Getaran di dalam gunung yang berkaitan dengan pergerakan cairan magma/gas serta retakan batuan.',
  },
  {
    term: 'Lahar',
    meaning: 'Aliran material gunung api yang bercampur air hujan di sungai berhulu Gunung Merapi.',
  },
]

const STATUS_DESCRIPTIONS: Record<number, string> = {
  1: 'Level I (Normal): aktivitas gunung berada pada tingkat dasar tanpa gejala peningkatan signifikan.',
  2: 'Level II (Waspada): terjadi peningkatan aktivitas; warga dan wisatawan perlu menjaga jarak aman dari kawah.',
  3: 'Level III (Siaga): aktivitas vulkanik dan suplai magma meningkat nyata; hindari seluruh sektor potensi bahaya PVMBG.',
  4: 'Level IV (Awas): aktivitas sangat tinggi dan berpotensi erupsi besar; wajib mematuhi arahan resmi PVMBG dan BPBD.',
}

export function extractRelevantGlossary(report: OfficialMerapiReport): Array<{ term: string; meaning: string }> {
  const haystack = [
    report.visualSummary,
    report.visualOther,
    report.hazardPotential,
    ...report.seismicSummary,
    ...report.officialRecommendations,
  ]
    .join(' ')
    .toLowerCase()

  const matched = GLOSSARY_ITEMS.filter((g) => {
    const key = g.term.toLowerCase().split('(')[0]?.trim() || ''
    return key && haystack.includes(key)
  })

  return matched.length > 0 ? matched : GLOSSARY_ITEMS.slice(0, 3)
}

export function buildStaticFallbackExplanation(report: OfficialMerapiReport): AiExplanationPayload {
  const statusDesc = STATUS_DESCRIPTIONS[report.activityLevel] || STATUS_DESCRIPTIONS[3] || ''
  const obsShort = [report.visualSummary, report.visualOther].filter(Boolean).join(' ').trim()
  const seismicCount = report.seismicSummary.length
  const firstRec = report.officialRecommendations[0] || 'Ikuti rekomendasi resmi PVMBG.'

  return {
    reportId: report.id,
    mode: 'fallback',
    label: 'Ringkasan Sederhana (Template Resmi)',
    disclaimer: 'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi dari PVMBG.',
    apaYangTerjadi:
      obsShort ||
      `Laporan pengamatan periode ${report.periodLabel} mencatat aktivitas pemantauan visual dan kegempaan Gunung Merapi.`,
    apaArtinya: statusDesc,
    apaYangPerluDipahami:
      report.hazardPotential ||
      'Perhatikan daerah potensi bahaya dan jarak aman yang tercantum pada laporan resmi PVMBG.',
    rekomendasiResmi: report.officialRecommendations.join(' ') || firstRec,
    points: [
      `Status resmi ${report.volcanoName} saat ini adalah ${report.activityStatus}.`,
      report.visualOther || report.visualSummary,
      seismicCount > 0
        ? `Alat pemantau mencatat ${seismicCount} jenis catatan kegempaan pada periode ${report.periodLabel}.`
        : 'Pemantauan kegempaan terus berjalan oleh pos pengamatan PVMBG.',
      firstRec,
    ].filter(Boolean).slice(0, 5),
    glossary: extractRelevantGlossary(report),
    generatedAt: new Date().toISOString(),
  }
}
