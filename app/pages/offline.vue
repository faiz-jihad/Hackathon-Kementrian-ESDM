<script setup lang="ts">
import type { ReportBundle } from '../../shared/types/merapi'
import { SIMULATION_EXPLANATION, SIMULATION_MERAPI_REPORT } from '../data/simulationReport'

useHead({
  title: 'Mode Offline — Inclusive Merapi Assistant',
})

const storage = useOfflineStorage()
const { savedReports, refreshSavedList, isOnline, syncNetworkStatus } = useMerapiData()

const cachedLatest = ref<ReportBundle | null>(null)

onMounted(async () => {
  syncNetworkStatus()
  cachedLatest.value = await storage.loadLatestBundle()
  await refreshSavedList()
})

const activeOfflineReport = computed(() => cachedLatest.value?.report || SIMULATION_MERAPI_REPORT)
const activeOfflineExplanation = computed(
  () => cachedLatest.value?.explanation || SIMULATION_EXPLANATION
)
const hasRealCache = computed(() => Boolean(cachedLatest.value) || savedReports.value.length > 0)
</script>

<template>
  <AppShell back-to="/dashboard">
    <section class="ma-section text-center">
      <MerapiIllustration variant="offline" />
      <h1 class="ma-h1">Anda Sedang Offline</h1>
      <p class="ma-muted ma-measure mx-auto mb-0">
        Koneksi internet tidak tersedia. Anda masih dapat membaca laporan yang sudah tersimpan.
      </p>
    </section>

    <div
      v-if="hasRealCache && cachedLatest"
      class="ma-section ma-banner"
      style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
      role="status"
    >
      <strong>Label Data Cache (Mungkin Tidak Terbaru):</strong>
      Menampilkan data sinkronisasi terakhir ({{ cachedLatest.fetchedAt }}). Data ini bukan pembaruan live dari server MAGMA.
    </div>

    <div
      v-else
      class="ma-section ma-banner"
      style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
      role="status"
    >
      <strong>Mode Simulasi Offline (Belum Ada Cache):</strong>
      Perangkat belum pernah menyimpan laporan MAGMA sebelumnya. Menampilkan data simulasi bawaan agar aplikasi tetap dapat dipelajari.
    </div>

    <section class="ma-section ma-card" aria-labelledby="offline-latest-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
        <div>
          <span class="ma-badge mb-1">
            {{ hasRealCache ? 'Cache Tersimpan di Perangkat' : 'Data Simulasi Bawaan' }}
          </span>
          <h2 id="offline-latest-heading" class="ma-h2 mb-1">
            {{ activeOfflineReport.volcanoName }} — {{ activeOfflineReport.reportDate }}
          </h2>
          <p class="small ma-muted mb-0">{{ activeOfflineReport.publishedAtWib }}</p>
        </div>
        <StatusBadge
          :level="activeOfflineReport.activityLevel"
          :status-label="activeOfflineReport.activityStatus"
        />
      </div>

      <p class="ma-measure mb-2">{{ activeOfflineExplanation.apaYangTerjadi }}</p>
      <p class="fw-semibold ma-measure mb-3">{{ activeOfflineReport.hazardPotential }}</p>

      <NuxtLink :to="`/laporan/${activeOfflineReport.id}`" class="ma-btn ma-btn-primary">
        <span>Baca Laporan Offline Lengkap</span>
        <i class="bi bi-arrow-right" aria-hidden="true" />
      </NuxtLink>
    </section>

    <section v-if="savedReports.length > 0" class="ma-section ma-card" aria-labelledby="offline-saved-heading">
      <h2 id="offline-saved-heading" class="ma-h3 mb-3">Laporan Tersimpan Lainnya</h2>
      <div class="ma-grid">
        <div
          v-for="item in savedReports"
          :key="item.id"
          class="ma-col-half ma-card-cream d-flex flex-wrap justify-content-between align-items-center gap-2"
        >
          <div>
            <strong>{{ item.report.reportDate }}</strong> ({{ item.report.periodLabel }})
            <div class="small ma-muted">{{ item.report.activityStatus }}</div>
          </div>
          <NuxtLink :to="`/laporan/${item.id}`" class="ma-btn ma-btn-outline">
            Buka
          </NuxtLink>
        </div>
      </div>
    </section>

    <section class="ma-section d-flex flex-wrap align-items-center gap-2">
      <NuxtLink to="/dashboard" class="ma-btn ma-btn-outline">
        <i class="bi bi-house-door" aria-hidden="true" />
        <span>Kembali ke Dashboard</span>
      </NuxtLink>
      <span v-if="isOnline" class="ma-badge ma-status-1">
        Koneksi kembali online — Anda dapat memuat ulang laporan terbaru
      </span>
    </section>

    <SourceAttribution
      :source-attribution="activeOfflineReport.sourceAttribution"
      :published-at-wib="activeOfflineReport.publishedAtWib"
      :fetched-at="cachedLatest?.fetchedAt"
      :data-mode="hasRealCache ? 'cache' : 'simulation'"
      :disclaimer="activeOfflineReport.disclaimer"
    />
  </AppShell>
</template>
