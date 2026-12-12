<script setup lang="ts">
import type { DataSourceMode, OfficialMerapiReport } from '../../../shared/types/merapi'

const props = defineProps<{
  report: OfficialMerapiReport
  dataMode: DataSourceMode
  fetchedAt?: string
}>()

const showHistory = ref(false)

const severityLabel = computed(() => {
  if (props.report.activityLevel >= 3) return 'Peringatan Status Tinggi'
  if (props.report.activityLevel === 2) return 'Perhatian Waspada'
  return 'Info Status Normal'
})

const historyItems = computed(() => {
  return [
    {
      severity: severityLabel.value,
      time: props.report.publishedAtWib,
      message: `Status resmi ${props.report.volcanoName}: ${props.report.activityStatus}.`,
    },
    {
      severity:
        props.dataMode === 'live'
          ? 'Sinkronisasi Daring'
          : props.dataMode === 'cache'
            ? 'Cache Offline'
            : 'Data Simulasi',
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
  <section class="ios-group" aria-labelledby="tuli-notif-heading">
    <div class="ios-card-head">
      <h2 id="tuli-notif-heading" class="ios-headline mb-0">
        Peringatan &amp; Notifikasi Visual
      </h2>
      <span class="ios-caption fw-semibold" :style="{ color: report.activityLevel >= 3 ? 'var(--ios-red)' : 'var(--ios-green)' }">
        {{ severityLabel }}
      </span>
    </div>

    <div
      class="ios-row"
      role="status"
      style="align-items: flex-start; padding-top: 14px; padding-bottom: 14px;"
    >
      <div class="d-flex align-items-start gap-3">
        <i
          class="bi fs-4 mt-1 flex-shrink-0"
          :class="report.activityLevel >= 3 ? 'bi-exclamation-octagon-fill' : 'bi-bell-fill'"
          :style="{ color: report.activityLevel >= 3 ? 'var(--ios-red)' : 'var(--ios-green)' }"
          aria-hidden="true"
        />
        <div>
          <p class="ios-body fw-medium mb-1">
            {{ report.officialRecommendations[0] || report.hazardPotential }}
          </p>
          <p class="ios-caption mb-0">
            Terbit {{ report.publishedAtWib }}
          </p>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="ios-row"
      :aria-expanded="showHistory"
      aria-controls="tuli-notif-history-list"
      @click="showHistory = !showHistory"
    >
      <span class="ios-subhead fw-semibold" style="color: var(--ios-navy);">
        Riwayat Notifikasi Visual
      </span>
      <i
        class="bi"
        :class="showHistory ? 'bi-chevron-up' : 'bi-chevron-down'"
        style="color: var(--ios-label-secondary);"
        aria-hidden="true"
      />
    </button>

    <div v-if="showHistory" id="tuli-notif-history-list">
      <div
        v-for="(item, idx) in historyItems"
        :key="idx"
        class="ios-row"
        style="flex-direction: column; align-items: flex-start; gap: 2px;"
      >
        <div class="d-flex flex-wrap justify-content-between w-100 gap-2">
          <span class="ios-caption fw-bold">{{ item.severity }}</span>
          <span class="ios-caption">{{ item.time }}</span>
        </div>
        <p class="ios-subhead mb-0" style="color: var(--ios-label);">{{ item.message }}</p>
      </div>
    </div>
  </section>
</template>
