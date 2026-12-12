<script setup lang="ts">
useHead({
  title: 'Dashboard — Inclusive Merapi Assistant',
})

const { settings } = useAccessibility()
const {
  latestBundle,
  reportList,
  savedReports,
  loading,
  errorMessage,
  loadLatest,
  loadReportList,
  refreshSavedList,
} = useMerapiData()

let autoSyncTimer: ReturnType<typeof setInterval> | null = null

function checkLatestInBackground() {
  if (!import.meta.client) return
  if (document.visibilityState === 'visible' && navigator.onLine) {
    void loadLatest(false, true)
  }
}

onMounted(async () => {
  await Promise.all([
    loadLatest(false),
    loadReportList({ refresh: false }),
    refreshSavedList(),
  ])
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
    <UiLoadingSkeleton
      v-if="loading && !report"
      variant="dashboard"
      :count="2"
      label="Mengambil informasi resmi Gunung Merapi..."
    />

    <UiErrorState
      v-else-if="errorMessage && !report"
      :message="errorMessage"
      @retry="loadLatest(true)"
    />

    <template v-else-if="report">
      <div
        v-if="latestBundle?.dataMode === 'simulation' && settings.mode !== 'netra'"
        class="ios-section ios-banner-warn"
        role="status"
      >
        <div class="small">
          <strong>Mode Simulasi (Contoh Data):</strong>
          Menampilkan data contoh bawaan karena belum ada cache lokal atau sinkronisasi daring gagal.
        </div>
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

      <!-- MODE B — NETRA (Audio- & Screen-Reader-First) -->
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

      <!-- MODE C — STANDARD (Information-First Civic Dashboard) -->
      <StandardDashboard
        v-else
        :report="report"
        :explanation="explanation"
        :data-mode="latestBundle?.dataMode || 'simulation'"
        :fetched-at="latestBundle?.fetchedAt"
        :loading="loading"
        :saved-reports="savedReports"
        :recent-reports="reportList"
        @refresh="loadLatest(true)"
      />
    </template>
  </AppShell>
</template>
