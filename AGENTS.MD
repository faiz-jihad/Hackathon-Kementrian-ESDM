
# AGENT.md

# INCLUSIVE MERAPI ASSISTANT

> Dokumen instruksi utama untuk AI Coding Agent dan seluruh proses pengembangan aplikasi Inclusive Merapi Assistant.

---

## 1. PROJECT IDENTITY

**Project Name:** Inclusive Merapi Assistant
**Project Type:** Accessible Volcanic Information Web Application
**Competition:** MAGMA API Hackathon 2026
**Theme:** Geological Disaster Resilience
**Primary Data Source:** MAGMA Indonesia – PVMBG
**Target Platform:** Responsive Web Application + Progressive Web App (PWA)

### Project Objective

Inclusive Merapi Assistant adalah aplikasi web yang membantu penyandang disabilitas Tuli dan netra memahami informasi aktivitas Gunung Merapi berdasarkan laporan resmi MAGMA Indonesia.

Aplikasi menyediakan dua pengalaman aksesibilitas:

1. **Deaf Mode (Mode Tuli):** Menyajikan informasi dalam bentuk teks sederhana, terstruktur, visual, dan mudah dipahami.
2. **Blind Mode (Mode Netra):** Menyediakan navigasi aksesibel, semantic HTML, kompatibilitas screen reader, dan Text-to-Speech (TTS).

AI digunakan untuk menyederhanakan bahasa teknis laporan resmi tanpa mengubah status aktivitas, fakta pengamatan, potensi bahaya, atau rekomendasi resmi.

### Core Principle

- Official data must remain authoritative.
- AI must never replace official information.
- Accessibility is a core requirement, not an additional feature.
- Data must be traceable to its official source.
- Offline content must never be presented as current data without verification.

---

## 2. NON-NEGOTIABLE RULES

AI Coding Agent WAJIB mengikuti seluruh aturan berikut.

### 2.1 Scope Restrictions

Aplikasi hanya berfokus pada Gunung Merapi.

DILARANG menambahkan fitur berikut tanpa persetujuan pengembang:

- Multi-volcano monitoring.
- Earthquake monitoring.
- Tsunami monitoring.
- Landslide monitoring.
- Eruption prediction.
- Independent early-warning generation.
- Automatic evacuation recommendations.
- Generic AI chatbot.
- WhatsApp notification automation.
- Volunteer coordination.
- Automatic sign-language translation.
- AI-generated disaster status.
- Fully offline AI inference.

Jangan memperluas scope aplikasi hanya karena suatu fitur terlihat menarik.

### 2.2 Official Information Integrity

Informasi resmi MAGMA tidak boleh diubah oleh AI.

Ketentuan:

1. Status aktivitas harus sama persis dengan sumber resmi.
2. Tingkat aktivitas tidak boleh ditentukan oleh AI.
3. Rekomendasi resmi tidak boleh ditulis ulang seolah-olah merupakan rekomendasi PVMBG.
4. Informasi potensi bahaya harus tetap mengacu pada laporan resmi.
5. AI hanya boleh menyederhanakan bahasa dan menjelaskan istilah teknis.
6. Hasil AI harus dapat ditelusuri ke laporan sumber.
7. Jika AI gagal menghasilkan penjelasan, laporan resmi tetap dapat diakses.

Setiap halaman informasi bencana wajib menampilkan:

- Sumber: MAGMA Indonesia – PVMBG.
- Waktu publikasi laporan jika tersedia.
- Waktu pembaruan sumber jika tersedia.
- Waktu pengambilan data aplikasi.
- Status data: terbaru, tersimpan, atau kedaluwarsa.
- Disclaimer: "Aplikasi ini bukan kanal peringatan resmi PVMBG."

### 2.3 No Fake Data

DILARANG:

- Mengarang status aktivitas Gunung Merapi.
- Mengarang data pengamatan.
- Mengarang rekomendasi PVMBG.
- Menampilkan dummy data sebagai data resmi.
- Mengarang waktu pembaruan.
- Mengklaim data terbaru ketika hanya menggunakan cache.

