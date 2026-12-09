
PRD — Inclusive Merapi Assistant
Accessible Volcanic Report Interpreter · Revisi 1.1 · MAGMA API Hackathon 2026
Status: Draft MVP · Platform: Progressive Web App (PWA) · Tim: [isi nama tim] · Disusun: 9 Desember 2026
Yang berubah dari v1.0: keputusan model AI dan TTS dibuat eksplisit; rekomendasi resmi selalu tampil apa adanya; aturan validasi AI didefinisikan; kepatuhan terhadap Peraturan dan Ketentuan Teknis dipetakan; deliverable pengumpulan dilengkapi; cakupan MVP diprioritaskan dan diberi jadwal 10–13 Desember; latar belakang diberi rujukan (perlu diverifikasi sebelum final).

1. Ringkasan Produk
   Inclusive Merapi Assistant adalah aplikasi web progresif (PWA) yang membantu penyandang disabilitas Tuli dan netra mengakses dan memahami informasi aktivitas Gunung Merapi dari sumber resmi MAGMA Indonesia (PVMBG).
   Aplikasi mengambil laporan melalui API MAGMA, lalu menyajikannya dalam dua pengalaman aksesibilitas. Status aktivitas, rekomendasi, dan informasi resmi tidak diubah. Penyederhanaan bahasa oleh AI hanya muncul sebagai penjelasan tambahan yang diberi label dan dapat ditelusuri ke bagian laporan asli.
2. Mode Tuli: teks sangat sederhana, kartu informasi, ikon berlabel teks, dan struktur visual yang jelas.
3. Mode Netra: navigasi yang kompatibel dengan screen reader serta pembacaan informasi dengan Text-to-Speech (TTS).
   Aplikasi bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA.
4. Latar Belakang Masalah
   Informasi aktivitas gunung api umumnya disampaikan sebagai laporan teknis, atau melalui audio dan visual yang tidak dirancang untuk semua kelompok. Dua kelompok terdampak langsung:
   • Penyandang netra: terhambat format visual dan struktur halaman yang tidak ramah screen reader.
   • Penyandang Tuli: terhambat bahasa. Banyak Tuli berkomunikasi dengan bahasa isyarat dan memiliki akses informasi yang terbatas, sehingga teks berbahasa Indonesia yang penuh istilah vulkanologi sulit dipahami.
   Rujukan awal (wajib diverifikasi sebelum dicantumkan di dokumen final)
   Rujukan
   Isi yang dipakai
   Catatan
   Kemenko PMK, “Early Warning for All”
   Pernyataan bahwa informasi peringatan dini harus menjangkau tunarungu dan tunanetra; keterjangkauan peringatan dini ke masyarakat dilaporkan sekitar 6 persen; rata-rata 555 korban jiwa per tahun dalam lima tahun terakhir
   Tanggal halaman belum diketahui; cek konteks sebelum dikutip
   Pemprov Jawa Tengah, “Difabel Butuh Alat Khusus Peringatan Dini Bencana” (2020)
   Sirine tidak dapat didengar penyandang tuna rungu, sinyal berupa tulisan tidak dapat dibaca penyandang netra
   Sumber pemerintah daerah
   UNAIR, “Paradigma Baru Penanggulangan Bencana yang Inklusif di Jawa Timur”
   Peringatan dini yang bertumpu pada suara tanpa teks atau getaran membatasi tunarungu dan tunanetra
   Tulisan institusi
   Pedoman layanan disabilitas Pemkab Gunungkidul
   Tuli total mengalami keterlambatan perkembangan bahasa dan asupan informasi yang kurang
   Panduan daerah, bukan statistik
   BPS, “Potret Penyandang Disabilitas di Indonesia: Hasil Long Form SP2020”
   Angka prevalensi disabilitas penglihatan dan pendengaran
   Buka dokumen asli; angka sekunder dari skripsi saling bertentangan, jangan dipakai
   Kebutuhan spesifik pengguna Tuli dan netra dalam memahami laporan MAGMA belum divalidasi. Tidak ditemukan data jumlah penyandang Tuli dan netra khusus di sekitar Merapi. Validasi dilakukan melalui pengujian pengguna (Bagian 13).
   Rumusan Masalah
   Bagaimana membantu pengguna Tuli dan netra mengakses, memahami, dan memverifikasi informasi teknis dalam laporan aktivitas Gunung Merapi dari MAGMA Indonesia melalui penyajian adaptif yang tetap dapat ditelusuri ke sumber resmi?
