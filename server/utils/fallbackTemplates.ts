import type {
  ActivityLevel,
  OfficialMerapiReport,
  SimplifiedExplanation,
  SimplifiedGuidance,
  SimplifiedPoint
} from '../../shared/types/merapi'

export const OFFICIAL_GUIDANCE_FALLBACK_NOTICE =
  'Ringkasan bahasa sederhana belum tersedia. Menampilkan potensi bahaya dan rekomendasi resmi PVMBG apa adanya.'

const TEMPLATE_POINTS_BY_LEVEL: Record<ActivityLevel, SimplifiedPoint[]> = {
  1: [
    {
      icon: 'volcano',
      label: 'Pengamatan asap dan kubah puncak',
      text: 'Pada tingkat dasar, puncak gunung umumnya tenang dan hembusan asap kawah bersifat tipis atau tidak terus-menerus.'
    },
    {
      icon: 'activity',
      label: 'Arti catatan gempa vulkanik ringan',
      text: 'Alat pencatat getaran hanya merekam aktivitas tektonik atau getaran permukaan ringan tanpa tanda dorongan magma baru ke permukaan.'
    },
    {
      icon: 'info',
      label: 'Pemantauan visual dan cuaca harian',
      text: 'Laporan pengamatan mencatat kondisi kabut, suhu udara, serta arah angin di sekitar puncak sebagai dasar pemantauan rutin.'
    }
  ],
  2: [
    {
      icon: 'volcano',
      label: 'Tanda peningkatan di area puncak',
      text: 'Pengamatan visual memantau perubahan warna, tinggi, atau ketebalan asap kawah akibat meningkatnya tekanan gas dari dalam gunung.'
    },
    {
      icon: 'activity',
      label: 'Arti gempa fase banyak dan dangkal',
      text: 'Getaran vulkanik dangkal dan fase banyak menandakan adanya pergerakan fluida atau rekahan batuan di bawah kawah.'
    },
    {
      icon: 'wind',
      label: 'Peran cuaca dan arah angin',
      text: 'Arah serta kecepatan angin yang tercatat menentukan ke sisi mana asap maupun abu tipis dari kawah berembus.'
    }
  ],
  3: [
    {
      icon: 'volcano',
      label: 'Arti guguran lava dan awan panas',
      text: 'Guguran lava terjadi saat bagian kubah lava yang tidak stabil runtuh, sedangkan awan panas guguran membawa material pijar meluncur menuruni lembah.'
    },
    {
      icon: 'activity',
      label: 'Arti gempa guguran dan hybrid',
      text: 'Alat seismik merekam gempa guguran saat material batu jatuh dari puncak serta gempa hybrid yang terkait pertumbuhan kubah lava.'
    },
    {
      icon: 'wind',
      label: 'Pengaruh hujan dan angin puncak',
      text: 'Curah hujan di puncak tercatat untuk memantau potensi aliran material, sementara arah angin menunjukkan sebaran abu bila terjadi hembusan.'
    }
  ],
  4: [
    {
      icon: 'volcano',
      label: 'Pengamatan intensif kubah dan lontaran',
      text: 'Pengamatan visual berfokus pada perubahan cepat kubah lava, hembusan asap tebal, serta guguran material pijar dari puncak.'
    },
    {
      icon: 'activity',
      label: 'Arti peningkatan gempa terus-menerus',
      text: 'Getaran vulkanik dan tremor yang terekam secara beruntun menunjukkan pergerakan magma dan tekanan gas yang sangat kuat menuju permukaan.'
    },
    {
      icon: 'wind',
      label: 'Sebaran abu menurut arah angin',
      text: 'Catatan arah angin dan cuaca menunjukkan wilayah yang berpotensi terdampak sebaran abu vulkanik dari kolom letusan.'
    }
  ]
}

export function buildOfficialGuidanceFallback(
  notice: string | null = OFFICIAL_GUIDANCE_FALLBACK_NOTICE
): SimplifiedGuidance {
  return {
    source: 'official-fallback',
    notice,
    points: []
  }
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
      'Ringkasan pengamatan terbaru belum tersedia. Berikut penjelasan umum sesuai status gunung saat ini.',
    guidance: buildOfficialGuidanceFallback(),
    points: TEMPLATE_POINTS_BY_LEVEL[official.activityLevel].map((point) => ({ ...point })),
    generatedAtIso: new Date().toISOString()
  }
}
