# Inclusive Merapi Assistant

**Accessible Volcanic Report Interpreter** — Aplikasi Web Progresif (PWA) penyederhana laporan resmi aktivitas Gunung Merapi dari **MAGMA Indonesia, PVMBG** agar mudah diakses oleh penyandang disabilitas **Tuli**, **Netra**, dan masyarakat umum.

> **Pernyataan Resmi & Batasan Layanan:**
> Aplikasi ini **bukan** kanal peringatan resmi PVMBG dan tidak menggantikan platform MAGMA Indonesia. Seluruh status tingkat aktivitas, potensi bahaya, rekomendasi resmi PVMBG, sumber (`"MAGMA Indonesia, PVMBG"`), serta waktu laporan ditampilkan apa adanya (*verbatim*) dan tidak pernah diubah oleh AI.

---

## 1. Permasalahan yang Diselesaikan

Laporan aktivitas gunung api resmi umumnya memuat istilah vulkanologi teknis (mis. *guguran lava*, *awan panas guguran*, *kegempaan hybrid*) dalam struktur teks yang belum disesuaikan untuk kebutuhan aksesibilitas sensorik:

- **Pengguna Tuli** menghadapi hambatan pemahaman istilah teknis tanpa penjelasan visual atau bahasa sehari-hari yang ringkas.
- **Pengguna Netra** terkendala struktur DOM yang tidak semantik pada antarmuka umum maupun audio *auto-play* yang bertabrakan dengan *screen reader* (*TalkBack*, *VoiceOver*, *NVDA*, *JAWS*).
- **Ketidakstabilan jaringan** di kawasan lereng gunung menyebabkan laporan yang sudah dibuka gagal diakses kembali saat perangkat *offline*.

---

## 2. Fitur Utama & Cara Kerja

1. **Tiga Pengalaman Aksesibilitas Adaptif:**
   - **Mode Tuli (*Visual-First*):** Prioritas komunikasi visual, banner notifikasi persisten dengan label tingkat keparahan & riwayat, 4 kartu penjelasan terstruktur (*Apa yang terjadi?*, *Apa artinya?*, *Apa yang perlu dipahami?*, *Apa rekomendasi resmi?*), penyorotan kata kunci jarak/sungai, glosarium istilah, dukungan konten BISINDO opsional (berbasis ketersediaan), serta akordeon teks asli PVMBG.
   - **Mode Netra (*Screen-Reader-First*):** Struktur semantik HTML5 (`header`, `main`, `section`, `footer`), hierarki heading berjenjang (`h1 -> h2 -> h3`), navigasi keyboard penuh, tautan *skip-to-content*, `aria-live="polite"`, label deskriptif tanpa kontrol ikon-saja, serta **Pemutar Suara TTS manual** (`id-ID`) dengan kontrol *Putar*, *Jeda/Lanjut*, *Hentikan*, *Ulangi*, kecepatan *Normal/Pelan*, dan transkrip teks (tidak pernah *auto-play*).
   - **Mode Umum (*Standard*):** Tampilan ringkas dengan pengaturan ukuran huruf (`16px`, `19px`, `22px`), kontras tinggi, spasi teks, dan pengurangan animasi (*reduce motion*).
2. **Server-Side Proxy, Ollama Lokal, & Guardrail AI (`server/`):**
   - Klien hanya berkomunikasi dengan endpoint internal Nitro (`/api/merapi/*`, `/api/interpreter/interpret`, `/api/interpreter/gestures`, `/api/interpreter/sequences/:id`, `/api/interpreter/status`), tanpa pernah mengekspos endpoint Ollama internal maupun kredensial MAGMA ke browser.
   - **Pipeline Interpreter Lokal (`server/utils/ollama.ts`, `semanticInterpreter.ts`):** Normalisasi data MAGMA → `POST http://127.0.0.1:11434/api/chat` (`format: 'json'`, `temperature: 0.2`, *timeout* + *retry*, inspeksi `/api/tags` tanpa mengunduh otomatis) → validator JSON ketat yang selalu memverifikasi silang level aktivitas (`NORMAL`/`WASPADA`/`SIAGA`/`AWAS`) dan rekomendasi PVMBG langsung terhadap data asli MAGMA.
   - Jika Ollama tidak aktif, belum ada model terpasang, atau keluaran ditolak guardrail, aplikasi otomatis memakai fallback deterministik (`server/utils/semanticInterpreter.ts` & `server/utils/fallback.ts`) sambil mempertahankan seluruh field resmi PVMBG secara utuh.
   - Dokumentasi arsitektur rinci tersedia pada [docs/architecture-ollama-bisindo.md](./docs/architecture-ollama-bisindo.md).