5. Tujuan Produk dan Indikator Keberhasilan
6. Mempermudah akses informasi aktivitas Gunung Merapi bagi pengguna Tuli dan netra.
7. Menyederhanakan istilah teknis tanpa mengubah makna dan status resmi.
8. Menjaga keaslian informasi dan kepatuhan atribusi MAGMA.
9. Menyediakan akses ke laporan tersimpan saat offline dengan penanda kesegaran data.
   Indikator:
   • Data laporan berhasil diperoleh dari MAGMA API melalui backend.
   • Status dan rekomendasi yang tampil identik dengan sumber resmi (0 ketidaksesuaian pada pemeriksaan).
   • Pengguna dapat membedakan informasi resmi dan penjelasan AI.
   • Laporan tersimpan dapat dibuka offline lengkap dengan waktu pembaruan.
   • Hasil uji pengguna dicatat apa adanya (Bagian 13).
10. Target Pengguna
    Pengguna Tuli membutuhkan kalimat sangat sederhana dan pendek, struktur jelas, ikon dengan label teks, informasi penting yang mudah ditemukan, dan tidak bergantung pada audio.
    Pengguna netra membutuhkan navigasi yang kompatibel dengan screen reader, struktur halaman semantik, urutan baca yang logis, kontrol audio yang mudah, dan label yang jelas pada semua elemen interaktif.
    Pengguna sekunder: masyarakat umum, organisasi disabilitas, relawan dan pendamping kebencanaan.
11. Ruang Lingkup MVP dan Prioritas
    MVP berfokus pada Gunung Merapi dengan sumber data utama MAGMA Indonesia. Prioritas disusun agar inti selesai dalam 4 hari.
    ID
    Fitur
    Prioritas
    FR-01
    Integrasi MAGMA API melalui backend
    P0
    FR-02
    Struktur dan validasi data laporan
    P0
    FR-07
    Sumber, timestamp, dan disclaimer di setiap tampilan
    P0
    FR-03
    AI Report Interpreter dengan validasi
    P0
    FR-08
    AI Fallback (laporan asli atau template glosarium)
    P0
    FR-04
    Mode Tuli
    P0
    FR-05
    Mode Netra (screen reader dan TTS)
    P0
    FR-06
    Akses offline
    P1
    FR-09
    Status koneksi dan kesegaran data
    P1
    FR-10
    Glosarium istilah, pengaturan kecepatan TTS, kontras tambahan
    P2
    Rencana pemanfaatan API. Gunakan minimal 2–3 jenis data MAGMA yang tersedia pada dokumentasi API resmi (dibagikan saat technical briefing 10 Desember). Setelah dokumentasi diterima, isi tabel berikut dan hanya akses endpoint yang tercantum di dokumentasi.
    Data MAGMA
    Endpoint
    Dipakai untuk
    [isi]
    [isi]
    [isi]
    [isi]
    [isi]
    [isi]
