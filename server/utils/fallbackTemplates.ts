import type {
  ActivityLevel,
  OfficialMerapiReport,
  SimplifiedExplanation,
  SimplifiedPoint
} from '../../shared/types/merapi'

const TEMPLATE_POINTS_BY_LEVEL: Record<ActivityLevel, SimplifiedPoint[]> = {
  1: [
    {
      icon: 'volcano',
      label: 'Kondisi gunung stabil',
      text: 'Aktivitas Gunung Merapi berada pada tingkat dasar tanpa tanda peningkatan letusan yang membahayakan.'
    },
    {
      icon: 'activity',
      label: 'Getaran gunung dalam batas normal',
      text: 'Pemantauan visual dan alat getar tidak menunjukkan dorongan magma baru menuju puncak.'
    },
    {
      icon: 'shield',
      label: 'Tetap ikuti anjuran resmi PVMBG',
      text: 'Warga dapat beraktivitas seperti biasa sambil tetap memantau pembaruan informasi resmi dari PVMBG.'
    }
  ],
  2: [
    {
      icon: 'volcano',
      label: 'Aktivitas mulai meningkat',
      text: 'Terjadi peningkatan gejala aktivitas di Gunung Merapi dibandingkan kondisi normalnya.'
    },
    {
      icon: 'activity',
      label: 'Potensi bahaya di sekitar puncak',
      text: 'Asap kawah atau getaran vulkanik dapat muncul sewaktu-waktu sehingga area puncak perlu dijauhi.'
    },
    {
      icon: 'shield',
      label: 'Kenali jalur evakuasi',
      text: 'Pastikan Anda tahu jalur evakuasi dan titik kumpul di desa jika status gunung naik.'
    }
  ],
  3: [
    {
      icon: 'volcano',
      label: 'Aktivitas tinggi',
      text: 'Gunung Merapi sedang aktif sehingga guguran lava atau awan panas dapat terjadi menuju lembah sungai tertentu.'
    },
    {
      icon: 'activity',
      label: 'Waspada saat hujan di puncak',
      text: 'Hujan lebat di area puncak dapat memicu aliran lahar di sungai-sungai yang berhulu di Merapi.'
    },
    {
      icon: 'wind',
      label: 'Siapkan perlindungan abu vulkanik',
      text: 'Simpan masker pelindung pernapasan serta kacamata jika sewaktu-waktu terjadi hujan abu di sekitar tempat tinggal.'
    }
  ],
  4: [
    {
      icon: 'volcano',
      label: 'Aktivitas sangat kritis',
      text: 'Gunung Merapi berada pada status tertinggi dengan ancaman erupsi besar yang dapat segera terjadi.'
    },
    {
      icon: 'shield',
      label: 'Utamakan keselamatan dan evakuasi',
      text: 'Segera ikuti instruksi evakuasi dan arahan jalur aman dari PVMBG, BPBD, dan petugas di lapangan.'
    },
    {
      icon: 'wind',
      label: 'Lindungi diri dari abu dan awan panas',
      text: 'Jauhi lembah sungai serta daerah rawan bahaya sepenuhnya dan gunakan pelindung pernapasan.'
    }
  ]
}

export function buildStaticFallbackExplanation(
  official: OfficialMerapiReport,
  reason: string
): SimplifiedExplanation {
  return {
    reportId: official.reportId,
    source: 'fallback-template',
    fallbackReason: reason,
    notice:
      'Ringkasan laporan terbaru belum tersedia. Berikut penjelasan umum sesuai status gunung saat ini.',
    points: TEMPLATE_POINTS_BY_LEVEL[official.activityLevel].map((point) => ({ ...point })),
    generatedAtIso: new Date().toISOString()
  }
}