Data simulasi hanya diperbolehkan untuk development dan harus diberi label:

`SIMULASI - BUKAN DATA RESMI MAGMA`

---

## 3. TECHNOLOGY STACK

Gunakan teknologi berikut sebagai standar proyek.

### Frontend

- Nuxt 3
- Vue 3
- TypeScript
- Tailwind CSS
- Nuxt modules sesuai kebutuhan
- Nuxt `$fetch` untuk komunikasi REST API
- PWA dengan Service Worker
- IndexedDB untuk penyimpanan laporan offline
- Cache API untuk aset aplikasi
- Browser Native Speech Synthesis untuk TTS

### Backend

- Laravel 13
- PHP 8.3+
- REST API
- Laravel HTTP Client
- SQLite untuk MVP
- Laravel Scheduler atau mekanisme sinkronisasi terkontrol jika diperlukan

### Testing

- PHPUnit untuk backend.
- Vitest untuk unit testing frontend jika diperlukan.
- Manual accessibility testing.
- Keyboard navigation testing.
- Screen reader testing.
- PWA offline testing.

### Prohibited Technologies

Jangan menambahkan teknologi berikut tanpa alasan teknis yang jelas:

- Inertia.js
- React
- Next.js
- Axios
- Redis
- MySQL
- Docker
- Kubernetes
- Microservices architecture

Arsitektur MVP harus sederhana dan dapat dijalankan oleh tim dengan sumber daya terbatas.

---

## 4. SYSTEM ARCHITECTURE

Gunakan arsitektur monorepo dengan frontend dan backend terpisah.

    inclusive-merapi-assistant/
    │
    ├── backend/
    │   ├── app/
    │   │   ├── Http/
    │   │   │   ├── Controllers/
    │   │   │   └── Resources/
    │   │   ├── Models/
    │   │   ├── Services/
    │   │   │   ├── Magma/
    │   │   │   └── AI/
    │   │   └── Support/
    │   ├── bootstrap/
    │   ├── config/
    │   ├── database/
    │   │   └── migrations/
    │   ├── routes/
    │   │   └── api.php
    │   └── tests/
    │
    ├── frontend/
    │   ├── app/
    │   │   ├── components/
    │   │   ├── composables/
    │   │   ├── layouts/
    │   │   ├── pages/
    │   │   ├── plugins/
    │   │   └── types/
    │   ├── public/
    │   ├── assets/
    │   ├── nuxt.config.ts
    │   └── package.json
    │
    ├── docs/
    ├── .gitignore
    └── README.md

### Architecture Rules

1. Nuxt hanya bertanggung jawab terhadap UI, interaksi pengguna, dan aksesibilitas.
2. Laravel bertanggung jawab terhadap integrasi MAGMA, AI, validasi, dan penyimpanan data.
3. Nuxt tidak boleh memanggil MAGMA API secara langsung.
4. MAGMA credentials hanya boleh berada di backend.
5. AI API key hanya boleh berada di backend.
6. Komunikasi frontend-backend menggunakan REST API melalui HTTPS.
7. Jangan membuat microservices untuk kebutuhan MVP.

### Data Flow

    MAGMA API
        |
        v
    Laravel Backend
        |
        v
    Validate Official Data
        |
        v
    Store Report
        |
        +------> Official Report
        |
        +------> AI Explanation
        |
        v
    Laravel REST API
        |
        v
    Nuxt Frontend
        |
        +------> Deaf Mode
        |
        +------> Blind Mode
        |
        v
    IndexedDB / PWA Cache

---

## 5. USER ROLES

Gunakan tiga kategori aktor.

### 5.1 Guest / Public User

Tidak wajib login.

Hak akses:

- Melihat dashboard.
- Melihat laporan aktivitas Merapi.
- Membaca informasi resmi.
- Membaca penjelasan sederhana AI.
- Menggunakan Deaf Mode.
- Menggunakan Blind Mode.
- Menggunakan TTS.
- Membuka laporan tersimpan ketika offline.

### 5.2 Admin

Akun internal yang wajib menggunakan autentikasi.

Hak akses:

- Login ke dashboard administrasi.
- Melihat status integrasi MAGMA.
- Memantau sinkronisasi laporan.
- Melihat riwayat error.
- Memantau pemrosesan AI.
- Mengelola konfigurasi aplikasi.

Admin tidak boleh mengubah data resmi MAGMA secara manual seolah-olah berasal dari PVMBG.

### 5.3 System / Backend

Bukan akun pengguna manusia.

Tanggung jawab:

- Mengambil data MAGMA.
- Mengelola token autentikasi.
- Melakukan validasi data.
- Menyimpan laporan.
- Menjalankan AI Interpreter.
- Memvalidasi hasil AI.
- Mengelola cache.
- Menyediakan REST API.

**PENTING:** Deaf Mode dan Blind Mode merupakan preferensi aksesibilitas, bukan role pengguna.

---

## 6. DATABASE DESIGN

Gunakan ERD sebagai acuan awal.

### Tables

1. `users`
2. `volcanoes`
3. `magma_reports`
4. `report_observations`
5. `report_hazards`
6. `report_recommendations`
7. `ai_explanations`
8. `ai_explanation_segments`
9. `api_sync_logs`

### Database Rules

- Gunakan foreign key.
- Gunakan index pada kolom pencarian yang diperlukan.
- Gunakan timestamps.
- Gunakan unique constraint untuk identitas laporan sumber.
- Simpan raw MAGMA payload untuk keperluan audit dan debugging.
- Gunakan content hash untuk mendeteksi perubahan laporan.
- Jangan menyimpan preferensi aksesibilitas browser sebagai data akun jika belum dibutuhkan.
- Simpan hasil AI terpisah dari laporan resmi.

### Data Integrity

`magma_reports` adalah sumber data utama.

`ai_explanations` merupakan hasil interpretasi tambahan dan tidak boleh menimpa data resmi.

`ai_explanation_segments` digunakan untuk menghubungkan teks asli dengan penjelasan sederhananya.

Nama kolom final harus disesuaikan dengan dokumentasi resmi MAGMA API, bukan berdasarkan asumsi.

---

## 7. MAGMA API INTEGRATION

Integrasi MAGMA merupakan persyaratan utama kompetisi.

### Mandatory Rules

1. Gunakan endpoint resmi yang disediakan penyelenggara.
2. Jangan menebak endpoint.
3. Jangan melakukan endpoint probing.
4. Jangan memanggil MAGMA langsung dari browser.
5. Simpan App ID dan Secret di `.env` backend.
6. Jangan pernah mengekspos token atau secret ke frontend.
7. Gunakan Bearer Token sesuai dokumentasi resmi.
8. Terapkan cache respons.
9. Ikuti batas autentikasi dan frekuensi request dari peraturan kompetisi.
10. Tangani timeout dan kegagalan koneksi.

### Authentication

- Autentikasi MAGMA maksimal satu kali per jam sesuai ketentuan kompetisi.
- Simpan token dengan aman.
- Periksa masa berlaku token.
- Jangan melakukan autentikasi ulang setiap kali halaman dibuka.

### Request Limitation

- Jangan melakukan polling di bawah interval minimum yang diizinkan.
- Cache respons dari MAGMA.
- Gunakan mekanisme sinkronisasi terkontrol.
- Jangan membuat request berulang tanpa alasan.

### Environment Variables

Contoh `.env.example`:

    MAGMA_BASE_URL=
    MAGMA_APP_ID=
    MAGMA_APP_SECRET=
    MAGMA_CACHE_TTL=
    AI_API_KEY=
    AI_MODEL=

Jangan pernah menampilkan isi `.env` dalam dokumentasi, log, screenshot, atau output frontend.

---

## 8. AI INTERPRETER RULES

AI hanya bertindak sebagai penyederhana informasi.

### Allowed

- Menjelaskan istilah vulkanologi.
- Menyederhanakan bahasa teknis.
- Membuat ringkasan laporan.
- Menyusun informasi menjadi poin-poin.
- Menjelaskan perbedaan pengamatan dan rekomendasi resmi.
- Menghubungkan penjelasan dengan kutipan sumber.