12. Kebutuhan Fungsional
    6.1 Integrasi MAGMA API
    Backend Laravel mengambil data laporan Gunung Merapi. Data yang diharapkan (mengikuti field yang tersedia): nama gunung, status dan tingkat aktivitas, pengamatan, potensi bahaya, rekomendasi, serta waktu publikasi atau pembaruan.
    Aturan:
    • Status dan tingkat aktivitas tidak diubah, ditafsirkan ulang, atau diprakirakan.
    • Rekomendasi resmi ditampilkan verbatim pada semua mode. Versi sederhana hanya muncul di bagian terpisah berlabel “Penjelasan sederhana (dibuat AI)”.
    • Data asli selalu dapat dibuka.
    • Sumber dicantumkan sebagai “MAGMA Indonesia, PVMBG”.
    • Login hanya melalui backend, paling banyak 1 kali per jam per kredensial. Token disimpan di server dan dipakai ulang.
    • Pengambilan data berkala dengan interval jauh di atas 3 detik (mis. 5–10 menit) dan wajib memakai cache.
    6.2 AI Report Interpreter
    AI hanya menyederhanakan bahasa dari laporan resmi.
    Contoh. Teks asli: “Terjadi peningkatan aktivitas kegempaan yang mengindikasikan adanya dinamika fluida di bawah permukaan.” Penjelasan sederhana: “Aktivitas gempa yang berkaitan dengan pergerakan cairan atau gas di dalam gunung mengalami peningkatan.”
    Aturan validasi otomatis (gagal salah satu berarti hasil AI dibuang dan sistem memakai fallback):
    ID
    Aturan
    V1
    Teks status dan tingkat aktivitas pada output tidak boleh berbeda dari data resmi
    V2
    Angka, tanggal, nama tempat, dan jarak pada output harus ada pada teks sumber
    V3
    Output tidak boleh memuat kata atau frasa prakiraan dan prediksi (daftar kata dikelola tim)
    V4
    Kalimat pendek dan bahasa sederhana (batas panjang kalimat ditetapkan tim)
    V5
    Setiap kalimat penjelasan terhubung ke segmen laporan asli yang menjadi sumbernya
    Tambahan: penjelasan diberi label AI, di-cache per hash laporan (satu laporan diproses sekali), dan endpoint AI dibatasi laju untuk mencegah penyalahgunaan.
    Fallback. Jika AI gagal atau tidak tersedia, tampilkan laporan asli dan, bila ada, template penjelasan dari glosarium istilah yang sudah didefinisikan. Sistem tidak membuat interpretasi yang tidak tervalidasi.
    6.3 Mode Tuli
    Pendekatan visual-first dengan teks sangat sederhana: ringkasan, kartu informasi (aktivitas, pengamatan, potensi bahaya), rekomendasi resmi apa adanya, penjelasan istilah, dan ikon dengan keterangan teks. Informasi tidak boleh dibedakan hanya dengan warna. Perubahan status dapat disertai getar perangkat bila didukung browser.
    Keterbatasan yang dinyatakan terbuka: teks bahasa Indonesia belum menjawab kebutuhan pengguna yang berbahasa isyarat. Video BISINDO dicatat sebagai pengembangan lanjutan.
    6.4 Mode Netra
    Semantic HTML, label aksesibel, navigasi keyboard, heading terstruktur, dan dukungan TalkBack serta VoiceOver. Pembacaan TTS berurutan: disclaimer, sumber, waktu, status resmi, rekomendasi resmi, lalu penjelasan sederhana. TTS adalah fasilitas bantu, bukan pengganti screen reader. Kontrol putar, jeda, dan ulangi disediakan.
    6.5 Akses Offline (P1)
    Tersimpan di perangkat: laporan resmi terakhir, penjelasan AI yang pernah berhasil dibuat, dan metadata waktu. Saat offline, aplikasi menampilkan data tersimpan dengan waktu pembaruan dan label bahwa data mungkin tidak terbaru; data cache tidak pernah ditampilkan sebagai kondisi terkini. Jika belum ada data, tampil pemberitahuan bahwa informasi belum tersedia offline. Data simulasi untuk demo wajib berlabel simulasi.
    6.6 Sumber, Waktu, dan Disclaimer
    Setiap tampilan informasi kebencanaan (dan dibacakan oleh TTS) memuat: sumber “MAGMA Indonesia, PVMBG”; waktu publikasi laporan; waktu terakhir data diperbarui; status koneksi atau cache; dan keterangan bahwa aplikasi bukan kanal peringatan resmi PVMBG. Aplikasi tidak memakai logo PVMBG, Badan Geologi, atau Kementerian ESDM dengan cara yang memberi kesan layanan resmi.
13. Alur Sistem
    Online: pengguna membuka aplikasi → backend mengambil atau memakai cache laporan MAGMA → validasi dan penyusunan data → bagian teks dikirim ke AI Interpreter → validasi V1–V5 → laporan dan penjelasan disimpan di perangkat → pengguna memilih mode → informasi ditampilkan.
    Offline: deteksi tidak ada koneksi → ambil data tersimpan → tampilkan dengan waktu pembaruan dan label data lama; bila kosong, beri pemberitahuan.
    AI gagal: laporan asli tetap tampil → template glosarium bila tersedia → tanpa interpretasi yang tidak tervalidasi.