3. **Akses Offline & Transparansi Data (PWA):**
   - Service Worker (`public/sw.js`) meng-*cache* *app shell* PWA dan **IndexedDB** menyimpan laporan resmi beserta penjelasan terakhir.
   - Saat *offline* dengan cache, aplikasi menampilkan penanda waktu sinkronisasi terakhir dan keterangan bahwa data bukan kondisi *live*. Saat belum ada cache, aplikasi menyediakan paket data simulasi bawaan yang diberi label **Mode Simulasi**.
4. **Panel Monitoring Admin & Validasi BISINDO (`/admin`):**
   - Area terproteksi header `x-admin-code` (`NUXT_ADMIN_ACCESS_CODE` di `.env`) untuk memantau sinkronisasi MAGMA, status Ollama lokal, serta mengelola kamus konsep BISINDO (`/api/admin/bisindo-gestures`, `PUT`, `approve`, `reject`) dengan 9 kriteria evaluasi dan riwayat revisi. Admin tidak memiliki akses mengubah status resmi MAGMA.

---

## 3. Pemanfaatan API MAGMA Indonesia

Integrasi mematuhi dokumentasi resmi **MAGMA Open API v2** dan **Ketentuan Teknis & Keamanan MAGMA API Hackathon 2026**:

- **Autentikasi Token Reusable:** Dilakukan dari sisi server/CLI melalui `POST /login/stakeholder` (`npm run magma:gettoken` di `scripts/fetch-magma-token.mjs`), dibatasi maksimal `1` permintaan per jam dan token disimpan di `.env` (terabaikan Git).
- **Endpoint Resmi yang Digunakan (`server/utils/magma.ts`):**
  - `GET /v2/volcano/var/MER` — mengambil laporan aktivitas terbaru Gunung Merapi.
  - `GET /v2/volcano/var/filter?code=MER&start_date=...&end_date=...` — pencarian laporan berdasarkan rentang tanggal.
- **Perlindungan Batas Laju & Cache:** Cache server selama 5 menit, *cooldown* minimal 15 detik terhadap permintaan ulang (*refresh*) agar tidak pernah terjadi *polling* `< 3 detik`, batas *timeout* 8 detik, dan kepatuhan terhadap respons `429 Retry-After`.

---

## 4. Teknologi & Daftar Komponen Perangkat Lunak

Sesuai **Ketentuan Teknis Bagian 10**, seluruh paket aplikasi utama menggunakan perangkat lunak *open-source* berlisensi jelas dan dibundel secara lokal (*self-hosted*, tanpa CDN eksternal):

| Komponen / Paket | Versi Terpasang | Kategori | Sumber | Lisensi |
| --- | --- | --- | --- | --- |
| `nuxt` (termasuk Nitro Server) | `4.7.1` (`^4.7.1`) | Framework Full-Stack PWA | npm (`nuxt`) | MIT |
| `vue` | `3.5.47` (`^3.5.46`) | Library Antarmuka | npm (`vue`) | MIT |
| `vue-router` | `5.6.1` (`^5.5.3`) | Routing Klien | npm (`vue-router`) | MIT |
| `bootstrap` | `5.3.9` (`~5.3.9`) | Sistem Grid & Utilitas CSS | npm (`bootstrap`) | MIT |
| `bootstrap-icons` | `1.13.2` (`^1.13.2`) | Ikon Self-Hosted | npm (`bootstrap-icons`) | MIT |
| `@fontsource-variable/atkinson-hyperlegible-next` | `5.3.1` (`^5.3.1`) | Font Aksesibel Self-Hosted | npm (`@fontsource-variable/atkinson-hyperlegible-next`) | OFL-1.1 |
| `three` & `@types/three` | `0.187.0` (`^0.187.0`) | Engine Avatar 3D BISINDO (`.glb`) | npm (`three`) | MIT *(self-hosted)* |
| Aset Avatar 3D HumanForge / MakeHuman | `public/models/humanforge/*.glb` | Model Humanoid 52-Tulang (`.glb`) | `abdulrehman043/humanforge` / MPFB2 | **CC0 1.0** *(Public Domain)* |
| Web Speech API & IndexedDB | Standar Browser | TTS & Penyimpanan Lokal | W3C / Browser API | Standar Web |
| MAGMA Open API v2 | Resmi Kompetisi | Sumber Data Kebencanaan | PVMBG — Kementerian ESDM | Ketentuan Lomba |
| Ollama *(Lokal & Open Source)* | Lokal (`http://127.0.0.1:11434`) | Penyederhanaan Bahasa Opsional *(Server-Only)* | Ollama CLI / Model Lokal (`NUXT_OLLAMA_MODEL`) | MIT *(Runtime open-source; fallback otomatis ke template statis bila model belum tersedia)* |

