<script setup lang="ts">
useHead({
  title: 'Dashboard — Inclusive Merapi Assistant',
})

const { settings } = useAccessibility()
const { latestBundle, savedReports, loading, isOnline, loadLatest, refreshSavedList } =
  useMerapiData()

let autoSyncTimer: ReturnType<typeof setInterval> | null = null

function checkLatestInBackground() {
  if (!import.meta.client) return
  if (document.visibilityState === 'visible' && navigator.onLine) {
    void loadLatest(false, true)
  }
}

onMounted(async () => {
  await Promise.all([loadLatest(false), refreshSavedList()])
  if (import.meta.client) {
    // Poll gently every 60s (>= 3s MAGMA limit) so new MAGMA updates adapt UI/Avatar automatically
    autoSyncTimer = setInterval(checkLatestInBackground, 60_000)
    window.addEventListener('online', checkLatestInBackground)
    document.addEventListener('visibilitychange', checkLatestInBackground)
  }
})

onBeforeUnmount(() => {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer)
    autoSyncTimer = null
  }
  if (import.meta.client) {
    window.removeEventListener('online', checkLatestInBackground)
    document.removeEventListener('visibilitychange', checkLatestInBackground)
  }
})

const report = computed(() => latestBundle.value?.report || null)
const explanation = computed(() => latestBundle.value?.explanation || null)
</script>