14. Arsitektur dan Keputusan Teknologi
    Komponen
    Pilihan
    Catatan
    Frontend
    Nuxt.js, Vue.js, TypeScript
    PWA
    Backend
    Laravel 12
    Proxy MAGMA, cache, validasi AI, rate limit
    Penyimpanan klien
    IndexedDB, Service Worker, Cache API
    Offline
    Penyimpanan server
    Cache; basis data open source bila diperlukan
    Basis data permanen tidak wajib untuk MVP
    Deployment
    VPS dengan HTTPS
    Wajib HTTPS untuk demo daring
    AI
    Belum diputuskan
    Lihat di bawah
    TTS
    TTS perangkat atau Web Speech API
    Lihat di bawah
    Keputusan terbuka (diputuskan paling lambat 12 Desember, setelah technical briefing)
    Model AI. Seluruh komponen runtime harus open source dengan lisensi jelas, kecuali ada persetujuan tertulis panitia.
    Opsi
    Syarat
    A. Model open source di-host sendiri
    Lisensi jelas; perangkat keras mencukupi
    B. API model proprietary
    Persetujuan tertulis panitia, disimpan sebagai bukti
    C. Tanpa LLM runtime: glosarium dan template
    Paling aman secara aturan; kemampuan lebih terbatas
    Opsi C tetap dibangun sebagai fallback apa pun opsi utama yang dipilih.
    TTS. Perilaku Web Speech API berbeda antar browser dan sebagian suara berjalan lewat layanan cloud pihak ketiga. Pastikan suara yang dipakai tidak menjadikan layanan proprietary komponen runtime, atau tanyakan ke panitia.
    Tambahan: notifikasi push dan layanan peta pada umumnya proprietary dan di luar MVP; bila diperlukan, ajukan persetujuan tertulis atau gunakan alternatif open source (mis. peta berbasis OpenStreetMap).
15. Kebutuhan Non-Fungsional
    Aksesibilitas: navigasi keyboard, label aksesibel, heading konsisten, kontras memadai, informasi tidak bergantung pada warna atau audio saja, pengujian dengan screen reader.
    Kinerja: antarmuka ringan; laporan tersimpan dibuka tanpa permintaan ulang; proses AI tidak menghambat akses ke laporan asli; pemakaian API mengikuti batas penyelenggara.
    Keamanan (sesuai Ketentuan Teknis Bagian 7):
    • App ID, Secret Key, dan token hanya di backend (environment variable); tidak ada di kode, riwayat repository, maupun sisi klien.
    • Sertakan .env.example.
    • HTTPS untuk semua aplikasi yang didemokan daring.
    • Validasi seluruh input; tidak ada fungsi unggah berkas atau administrasi tanpa autentikasi.
    • Pembatasan laju pada endpoint backend, terutama endpoint AI.
    • Hasil pemindaian kerentanan dependensi (mis. composer audit, npm audit) dilampirkan pada dokumentasi; temuan kritis diperbaiki.
    • Bila kredensial atau token terbuka atau hilang, segera lapor panitia.
    Keandalan: kegagalan AI tidak menghilangkan laporan resmi; kegagalan jaringan tidak membuat cache dianggap terbaru; kegagalan pengambilan data ditampilkan jelas; data simulasi dan data resmi dibedakan.
    Keterpeliharaan: kode modular, konfigurasi lewat environment variable, dokumentasi instalasi, daftar dependensi dan lisensi. Hak ekonomi karya dialihkan ke PVMBG, sehingga kode harus mudah dipelihara pihak lain.
16. Matriks Kepatuhan terhadap Aturan Lomba
    Aturan
    Pemenuhan dalam produk
    Kredensial hanya di server; tidak di kode atau repo (Teknis 2, 7)
    Proxy backend, environment variable, .env.example
    Login maks 1 kali per jam; cache wajib; tanpa polling di bawah 3 detik (Teknis 3)
    Token disimpan, scheduler 5–10 menit, cache
    Hanya endpoint pada dokumentasi; tanpa uji penetrasi atau fuzzing (Teknis 5)
    Tabel endpoint pada Bagian 5
    Sumber, waktu, disclaimer (Teknis 8.1)
    FR-07 pada semua tampilan dan TTS
    Status sesuai MAGMA; tanpa prakiraan (Teknis 8.2–8.3)
    Data resmi tidak diubah; validasi V1 dan V3
    Cache tidak ditampilkan sebagai terkini (Teknis 8.4)
    Label data lama dan timestamp
    Tanpa logo PVMBG, ESDM (Teknis 8.5)
    Tidak dipakai
    Komponen open source berlisensi jelas; proprietary perlu izin (Teknis 10)
    Keputusan AI dan TTS pada Bagian 8; daftar lisensi
    Daftar AI yang dipakai, tim mampu menjelaskan kode (Teknis 9)
    Dicantumkan di dokumentasi; seluruh anggota memahami kode
    Hak ekonomi dialihkan ke PVMBG (Peraturan 9)
    Surat pernyataan ditandatangani semua anggota
