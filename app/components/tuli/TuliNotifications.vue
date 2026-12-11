<script setup lang="ts">
import type { DataSourceMode, OfficialMerapiReport } from '../../../shared/types/merapi'

const props = defineProps<{
  report: OfficialMerapiReport
  dataMode: DataSourceMode
  fetchedAt?: string
}>()

const showHistory = ref(false)

const severityLabel = computed(() => {
  if (props.report.activityLevel >= 3) return 'PERINGATAN STATUS TINGGI'
  if (props.report.activityLevel === 2) return 'PERHATIAN WASPADA'
  return 'INFO STATUS NORMAL'
})

const historyItems = computed(() => {
  return [
    {
      severity: severityLabel.value,
      time: props.report.publishedAtWib,
      message: `Status resmi ${props.report.volcanoName}: ${props.report.activityStatus}.`,
    },
    {
      severity: props.dataMode === 'live' ? 'SINKRONISASI ONLINE' : props.dataMode === 'cache' ? 'CACHE OFFLINE' : 'DATA SIMULASI',
      time: props.fetchedAt || props.report.publishedAtWib,
      message:
        props.dataMode === 'live'
          ? 'Laporan berhasil diambil dari server MAGMA Indonesia.'
          : props.dataMode === 'cache'
            ? 'Menampilkan salinan laporan tersimpan di perangkat.'
            : 'Menampilkan contoh data simulasi (bukan laporan langsung).',
    },
  ]
})
</script>

<template>
  <section class="ma-section" aria-labelledby="tuli-notif-heading">
    <div
      class="ma-banner"
      :class="report.activityLevel >= 3 ? 'ma-card-danger' : 'ma-card'"
      role="status"
    >
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
        <div class="d-flex align-items-center gap-2">
          <i
            class="bi fs-4"
            :class="report.activityLevel >= 3 ? 'bi-exclamation-octagon-fill' : 'bi-info-circle-fill'"
            :style="{ color: report.activityLevel >= 3 ? 'var(--ma-danger)' : 'var(--ma-green-deep)' }"
            aria-hidden="true"
          />
          <div>
            <span class="ma-badge mb-1">{{ severityLabel }}</span>
            <h2 id="tuli-notif-heading" class="ma-h3 mb-0">
              {{ report.volcanoName }} — {{ report.activityStatus }}
            </h2>
          </div>
        </div>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-expanded="showHistory"
          @click="showHistory = !showHistory"
        >
          <i class="bi bi-clock-history" aria-hidden="true" />
          <span>{{ showHistory ? 'Tutup Riwayat' : 'Riwayat Notifikasi' }}</span>
        </button>
      </div>

      <p class="small ma-muted mb-1">
        <strong>Waktu Laporan:</strong> {{ report.publishedAtWib }}
      </p>
      <p class="mb-0 fw-semibold ma-measure">
        {{ report.officialRecommendations[0] || report.hazardPotential }}
      </p>

      <div v-if="showHistory" class="mt-3 pt-3 border-top">
        <p class="small fw-bold mb-2">Riwayat Pemberitahuan Visual:</p>
        <ul class="list-unstyled mb-0 d-grid gap-2">
          <li
            v-for="(item, idx) in historyItems"
            :key="idx"
            class="ma-card-cream"
          >
            <div class="d-flex flex-wrap justify-content-between gap-2 mb-1">
              <span class="ma-badge">{{ item.severity }}</span>
              <span class="small ma-muted">{{ item.time }}</span>
            </div>
            <p class="mb-0 small">{{ item.message }}</p>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