<template>
  <AppShell>
    <div v-if="loading && !report" class="ma-section ma-card text-center" role="status" aria-live="polite">
      <p class="fw-bold mb-0">Mengambil informasi resmi Gunung Merapi...</p>
    </div>

    <template v-else-if="report">
      <div
        v-if="latestBundle?.dataMode === 'simulation' && settings.mode !== 'netra'"
        class="ma-section ma-banner"
        style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
        role="status"
      >
        <strong>Mode Simulasi (Contoh Data):</strong>
        Menampilkan laporan simulasi bawaan karena perangkat belum memiliki cache lokal atau sinkronisasi langsung gagal.
      </div>

      <!-- MODE A — TULI (Visual-First) -->
      <TuliDashboard
        v-if="settings.mode === 'tuli'"
        :report="report"
        :explanation="explanation"
        :data-mode="latestBundle?.dataMode || 'simulation'"
        :fetched-at="latestBundle?.fetchedAt"
        :loading="loading"
        :saved-reports="savedReports"
        @refresh="loadLatest(true)"
      />

      <!-- MODE B — NETRA (Screen-Reader-First) -->
      <NetraDashboard
        v-else-if="settings.mode === 'netra'"
        :report="report"
        :explanation="explanation"
        :data-mode="latestBundle?.dataMode || 'simulation'"
        :fetched-at="latestBundle?.fetchedAt"
        :loading="loading"
        :saved-reports="savedReports"
        @refresh="loadLatest(true)"
      />

      <!-- MODE C — STANDARD (General Accessible Experience) -->
      <template v-else>
        <section class="ma-section d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <p class="small ma-muted mb-1">Halo, Selamat Datang</p>
            <h1 class="ma-h1 mb-0">Ringkasan Gunung Merapi</h1>
          </div>

          <button
            type="button"
            class="ma-btn ma-btn-outline"
            :disabled="loading"
            aria-label="Muat ulang laporan Gunung Merapi"
            @click="loadLatest(true)"
          >
            <i class="bi bi-arrow-clockwise" aria-hidden="true" />
            <span>{{ loading ? 'Memuat...' : 'Perbarui' }}</span>
          </button>
        </section>

        <section class="ma-section" aria-label="Status dan laporan terbaru Gunung Merapi">
          <div class="ma-grid">
            <article class="ma-card ma-col-half d-flex flex-column justify-content-between" aria-labelledby="dash-status-heading">
              <div>
                <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
                  <div>
                    <p class="small ma-muted fw-bold mb-1">STATUS RESMI GUNUNG API</p>
                    <h2 id="dash-status-heading" class="ma-h2 mb-0">{{ report.volcanoName }}</h2>
                  </div>
                  <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
                </div>

                <div class="d-flex flex-wrap gap-3 small ma-muted mb-2">
                  <span><strong>Tanggal:</strong> {{ report.reportDate }}</span>
                  <span><strong>Waktu Terbit:</strong> {{ report.publishedAtWib }}</span>
                </div>
              </div>

              <p class="small fw-semibold mb-0 mt-2">
                Sumber data: {{ report.sourceAttribution }}
              </p>
            </article>

            <article class="ma-card ma-col-half d-flex flex-column justify-content-between" aria-labelledby="dash-latest-heading">
              <div>
                <span class="ma-badge mb-2">Informasi Terbaru Merapi</span>
                <h2 id="dash-latest-heading" class="ma-h3">
                  Laporan Aktivitas {{ report.reportDate }} ({{ report.periodLabel }})
                </h2>
                <p class="ma-muted ma-measure mb-3">
                  {{ report.visualOther || report.visualSummary }}
                </p>
              </div>

              <div>
                <NuxtLink :to="`/laporan/${report.id}`" class="ma-btn ma-btn-primary">
                  <span>Baca Laporan</span>
                  <i class="bi bi-arrow-right" aria-hidden="true" />
                </NuxtLink>
              </div>
            </article>
          </div>
        </section>

        <section class="ma-section ma-card-mint" aria-labelledby="dash-understand-heading">
          <div class="ma-grid align-items-center">
            <div class="ma-col-4-tablet ma-col-full">
              <MerapiIllustration variant="understand" />
            </div>
            <div class="ma-col-8-tablet ma-col-full">
              <h2 id="dash-understand-heading" class="ma-h2">Pahami Informasi Merapi</h2>
              <p class="ma-measure mb-3">
                Ubah laporan teknis menjadi penjelasan yang lebih mudah dipahami.
              </p>
              <NuxtLink :to="`/laporan/${report.id}#penjelasan`" class="ma-btn ma-btn-coral">
                <span>Pelajari Sekarang</span>
                <i class="bi bi-stars" aria-hidden="true" />
              </NuxtLink>
            </div>
          </div>
        </section>

        <section class="ma-section" aria-labelledby="quick-access-heading">
          <h2 id="quick-access-heading" class="ma-h2 mb-3">Akses Cepat</h2>

          <div class="ma-grid">
            <div class="ma-col-tile">
              <NuxtLink to="/laporan" class="ma-tile">
                <div class="ma-tile-icon-box ma-tile-coral" aria-hidden="true">
                  <i class="bi bi-journal-text" />
                </div>
                <span class="fw-bold">Laporan Merapi</span>
              </NuxtLink>
            </div>

            <div class="ma-col-tile">
              <NuxtLink to="/tersimpan" class="ma-tile">
                <div class="ma-tile-icon-box ma-tile-green" aria-hidden="true">
                  <i class="bi bi-bookmark-check" />
                </div>
                <span class="fw-bold">Laporan Tersimpan</span>
              </NuxtLink>
            </div>

            <div class="ma-col-tile">
              <NuxtLink to="/mode" class="ma-tile">
                <div class="ma-tile-icon-box ma-tile-purple" aria-hidden="true">
                  <i class="bi bi-universal-access" />
                </div>
                <span class="fw-bold">Mode Aksesibilitas</span>
              </NuxtLink>
            </div>

            <div class="ma-col-tile">
              <NuxtLink to="/tentang" class="ma-tile">
                <div class="ma-tile-icon-box ma-tile-gold" aria-hidden="true">
                  <i class="bi bi-info-circle" />
                </div>
                <span class="fw-bold">Tentang Aplikasi</span>
              </NuxtLink>
            </div>
          </div>
        </section>

        <SourceAttribution
          :source-attribution="report.sourceAttribution"
          :published-at-wib="report.publishedAtWib"
          :fetched-at="latestBundle?.fetchedAt"
          :data-mode="latestBundle?.dataMode"
          :disclaimer="report.disclaimer"
        />

        <p v-if="!isOnline" class="small ma-muted mt-2 mb-0">
          Status jaringan saat ini: Offline.
        </p>
      </template>
    </template>

    <div v-else class="ma-section ma-card ma-card-danger" role="alert">
      <h1 class="ma-h2 mb-2">Gagal Memuat Laporan Merapi</h1>
      <p class="ma-measure mb-3">
        Data laporan Gunung Merapi belum dapat dimuat saat ini. Anda dapat mencoba memuat ulang atau membuka laporan tersimpan.
      </p>
      <button type="button" class="ma-btn ma-btn-primary" @click="loadLatest(true)">
        Muat Ulang Informasi
      </button>
    </div>
  </AppShell>
</template>