17. Antarmuka
18. Onboarding: nama aplikasi, penjelasan singkat, pilihan Mode Tuli atau Mode Netra, disclaimer.
19. Dashboard: nama gunung, status aktivitas resmi, waktu pembaruan, ringkasan, status koneksi, tombol laporan lengkap.
20. Detail laporan: laporan asli, penjelasan sederhana berlabel AI, pengamatan, potensi bahaya, rekomendasi resmi, sumber dan timestamp.
21. Mode Tuli: ringkasan, kartu informasi, ikon berlabel, penjelasan istilah.
22. Mode Netra: navigasi sederhana, struktur berurutan, kontrol putar, jeda, dan ulangi, label sumber dan waktu yang dapat dibacakan.
23. Informasi offline: status offline, laporan tersimpan, waktu pembaruan terakhir, peringatan data mungkin tidak terbaru.
24. Kriteria Penerimaan
    ID
    Kriteria
    Kondisi lulus
    AC-01
    Integrasi MAGMA
    Backend memperoleh data laporan valid
    AC-02
    Konsistensi status
    Status, level, dan rekomendasi identik dengan sumber resmi
    AC-03
    AI Interpreter
    Lolos V1–V5; tidak mengubah makna sumber
    AC-04
    Mode Tuli
    Informasi utama terbaca lewat teks dan visual tanpa audio
    AC-05
    Mode Netra
    Informasi utama dapat diakses dengan screen reader
    AC-06
    TTS
    Informasi dapat dibacakan berurutan sesuai Bagian 6.4
    AC-07
    Offline
    Laporan tersimpan dapat dibuka tanpa internet
    AC-08
    Data lama
    Timestamp dan label data lama terlihat dan dapat dibacakan
    AC-09
    AI Fallback
    Laporan asli tetap tersedia saat AI gagal
    AC-10
    Sumber
    Sumber laporan terlihat dan dapat dibacakan
    AC-11
    Keamanan
    Tidak ada kredensial di frontend atau repo; audit dependensi dilampirkan
    AC-12
    Disclaimer
    Tampil pada setiap halaman informasi kebencanaan
    AC-13
    Kepatuhan
    Seluruh baris matriks Bagian 10 terpenuhi
25. Pengujian dan Evaluasi
    Fungsional: integrasi MAGMA, pemrosesan laporan, AI dan validasi V1–V5, Mode Tuli, Mode Netra, offline, fallback.
    Aksesibilitas: TalkBack atau VoiceOver, navigasi keyboard, keterbacaan, struktur dan label elemen.
    Pengguna: target realistis 3–5 peserta (campuran Tuli dan netra) bila akses tersedia; jika tidak sempat, dokumentasikan sebagai rencana. Hasil hanya dicantumkan bila benar-benar diperoleh. Tugas uji: menemukan status aktivitas, memahami rekomendasi, membedakan laporan resmi dan penjelasan AI, dan menggunakan fitur aksesibilitas. Catat tingkat keberhasilan dan masukan apa adanya.
26. Di Luar Lingkup
    Prediksi erupsi; penerbitan status atau peringatan sendiri; penggantian rekomendasi PVMBG; peta dan jalur evakuasi; notifikasi WhatsApp; chatbot umum; koordinasi relawan; banyak gunung api; penerjemahan otomatis ke bahasa isyarat; pemrosesan AI sepenuhnya offline.
