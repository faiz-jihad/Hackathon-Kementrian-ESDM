# Product Requirements Document (PRD) — Inclusive Merapi Assistant

**Accessible Volcanic Report Interpreter**  
**Kompetisi:** MAGMA API Hackathon 2026 (PVMBG — Badan Geologi, Kementerian ESDM)  
**Platform:** Progressive Web App (PWA)  
**Versi Dokumen:** 1.2 (Penyempurnaan Spesifikasi Teknis, Kontrak Data, Aksesibilitas, & Kepatuhan)  
**Status:** Draft MVP · **Tanggal:** 9 Desember 2026  
**Tim:** `[Isi Nama Tim]` · **Ketua Tim:** `[Isi Nama Ketua]` · **Institusi:** `[Isi Perguruan Tinggi]`

> **Ringkasan Perubahan dari v1.1 ke v1.2:**
> - Penyelarasan struktur dokumen dan penomoran bagian agar seluruh referensi silang konsisten.
> - Penyelarasan *tech stack* dengan repository aktual (`Laravel 13 / PHP 8.3+` di `backend/` dan `Nuxt 4 / Vue 3 / TypeScript` di `frontend/`).
> - Penambahan kontrak data laporan terstruktur, rancangan *endpoint* internal backend, skema penyimpanan lokal IndexedDB, serta parameter baseline aturan validasi AI (`V1`–`V5`).
> - Penambahan kriteria teknis dan keamanan dari `Peraturan_MAGMA_API_Hack_2026.pdf` (pelaporan kerentanan `1 x 24 jam`, bobot keamanan `7%`, audit dependensi, daftar komponen & lisensi, serta pengungkapan penggunaan asisten AI).
> - Penambahan standar target aksesibilitas (WCAG 2.1 AA) dan protokol evaluasi pengguna yang siap dijalankan.

---

## Daftar Isi