### Forbidden

- Menentukan status aktivitas.
- Memprediksi erupsi.
- Membuat peringatan sendiri.
- Mengubah rekomendasi PVMBG.
- Mengarang angka pengamatan.
- Menghasilkan informasi yang tidak ada di laporan.
- Menyatakan kondisi aman tanpa sumber resmi.

### AI Output Format

AI harus mengembalikan struktur yang dapat divalidasi backend.

Contoh:

    {
      "summary": "Penjelasan sederhana laporan.",
      "observations": [
        {
          "original": "Teks asli laporan",
          "simplified": "Penjelasan sederhana"
        }
      ],
      "limitations": [],
      "source_report_id": "ID_LAPORAN"
    }

Contoh tersebut adalah format internal aplikasi, bukan format respons resmi MAGMA.

### Validation

Backend wajib:

- Memastikan laporan sumber tersedia.
- Memastikan AI tidak mengubah nilai status resmi.
- Memastikan hasil AI memiliki referensi laporan.
- Menandai hasil gagal validasi.
- Tidak menampilkan hasil AI yang gagal validasi sebagai informasi terverifikasi.
- Tetap menyediakan laporan resmi ketika AI tidak tersedia.

AI tidak boleh menjadi sumber kebenaran.

---

## 9. ACCESSIBILITY REQUIREMENTS

Aksesibilitas adalah fitur inti aplikasi.

### 9.1 Deaf Mode

Fokus pada penyampaian informasi visual dan bahasa sederhana.

Persyaratan:

- Bahasa Indonesia sederhana.
- Kalimat pendek.
- Informasi terstruktur.
- Heading yang jelas.
- Kontras warna yang memadai.
- Ikon selalu disertai label teks.
- Status tidak hanya dibedakan dengan warna.
- Informasi utama mudah ditemukan.
- Tidak menggunakan animasi yang mengganggu.

### 9.2 Blind Mode

Fokus pada navigasi screen reader dan audio.

Persyaratan:

- Semantic HTML.
- Heading hierarchy yang benar.
- Accessible labels.
- Keyboard navigation.
- Visible focus indicator.
- Alt text untuk gambar informatif.
- ARIA hanya jika diperlukan.
- Tidak menggunakan clickable `div` tanpa aksesibilitas keyboard.
- Tombol memiliki nama yang jelas.
- Informasi status dapat dibaca screen reader.
- Mendukung browser-native Text-to-Speech.

### 9.3 TTS

Gunakan Web Speech API melalui `SpeechSynthesis`.

Persyaratan:

- Tombol play.
- Tombol pause/resume.
- Tombol stop.
- Pilihan bahasa Indonesia jika tersedia.
- Jangan mengasumsikan semua perangkat memiliki suara yang sama.
- Tampilkan fallback apabila TTS tidak tersedia.

### 9.4 Accessibility Testing

Minimal lakukan pengujian:

- Keyboard-only navigation.
- Screen reader compatibility.
- Text resizing.
- Color contrast.
- Focus visibility.
- Accessible name.
- TTS functionality.
- Informasi status tanpa ketergantungan warna.

Jangan mengklaim aplikasi sepenuhnya aksesibel hanya karena menggunakan modul accessibility.

---

## 10. OFFLINE AND PWA

Aplikasi harus dapat membuka laporan yang sebelumnya sudah tersimpan.

### Offline Capabilities

- Cache aset aplikasi.
- Simpan laporan terakhir yang berhasil diambil.
- Simpan penjelasan AI yang sebelumnya berhasil dibuat.
- Gunakan IndexedDB untuk data laporan offline.
- Tampilkan timestamp data.
- Beri label data tersimpan atau kedaluwarsa.
- Berikan pesan ketika tidak ada data tersimpan.

### Offline Restrictions

- Jangan mengklaim data offline sebagai data terbaru.
- Jangan mengklaim AI dapat berjalan tanpa internet.
- Jangan membuat data MAGMA palsu ketika offline.
- Jangan menghapus laporan tersimpan hanya karena koneksi terputus.

