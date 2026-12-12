<script setup lang="ts">
import type { AccessibilityMode } from '../../shared/types/merapi'

defineProps<{
  storageBlocked: boolean
  currentMode?: AccessibilityMode | null
}>()

const emit = defineEmits<{
  select: [mode: AccessibilityMode]
  cancel: []
}>()
</script>

<template>
  <div class="container app-shell py-4 py-md-5">
    <a class="visually-hidden-focusable skip-link touch-target" href="#main-content">
      Lewati ke konten utama
    </a>

    <header class="mb-4 text-center">
      <span class="badge text-bg-dark fs-6 px-3 py-2 mb-3">
        <i class="bi bi-universal-access me-2" aria-hidden="true" />
        Inclusive Merapi Assistant
      </span>
      <h1 class="h2 fw-bold mb-2">
        Pilih Mode Tampilan Informasi Gunung Merapi
      </h1>
      <p class="mb-0 text-secondary">
        Data resmi aktivitas Gunung Merapi dari MAGMA Indonesia (PVMBG) dalam penyajian yang
        dapat diakses sesuai kebutuhan Anda.
      </p>
    </header>

    <main id="main-content" tabindex="-1">
      <div v-if="currentMode" class="mb-3">
        <button
          type="button"
          class="btn btn-outline-primary touch-target fw-semibold"
          @click="emit('cancel')"
        >
          <i class="bi bi-arrow-left me-2" aria-hidden="true" />
          <span>Kembali ke Laporan</span>
        </button>
      </div>

      <div
        v-if="storageBlocked"
        class="alert alert-warning border border-warning-subtle mb-4 text-dark"
        role="status"
      >
        <i class="bi bi-info-circle-fill me-2" aria-hidden="true" />
        Penyimpanan lokal peramban sedang dibatasi. Pilihan mode tetap aktif selama sesi ini.
      </div>

      <section aria-label="Pilihan mode aksesibilitas">
        <div class="d-grid gap-3">
          <article class="card mode-choice-card p-4 rounded-3 shadow-sm">
            <div class="d-flex align-items-start gap-3 mb-3">
              <span
                class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white flex-shrink-0"
                style="width: 52px; height: 52px"
                aria-hidden="true"
              >
                <i class="bi bi-card-text fs-3" />
              </span>
              <div>
                <h2 class="h4 fw-bold mb-1">
                  Mode Tuli (Teks Ringkas dan Ikon)
                  <span v-if="currentMode === 'tuli'" class="badge text-bg-dark ms-2 align-middle">
                    Aktif saat ini
                  </span>
                </h2>
                <p id="desc-mode-tuli" class="mb-0 text-secondary">
                  Informasi disajikan dalam poin bahasa Indonesia sederhana dengan ikon pendukung,
                  badge status berkontras tinggi, serta teks resmi PVMBG yang dapat dibuka penuh.
                </p>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary touch-target fw-semibold w-100"
              aria-describedby="desc-mode-tuli"
              @click="emit('select', 'tuli')"
            >
              <i class="bi bi-check2-circle me-2" aria-hidden="true" />
              <span>Pilih Mode Tuli (Teks Ringkas dan Ikon)</span>
            </button>
          </article>

          <article class="card mode-choice-card p-4 rounded-3 shadow-sm">
            <div class="d-flex align-items-start gap-3 mb-3">
              <span
                class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white flex-shrink-0"
                style="width: 52px; height: 52px"
                aria-hidden="true"
              >
                <i class="bi bi-volume-up-fill fs-3" />
              </span>
              <div>
                <h2 class="h4 fw-bold mb-1">
                  Mode Netra (Screen Reader dan Suara TTS)
                  <span v-if="currentMode === 'netra'" class="badge text-bg-dark ms-2 align-middle">
                    Aktif saat ini
                  </span>
                </h2>
                <p id="desc-mode-netra" class="mb-0 text-secondary">
                  Informasi disusun dengan struktur heading berurutan untuk TalkBack atau VoiceOver
                  serta kontrol audio manual Putar, Jeda, dan Ulangi tanpa bunyi otomatis.
                </p>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary touch-target fw-semibold w-100"
              aria-describedby="desc-mode-netra"
              @click="emit('select', 'netra')"
            >
              <i class="bi bi-check2-circle me-2" aria-hidden="true" />
              <span>Pilih Mode Netra (Screen Reader dan Suara TTS)</span>
            </button>
          </article>
        </div>
      </section>
    </main>

    <footer class="mt-4 pt-3 border-top text-center small text-secondary">
      <p class="mb-1 fw-semibold text-dark">
        Sumber data resmi: MAGMA Indonesia, PVMBG
      </p>
      <p class="mb-0">
        Aplikasi ini bukan kanal peringatan resmi PVMBG.
      </p>
    </footer>
  </div>
</template>
