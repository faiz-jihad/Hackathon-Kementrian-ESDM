<script setup lang="ts">
import type { ReportBundle } from '../../shared/types/merapi'
import { SIMULATION_EXPLANATION, SIMULATION_MERAPI_REPORT } from '../data/simulationReport'

useHead({
  title: 'Mode Offline — Inclusive Merapi Assistant',
})

const storage = useOfflineStorage()
const { savedReports, refreshSavedList, syncNetworkStatus } = useMerapiData()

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
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero">
        <h1 class="ios-large-title mb-1">Mode Offline</h1>
        <p class="ios-subhead mb-0">
          Koneksi internet tidak tersedia. Anda masih dapat membaca salinan laporan yang tersimpan di perangkat.
        </p>
      </section>

      <div
        v-if="hasRealCache && cachedLatest"
        class="ios-section ios-banner-warn"
        role="status"
      >
        <div class="small">
          <strong>Salinan Cache Lokal:</strong> Menampilkan sinkronisasi terakhir ({{ cachedLatest.fetchedAt }}). Bukan pembaruan langsung (<em>live</em>).
        </div>
      </div>

      <div
        v-else
        class="ios-section ios-banner-warn"
        role="status"
      >
        <div class="small">
          <strong>Simulasi Bawaan (Belum Ada Cache):</strong> Perangkat belum menyimpan laporan sebelumnya. Menampilkan data contoh agar aplikasi tetap dapat dipelajari.
        </div>
      </div>

      <section class="ios-section" aria-labelledby="offline-latest-heading">
        <span class="ios-section-label">
          {{ hasRealCache ? 'Tersedia di Perangkat' : 'Data Simulasi' }}
        </span>

        <div class="ios-group-padded">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
            <div>
              <h2 id="offline-latest-heading" class="ios-title-2 mb-1">
                {{ activeOfflineReport.volcanoName }} — {{ activeOfflineReport.reportDate }}
              </h2>
              <p class="ios-caption mb-0">{{ activeOfflineReport.publishedAtWib }}</p>
            </div>
            <StatusBadge
              :level="activeOfflineReport.activityLevel"
              :status-label="activeOfflineReport.activityStatus"
            />
          </div>

          <p class="ios-body mb-2">{{ activeOfflineExplanation.apaYangTerjadi }}</p>
          <p class="ios-subhead fw-semibold mb-3" style="color: var(--ios-label);">
            {{ activeOfflineReport.hazardPotential }}
          </p>

          <NuxtLink :to="`/laporan/${activeOfflineReport.id}`" class="ios-btn ios-btn-primary">
            <span>Baca Laporan Lengkap</span>
            <i class="bi bi-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>

      <section v-if="savedReports.length > 0" class="ios-section" aria-labelledby="offline-saved-heading">
        <h2 id="offline-saved-heading" class="ios-section-label">Laporan Tersimpan Lainnya</h2>
        <div class="ios-group">
          <NuxtLink
            v-for="item in savedReports"
            :key="item.id"
            :to="`/laporan/${item.id}`"
            class="ios-row"
          >
            <div>
              <strong class="ios-headline d-block">{{ item.report.reportDate }} ({{ item.report.periodLabel }})</strong>
              <span class="ios-caption">{{ item.report.activityStatus }}</span>
            </div>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>