- [1. Ringkasan Produk](#1-ringkasan-produk)
- [2. Latar Belakang & Rumusan Masalah](#2-latar-belakang--rumusan-masalah)
- [3. Tujuan Produk & Indikator Keberhasilan](#3-tujuan-produk--indikator-keberhasilan)
- [4. Target Pengguna & Kebutuhan Aksesibilitas](#4-target-pengguna--kebutuhan-aksesibilitas)
- [5. Ruang Lingkup MVP, Prioritas, & Rencana Endpoint MAGMA](#5-ruang-lingkup-mvp-prioritas--rencana-endpoint-magma)
- [6. Kebutuhan Fungsional](#6-kebutuhan-fungsional)
- [7. Alur Sistem & Penanganan Kondisi](#7-alur-sistem--penanganan-kondisi)
- [8. Arsitektur, Kontrak Data, & Keputusan Teknologi](#8-arsitektur-kontrak-data--keputusan-teknologi)
- [9. Kebutuhan Non-Fungsional & Target Aksesibilitas](#9-kebutuhan-non-fungsional--target-aksesibilitas)
- [10. Matriks Kepatuhan Peraturan & Ketentuan Teknis Hackathon](#10-matriks-kepatuhan-peraturan--ketentuan-teknis-hackathon)
- [11. Desain Antarmuka (UI/UX)](#11-desain-antarmuka-uiux)
- [12. Kriteria Penerimaan (Acceptance Criteria)](#12-kriteria-penerimaan-acceptance-criteria)
- [13. Pengujian & Evaluasi Pengguna](#13-pengujian--evaluasi-pengguna)
- [14. Di Luar Lingkup (Out of Scope)](#14-di-luar-lingkup-out-of-scope)
- [15. Risiko & Mitigasi](#15-risiko--mitigasi)
- [16. Jadwal Pengerjaan (10–13 Desember 2026) & Deliverable](#16-jadwal-pengerjaan-1013-desember-2026--deliverable)
- [17. Pemetaan terhadap Kriteria Penilaian](#17-pemetaan-terhadap-kriteria-penilaian)
- [18. Keberlanjutan & Prinsip Produk](#18-keberlanjutan--prinsip-produk)
- [19. Lampiran Kepatuhan (Dependensi, Lisensi, & Asisten AI)](#19-lampiran-kepatuhan-dependensi-lisensi--asisten-ai)

---

## 1. Ringkasan Produk

**Inclusive Merapi Assistant** adalah aplikasi web progresif (PWA) yang membantu penyandang disabilitas **Tuli** dan **netra** mengakses, memahami, dan memverifikasi informasi aktivitas Gunung Merapi dari sumber resmi **MAGMA Indonesia (PVMBG — Badan Geologi, Kementerian ESDM)**.

Aplikasi mengambil laporan aktivitas resmi melalui backend proxy ke API MAGMA, memvalidasi serta menyusun struktur data laporan, lalu menyajikannya dalam dua pengalaman aksesibilitas:

1. **Mode Tuli (*Visual-First*):** Bahasa Indonesia sangat sederhana, kartu informasi terstruktur, ikon berlabel teks, glosarium istilah vulkanologi, dan umpan balik visual/getar non-audio.
2. **Mode Netra (*Screen Reader & Audio-First*):** Struktur HTML semantik yang kompatibel dengan pembaca layar (*TalkBack* dan *VoiceOver*) serta pembacaan berurutan berbasis *Text-to-Speech* (TTS).

Status aktivitas, potensi bahaya, dan rekomendasi resmi PVMBG **tidak pernah diubah, ditafsirkan ulang, atau diprakirakan**. Penyederhanaan bahasa oleh AI hanya hadir sebagai penjelasan tambahan yang diberi label jelas (**"Penjelasan sederhana (dibuat AI)"**) dan dapat ditelusuri kembali ke segmen laporan asli.

> **Pernyataan Produk:** Inclusive Merapi Assistant **bukan** kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia. Aplikasi ini adalah lapisan aksesibilitas dan interpretasi yang membantu pengguna Tuli dan netra memahami informasi resmi tanpa mengubah otoritas sumber asli.

---

## 2. Latar Belakang & Rumusan Masalah

### Latar Belakang Masalah

Informasi aktivitas gunung api umumnya dipublikasikan sebagai laporan teknis kebencanaan yang padat istilah vulkanologi (seperti *kegempaan hybrid*, *awan panas guguran*, *dinamika fluida*, *kubah lava*) atau melalui media visual/audio yang belum dirancang secara inklusif:

- **Penyandang netra:** Terhambat oleh tata letak visual yang kompleks, elemen non-semantik tanpa label aksesibel, dan urutan baca halaman yang tidak ramah *screen reader*.
- **Penyandang Tuli:** Menghadapi hambatan pemahaman teks teknis. Banyak penyandang Tuli berkomunikasi menggunakan bahasa isyarat sebagai bahasa utama dan memiliki keterbatasan akses terhadap kosakata teknis kebencanaan berbahasa Indonesia.

### Rujukan Awal (Wajib Diverifikasi Sebelum Pengumpulan Final)

| Rujukan | Poin yang Dirujuk | Catatan Verifikasi |
| --- | --- | --- |
| Kemenko PMK — *"Early Warning for All"* | Peringatan dini harus menjangkau tunarungu dan tunanetra; keterjangkauan peringatan dini masyarakat sekitar 6%; rata-rata 555 korban jiwa/tahun dalam 5 tahun terakhir | Tanggal terbit halaman belum tercatat; verifikasi tautan & konteks asli sebelum dikutip final |
| Pemprov Jawa Tengah (2020) — *"Difabel Butuh Alat Khusus Peringatan Dini Bencana"* | Sirine audio tidak dapat didengar penyandang tunarungu; sinyal visual tulisan tidak dapat dibaca penyandang netra | Sumber berita pemerintah daerah; cek tautan resmi |
| UNAIR — *"Paradigma Baru Penanggulangan Bencana yang Inklusif di Jawa Timur"* | Peringatan dini yang bertumpu pada suara tanpa teks/getaran membatasi tunarungu dan tunanetra | Artikel institusi akademik; verifikasi kutipan |
| Pedoman Layanan Disabilitas Pemkab Gunungkidul | Tuli total sering mengalami hambatan perkembangan kosakata bahasa tulis akibat keterbatasan asupan informasi | Panduan layanan daerah (bukan data statistik) |
| BPS — *"Potret Penyandang Disabilitas di Indonesia: Hasil Long Form SP2020"* | Angka prevalensi nasional disabilitas penglihatan dan pendengaran | Gunakan langsung publikasi resmi BPS; hindari angka sekunder yang saling bertentangan |

*(Catatan: Kebutuhan spesifik pengguna Tuli dan netra dalam memahami laporan MAGMA belum divalidasi secara empiris pada tahap pra-pengembangan dan tidak ditemukan data terpilah jumlah penyandang Tuli/netra khusus di kawasan Merapi. Validasi dilakukan melalui rencana uji pengguna pada Bagian 13.)*

### Rumusan Masalah

Bagaimana membantu pengguna Tuli dan netra mengakses, memahami, dan memverifikasi informasi teknis dalam laporan aktivitas Gunung Merapi dari MAGMA Indonesia melalui penyajian adaptif yang akurat, transparan, dan tetap dapat ditelusuri ke sumber resmi?

---

## 3. Tujuan Produk & Indikator Keberhasilan

### Tujuan Produk

1. Mempermudah penyandang disabilitas Tuli dan netra mengakses informasi aktivitas Gunung Merapi secara mandiri.
2. Menyederhanakan istilah teknis vulkanologi tanpa mengubah makna, status aktivitas, ataupun rekomendasi resmi PVMBG.
3. Menjaga keaslian informasi, keterlacakan (*traceability*), dan kepatuhan atribusi **MAGMA Indonesia, PVMBG**.
4. Menyediakan akses ke laporan dan interpretasi tersimpan saat kondisi *offline* lengkap dengan waktu pembaruan dan indikator kesegaran data.

### Indikator Keberhasilan (KPI MVP)

| Aspek | Indikator Terukur |
| --- | --- |
| **Integrasi Data** | Backend berhasil mengambil, memvalidasi, dan meng-*cache* data laporan Merapi dari API MAGMA secara berkala. |
| **Keakuratan Informasi Resmi** | `0` ketidaksesuaian antara status aktivitas, tingkat aktivitas, dan rekomendasi resmi di aplikasi dengan sumber resmi MAGMA. |
| **Keterlacakan AI** | `100%` penjelasan AI yang tampil lolos aturan validasi `V1`–`V5`, berlabel AI, dan terhubung ke segmen sumber asli. |
| **Ketahanan Fallback** | Ketika layanan AI dimatikan atau gagal, aplikasi tetap menampilkan laporan resmi lengkap (`100%` ketersediaan data inti). |
| **Akses Offline** | Laporan terakhir beserta *timestamp* dan label status *cache* tetap dapat dibuka tanpa koneksi internet. |
| **Validasi Pengguna** | Hasil uji pengguna/aksesibilitas dicatat secara objektif apa adanya sesuai temuan di lapangan (Bagian 13). |

---

## 4. Target Pengguna & Kebutuhan Aksesibilitas

| Kelompok Pengguna | Profil & Hambatan | Kebutuhan Utama dalam Aplikasi |
| --- | --- | --- |
| **Pengguna Utama: Penyandang Tuli** | Mengandalkan informasi visual; sering kesulitan memahami istilah teknis vulkanologi dan kalimat pasif panjang | Kalimat sangat singkat dan sederhana, kartu informasi terstruktur, ikon berlabel teks, glosarium istilah, tanpa ketergantungan pada audio, serta getar perangkat opsional |
| **Pengguna Utama: Penyandang Netra** | Mengakses informasi melalui *screen reader* (*TalkBack*/*VoiceOver*) atau audio; terhambat oleh struktur DOM yang tidak semantik | HTML semantik, hierarki heading logis (`h1`–`h3`), label ARIA jelas, navigasi keyboard penuh, *skip link*, kontrol TTS (putar/jeda/ulangi/kecepatan), urutan baca terstruktur |
| **Pengguna Sekunder** | Masyarakat sekitar Merapi, organisasi disabilitas, relawan, dan pendamping kebencanaan | Ringkasan cepat yang mudah dibacakan/dijelaskan ulang sambil tetap dapat menunjukkan teks resmi PVMBG |

---

## 5. Ruang Lingkup MVP, Prioritas, & Rencana Endpoint MAGMA

MVP difokuskan pada **Gunung Merapi** dengan sumber data utama **MAGMA Indonesia API**. Prioritas disusun agar fitur inti selesai dalam siklus pengembangan **10–13 Desember 2026**.

### Prioritas Fitur MVP

| ID | Fitur | Prioritas | Keterangan |
| --- | --- | --- | --- |
| `FR-01` | Integrasi MAGMA API melalui backend proxy | **P0** | Autentikasi token server-side, scheduler/cache >= 5 menit, tanpa kredensial di klien |
| `FR-02` | Normalisasi, strukturisasi, dan validasi data laporan | **P0** | Memisahkan field resmi vs. teks narasi pengamatan/potensi bahaya |
| `FR-03` | AI Report Interpreter dengan validasi `V1`–`V5` | **P0** | Menyederhanakan teks teknis dengan caching per hash laporan & rate limiting |
| `FR-04` | Mode Tuli (*Visual-First*) | **P0** | Kartu ringkas, ikon berlabel teks, teks sederhana, rekomendasi verbatim |
| `FR-05` | Mode Netra (*Screen Reader & TTS*) | **P0** | Semantic HTML, ARIA, keyboard nav, urutan baca TTS baku + kontrol putar/jeda/ulangi |
| `FR-06` | Sumber, *timestamp*, & *disclaimer* di setiap tampilan | **P0** | Wajib tampil visual & terbaca TTS di seluruh halaman informasi kebencanaan |
| `FR-07` | Mekanisme *AI Fallback* (laporan asli + template glosarium) | **P0** | Menjamin aplikasi tetap informatif bila AI gagal/ditolak validator |
| `FR-08` | Akses *offline* via PWA, Service Worker, & IndexedDB | **P1** | Menyimpan laporan terakhir, interpretasi, dan metadata waktu |
| `FR-09` | Indikator status koneksi & kesegaran data (*stale banner*) | **P1** | Membedakan data terkini, data *cache* lama, dan data simulasi demo |
| `FR-10` | Glosarium interaktif, kontrol kecepatan TTS, mode kontras tinggi | **P2** | Penyempurnaan kenyamanan aksesibilitas |

### Rencana Pemanfaatan API MAGMA

Menggunakan minimal **2–3 jenis data/endpoint MAGMA** yang tersedia pada dokumentasi API resmi (dibagikan saat *technical briefing* **10 Desember 2026**). Sesuai ketentuan teknis, backend **hanya** boleh mengakses endpoint yang tercantum dalam dokumentasi resmi.

| Jenis Data MAGMA | Endpoint Resmi (Diisi 10 Des) | Frekuensi Cache Server | Kegunaan dalam Aplikasi |
| --- | --- | --- | --- |
| Laporan Aktivitas Gunung Api (VAR / Merapi) | `[Isi sesuai dokumentasi resmi]` | 5–10 menit | Status aktivitas, pengamatan visual/instrumental, potensi bahaya, rekomendasi resmi, waktu laporan |
| Data Gunung Api / Informasi Dasar Merapi | `[Isi sesuai dokumentasi resmi]` | 60 menit / harian | Identitas gunung api, koordinat/wilayah administratif, status tingkat aktivitas referensi |
| Informasi Kebencanaan Pendukung (mis. VONA / Berita / Peringatan) | `[Isi jika tersedia di dokumentasi]` | 10–15 menit | Konteks tambahan laporan (opsional bila relevan untuk Merapi) |

---

## 6. Kebutuhan Fungsional

### 6.1 Integrasi MAGMA API (`FR-01`, `FR-02`, `FR-06`)

Backend Laravel bertugas sebagai *proxy* resmi antara frontend PWA dan API MAGMA Indonesia.

- **Data yang Diharapkan (mengikuti skema dokumentasi resmi):** nama gunung api, status & tingkat aktivitas (Level I–IV), waktu publikasi/pembaruan laporan, hasil pengamatan visual, hasil pengamatan kegempaan/instrumental, potensi bahaya, dan rekomendasi resmi PVMBG.
- **Aturan Ketat Integrasi:**
  1. Status dan tingkat aktivitas **tidak boleh** diubah, ditafsirkan ulang, atau diprakirakan.
  2. Rekomendasi resmi ditampilkan **verbatim** (persis kata per kata) pada semua mode. Versi bahasa sederhana hanya boleh muncul pada bagian terpisah berlabel **"Penjelasan sederhana (dibuat AI)"**.
  3. Teks laporan asli **selalu dapat dibuka** oleh pengguna untuk verifikasi silang.
  4. Sumber wajib dicantumkan sebagai **"MAGMA Indonesia, PVMBG"**.
  5. Permintaan login API MAGMA hanya melalui backend, maksimal **1 kali per jam** per pasangan kredensial. Bearer token disimpan aman di cache/storage server dan dipakai ulang sampai kedaluwarsa/dinonaktifkan.
  6. Pengambilan data berkala menggunakan interval jauh di atas batas larangan 3 detik (disarankan **5–10 menit**) dan wajib memakai *cache* server.

### 6.2 AI Report Interpreter & Validasi `V1`–`V5` (`FR-03`, `FR-07`)

AI hanya bertugas menyederhanakan bahasa dari segmen teks laporan resmi tanpa menambah fakta baru.

- **Contoh Transformasi:**
  - *Teks asli:* "Terjadi peningkatan aktivitas kegempaan yang mengindikasikan adanya dinamika fluida di bawah permukaan."
  - *Penjelasan sederhana (dibuat AI):* "Gempa kecil yang berkaitan dengan pergerakan cairan atau gas di dalam gunung meningkat."
- **Aturan Validasi Otomatis (`V1`–`V5`) — Gagal salah satu berarti seluruh keluaran AI dibuang dan sistem beralih ke *fallback*:**

| ID | Aturan Validasi | Kriteria Teknis Pemeriksaan |
| --- | --- | --- |
| `V1` | Konsistensi status & tingkat aktivitas | String level/status pada keluaran AI harus identik dengan data resmi (tidak boleh naik/turun atau berubah istilah). |
| `V2` | Integritas angka, tanggal, lokasi, & jarak | Setiap angka, satuan jarak (`km`, `m`), nama wilayah/sungai, dan tanggal pada output AI harus ada di teks sumber resmi. |
| `V3` | Bebas prakiraan & prediksi | Output tidak boleh mengandung daftar kata/frasa terlarang seperti: `"akan meletus"`, `"diprediksi"`, `"diperkirakan erupsi"`, `"berpotensi naik status"`, `"dalam waktu dekat akan"`, `"segera mengungsi sekarang"` (kecuali kutipan rekomendasi resmi). |
| `V4` | Keterbacaan & batas panjang kalimat | Kalimat disusun dalam bahasa Indonesia sederhana dengan target maksimal `<= 20` kata per kalimat dan `<= 3` kalimat per kartu segmen. |
| `V5` | Keterlacakan (*traceability*) ke segmen asli | Setiap item penjelasan wajib menyertakan `source_segment_id` dan kutipan ringkas segmen laporan asli yang menjadi dasarnya. |

- **Efisiensi & Perlindungan Endpoint:**
  - Hasil interpretasi AI di-*cache* di server berdasarkan **SHA-256 hash** dari teks laporan resmi (satu versi laporan hanya diproses sekali).
  - Endpoint AI di backend dilindungi *rate limiting* dan tidak menerima teks arbitrer bebas dari publik (hanya memproses laporan resmi tervalidasi atau ID laporan yang ada di server).
- **Mekanisme Fallback (`FR-07`):**
  - Jika layanan AI *timeout*, tidak tersedia, kuota habis, atau ditolak oleh validator `V1`–`V5`, backend mengembalikan laporan resmi lengkap disertai penjelasan istilah berbasis **kamus glosarium deterministik** yang telah dikurasi tim.

### 6.3 Mode Tuli — Visual-First Accessibility (`FR-04`)

- Ringkasan status aktivitas di bagian paling atas dengan indikator visual yang memiliki **ikon + label teks + warna** (informasi tidak pernah dibedakan hanya dengan warna).
- Kartu informasi terpisah per topik: **Status Aktivitas**, **Pengamatan Utama**, **Potensi Bahaya**, dan **Rekomendasi Resmi (Verbatim)**.
- Tombol/tautan **"Lihat Teks Asli"** pada setiap penjelasan sederhana.
- Glosarium istilah vulkanologi yang dapat diperluas (*expandable*) langsung dari kata kunci teknis.
- Dukungan getar perangkat (*Vibration API*) opsional saat status aktivitas berubah bila diizinkan pengguna dan didukung browser.
- **Keterbukaan keterbatasan:** Penyederhanaan teks bahasa Indonesia belum sepenuhnya menggantikan bahasa isyarat; integrasi video BISINDO dicatat pada roadmap pasca-MVP.

### 6.4 Mode Netra — Screen Reader & Audio-First (`FR-05`)

- Struktur semantik HTML5 (`<header>`, `<main>`, `<section>`, `<article>`, `<nav>`, `<footer>`) dengan satu `<h1>` per halaman dan urutan heading berjenjang (`h1 -> h2 -> h3`).
- Tautan **"Lewati ke konten utama" (*Skip to content*)** di awal halaman.
- Seluruh tombol, ikon, dan indikator status memiliki `aria-label` atau teks tersembunyi (*sr-only*) yang deskriptif, serta `aria-live="polite"` untuk perubahan status koneksi/pembacaan.
- **Urutan Pembacaan TTS Baku:**
  1. *Disclaimer* singkat bahwa aplikasi bukan kanal resmi PVMBG.
  2. Sumber laporan (**"MAGMA Indonesia, PVMBG"**).
  3. Waktu publikasi laporan & waktu pembaruan terakhir (termasuk peringatan jika sedang membaca data *cache* lama).
  4. Status dan tingkat aktivitas resmi Merapi.
  5. Rekomendasi resmi PVMBG (*verbatim*).
  6. Penjelasan sederhana (dibuat AI) atau glosarium *fallback*.
- Kontrol audio aksesibel lewat keyboard: **Putar**, **Jeda/Lanjut**, **Ulangi dari Awal**, **Lewati Bagian**, dan **Kecepatan Baca** (`0.8x`, `1.0x`, `1.2x`).
- TTS ditegaskan sebagai **fasilitas bantu**, bukan pengganti *screen reader* (*TalkBack*/*VoiceOver*).

### 6.5 Akses Offline & Transparansi Kesegaran Data (`FR-08`, `FR-09`)

- **Data yang Disimpan di Klien (IndexedDB):**
  - Laporan resmi terakhir yang terstruktur (`merapi_latest_report`).
  - Hasil interpretasi AI yang lolos validasi (`merapi_latest_interpretation`).
  - Metadata waktu: `published_at`, `fetched_at`, `cached_at`, dan `source_hash`.
  - Preferensi aksesibilitas pengguna (`mode`: `deaf` | `blind`, kecepatan TTS, kontras).
- **Aturan Transparansi Offline:**
  - Data *cache* **tidak pernah** ditampilkan seolah-olah kondisi terkini.
  - Apabila aplikasi mendeteksi kondisi *offline* atau umur data melebihi ambang kesegaran (mis. `> 6 jam` sejak pembaruan terakhir atau gagal sinkronisasi backend), banner peringatan tampil jelas secara visual dan terbaca *screen reader*/TTS: *"Menampilkan data tersimpan per [waktu]. Data mungkin bukan kondisi terbaru."*
  - Jika belum pernah ada sinkronisasi sama sekali saat *offline*, aplikasi menampilkan pemberitahuan bahwa data belum tersedia *offline*, atau menawarkan mode demonstrasi menggunakan **data simulasi** yang diberi label eksplisit **"DATA SIMULASI — BUKAN DATA RESMI TERKINI"**.

### 6.6 Sumber, Waktu, & Disclaimer (`FR-06`)

Setiap halaman informasi kebencanaan (dan awal skrip TTS) wajib memuat:

1. **Sumber Resmi:** `"MAGMA Indonesia, PVMBG"`
2. **Waktu Publikasi Laporan** & **Waktu Terakhir Diperbarui**
3. **Status Koneksi / Cache** (`Online — Terkini` | `Cache Tersimpan` | `Offline` | `Simulasi Demo`)
4. **Disclaimer:** *"Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia."*
5. **Larangan Identitas Menyesatkan:** Tidak menggunakan logo PVMBG, Badan Geologi, atau Kementerian ESDM dengan cara yang memberi kesan aplikasi merupakan portal resmi instansi pemerintah.

---

## 7. Alur Sistem & Penanganan Kondisi

Alur lengkap sistem mengacu pada diagram pada [`docs/flowchart.jpeg`](./docs/flowchart.jpeg) yang mencakup empat skenario operasional:

1. **Skenario Online (Normal):**
   - Pengguna membuka PWA → periksa cache lokal → internet tersedia → frontend meminta laporan ke Laravel Backend.
   - Backend memeriksa *server cache*; jika kedaluwarsa, backend mengambil laporan terbaru dari MAGMA API menggunakan bearer token tersimpan → validasi & strukturkan data → simpan ke server cache.
   - Backend mengecek cache interpretasi berdasarkan `report_hash`; jika belum ada, kirim segmen teknis ke AI Interpreter → jalankan validator `V1`–`V5`.
   - Jika lolos `V1`–`V5`, gabungkan data resmi + penjelasan AI; jika gagal, gunakan *fallback* glosarium.
   - Frontend menyimpan laporan resmi & penjelasan ke IndexedDB → pengguna memilih **Mode Tuli** atau **Mode Netra** → tampilkan sumber & waktu pembaruan.
2. **Skenario Offline dengan Cache Tersedia:**
   - Internet tidak tersedia → frontend mengambil laporan & interpretasi terakhir dari IndexedDB → tampilkan banner status *offline* dan label waktu pembaruan terakhir.
3. **Skenario Offline Tanpa Cache (First-Run Offline):**
   - Internet tidak tersedia dan IndexedDB kosong → tampilkan pemberitahuan belum ada data *offline*, atau tampilkan data simulasi berlabel **Simulasi** lengkap dengan *template* penjelasan simulasi untuk keperluan demonstrasi.
4. **Skenario AI Gagal / Rate Limited / Ditolak Validator:**
   - Laporan resmi PVMBG tetap ditampilkan utuh (`100%` tidak terblokir proses AI) disertai *template* penjelasan dari kamus glosarium istilah vulkanologi.

---

## 8. Arsitektur, Kontrak Data, & Keputusan Teknologi

### 8.1 Arsitektur Aplikasi

- **Frontend (`frontend/`):** Nuxt `^4.7.1`, Vue `^3.5.46`, Vue Router `^5.5.3`, TypeScript, modul PWA (Service Worker + Cache API + IndexedDB). Berfungsi murni sebagai lapisan presentasi aksesibel dan penyimpanan *offline* lokal.
- **Backend (`backend/`):** Laravel `^13.0` (`PHP ^8.3+`), SQLite (default `.env.example`, atau database open-source lain bila diperlukan). Berfungsi sebagai *API Gateway/Proxy* ke MAGMA Indonesia, pengelola token autentikasi, *server cache*, *AI Interpreter orchestrator*, validator `V1`–`V5`, dan *rate limiter*.

### 8.2 Rancangan Endpoint Internal Backend (`backend/routes/api.php`)

| Method & Path | Fungsi | Rate Limit & Cache |
| --- | --- | --- |
| `GET /api/v1/health` | Status kesehatan backend & status koneksi MAGMA terakhir | Ringan, tanpa kredensial |
| `GET /api/v1/merapi/report` | Mengembalikan paket laporan resmi Merapi + interpretasi AI tervalidasi (atau *fallback*) + metadata kesegaran | Server cache `5–10` menit; tidak memicu login MAGMA > 1x/jam |
| `GET /api/v1/glossary` | Daftar istilah vulkanologi terkurasi beserta penjelasan sederhana | Cache statis / 24 jam |

### 8.3 Kontrak JSON Terstruktur (Backend → Frontend)

```json
{
  "meta": {
    "source": "MAGMA Indonesia, PVMBG",
    "disclaimer": "Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia.",
    "data_mode": "official",
    "published_at": "2026-12-10T06:00:00+07:00",
    "fetched_at": "2026-12-10T06:05:00+07:00",
    "report_hash": "sha256:...",
    "is_cached": false
  },
  "official_report": {
    "volcano_name": "Gunung Merapi",
    "activity_status": "Level III (Siaga)",
    "observation_summary": "Teks pengamatan resmi apa adanya...",
    "hazard_potential": "Teks potensi bahaya resmi apa adanya...",
    "recommendations_verbatim": [
      "Teks rekomendasi resmi PVMBG persis kata per kata..."
    ],
    "raw_segments": [
      { "id": "seg-obs-1", "section": "observation", "text": "..." },
      { "id": "seg-haz-1", "section": "hazard", "text": "..." }
    ]
  },
  "interpretation": {
    "status": "validated",
    "label": "Penjelasan sederhana (dibuat AI)",
    "validator_passed": ["V1", "V2", "V3", "V4", "V5"],
    "items": [
      {
        "source_segment_id": "seg-obs-1",
        "source_excerpt": "Terjadi peningkatan aktivitas kegempaan...",
        "simplified_text": "Gempa kecil yang berkaitan dengan pergerakan cairan atau gas di dalam gunung meningkat.",
        "glossary_terms": ["kegempaan", "dinamika fluida"]
      }
    ],
    "fallback_glossary": []
  }
}
```

### 8.4 Keputusan Terbuka Teknologi (Batas Keputusan: 12 Desember 2026)

Sesuai **Ketentuan Teknis Bagian 10**, seluruh komponen *runtime* wajib berbasis *open-source* berlisensi jelas kecuali memperoleh **persetujuan tertulis panitia** (atau tersedia alternatif *open-source* yang setara untuk layanan proprietary tertentu).

| Komponen | Opsi yang Dievaluasi | Syarat Kepatuhan & Keputusan |
| --- | --- | --- |
| **Model AI Interpreter** | **Opsi A:** Model *open-source self-hosted* (mis. LLM ringan lokal/server)<br>**Opsi B:** API LLM proprietary<br>**Opsi C:** Deterministik berbasis glosarium & *rule-based template* (tanpa LLM runtime) | **Opsi C** wajib dibangun sebagai *fallback* permanen. **Opsi A** diprioritaskan bila perangkat keras/VPS memadai; **Opsi B** hanya digunakan jika ada **persetujuan tertulis panitia** yang disimpan sebagai bukti. |
| **Text-to-Speech (TTS)** | **Web Speech API** (`window.speechSynthesis` bawaan browser/perangkat) + opsi fallback panduan *screen reader* | Karena perilaku suara Web Speech API berbeda antar browser dan sebagian suara OS/browser dapat memanggil layanan cloud pihak ketiga, pastikan pemilihan *voice* lokal perangkat atau konfirmasi ke panitia saat *technical briefing* 10 Desember. |

---

## 9. Kebutuhan Non-Fungsional & Target Aksesibilitas

### Aksesibilitas (Target Acuan: WCAG 2.1 Level AA)

- **Kontras Warna:** Minimal `4.5:1` untuk teks normal dan `3:1` untuk teks besar/ikon informasi penting.
- **Ukuran Target Sentuh:** Minimal `44 x 44 px` untuk tombol mode, kontrol audio TTS, dan kartu interaktif.
- **Navigasi Keyboard:** Seluruh alur utama dapat dioperasikan dengan `Tab`, `Shift+Tab`, `Enter`, dan `Space` dengan indikator *focus ring* yang jelas.
- **Independensi Modalitas:** Informasi penting tidak pernah bergantung pada warna saja (untuk pengguna buta warna/Tuli) atau audio saja.

### Keamanan (Sesuai Ketentuan Teknis Bagian 7 — Bobot 7% dari Penilaian Teknis)

- `MAGMA_APP_ID`, `MAGMA_APP_SECRET`, token akses, dan kunci layanan AI hanya tersimpan di `backend/.env` (*environment variable*), tidak ada di kode sumber, riwayat Git, atau bundle frontend.
- Menyertakan [`backend/.env.example`](../backend/.env.example) yang bersih tanpa rahasia.
- Deployment daring wajib menggunakan **HTTPS** (sekaligus syarat wajib Service Worker PWA).
- Validasi ketat seluruh input; tidak ada fitur unggah berkas publik maupun panel administrasi tanpa autentikasi.
- Pembatasan laju (*rate limiting*) pada API backend, khususnya endpoint interpretasi AI.
- Menyertakan hasil audit kerentanan dependensi (`composer audit` dan `npm audit`) serta memperbaiki temuan kritis sebelum pengumpulan.
- **Pelaporan Kerentanan (Ketentuan Teknis Bagian 6):** Jika secara tidak sengaja menemukan celah keamanan pada API/sistem PVMBG, wajib melapor secara tertutup ke panitia maksimal `1 x 24 jam` dan tidak menyebarluaskannya.

### Kinerja, Keandalan, & Keterpeliharaan

- Antarmuka ringan dengan skor *bundle* minimal; data tersimpan terbuka instan dari IndexedDB tanpa permintaan jaringan ulang.
- Kegagalan AI tidak pernah memblokir tampilan laporan resmi PVMBG.
- Kode modular dengan dokumentasi instalasi lengkap karena **hak ekonomi hasil karya dialihkan kepada PVMBG** sehingga harus mudah dipelihara dan dikembangkan oleh pihak lain.

---

## 10. Matriks Kepatuhan Peraturan & Ketentuan Teknis Hackathon

| Ketentuan Lomba | Referensi Aturan | Implementasi pada Sistem |
| --- | --- | --- |
| Kredensial hanya di backend; `.env.example` tersedia | Teknis 2, 7.1 | Proxy backend Laravel, environment variable, `.env.example`, `.gitignore` ketat |
| Login MAGMA maks 1x/jam; cache wajib; tanpa polling `< 3` detik | Teknis 3.2, 3.4 | Penyimpanan bearer token di server, interval scheduler `5–10` menit, server cache |
| Hanya akses endpoint resmi; tanpa scanning/fuzzing/pentest | Teknis 5 | Hanya memanggil endpoint pada dokumentasi briefing 10 Desember |
| Wajib HTTPS, validasi input, audit dependensi (`npm`/`composer audit`) | Teknis 7.1–7.5 | Deployment HTTPS, validasi request, lampiran laporan audit |
| Sumber `"MAGMA Indonesia, PVMBG"`, waktu, dan *disclaimer* | Teknis 8.1 | Komponen banner/footer wajib di semua halaman & pembukaan TTS |
| Status & level identik MAGMA; dilarang memprakirakan | Teknis 8.2–8.3 | Data resmi *verbatim* + validator `V1` & `V3` |
| Cache tidak ditampilkan sebagai data terkini | Teknis 8.4 | Indikator kesegaran data & banner peringatan data *cache* lama |
| Dilarang menggunakan logo PVMBG/Badan Geologi/ESDM seolah resmi | Teknis 8.5 | Menggunakan ikon aplikasi sendiri tanpa logo instansi |
| Pengungkapan asisten AI & seluruh tim paham kode | Teknis 9 | Lampiran Bagian 19 & *code walkthrough* internal tim |
| Komponen runtime open-source berlisensi jelas / izin tertulis | Teknis 10 | Daftar komponen Bagian 19 & persetujuan tertulis bila ada komponen proprietary |
| Pengalihan hak ekonomi ke PVMBG | Peraturan 9 | Surat pernyataan ditandatangani seluruh anggota tim |

---

## 11. Desain Antarmuka (UI/UX)

1. **Halaman Onboarding / Pilih Mode:** Nama aplikasi, penjelasan singkat tujuan, pilihan cepat **Mode Tuli** atau **Mode Netra** (tersimpan di IndexedDB agar kunjungan berikutnya langsung masuk ke mode pilihan), dan *disclaimer* resmi.
2. **Dashboard Merapi:** Nama gunung (`Gunung Merapi`), status & tingkat aktivitas resmi dengan ikon berlabel, waktu publikasi & waktu pembaruan terakhir, status koneksi (`Online` / `Offline` / `Cache` / `Simulasi`), ringkasan singkat, dan tombol ke detail lengkap.
3. **Halaman Detail Laporan:**
   - **Mode Tuli:** Kartu visual (*Pengamatan*, *Potensi Bahaya*, *Rekomendasi Resmi Verbatim*), blok terpisah *"Penjelasan sederhana (dibuat AI)"* dengan tautan ke segmen asli, serta *tooltip/accordion* glosarium istilah.
   - **Mode Netra:** Urutan heading semantik, kontrol pemutar TTS tersemat di bagian atas (*Putar*, *Jeda*, *Ulangi*, *Kecepatan*), pembacaan terurut sesuai Bagian 6.4, dan tombol lompat bagian.
4. **Tampilan Offline / Data Simulasi:** Banner kontras tinggi berisi status koneksi, waktu data terakhir diambil, peringatan bahwa data mungkin sudah tidak mutakhir, serta lencana **SIMULASI** apabila memakai data demo.

---

## 12. Kriteria Penerimaan (Acceptance Criteria)

| ID | Kriteria | Kondisi Lulus |
| --- | --- | --- |
| `AC-01` | Integrasi MAGMA | Backend memperoleh data laporan valid dari API MAGMA dengan token tersimpan |
| `AC-02` | Konsistensi Status | Status, tingkat aktivitas, dan rekomendasi tampil identik (`100%` sama) dengan MAGMA |
| `AC-03` | AI Interpreter & `V1`–`V5` | Penjelasan lolos `V1`–`V5`, berlabel AI, dan menampilkan tautan segmen asli |
| `AC-04` | AI Fallback | Ketika AI gagal/dimatikan, laporan resmi dan glosarium tetap tampil utuh |
| `AC-05` | Mode Tuli | Seluruh informasi inti terbaca jelas lewat teks sederhana, kartu, dan ikon tanpa audio |
| `AC-06` | Mode Netra | Seluruh informasi inti dan navigasi dapat dioperasikan dengan keyboard dan *screen reader* |
| `AC-07` | TTS Berurutan | Audio TTS membacakan urutan *disclaimer* → sumber → waktu → status → rekomendasi → penjelasan |
| `AC-08` | Offline & Data Lama | Laporan tersimpan terbuka tanpa internet lengkap dengan *timestamp* dan label data lama |
| `AC-09` | Sumber & Disclaimer | `"MAGMA Indonesia, PVMBG"`, waktu, dan *disclaimer* tampil di setiap halaman bencana |
| `AC-10` | Keamanan & Audit | Tidak ada kredensial di klien/repo; HTTPS aktif; hasil `composer audit` & `npm audit` dilampirkan |
| `AC-11` | Kepatuhan Lomba | Seluruh baris matriks kepatuhan pada Bagian 10 terpenuhi |

---

## 13. Pengujian & Evaluasi Pengguna

### 13.1 Pengujian Fungsional & Teknis

- **Unit & Integration Test Backend (`composer run test`):** Pengujian `MagmaClient` (mock response & token reuse <= 1x/jam), validator `V1`–`V5` (kasus lolos & gagal tiap aturan), *hash caching*, *rate limiting*, dan *fallback*.
- **Pengujian Frontend & PWA:** Pengujian *offline mode* via Chrome DevTools, persistensi IndexedDB, rendering label simulasi, dan validasi *build* (`npm run build`).
- **Audit Keamanan:** Menjalankan `composer audit` di `backend/` dan `npm audit` di `frontend/`.

### 13.2 Pengujian Aksesibilitas

- Navigasi keyboard penuh (*Tab order*, fokus terlihat, tanpa *keyboard trap*).
- Audit otomatis (Lighthouse Accessibility / axe DevTools) untuk kontras dan atribut ARIA.
- Uji manual menggunakan *screen reader* (**TalkBack** di Android dan/atau **VoiceOver** di iOS/macOS).

### 13.3 Protokol Uji Pengguna (Target: 3–5 Peserta Campuran Tuli & Netra)

*(Apabila akses peserta terbatas dalam rentang 4 hari hackathon, dokumentasikan sebagai rencana evaluasi lanjutan; **hanya cantumkan hasil yang benar-benar diperoleh dan diuji**.)*

- **Skenario Tugas Uji:**
  1. Menemukan status dan tingkat aktivitas Gunung Merapi terkini.
  2. Menemukan dan memahami rekomendasi resmi PVMBG.
  3. Membedakan antara teks laporan resmi PVMBG dan bagian *"Penjelasan sederhana (dibuat AI)"*.
  4. Mengaktifkan fitur aksesibilitas sesuai kebutuhan (kartu/glosarium di Mode Tuli; *screen reader*/TTS di Mode Netra) dan menguji kondisi *offline*.
- **Pencatatan Hasil (Diisi Setelah Uji Nyata):**
  - Tingkat keberhasilan penyelesaian tugas (`Tugas 1–4`), waktu rata-rata, kendala pemahaman istilah, serta masukan perbaikan apa adanya.

---

## 14. Di Luar Lingkup (Out of Scope)

- Prediksi atau pemodelan probabilitas erupsi.
- Penerbitan status aktivitas atau peringatan dini mandiri di luar PVMBG.
- Pengubahan atau peringkasan ulang teks rekomendasi resmi PVMBG.
- Peta bahaya interaktif, penentuan rute evakuasi, atau koordinasi relawan.
- Notifikasi WhatsApp, push notification proprietary, atau chatbot percakapan umum.
- Dukungan banyak gunung api secara bersamaan pada rilis MVP.
- Penerjemahan otomatis ke bahasa isyarat / avatar video BISINDO.
- Inferensi model LLM sepenuhnya secara *offline* di perangkat klien.

---

## 15. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| MAGMA API belum stabil / kuota terbatas / gangguan jaringan | Data terbaru gagal diambil | *Server cache* (5–10 menit) + IndexedDB lokal dengan penanda waktu & label data lama |
| AI menghasilkan informasi keliru atau bernada prediksi | Melanggar aturan akurasi lomba (diskualifikasi) | Validasi ketat `V1`–`V5`, label eksplisit AI, teks asli selalu tampil, *fallback* glosarium deterministik |
| Model AI atau TTS melanggar ketentuan lisensi *open-source* | Tidak lolos audit komponen Bagian 10 | Putuskan Opsi A/B/C paling lambat 12 Des; ajukan persetujuan tertulis panitia jika memakai layanan proprietary |
| Waktu pengembangan 4 hari (`10–13 Des`) tidak mencukupi | Fitur inti tidak selesai | Disiplin eksekusi berurutan: selesaikan seluruh **P0** terlebih dahulu sebelum **P1** (*offline*) dan **P2** |
| Struktur antarmuka tidak kompatibel dengan *screen reader* | Mode Netra gagal memenuhi tujuan utama | Mulai dengan HTML semantik & pengujian TalkBack/VoiceOver sejak hari ke-2 |
| Kredensial API MAGMA bocor ke Git/frontend | Pencabutan kredensial / diskualifikasi | Simpan hanya di `backend/.env`, jaga `.gitignore`, periksa `git diff` sebelum setiap *push* |

---

## 16. Jadwal Pengerjaan (10–13 Desember 2026) & Deliverable

### Rencana Sprint 4 Hari

| Tanggal | Fokus Utama & Target Luaran |
| --- | --- |
| **10 Des 2026** | Hadiri *technical briefing*; konfirmasi endpoint resmi, format pengumpulan, surat hak ekonomi, serta klarifikasi komponen AI/TTS ke panitia. Setup `MagmaClient` (`backend/`), token caching (<= 1x/jam), scheduler/cache, dan struktur normalisasi laporan (`FR-01`, `FR-02`). |
| **11 Des 2026** | Finalisasi kontrak API internal; bangun halaman Onboarding, Dashboard, Detail Laporan, **Mode Tuli**, **Mode Netra** (semantic HTML & keyboard nav), serta komponen wajib sumber, *timestamp*, & *disclaimer* (`FR-04`, `FR-05`, `FR-06`). |
| **12 Des 2026** | Keputusan final model AI & TTS; implementasi **AI Report Interpreter** + validator `V1`–`V5` + *hash cache* + **Fallback glosarium** (`FR-03`, `FR-07`); implementasi kontrol TTS berurutan; implementasi PWA **IndexedDB & offline banner** (`FR-08`, `FR-09`). |
| **13 Des 2026** | Fitur **P2** bila waktu mencukupi (`FR-10`); uji fungsional & aksesibilitas (*screen reader*, keyboard, offline); jalankan `composer audit` & `npm audit`; lengkapi daftar komponen/lisensi & daftar asisten AI; deploy HTTPS; rekam video demo; tanda tangan surat pengalihan hak ekonomi; kumpulkan seluruh deliverable **sebelum 14 Desember 2026**. |

### Checklist Deliverable Pengumpulan (Peraturan Bagian 6 & Teknis Bagian 7–10)

- [ ] Kode sumber lengkap beserta `.env.example` (bebas kredensial & tanpa *history* rahasia).
- [ ] Aplikasi aktif yang dapat dijalankan/didemokan secara daring melalui **HTTPS**.
- [ ] Dokumentasi aplikasi (`README.md` & `docs/prd.md`): nama, deskripsi, permasalahan, fitur & cara kerja, pemanfaatan API MAGMA, teknologi, petunjuk instalasi, dan tautan repository.
- [ ] Video singkat demonstrasi aplikasi (menunjukkan Mode Tuli, Mode Netra/TTS, sumber & disclaimer, serta skenario offline/fallback).
- [ ] Daftar lengkap komponen & dependensi perangkat lunak (nama, versi, sumber, dan jenis lisensi).
- [ ] Laporan hasil pemindaian kerentanan dependensi (`composer audit` dan `npm audit`).
- [ ] Daftar asisten AI yang digunakan selama pengembangan beserta kegunaannya.
- [ ] Persetujuan tertulis panitia untuk komponen *runtime* proprietary (apabila memakai Opsi B atau layanan proprietary lain).
- [ ] Surat pernyataan pengalihan hak ekonomi kepada PVMBG yang ditandatangani seluruh anggota tim.

---

## 17. Pemetaan terhadap Kriteria Penilaian

| Kriteria Penilaian | Bobot | Strategi Pemenuhan oleh Produk |
| --- | --- | --- |
| **Relevansi & Dampak Ketangguhan Bencana** | **25%** | Menjawab kesenjangan akses informasi gunung api bagi penyandang Tuli dan netra dengan dua mode khusus, latar belakang berbasis rujukan, dan uji aksesibilitas. |
| **Inovasi & Kreativitas Solusi** | **20%** | Lapisan interpretasi adaptif dua modalitas dengan keterlacakan segmen asli (`V5`), validator anti-halusinasi/anti-prediksi (`V1`–`V4`), serta *fallback* glosarium aman. |
| **Pemanfaatan & Integrasi API MAGMA** | **20%** | Integrasi backend proxy terhadap 2–3 sumber data MAGMA dengan tata kelola token (<= 1x/jam), server cache, dan akurasi status `100%` identik. |
| **Fungsionalitas & Implementasi Teknis** | **20%** *(termasuk Keamanan 7%)* | Arsitektur bersih Laravel 13 + Nuxt 4 PWA, akses *offline* IndexedDB, pengujian terstruktur, keamanan kredensial server-side, HTTPS, dan audit dependensi. |
| **Keberlanjutan & Potensi Pengembangan** | **15%** | Kode modular dan terdokumentasi untuk pemeliharaan oleh PVMBG, kepatuhan lisensi open-source, serta roadmap ekspansi ke gunung api lain & BISINDO. |

---

## 18. Keberlanjutan & Prinsip Produk

### Rencana Pengembangan Lanjutan (Pasca-Hackathon)

- Perluasan cakupan ke gunung api aktif lain di Indonesia serta jenis bencana geologi lain pada ekosistem MAGMA (gempa bumi, tsunami, gerakan tanah).
- Integrasi video bahasa isyarat (**BISINDO**) untuk informasi status dan rekomendasi keselamatan utama.
- Dukungan bahasa daerah di sekitar kawasan rawan bencana (mis. Bahasa Jawa untuk kawasan Merapi).
- Kolaborasi implementasi dan pengujian bersama BPBD setempat serta organisasi penyandang disabilitas *(merupakan rencana strategi lanjutan, bukan klaim kemitraan atau pendanaan yang sudah diperoleh saat ini)*.

### Lima Prinsip Produk

1. **Official First:** Informasi resmi MAGMA tetap otoritas utama dan tidak pernah diubah.
2. **Accessible by Design:** Aksesibilitas Tuli dan netra menjadi fondasi desain sejak awal.
3. **AI as Interpreter:** AI hanya menyederhanakan bahasa teknis, tidak pernah mengambil keputusan kebencanaan.
4. **Traceable Information:** Setiap penjelasan sederhana dapat ditelusuri ke segmen laporan asli.
5. **Offline with Transparency:** Data tersimpan dapat diakses saat luring dengan status kesegaran dan waktu pembaruan yang jelas.

---

## 19. Lampiran Kepatuhan (Dependensi, Lisensi, & Asisten AI)

### A. Daftar Komponen & Dependensi Utama (Terpasang di Repository)

*(Daftar penuh seluruh sub-dependensi akan diekspor menggunakan `composer licenses` dan daftar lisensi npm sebelum pengumpulan final.)*

| Komponen | Versi (Terpasang) | Kategori | Sumber | Lisensi |
| --- | --- | --- | --- | --- |
| PHP | `^8.3` | Runtime Backend | php.net | PHP License 3.01 |
| Laravel Framework | `^13.0` | Framework Backend | `laravel/framework` (Packagist) | MIT |
| Laravel Tinker | `^3.0` | Utilitas Backend | `laravel/tinker` (Packagist) | MIT |
| Nuxt | `^4.7.1` | Framework Frontend | `nuxt` (npm) | MIT |
| Vue | `^3.5.46` | Library UI Frontend | `vue` (npm) | MIT |
| Vue Router | `^5.5.3` | Routing Frontend | `vue-router` (npm) | MIT |
| MAGMA Indonesia API | Resmi Kompetisi | Sumber Data Eksternal | PVMBG — Kementerian ESDM | Ketentuan Lomba |
| `[Tambahkan paket PWA/AI/TTS saat dipasang]` | `[Versi]` | `[Kategori]` | `[Sumber]` | `[Lisensi]` |

### B. Daftar Asisten AI yang Digunakan dalam Pengembangan (Ketentuan Teknis Bagian 9)

| Nama Asisten AI | Kegunaan dalam Pengembangan | Bagian yang Ditinjau & Diverifikasi Tim |
| --- | --- | --- |
| `[Contoh: Antigravity / Gemini / dll.]` | Penyusunan struktur dokumentasi (`README.md`, `docs/prd.md`), perancangan kontrak API, dan *refactoring* kode | Seluruh kode, keamanan, logika validasi, dan lisensi diperiksa serta dipahami oleh seluruh anggota tim |