> **Catatan Modul Avatar 3D BISINDO & Keterbatasan Saat Ini:**
> - Modul [`TuliBisindoAvatar3D.vue`](app/components/tuli/TuliBisindoAvatar3D.vue) merender avatar humanoid *waist-up* berlisensi open-source memakai `three` (MIT) dengan `GLTFLoader` + `AnimationMixer` dan pemeriksaan dinamis `morphTargetInfluences` ([`humanforgeLoader.ts`](app/utils/humanforgeLoader.ts)).
> - **DFKI MMS-Player (`GPL-3.0`)** tidak dibundel ke dalam runtime Nuxt agar lisensi runtime tetap permisif (MIT); *MMS-Player* / **Blender** hanya direkomendasikan sebagai *pipeline authoring* offline untuk mengekspor berkas `.glb`.
> - Seluruh 10 konsep awal pada [`server/data/bisindo-gestures.json`](server/data/bisindo-gestures.json) masih berstatus `draft` (belum ada aset `.glb` tervalidasi penutur BISINDO & komunitas Tuli). Produksi hanya memutar aset berstatus `approved` dari [`bisindoDictionary.ts`](server/utils/bisindoDictionary.ts) + [`gestureComposer.ts`](server/utils/gestureComposer.ts), sedangkan konsep yang belum valid menampilkan fallback teks/video jujur serta pratinjau prototipe berlabel eksplisit *Belum Validasi BISINDO*. Validasi tersedia pada [`/admin`](app/pages/admin.vue).

---

## 5. Petunjuk Instalasi & Menjalankan Aplikasi

### Prasyarat
- **Node.js** `^22.22.3 || ^24.15.0 || >=26.0.0` (sesuai syarat mesin `nuxt@4.7.1`) dan **npm**
- **Ollama** *(opsional untuk penyederhanaan AI lokal)* beserta model open-source (misal `qwen2.5:3b`)

### Langkah Menjalankan Secara Lokal

```bash
# 1. Pasang dependensi
npm install

# 2. Salin template konfigurasi environment
cp .env.example .env
```

Isi kredensial server pada `.env` (jangan pernah commit `.env` ke repository):
- `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` dari panitia.
- `NUXT_ADMIN_ACCESS_CODE` untuk mengakses `/admin`.
- `OLLAMA_BASE_URL=http://127.0.0.1:11434`, `OLLAMA_MODEL=qwen3:8b`, dan `OLLAMA_TIMEOUT=60000` (atau prefix `NUXT_OLLAMA_*`) untuk AI lokal server-side (`NUXT_AI_PROVIDER=ollama`).
  - *Catatan:* server memeriksa model terpasang lewat `/api/tags` tanpa mengunduh model secara otomatis. Jika Ollama belum memiliki model terpasang atau tidak berjalan, server otomatis memakai fallback terstruktur MAGMA tanpa merusak data resmi.

```bash
# 3. Ambil bearer token MAGMA yang dapat dipakai ulang ke .env
npm run magma:gettoken

# 4. Jalankan pengujian unit
npm test

# 5. Jalankan server pengembangan (http://localhost:3000)
npm run dev
```

Perintah produksi:
```bash
npm run build
npm run preview
```

---

## 6. Hasil Pemindaian Kerentanan Dependensi (`npm audit`)

Hasil pemindaian dengan `npm audit` pada tanggal **11 Desember 2026**:
- **Temuan Kritis (`critical`):** `0`
- **Temuan Tinggi (`high`):** `1` (dependensi transitif `tar <= 8.0.1` pada jalur CLI/build `@nuxt/cli`, tidak dieksekusi di runtime permintaan HTTP pengguna)
- **Temuan Sedang (`moderate`):** `9` (dependensi transitif `minimatch` -> `readdir-glob` -> `archiver` -> `nitropack`, perbaikan penuh memerlukan *downgrade* ke `nuxt@4.4.8` yang bersifat *breaking change*)

---

## 7. Daftar Asisten Kecerdasan Artifisial (Ketentuan Teknis Bagian 9)

| Asisten AI | Kegunaan dalam Pengembangan | Tanggung Jawab & Verifikasi Tim |
| --- | --- | --- |
| **Asisten AI Pengkodean (Antigravity / Gemini)** | Perancangan struktur Nuxt 4 & Nitro proxy, penyusunan antarmuka aksesibilitas Mode Tuli & Mode Netra, implementasi validator *guardrail* AI, serta penyusunan dokumentasi | Seluruh kode sumber, alur keamanan kredensial, validasi input, dan kesesuaian data resmi MAGMA diperiksa, diuji, dan dipahami oleh tim |

---

## 8. Hak Kekayaan Intelektual & Lisensi

- Setiap pustaka pihak ketiga mengikuti lisensi masing-masing (`MIT` / `OFL-1.1`).
- Sesuai **Peraturan MAGMA API Hackathon 2026 Bagian 9**, hak ekonomi atas aplikasi, kode sumber, desain, dan dokumentasi yang dikompetisikan dialihkan kepada **PVMBG — Badan Geologi, Kementerian ESDM**.
