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
      label: 'Kondisi gunung stabil (Level I Normal)',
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
      label: 'Aktivitas mulai meningkat (Level II Waspada)',
      text: 'Terjadi peningkatan gejala aktivitas di Gunung Merapi dibandingkan kondisi normalnya.'
    },
    {
      icon: 'activity',
      label: 'Potensi bahaya di sekitar puncak',
      text: 'Asap kawah atau getaran vulkanik dapat muncul sewaktu-waktu sehingga area puncak perlu dijauhi.'
    },
    {
      icon: 'shield',
      label: 'Patuhi batas jarak aman PVMBG',
      text: 'Ikuti jarak aman dan imbauan resmi PVMBG yang tercantum pada bagian rekomendasi di halaman ini.'
    }
  ],
  3: [
    {
      icon: 'volcano',
      label: 'Aktivitas tinggi (Level III Siaga)',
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
    },
    {
      icon: 'shield',
      label: 'Jauhi zona bahaya resmi PVMBG',
      text: 'Jangan beraktivitas di dalam radius dan alur sungai rawan bahaya yang ditetapkan oleh PVMBG.'
    }
  ],
  4: [
    {
      icon: 'volcano',
      label: 'Aktivitas sangat kritis (Level IV Awas)',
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
      'Ringkasan otomatis AI sementara tidak tersedia. Menampilkan penjelasan cadangan sesuai status resmi PVMBG.',
    points: TEMPLATE_POINTS_BY_LEVEL[official.activityLevel].map((point) => ({ ...point })),
    generatedAtIso: new Date().toISOString()
  }
}
