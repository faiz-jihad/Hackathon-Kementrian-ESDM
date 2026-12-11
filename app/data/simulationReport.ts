import type { AiExplanationPayload, OfficialMerapiReport } from '../../shared/types/merapi'

export const SIMULATION_MERAPI_REPORT: OfficialMerapiReport = {
  id: 'MER-SIM-202612110000',
  noticenumber: '202612110000',
  volcanoName: 'Gunung Merapi',
  volcanoCode: 'MER',
  region: 'Boyolali, Daerah Istimewa Yogyakarta dan Jawa Tengah',
  elevationMeters: 2968,
  activityLevel: 3,
  activityStatus: 'Level III (Siaga)',
  reportDate: '2026-12-11',
  periodLabel: '00:00–06:00 WIB',
  publishedAtWib: '2026-12-11 06:00 WIB',
  author: 'Data Simulasi Bawaan',
  visualSummary:
    'Gunung api terlihat jelas hingga tertutup Kabut 0-II. Teramati asap kawah utama berwarna putih dengan intensitas sedang tinggi sekitar 500 meter dari puncak.',
  visualOther:
    'Teramati 8 kali guguran lava ke arah Barat Daya (Kali Sat/Putih dan Kali Boyong) jarak luncur maksimum 1700 meter.',
  climatologySummary:
    'Cuaca berawan, angin tenang ke arah barat. Suhu udara sekitar 18.3–21.0 °C. Kelembaban 95.0–95.9%.',
  seismicSummary: [
    '18 kali gempa Guguran dengan amplitudo 2.0–10.0 mm dan lama gempa 11.93–193.85 detik.',
    '3 kali gempa Vulkanik Dangkal dengan amplitudo 3.0–4.0 mm dan lama gempa 13.39–18.7 detik.',
    '2 kali gempa Hembusan dengan amplitudo 24.0–38.0 mm dan lama gempa 38.2–49.95 detik.',
    '8 kali gempa Hybrid/Fase Banyak dengan amplitudo 2.0–24.0 mm.',
  ],
  hazardPotential:
    'Potensi bahaya saat ini berupa guguran lava dan awanpanas pada sektor selatan-barat daya meliputi Sungai Boyong sejauh maksimal 5 km, Sungai Bedog, Krasak, Bebeng sejauh maksimal 7 km. Pada sektor tenggara meliputi Sungai Woro sejauh maksimal 3 km dan Sungai Gendol 5 km. Lontaran material vulkanik bila terjadi letusan eksplosif dapat menjangkau radius 3 km dari puncak.',
  officialRecommendations: [
    'Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.',
    'Masyarakat agar mewaspadai bahaya lahar dan awanpanas guguran (APG) terutama saat terjadi hujan di seputar Gunung Merapi.',
    'Masyarakat agar mengantisipasi gangguan akibat abu vulkanik dari erupsi Gunung Merapi.',
    'Jika terjadi perubahan aktivitas yang signifikan, maka tingkat aktivitas Gunung Merapi akan segera ditinjau kembali.',
  ],
  officialUrl: 'https://magma.esdm.go.id/',
  photoUrl: null,
  sourceAttribution: 'MAGMA Indonesia, PVMBG',
  disclaimer: 'Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia.',
}

export const SIMULATION_EXPLANATION: AiExplanationPayload = {
  reportId: SIMULATION_MERAPI_REPORT.id,
  mode: 'simulation',
  label: 'Ringkasan Sederhana (Template Resmi)',
  disclaimer: 'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi dari PVMBG.',
  apaYangTerjadi:
    'Teramati asap kawah putih setinggi 500 meter, 8 kali guguran lava ke arah Barat Daya sejauh maksimal 1700 meter, serta aktivitas gempa guguran dan hybrid.',
  apaArtinya:
    'Status Gunung Merapi berada pada Level III (Siaga). Suplai magma masih berlangsung sehingga guguran lava atau awan panas dapat terjadi di sektor bahaya.',
  apaYangPerluDipahami:
    'Jalur sungai di sisi selatan-barat daya (Boyong 5 km; Bedog, Krasak, Bebeng 7 km) serta tenggara (Woro 3 km, Gendol 5 km) merupakan daerah potensi bahaya.',
  rekomendasiResmi:
    'Ikuti rekomendasi resmi PVMBG: jangan beraktivitas di daerah potensi bahaya, waspadai bahaya lahar saat hujan, dan antisipasi abu vulkanik.',
  points: [
    'Gunung Merapi berstatus resmi Level III (Siaga).',
    'Asap putih terlihat setinggi 500 meter dari puncak dan terjadi 8 kali guguran lava ke barat daya hingga 1700 meter.',
    'Alat pemantau mencatat gempa guguran, vulkanik dangkal, hembusan, dan hybrid.',
    'Jangan masuk ke daerah bahaya di alur sungai selatan-barat daya dan tenggara sesuai jarak aman PVMBG.',
    'Waspadai aliran lahar hujan dan siapkan pelindung dari abu vulkanik.',
  ],
  glossary: [
    {
      term: 'Guguran Lava',
      meaning: 'Batu pijar dari puncak gunung yang jatuh dan meluncur ke lereng.',
    },
    {
      term: 'Awan Panas Guguran (APG)',
      meaning: 'Campuran gas panas, abu, dan batu yang meluncur cepat menuruni lembah sungai.',
    },
    {
      term: 'Lahar',
      meaning: 'Aliran material gunung api yang bercampur air hujan di sungai yang berhulu di gunung.',
    },
  ],
  generatedAt: '2026-12-11T06:00:00+07:00',
}