Contoh label:

`Data tersimpan di perangkat. Pembaruan terakhir: [waktu].`

Jika belum ada data:

`Tidak ada laporan tersimpan. Hubungkan perangkat ke internet untuk mengambil informasi terbaru.`

---

## 11. API DESIGN

Gunakan prefix `/api/v1`.

Contoh endpoint internal:

    GET /api/v1/volcanoes/merapi
    GET /api/v1/reports/latest
    GET /api/v1/reports/{id}
    GET /api/v1/reports/{id}/explanation
    POST /api/v1/reports/{id}/explain
    GET /api/v1/system/health

Endpoint administrasi:

    POST /api/v1/admin/login
    GET  /api/v1/admin/dashboard
    GET  /api/v1/admin/sync-logs
    GET  /api/v1/admin/ai-status

Ketentuan:

- Gunakan HTTP status code yang tepat.
- Validasi seluruh input.
- Gunakan API Resource untuk konsistensi respons.
- Lindungi endpoint admin dengan autentikasi.
- Terapkan rate limiting pada endpoint yang sesuai.
- Jangan mengekspos credential internal.
- Endpoint final dapat disesuaikan dengan implementasi.

---

## 12. UI/UX DESIGN PRINCIPLES

Desain harus modern, profesional, tenang, dan mudah digunakan dalam konteks informasi bencana.

### Visual Direction

- Clean interface.
- Minimalist layout.
- Strong typography.
- Clear information hierarchy.
- High contrast.
- Responsive design.
- Consistent spacing.
- Avoid unnecessary animation.
- Avoid excessive decorative elements.

### Dashboard Priority

Urutan informasi:

1. Nama Gunung Merapi.
2. Status aktivitas resmi.
3. Waktu laporan.
4. Ringkasan informasi.
5. Pengamatan.
6. Potensi bahaya.
7. Rekomendasi resmi.
8. Penjelasan sederhana.
9. Sumber dan disclaimer.

Status aktivitas harus menggunakan nilai dari MAGMA, bukan hasil interpretasi desain atau AI.

### User Experience

Pengguna harus dapat memilih mode aksesibilitas sejak awal.

Jangan memaksa pengguna melewati banyak halaman sebelum mendapatkan informasi utama.

---

## 13. SECURITY RULES

- Jangan hardcode secret.
- Jangan expose `.env`.
- Jangan expose MAGMA token.
- Jangan expose AI API key.
- Validasi semua input.
- Gunakan HTTPS untuk demo.
- Lindungi dashboard admin.
- Terapkan authorization pada endpoint admin.
- Cegah mass assignment.
- Hindari penyimpanan informasi sensitif yang tidak dibutuhkan.
- Jangan menampilkan stack trace kepada pengguna.
- Jangan mengabaikan dependency vulnerabilities.
- Jangan menggunakan data pribadi pengguna tanpa kebutuhan.

---

## 14. CODING STANDARDS

### General

- Tulis kode yang sederhana dan mudah dipahami.
- Hindari overengineering.
- Gunakan nama variabel yang jelas.
- Pisahkan business logic dari controller.
- Hindari duplikasi kode.
- Gunakan reusable components.
- Gunakan TypeScript pada frontend.
- Tangani loading, error, empty, dan offline states.
- Jangan membuat abstraksi yang belum dibutuhkan.

### Laravel

- Controller hanya menangani HTTP request dan response.
- Business logic berada di Service.
- Gunakan Eloquent relationship.
- Gunakan Form Request untuk validasi jika sesuai.
- Gunakan API Resource.
- Gunakan migration untuk perubahan database.
- Jangan mengedit database secara manual sebagai pengganti migration.

### Nuxt

- Gunakan Vue Composition API.
- Gunakan `<script setup lang="ts">`.
- Pisahkan API calls ke composables atau service.
- Gunakan `$fetch` atau `useFetch`.
- Hindari hardcoded API URL di banyak file.
- Gunakan runtime config untuk konfigurasi endpoint.
- Buat komponen aksesibilitas yang reusable.

---

## 15. DEVELOPMENT WORKFLOW