27. Risiko dan Mitigasi
    Risiko
    Mitigasi
    MAGMA API tidak tersedia atau dibatasi
    Cache terakhir dengan penanda waktu dan status data
    AI menghasilkan informasi keliru
    Validasi V1–V5, label AI, laporan asli selalu ada, fallback
    Model atau layanan tidak memenuhi aturan lisensi
    Putuskan opsi A/B/C sebelum 12 Desember; simpan persetujuan tertulis
    Waktu 4 hari tidak cukup
    Prioritas P0 lebih dulu; offline dan P2 menyusul
    Screen reader tidak kompatibel
    Uji sejak awal pengembangan
    Data simulasi dianggap resmi
    Label simulasi yang jelas
    Kredensial bocor
    Hanya di backend; lapor panitia; kebocoran kedua dianggap pelanggaran
28. Rencana Pengerjaan 10–13 Desember
    Tanggal
    Target
    10 Des
    Ikut technical briefing; tanyakan format pengumpulan, persetujuan komponen proprietary, dan endpoint; setup proyek; MagmaClient dan cache
    11 Des
    Struktur data laporan; Dashboard dan Detail; Mode Tuli dan Mode Netra; sumber, waktu, disclaimer
    12 Des
    AI Interpreter dengan validasi dan fallback; TTS; offline; keputusan final model AI
    13 Des
    Uji aksesibilitas; audit dependensi; dokumentasi dan daftar lisensi; video demo; deploy HTTPS; surat pernyataan; kumpulkan (batas sebelum 14 Des)
29. Deliverable Pengumpulan
    [ ] Kode sumber lengkap dan .env.example
    [ ] Aplikasi yang dapat dijalankan atau didemokan (HTTPS)
    [ ] Dokumentasi singkat: nama dan deskripsi, permasalahan, fitur dan cara kerja, pemanfaatan API MAGMA, teknologi, petunjuk instalasi, tautan repository
    [ ] Video singkat demonstrasi
    [ ] Daftar komponen dan dependensi: nama, versi, sumber, lisensi
    [ ] Hasil pemindaian kerentanan dependensi
    [ ] Daftar asisten AI yang dipakai beserta kegunaannya
    [ ] Persetujuan tertulis panitia untuk komponen proprietary (bila ada)
    [ ] Surat pernyataan pengalihan hak ekonomi, ditandatangani seluruh anggota (konfirmasi format dan waktu ke panitia)
30. Pemetaan terhadap Kriteria Penilaian
    Kriteria
    Bobot
    Implementasi
    Relevansi dan dampak
    25%
    Aksesibilitas informasi gunung api untuk Tuli dan netra; latar belakang berbasis rujukan; uji pengguna
    Inovasi dan kreativitas
    20%
    Interpretasi adaptif dengan dua mode, keterlacakan ke sumber, dan AI yang dibatasi validasi
    Pemanfaatan API MAGMA
    20%
    Beberapa jenis data MAGMA melalui backend sesuai aturan
    Fungsionalitas dan teknis
    20%
    PWA, offline, aksesibilitas teruji, keamanan (7% dari bobot ini)
    Keberlanjutan
    15%
    Kode modular, dokumentasi dan lisensi jelas, roadmap
31. Keberlanjutan
    Pengembangan lanjutan: gunung api lain dan jenis bencana geologi lain, video BISINDO, bahasa daerah, serta kolaborasi dengan BPBD dan organisasi disabilitas. Karena hak ekonomi dialihkan ke PVMBG, aplikasi dirancang agar mudah dipelihara dan dikembangkan pihak penyelenggara. Rencana kemitraan dan pendanaan adalah strategi ke depan, bukan klaim bahwa kemitraan atau pendanaan telah diperoleh.
32. Prinsip Produk
33. Official First: informasi resmi MAGMA tetap sumber utama dan tidak diubah.
34. Accessible by Design: aksesibilitas bagian dari rancangan sejak awal.
35. AI as Interpreter: AI hanya membantu menyederhanakan, bukan mengambil keputusan kebencanaan.
36. Traceable Information: setiap penjelasan dapat ditelusuri ke laporan asli.
37. Offline with Transparency: data tersimpan tetap dapat diakses dengan status kesegaran yang jelas.
    Pernyataan produk. Inclusive Merapi Assistant bukan pengganti MAGMA Indonesia atau kanal peringatan resmi PVMBG. Aplikasi ini adalah lapisan aksesibilitas dan interpretasi yang membantu pengguna Tuli dan netra memahami informasi aktivitas Gunung Merapi tanpa mengubah otoritas informasi resmi.
