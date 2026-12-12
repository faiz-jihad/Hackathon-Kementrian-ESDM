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
  <div class="container app-shell min-vh-100 d-flex flex-column justify-content-center py-4 py-md-5">
    <main id="main-content" tabindex="-1">
      <header class="mb-4 text-center">
        <h1 class="h2 fw-bold mb-0">
          Pilih Mode Tampilan Informasi Gunung Merapi
        </h1>
      </header>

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
        class="alert alert-warning mb-4 text-dark"
        role="status"
      >
        <i class="bi bi-info-circle-fill me-2" aria-hidden="true" />
        Penyimpanan lokal peramban sedang dibatasi. Pilihan mode tetap aktif selama sesi ini.
      </div>

      <section aria-label="Pilihan mode aksesibilitas">
        <div class="row g-3 g-md-4">
          <div class="col-12 col-md-6 d-flex">
            <article
              class="card mode-choice-card p-3 p-sm-4 rounded-3 shadow-sm w-100 d-flex flex-column"
              :class="{ 'mode-choice-card--active': currentMode === 'tuli' }"
            >
              <div class="d-flex align-items-start gap-3 mb-3">
                <span
                  class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white flex-shrink-0"
                  style="width: 52px; height: 52px"
                  aria-hidden="true"
                >
                  <i class="bi bi-card-text fs-3" />
                </span>
                <div>
                  <h2 class="h4 fw-bold mb-1 d-flex flex-wrap align-items-center gap-2">
                    <span>Mode Tuli</span>
                    <span v-if="currentMode === 'tuli'" class="badge text-bg-dark fs-6">
                      <i class="bi bi-check-lg me-1" aria-hidden="true" />
                      Aktif saat ini
                    </span>
                  </h2>
                </div>
              </div>
              <p id="desc-mode-tuli" class="mb-4 text-secondary">
                Laporan ditampilkan dalam teks ringkas bahasa sederhana dengan ikon.
              </p>
              <button
                type="button"
                class="btn btn-primary touch-target fw-semibold w-100 mt-auto"
                aria-describedby="desc-mode-tuli"
                @click="emit('select', 'tuli')"
              >
                <i class="bi bi-check2-circle me-2" aria-hidden="true" />
                <span>Pilih Mode Tuli</span>
              </button>
            </article>
          </div>

          <div class="col-12 col-md-6 d-flex">
            <article
              class="card mode-choice-card p-3 p-sm-4 rounded-3 shadow-sm w-100 d-flex flex-column"
              :class="{ 'mode-choice-card--active': currentMode === 'netra' }"
            >
              <div class="d-flex align-items-start gap-3 mb-3">
                <span
                  class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white flex-shrink-0"
                  style="width: 52px; height: 52px"
                  aria-hidden="true"
                >
                  <i class="bi bi-volume-up-fill fs-3" />
                </span>
                <div>
                  <h2 class="h4 fw-bold mb-1 d-flex flex-wrap align-items-center gap-2">
                    <span>Mode Netra</span>
                    <span v-if="currentMode === 'netra'" class="badge text-bg-dark fs-6">
                      <i class="bi bi-check-lg me-1" aria-hidden="true" />
                      Aktif saat ini
                    </span>
                  </h2>
                </div>
              </div>
              <p id="desc-mode-netra" class="mb-4 text-secondary">
                Laporan dapat dibacakan dengan suara dan mudah dibaca dengan TalkBack atau VoiceOver.
              </p>
              <button
                type="button"
                class="btn btn-primary touch-target fw-semibold w-100 mt-auto"
                aria-describedby="desc-mode-netra"
                @click="emit('select', 'netra')"
              >
                <i class="bi bi-check2-circle me-2" aria-hidden="true" />
                <span>Pilih Mode Netra</span>
              </button>
            </article>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
