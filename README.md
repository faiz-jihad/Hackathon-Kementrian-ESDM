# Inclusive Merapi Assistant

**Accessible Volcanic Report Interpreter** — *Accessible information. Better understanding. Inclusive disaster resilience.*

[![Platform](https://img.shields.io/badge/Platform-Progressive%20Web%20App-0F766E)](#5-arsitektur-sistem)
[![Frontend](https://img.shields.io/badge/Frontend-Nuxt%204%20%7C%20Vue%203-00DC82)](#7-teknologi-yang-digunakan)
[![Backend](https://img.shields.io/badge/Backend-Laravel%2013%20%7C%20PHP%208.3%2B-FF2D20)](#7-teknologi-yang-digunakan)
[![Infra](https://img.shields.io/badge/Infra-Docker%20%7C%20Redis%207-2496ED)](#7-teknologi-yang-digunakan)
[![Event](https://img.shields.io/badge/Hackathon-MAGMA%20API%202026-1D4ED8)](#1-latar-belakang--permasalahan)
[![Status](https://img.shields.io/badge/Status-Prototype%20%2F%20MVP%20Development-F59E0B)](#11-status-pengembangan--roadmap)

**Inclusive Merapi Assistant** adalah aplikasi web progresif (PWA) yang membantu penyandang disabilitas **Tuli** dan **netra** mengakses, memahami, dan memverifikasi informasi aktivitas Gunung Merapi yang bersumber dari data resmi **MAGMA Indonesia (PVMBG — Badan Geologi, Kementerian ESDM)**.

> **Pernyataan Resmi & Batasan Layanan:**
> Aplikasi ini **bukan** kanal peringatan resmi PVMBG dan tidak menggantikan platform MAGMA Indonesia. Status aktivitas, potensi bahaya, dan rekomendasi resmi selalu ditampilkan apa adanya (*verbatim*) sesuai sumber resmi. Penjelasan berbasis AI hanya berfungsi sebagai lapisan interpretasi tambahan yang diberi label jelas dan dapat ditelusuri kembali ke segmen laporan asli.

---

## Daftar Isi

- [1. Latar Belakang & Permasalahan](#1-latar-belakang--permasalahan)
- [2. Prinsip Produk & Tujuan](#2-prinsip-produk--tujuan)
- [3. Fitur Utama & Mode Aksesibilitas](#3-fitur-utama--mode-aksesibilitas)
- [4. Alur Kerja Sistem](#4-alur-kerja-sistem)
- [5. Arsitektur Sistem](#5-arsitektur-sistem)
- [6. Struktur Direktori Repository](#6-struktur-direktori-repository)
- [7. Teknologi yang Digunakan](#7-teknologi-yang-digunakan)
- [8. Instalasi & Menjalankan Secara Lokal](#8-instalasi--menjalankan-secara-lokal)
- [9. Keamanan, Validasi AI (V1–V5), & Kepatuhan MAGMA API](#9-keamanan-validasi-ai-v1v5--kepatuhan-magma-api)
- [10. Ruang Lingkup MVP & Batasan](#10-ruang-lingkup-mvp--batasan)
- [11. Status Pengembangan & Roadmap](#11-status-pengembangan--roadmap)
- [12. Dokumentasi Pendukung](#12-dokumentasi-pendukung)
- [13. Lisensi & Hak Kekayaan Intelektual](#13-lisensi--hak-kekayaan-intelektual)

---

## 1. Latar Belakang & Permasalahan

Laporan aktivitas gunung api secara umum dipublikasikan dalam format teknis kebencanaan yang memuat istilah vulkanologi kompleks maupun penyajian visual dan audio yang belum dirancang untuk seluruh kelompok disabilitas:

- **Penyandang netra** kerap terkendala struktur halaman yang tidak ramah *screen reader*, urutan baca yang tidak semantik, serta informasi visual tanpa deskripsi teks yang memadai.
- **Penyandang Tuli** sering menghadapi hambatan bahasa karena banyak penyandang Tuli berkomunikasi menggunakan bahasa isyarat dan memiliki akses informasi yang terbatas, sehingga teks berbahasa Indonesia yang padat istilah vulkanologi sulit dipahami dengan cepat.

**Rumusan Masalah:**
Bagaimana membantu pengguna Tuli dan netra mengakses, memahami, dan memverifikasi informasi teknis dalam laporan aktivitas Gunung Merapi dari MAGMA Indonesia melalui penyajian adaptif yang akurat, transparan, dan tetap dapat ditelusuri ke sumber resmi?

*(Catatan: Rujukan awal latar belakang terdokumentasi di [docs/prd.md](./docs/prd.md) untuk proses verifikasi sebelum publikasi final.)*

---

## 2. Prinsip Produk & Tujuan

### Lima Prinsip Utama

| Prinsip | Penjelasan |
| --- | --- |
| **Official First** | Informasi resmi MAGMA Indonesia (PVMBG) adalah sumber otoritas utama dan tidak pernah diubah, ditafsirkan ulang, atau diprakirakan. |
| **Accessible by Design** | Aksesibilitas untuk Tuli dan netra dirancang sejak arsitektur awal, bukan tambahan belakangan. |
| **AI as Interpreter** | AI hanya menyederhanakan bahasa laporan; AI tidak membuat prediksi erupsi ataupun keputusan kebencanaan. |
| **Traceable Information** | Setiap kalimat penjelasan AI diberi label eksplisit dan terhubung ke segmen laporan asli. |
| **Offline with Transparency** | Laporan tersimpan tetap dapat dibuka saat luring lengkap dengan waktu pembaruan dan indikator kesegaran data. |

### Tujuan Aplikasi

1. Mempermudah penyandang disabilitas Tuli dan netra mengakses informasi aktivitas Gunung Merapi.
2. Menyederhanakan istilah teknis vulkanologi tanpa mengubah makna, status aktivitas, maupun rekomendasi resmi PVMBG.
3. Menjaga keterlacakan (*traceability*), atribusi resmi **MAGMA Indonesia, PVMBG**, dan keutuhan informasi.
4. Menyediakan akses *offline* terhadap laporan dan hasil interpretasi tersimpan beserta penanda kesegaran data.

---

## 3. Fitur Utama & Mode Aksesibilitas

### A. Mode Tuli (*Visual-First Accessibility*)

Dirancang agar seluruh informasi penting dapat dipahami secara visual tanpa bergantung pada audio:

- **Bahasa Sederhana:** Kalimat ringkas dan jelas untuk menjelaskan istilah teknis laporan.
- **Kartu Informasi Terstruktur:** Pemisahan jelas antara status aktivitas, pengamatan visual/instrumental, potensi bahaya, dan rekomendasi resmi.
- **Ikon dengan Label Teks:** Penanda visual yang tidak bergantung pada warna saja.
- **Glosarium Istilah Vulkanologi:** Penjelasan singkat untuk istilah teknis yang muncul di laporan.
- **Umpan Balik Non-Audio:** Dukungan getar perangkat (*vibration*) saat perubahan status bila didukung browser.

> *Catatan keterbukaan:* Teks bahasa Indonesia sederhana belum sepenuhnya menggantikan bahasa isyarat; dukungan video BISINDO dicatat sebagai pengembangan lanjutan pasca-MVP.

### B. Mode Netra (*Screen Reader & Audio-First*)

Dirancang agar navigasi dan konsumsi informasi berjalan mulus dengan teknologi bantu:

- **Semantic HTML & ARIA:** Struktur heading teratur, label elemen interaktif yang jelas, dan dukungan penuh navigasi keyboard.
- **Kompatibel dengan Screen Reader:** Diarahkan untuk kompatibilitas **TalkBack** (Android) dan **VoiceOver** (iOS/macOS).
- **Text-to-Speech (TTS) Berurutan:** Membacakan informasi secara terstruktur: *disclaimer* → sumber resmi → waktu publikasi/pembaruan → status resmi → rekomendasi resmi → penjelasan sederhana.
- **Kontrol Audio Aksesibel:** Tombol putar, jeda, ulangi, dan pengaturan kecepatan baca.

### C. AI Volcanic Report Interpreter & Fallback

- Menyederhanakan segmen laporan teknis ke dalam bahasa Indonesia yang lebih mudah dipahami.
- Hasil interpretasi dipisahkan secara visual dan semantik di bawah label **"Penjelasan sederhana (dibuat AI)"**.
- **Caching per Hash Laporan:** Satu laporan diproses sekali untuk efisiensi dan konsistensi.
- **Mekanisme Fallback Wajib:** Jika layanan AI gagal, tidak tersedia, atau tidak lolos validasi otomatis, sistem tetap menampilkan laporan resmi apa adanya bersama *template* glosarium istilah tanpa menghasilkan interpretasi yang tidak tervalidasi.

### D. Akses Offline & Transparansi Data (PWA)

- Menyimpan laporan resmi terakhir, hasil interpretasi AI, dan metadata waktu di penyimpanan lokal perangkat (**IndexedDB**, **Service Worker**, dan **Cache API**).
- Menampilkan status koneksi, waktu publikasi laporan, waktu pembaruan terakhir, serta peringatan apabila data berasal dari *cache* lama.
- Bila aplikasi dibuka untuk pertama kali dalam kondisi *offline* tanpa data tersimpan, sistem memberi pemberitahuan atau data simulasi yang diberi label **Simulasi** secara eksplisit.

---

## 4. Alur Kerja Sistem

Diagram alur pengguna dan pemrosesan data (*online*, *offline*, maupun *fallback*) mengacu pada rancangan pada [docs/flowchart.jpeg](./docs/flowchart.jpeg):

1. Pengguna membuka aplikasi PWA dan memeriksa ketersediaan data laporan di penyimpanan lokal (**IndexedDB**).
2. **Saat Online:**
   - Backend Laravel mengambil laporan resmi dari **MAGMA Indonesia API** (menggunakan *cache* server dan pembatasan interval).
   - Sistem memvalidasi dan menyusun struktur data laporan, lalu menyimpannya ke IndexedDB klien.
   - Segmen teks teknis diproses oleh **AI Report Interpreter**, divalidasi melalui aturan **V1–V5**, dan disimpan ke IndexedDB.
3. **Saat Offline:**
   - Jika data tersedia di IndexedDB, sistem menampilkan laporan dan interpretasi tersimpan beserta label waktu pembaruan dan status data lama.
   - Jika tidak ada data tersimpan dan tidak ada koneksi, sistem menampilkan pemberitahuan atau data simulasi berlabel simulasi untuk keperluan demonstrasi.
4. Informasi resmi dan penjelasan sederhana digabungkan dengan atribusi sumber **MAGMA Indonesia, PVMBG** dan *disclaimer*.
5. Pengguna memilih **Mode Tuli** (teks ringkas & ikon visual) atau **Mode Netra** (*screen reader* & TTS berurutan).

<details>
<summary>Lihat diagram alur sistem (docs/flowchart.jpeg)</summary>

![Alur Kerja Sistem Inclusive Merapi Assistant](./docs/flowchart.jpeg)

</details>

---

## 5. Arsitektur Sistem

```mermaid
flowchart TD
    MAGMA["MAGMA Indonesia API (PVMBG)"] --> BE["Backend Proxy (Laravel 13)"]
    BE --> VAL["Validasi & Penstrukturan Data"]
    VAL --> CACHE["Server Cache & Rate Limiter"]
    VAL --> AI["AI Report Interpreter + Validasi V1-V5"]
    AI -->|Lolos Validasi| JSON["API Response (Resmi + Penjelasan AI)"]
    AI -->|Gagal / Tidak Tersedia| FALLBACK["Fallback: Laporan Asli + Glosarium"]
    FALLBACK --> JSON
    JSON --> PWA["Frontend PWA (Nuxt 4 / Vue 3 / TypeScript)"]
    PWA --> IDB["Penyimpanan Lokal (IndexedDB & Service Worker)"]
    PWA --> TULI["Mode Tuli (Kartu Visual, Teks Sederhana, Ikon)"]
    PWA --> NETRA["Mode Netra (Semantic HTML, Screen Reader, TTS)"]
```

---

## 6. Struktur Direktori Repository

Struktur utama workspace saat ini:

```text
Hackathon-Kementrian-ESDM/
├── backend/                # API & proxy server berbasis Laravel 13 (PHP 8.3+)
│   ├── app/                # Logika aplikasi Laravel (Controllers, Models, Providers)
│   ├── config/             # Konfigurasi aplikasi & layanan pihak ketiga
│   ├── database/           # Migrasi, seeder, dan default SQLite
│   ├── routes/             # Definisi routing backend
│   ├── .dockerignore       # Pengecualian file saat build Docker backend
│   ├── .env.example        # Template konfigurasi environment backend
│   ├── composer.json       # Dependensi PHP/Laravel (termasuk predis/predis)
│   └── Dockerfile          # Image container backend PHP 8.3 CLI + SQLite
├── frontend/               # Aplikasi klien PWA berbasis Nuxt 4 + Vue 3 + TypeScript
│   ├── app/                # Entrypoint aplikasi Nuxt (app.vue)
│   ├── public/             # Aset statis publik
│   ├── .dockerignore       # Pengecualian file saat build Docker frontend
│   ├── Dockerfile          # Multi-stage build container Nuxt 4 (Node 22 Alpine)
│   ├── nuxt.config.ts      # Konfigurasi Nuxt 4
│   ├── tsconfig.json       # Konfigurasi TypeScript
│   └── package.json        # Dependensi & skrip build/dev frontend
├── docs/                   # Dokumentasi rancangan produk & ketentuan lomba
│   ├── prd.md              # Product Requirements Document (Revisi 1.2)
│   ├── flowchart.jpeg      # Diagram alur sistem online/offline
│   ├── ERD.png             # Diagram skema basis data
│   └── Peraturan_MAGMA_API_Hack_2026.pdf
├── docker-compose.yml      # Orkestrasi service Redis, Backend, dan Frontend
└── README.md               # Dokumentasi utama proyek
```

---

## 7. Teknologi yang Digunakan

### Komponen Terpasang pada Repository

| Komponen | Teknologi & Versi | Lokasi |
| --- | --- | --- |
| **Frontend Framework** | Nuxt `^4.7.1`, Vue `^3.5.46`, Vue Router `^5.5.3` | [`frontend/package.json`](./frontend/package.json) |
| **Bahasa Frontend** | TypeScript | [`frontend/tsconfig.json`](./frontend/tsconfig.json) |
| **Backend Framework** | Laravel Framework `^13.0` (PHP `^8.3`) | [`backend/composer.json`](./backend/composer.json) |
| **Cache & Redis Client** | `predis/predis` (`v3.8.0`) + Redis `7-alpine` (via Docker) | [`backend/composer.json`](./backend/composer.json), [`docker-compose.yml`](./docker-compose.yml) |
| **Containerization** | Docker & Docker Compose (`backend`, `frontend`, `redis`) | [`docker-compose.yml`](./docker-compose.yml) |
| **Database Default** | SQLite (konfigurasi default `.env.example`) | [`backend/.env.example`](./backend/.env.example) |
| **Code Quality & Testing** | Laravel Pint `^1.27`, PHPUnit `^12.5.12`, Laravel Pail `^1.2.5` | [`backend/composer.json`](./backend/composer.json) |

### Komponen Arsitektur Target (Sesuai PRD)

| Komponen | Pilihan / Rencana | Catatan |
| --- | --- | --- |
| **Sumber Data** | MAGMA Indonesia API (PVMBG) | Diakses eksklusif melalui backend proxy dengan cache. |
| **Offline & PWA** | IndexedDB, Service Worker, Cache API | Menyimpan laporan terakhir, hasil interpretasi, dan timestamp. |
| **AI Interpreter** | *Dalam penetapan final (Opsi A/B/C)* | Opsi A: model *open-source self-hosted*; Opsi B: API proprietary dengan izin tertulis panitia; Opsi C: glosarium & template deterministik (wajib ada sebagai *fallback*). |
| **Text-to-Speech** | Web Speech API / TTS perangkat | Diiringi kontrol putar, jeda, ulangi, serta kompatibilitas *screen reader*. |
| **Deployment** | VPS dengan HTTPS | Wajib HTTPS untuk demo daring & fitur PWA/Service Worker. |

---

## 8. Instalasi & Menjalankan Secara Lokal

### Prasyarat

Pastikan perangkat pengembangan telah terpasang:

- **Cara Lokal (Native):** PHP `>= 8.3`, Composer, Node.js (LTS yang direkomendasikan Nuxt 4), npm, Git, serta Redis server (opsional jika mengaktifkan `CACHE_STORE=redis` secara lokal)
- **Atau via Container:** Docker & Docker Compose v2

### 1. Clone Repository

```bash
git clone https://github.com/faiz-jihad/Hackathon-Kementrian-ESDM.git
cd Hackathon-Kementrian-ESDM
```

### 2. Menjalankan dengan Docker Compose (Direkomendasikan untuk Environment Konsisten)

Menjalankan seluruh layanan (**Redis 7**, **Backend Laravel 13**, dan **Frontend Nuxt 4**) sekaligus dalam container:

```bash
docker compose up -d --build
```

Layanan yang aktif:
- **Frontend (Nuxt 4):** `http://localhost:3000`
- **Backend (Laravel 13 API):** `http://localhost:8000`
- **Redis (`merapi-redis`):** `localhost:6379` (dipakai otomatis oleh backend dengan `REDIS_CLIENT=predis`)

Untuk melihat log atau menghentikan container:

```bash
docker compose logs -f
docker compose down
```

### 3. Menjalankan Backend Secara Lokal (`backend/`)

Masuk ke direktori `backend`, lalu jalankan skrip `setup` bawaan atau langkah manual:

```bash
cd backend
composer run setup
```

Atau secara bertahap:

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate --force
```

Jalankan server pengembangan backend (default: `http://127.0.0.1:8000`):

```bash
php artisan serve
```

Untuk menjalankan suite pengujian backend:

```bash
composer run test
```

### 4. Menjalankan Frontend Secara Lokal (`frontend/`)

Pada terminal terpisah, masuk ke direktori `frontend`:

```bash
cd frontend
npm install
npm run dev
```

Aplikasi frontend Nuxt 4 berjalan pada port pengembangan default Nuxt (umumnya `http://localhost:3000`).

Perintah frontend lainnya:

```bash
npm run build     # Build produksi Nuxt
npm run generate  # Generate output statis
npm run preview   # Pratinjau hasil build
```

### 5. Konfigurasi Environment

Template environment tersedia pada [`backend/.env.example`](./backend/.env.example) (dengan `REDIS_CLIENT=predis` sudah disiapkan). Ketika integrasi MAGMA API dan AI Interpreter diaktifkan di backend, tambahkan kredensial hanya pada `backend/.env` (jangan pernah di frontend atau commit ke repository):

```env
APP_NAME="Inclusive Merapi Assistant"
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost:8000

# Konfigurasi Cache / Redis (opsional lokal, otomatis aktif pada Docker Compose)
CACHE_STORE=redis
QUEUE_CONNECTION=redis
SESSION_DRIVER=redis
REDIS_CLIENT=predis
REDIS_HOST=127.0.0.1
REDIS_PASSWORD=null
REDIS_PORT=6379

# Konfigurasi Integrasi MAGMA Indonesia (Backend Only)
MAGMA_API_BASE_URL=
MAGMA_APP_ID=
MAGMA_APP_SECRET=

# Konfigurasi Layanan AI (jika menggunakan layanan eksternal/self-hosted)
AI_INTERPRETER_PROVIDER=
AI_INTERPRETER_API_KEY=
```

---

## 9. Keamanan, Validasi AI (V1–V5), & Kepatuhan MAGMA API

Aplikasi dirancang mengikuti **Peraturan dan Ketentuan Teknis MAGMA API Hackathon 2026**:

### Keamanan & Tata Kelola API MAGMA

- **Kredensial Server-Only:** `App ID`, `Secret Key`, dan token autentikasi MAGMA hanya disimpan di backend melalui *environment variable*, tidak pernah diekspos ke klien atau riwayat Git.
- **Efisiensi Autentikasi & Cache:** Login backend dibatasi maksimal 1 kali per jam per kredensial dengan penyimpanan token di server; pengambilan data berkala menggunakan interval di atas batas minimum (mis. 5–10 menit) serta wajib *caching* (tanpa *polling* agresif di bawah 3 detik).
- **Endpoint Resmi:** Backend hanya mengakses *endpoint* yang tercantum dalam dokumentasi resmi MAGMA API tanpa pengujian penetrasi atau *fuzzing*.
- **Atribusi & Identitas:** Setiap tampilan mencantumkan sumber **"MAGMA Indonesia, PVMBG"**, waktu publikasi, waktu pembaruan, status koneksi/cache, dan *disclaimer*. Logo PVMBG, Badan Geologi, atau Kementerian ESDM tidak digunakan secara menyesatkan seolah-olah aplikasi ini layanan resmi instansi.
- **Audit Dependensi & Rate Limiting:** *Endpoint* backend (khususnya AI) dilindungi pembatasan laju (*rate limiting*) serta divalidasi dengan `composer audit` dan `npm audit`.

### Aturan Validasi Otomatis AI (V1–V5)

Setiap keluaran AI harus melewati lima pemeriksaan otomatis sebelum ditampilkan. Jika salah satu gagal, hasil AI dibuang dan sistem beralih ke *fallback*:

| ID | Aturan Validasi |
| --- | --- |
| **V1** | Teks status dan tingkat aktivitas pada keluaran AI tidak boleh berbeda dari data resmi MAGMA. |
| **V2** | Angka, tanggal, nama lokasi, dan jarak pada keluaran AI harus berasal dari teks sumber resmi. |
| **V3** | Keluaran tidak boleh memuat kata atau frasa yang bersifat prakiraan/prediksi erupsi. |
| **V4** | Kalimat disusun singkat dan sederhana sesuai batas panjang yang ditetapkan tim. |
| **V5** | Setiap kalimat penjelasan harus terhubung (*traceable*) ke segmen laporan asli sumbernya. |

---

## 10. Ruang Lingkup MVP & Batasan

### Fokus MVP

- Objek gunung api tunggal: **Gunung Merapi**.
- Sumber data tunggal: **MAGMA Indonesia API**.
- Dua mode aksesibilitas utama: **Mode Tuli** dan **Mode Netra**.
- Penyederhanaan laporan berbasis AI (dengan validasi V1–V5 dan *fallback* glosarium).
- Penyimpanan laporan dan hasil interpretasi secara lokal untuk akses *offline*.

### Di Luar Lingkup Prototipe

- Prediksi atau pemodelan probabilitas erupsi.
- Penerbitan status atau peringatan bahaya mandiri di luar PVMBG.
- Peta interaktif, jalur evakuasi, koordinasi relawan, atau notifikasi WhatsApp/push proprietary.
- Chatbot umum, dukungan banyak gunung api sekaligus, atau penerjemahan otomatis ke bahasa isyarat (video BISINDO).
- Pemrosesan model AI sepenuhnya secara *offline* di perangkat pengguna.

---

## 11. Status Pengembangan & Roadmap

**Status Saat Ini:** `Prototype / Hackathon Development` — Fondasi repository (*backend* Laravel 13 dan *frontend* Nuxt 4) serta spesifikasi produk lengkap ([`docs/prd.md`](./docs/prd.md)) telah disiapkan untuk siklus implementasi MVP **MAGMA API Hackathon 2026** (10–13 Desember 2026):

- **Prioritas P0 (Inti MVP):**
  - Integrasi MAGMA API melalui *backend proxy* (`MagmaClient`, token cache, scheduler).
  - Struktur dan validasi data laporan + komponen wajib sumber, *timestamp*, dan *disclaimer*.
  - AI Report Interpreter dengan validasi V1–V5 dan mekanisme *fallback* glosarium.
  - Antarmuka **Mode Tuli** dan **Mode Netra** (*screen reader* & TTS berurutan).
- **Prioritas P1 (Ketahanan Offline):**
  - Penyimpanan lokal IndexedDB + Service Worker dan indikator status koneksi/data lama.
- **Prioritas P2 (Penyempurnaan Aksesibilitas):**
  - Glosarium istilah vulkanologi interaktif, pengaturan kecepatan TTS, dan opsi kontras tambahan.
- **Pengembangan Pasca-Hackathon:**
  - Ekspansi ke gunung api lain dan bencana geologi lainnya, integrasi video BISINDO, dukungan bahasa daerah, serta kolaborasi bersama BPBD dan komunitas disabilitas.

---

## 12. Dokumentasi Pendukung

- **Product Requirements Document (PRD):** [`docs/prd.md`](./docs/prd.md)
- **Diagram Alur Sistem:** [`docs/flowchart.jpeg`](./docs/flowchart.jpeg)
- **Sumber Data Resmi:** [MAGMA Indonesia — PVMBG](https://magma.esdm.go.id/)

---

## 13. Lisensi & Hak Kekayaan Intelektual

- Lisensi setiap paket dan pustaka pihak ketiga mengikuti lisensi masing-masing dependensi yang tercatat pada [`backend/composer.json`](./backend/composer.json) dan [`frontend/package.json`](./frontend/package.json).
- Seluruh komponen *runtime* diarahkan menggunakan perangkat lunak *open-source* dengan lisensi yang jelas (atau dengan persetujuan tertulis panitia sesuai ketentuan kompetisi).
- Sesuai **Peraturan MAGMA API Hackathon 2026**, hak ekonomi atas karya yang dikompetisikan dialihkan kepada **PVMBG** sehingga struktur kode, dokumentasi, dan konfigurasi disiapkan secara modular agar mudah dipelihara dan dikembangkan lebih lanjut.