AI Coding Agent wajib bekerja secara bertahap.

### Before Coding

1. Periksa struktur proyek.
2. Periksa package yang sudah terpasang.
3. Baca file konfigurasi yang relevan.
4. Identifikasi fitur yang sudah tersedia.
5. Jangan membuat file duplikat.
6. Jangan mengganti teknologi yang sudah disepakati.

### During Coding

1. Kerjakan satu fitur dalam satu waktu.
2. Jangan mengubah file yang tidak berkaitan.
3. Jangan menghapus file tanpa alasan.
4. Jangan mengubah database tanpa migration.
5. Jangan mengganti dependency tanpa persetujuan.
6. Jangan menambahkan fitur di luar scope.
7. Jangan mengasumsikan struktur respons MAGMA.

### After Coding

1. Jalankan pemeriksaan kode.
2. Jalankan test yang relevan.
3. Periksa error console.
4. Periksa endpoint API.
5. Periksa responsive layout.
6. Periksa aksesibilitas.
7. Laporkan file yang dibuat atau diubah.

### When Encountering Errors

- Baca pesan error secara lengkap.
- Cari akar masalah.
- Perbaiki penyebab utama.
- Jangan melakukan reinstall seluruh dependency sebagai solusi pertama.
- Jangan menghapus `vendor`, `node_modules`, atau database untuk mencoba-coba.
- Jangan menghapus backup.
- Jangan mengubah versi dependency tanpa alasan.

---

## 16. PRIORITY ROADMAP

### P0 — Core MVP

- [ ] Nuxt 3 project setup.
- [ ] Laravel REST API setup.
- [ ] MAGMA API integration.
- [ ] Official Merapi report retrieval.
- [ ] Report storage.
- [ ] Official status display.
- [ ] Deaf Mode.
- [ ] Blind Mode.
- [ ] AI report simplification.
- [ ] Source traceability.
- [ ] TTS.
- [ ] Loading and error states.

### P1 — Offline and Reliability

- [ ] PWA configuration.
- [ ] Service Worker.
- [ ] IndexedDB report storage.
- [ ] Offline report access.
- [ ] Cached data timestamp.
- [ ] Stale data indicator.
- [ ] API synchronization logs.
- [ ] Accessibility testing.

### P2 — Administration and Polish

- [ ] Admin authentication.
- [ ] Admin dashboard.
- [ ] MAGMA synchronization monitoring.
- [ ] AI processing monitoring.
- [ ] Error monitoring.
- [ ] Final responsive polish.
- [ ] Deployment.
- [ ] Documentation.

Prioritize P0 before P1 and P2.

---

## 17. TEAM AND PROJECT CONSTRAINTS

Development is for a time-limited hackathon.

Therefore:

- Prioritize a working MVP.
- Avoid unnecessary infrastructure.
- Avoid unnecessary dependencies.
- Prefer existing stable libraries.
- Do not build features solely for presentation.
- Do not claim features that are not implemented.
- Do not claim pilot validation before actual testing.
- Do not claim institutional endorsement without permission.
- Document technical limitations honestly.

---

## 18. AI AGENT RESPONSE FORMAT

When asked to implement a feature, respond with:

### 1. Understanding

Explain briefly what will be implemented.

### 2. Files

List files that will be created or modified.

### 3. Implementation

Write complete code, not incomplete snippets when a full file is requested.

### 4. Commands

Provide exact terminal commands and specify the working directory.

### 5. Verification

Provide commands or steps to test the implementation.

### 6. Result

Summarize what is completed and what remains.

Do not overwhelm the developer with unnecessary explanations.

If information is missing, ask only for the information required to proceed.

Never invent API endpoints, credentials, data, or successful test results.

---

## 19. FINAL PROJECT PRINCIPLE

Inclusive Merapi Assistant is not an alternative source of volcanic warnings.

It is an accessibility layer that helps more people understand official volcanic information.

**MAGMA remains the source of truth.**

**AI explains, never determines.**

**Accessibility is built into every important interaction.**

**Accuracy and user safety take priority over visual presentation or feature quantity.**
