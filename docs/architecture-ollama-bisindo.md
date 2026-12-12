# Arsitektur Pipeline Ollama Lokal → Interpreter Semantik → Avatar 3D BISINDO

Dokumen ini menjelaskan arsitektur end-to-end pemrosesan laporan resmi **MAGMA Indonesia (PVMBG)** menggunakan **Ollama lokal**, validator skema semantik, kamus kurasi BISINDO, **Gesture Sequence Composer**, dan **Three.js GLB Avatar** pada **Inclusive Merapi Assistant** (Nuxt 4 + Nitro).

## 1. Alur Pipeline End-to-End

```text
MAGMA API (/v2/volcano/var/MER)
  → Normalisasi Data Resmi (server/utils/magma.ts & semanticInterpreter.ts)
  → Ollama Lokal POST /api/chat (server/utils/ollama.ts)
  → Validator Skema & Keamanan MAGMA (server/utils/semanticInterpreter.ts)
  → Kamus Konsep BISINDO Terkurasi (server/utils/bisindoDictionary.ts)
  → Gesture Sequence Composer (server/utils/gestureComposer.ts)
  → Pemutar 3D GLB Three.js + Fallback Jujur (app/composables/useBisindoAvatar.ts, TuliBisindoAvatar3D.vue)
```

## 2. Integrasi Ollama Lokal & Konfigurasi

Variabel lingkungan di `.env` (contoh pada [`.env.example`](../.env.example)):

- `OLLAMA_BASE_URL` / `NUXT_OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`)
- `OLLAMA_MODEL` / `NUXT_OLLAMA_MODEL` (contoh `qwen3:8b` atau `qwen2.5:3b`)
- `OLLAMA_TIMEOUT` / `NUXT_OLLAMA_TIMEOUT` (default `60000` ms)

Keamanan dan ketahanan:
- Endpoint Ollama hanya diakses oleh server Nitro (`server/utils/ollama.ts`), tidak pernah diekspos ke browser publik.
- Sebelum inferensi `/api/chat`, server memeriksa `GET /api/tags` untuk memakai model yang benar-benar terpasang tanpa mengunduh otomatis.
- Bila Ollama tidak aktif, `/api/tags` kosong, timeout, atau JSON menyalahi aturan keselamatan, backend melakukan fallback deterministik berbasis laporan MAGMA.

## 3. Prinsip Keselamatan Data Resmi (MAGMA First)

1. Status resmi (`NORMAL`, `WASPADA`, `SIAGA`, `AWAS`) dan `official_recommendations` dikunci oleh data MAGMA Indonesia.
2. Backend tidak pernah mempercayai flag `source_verified` yang ditulis LLM; backend memverifikasi ulang status, nama gunung, dan ID sumber langsung terhadap snapshot MAGMA.
3. Ollama dilarang membuat prediksi erupsi, instruksi evakuasi baru, maupun instruksi gerak tangan/tulang.

## 4. Kamus Konsep BISINDO, Morph Target & Aset GLB

- Entri starter di [`server/data/bisindo-gestures.json`](../server/data/bisindo-gestures.json) seluruhnya berstatus `draft` sampai direview dan disetujui (`approved`) oleh penutur Tuli/komunitas BISINDO melalui panel `/admin`.
- Aset 3D bawaan di `public/models/humanforge/*.glb` (CC0 MakeHuman/HumanForge) memiliki 52 tulang Mixamo (termasuk 30 sendi jari) dengan **0 morph target** bawaan; [`humanforgeLoader.ts`](../app/utils/humanforgeLoader.ts) memeriksa keberadaan `morphTargetDictionary`/`morphTargetInfluences` secara dinamis sehingga tetap mendukung GLB kustom bermorf sekaligus fallback aman pada tulang kepala/leher.
- [`fingerKinematics.ts`](../app/utils/fingerKinematics.ts) menghitung sumbu tekuk anatomis tiap sendi jari dari bidang telapak tangan untuk kalibrasi rig di `/admin`, sementara Mode Tuli publik tidak memutar animasi buatan ketika aset tervalidasi belum tersedia.

## 5. Endpoint API

### Interpreter Publik
- `POST /api/interpreter/interpret`
- `GET /api/interpreter/gestures`
- `GET /api/interpreter/sequences/{id}`
- `GET /api/interpreter/status`

### Validasi Admin (`x-admin-code`)
- `POST /api/admin/bisindo-gestures`
- `PUT /api/admin/bisindo-gestures/{id}`
- `POST /api/admin/bisindo-gestures/{id}/approve`
- `POST /api/admin/bisindo-gestures/{id}/reject`
