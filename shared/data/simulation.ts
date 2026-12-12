import type { MerapiReportBundle } from '../types/merapi'

const SIMULATION_REPORT_ID = 'MER-SIM-202612120600'

export const SIMULATION_MERAPI_BUNDLE: MerapiReportBundle = {
  origin: 'offline-simulation',
  syncedAtIso: '2026-12-12T06:00:00+07:00',
  isStale: false,
  official: {
    reportId: SIMULATION_REPORT_ID,
    noticeNumber: 'SIM-202612120600',
    volcanoCode: 'MER',
    volcanoName: 'Gunung Merapi',
    activityLevel: 3,
    activityStatusLabel: 'Level III (Siaga)',
    hazardPotential:
      'Potensi bahaya saat ini berupa guguran lava dan awan panas pada sektor selatan–barat daya meliputi Sungai Boyong, Bedog, Krasak, Bebeng (maksimal 5–7 km), serta sektor tenggara meliputi Sungai Woro dan Sungai Gendol (maksimal 3–5 km). Lontaran material vulkanik bila terjadi letusan eksplosif dapat menjangkau radius 3 km dari puncak.',
    recommendations:
      '1. Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.\n2. Masyarakat agar mewaspadai bahaya lahar dan awan panas guguran (APG) terutama saat terjadi hujan di seputar Gunung Merapi.\n3. Masyarakat agar mengantisipasi gangguan akibat abu vulkanik dari erupsi Gunung Merapi.\n4. Jika terjadi perubahan aktivitas yang signifikan, maka tingkat aktivitas Gunung Merapi akan segera ditinjau kembali.',
    sourceLabel: 'MAGMA Indonesia, PVMBG',
    disclaimer: 'Aplikasi ini bukan kanal peringatan resmi PVMBG.',
    reportDate: '2026-12-12',
    reportTimeWib: '12 Desember 2026, 00:00–06:00 WIB',
    reportPublishedAtIso: '2026-12-12T06:00:00+07:00',
    reporter: 'Data Simulasi Offline (Contoh Laporan)',
    officialShareUrl: 'https://magma.esdm.go.id/',
    technicalNarration: {
      visual:
        'Gunung api terlihat jelas hingga tertutup kabut 0-III. Teramati asap kawah utama berwarna putih dengan intensitas sedang, tinggi sekitar 50 meter dari puncak.',
      visualOther:
        'Teramati guguran lava ke arah barat daya (Kali Bebeng) sebanyak 4 kali dengan jarak luncur maksimum 1.500 meter.',
      climatology:
        'Cuaca cerah hingga berawan, angin tenang hingga lemah ke arah barat. Suhu udara sekitar 18–24°C.',
      seismicity: [
        '18 kali gempa Guguran dengan amplitudo 3–28 mm dan lama gempa 25–110 detik.',
        '7 kali gempa Fase Banyak/Hybrid dengan amplitudo 3–14 mm dan lama gempa 6–12 detik.',
        '2 kali gempa Vulkanik Dangkal dengan amplitudo 25–40 mm dan lama gempa 10–15 detik.'
      ],
      fullOfficialText: [
        'Gunung Merapi — Level III (Siaga)',
        'Periode Laporan: 12 Desember 2026, 00:00–06:00 WIB (Data Simulasi Offline)',
        '',
        'Pengamatan Visual:',
        'Gunung api terlihat jelas hingga tertutup kabut 0-III. Teramati asap kawah utama berwarna putih dengan intensitas sedang, tinggi sekitar 50 meter dari puncak. Teramati guguran lava ke arah barat daya (Kali Bebeng) sebanyak 4 kali dengan jarak luncur maksimum 1.500 meter.',
        '',
        'Klimatologi:',
        'Cuaca cerah hingga berawan, angin tenang hingga lemah ke arah barat. Suhu udara sekitar 18–24°C.',
        '',
        'Pengamatan Kegempaan:',
        '- 18 kali gempa Guguran dengan amplitudo 3–28 mm dan lama gempa 25–110 detik.',
        '- 7 kali gempa Fase Banyak/Hybrid dengan amplitudo 3–14 mm dan lama gempa 6–12 detik.',
        '- 2 kali gempa Vulkanik Dangkal dengan amplitudo 25–40 mm dan lama gempa 10–15 detik.',
        '',
        'Rekomendasi Resmi PVMBG:',
        '1. Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.',
        '2. Masyarakat agar mewaspadai bahaya lahar dan awan panas guguran (APG) terutama saat terjadi hujan di seputar Gunung Merapi.',
        '3. Masyarakat agar mengantisipasi gangguan akibat abu vulkanik dari erupsi Gunung Merapi.',
        '4. Jika terjadi perubahan aktivitas yang signifikan, maka tingkat aktivitas Gunung Merapi akan segera ditinjau kembali.'
      ].join('\n')
    }
  },
  explanation: {
    reportId: SIMULATION_REPORT_ID,
    source: 'simulation-template',
    fallbackReason: null,
    notice:
      'Ini adalah contoh data simulasi bawaan karena perangkat belum memiliki simpanan laporan resmi dan sedang offline.',
    generatedAtIso: '2026-12-12T06:00:00+07:00',
    points: [
      {
        icon: 'volcano',
        label: 'Asap kawah dan guguran lava',
        text: 'Terlihat asap putih tipis hingga sedang setinggi sekitar 50 meter di puncak, disertai 4 kali luncuran lava sejauh 1,5 km ke arah Kali Bebeng.'
      },
      {
        icon: 'activity',
        label: 'Aktivitas getaran di dalam gunung',
        text: 'Alat perekam mencatat beberapa getaran akibat guguran lava dan pergerakan magma di bagian dangkal gunung.'
      },
      {
        icon: 'wind',
        label: 'Arah angin dan cuaca',
        text: 'Cuaca cerah hingga berawan dengan angin lemah bertiup ke arah barat sehingga potensi sebaran abu mengarah ke sisi barat.'
      },
      {
        icon: 'shield',
        label: 'Langkah aman warga',
        text: 'Tetap menjauhi alur sungai dan zona bahaya resmi PVMBG, waspadai lahar saat hujan turun, dan siapkan masker untuk abu vulkanik.'
      }
    ]
  }
}
