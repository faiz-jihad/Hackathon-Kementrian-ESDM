<script setup lang="ts">
import type { MerapiReportBundle } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
  isOnline: boolean
  isRefreshing: boolean
  liveAnnouncement: string
  lastErrorNotice: string | null
}>()

const bannerConfig = computed(() => {
  if (props.bundle.origin === 'online') {
    return {
      variant: 'alert-success border-success',
      icon: 'bi-wifi',
      title: 'Data Resmi Terkini (Online)',
      detail: `Laporan PVMBG: ${props.bundle.official.reportTimeWib}`
    }
  }

  if (props.bundle.origin === 'offline-cache') {
    if (props.isOnline && props.isRefreshing) {
      return {
        variant: 'alert-info border-info',
        icon: 'bi-arrow-repeat',
        title: 'Menampilkan Data Tersimpan — Memeriksa Pembaruan Terbaru...',
        detail: `Data laporan tersimpan: ${props.bundle.official.reportTimeWib}`
      }
    }

    return {
      variant: 'alert-warning border-warning',
      icon: 'bi-hdd-fill',
      title: 'Mode Offline — Menampilkan Data Tersimpan Terakhir',
      detail: `Data laporan diambil untuk periode ${props.bundle.official.reportTimeWib}.`
    }
  }

  return {
    variant: 'alert-info border-info',
    icon: 'bi-info-square-fill',
    title: 'Mode Simulasi Offline — Ini adalah contoh data untuk demonstrasi atau kondisi awal tanpa cache',
    detail: 'Data bukan laporan langsung dari server. Tekan Perbarui Laporan saat koneksi internet tersedia.'
  }
})
</script>

<template>
  <div class="mb-3">
    <div class="visually-hidden" aria-live="polite" aria-atomic="true">
      {{ liveAnnouncement }}
    </div>

    <div
      class="alert border border-2 d-flex align-items-start gap-2 mb-2 text-dark"
      :class="bannerConfig.variant"
      role="status"
    >
      <i class="bi fs-5 mt-1 flex-shrink-0" :class="bannerConfig.icon" aria-hidden="true" />
      <div>
        <p class="fw-bold mb-1">
          {{ bannerConfig.title }}
        </p>
        <p class="mb-0 small">
          {{ bannerConfig.detail }}
        </p>
      </div>
    </div>

    <div
      v-if="bundle.isStale && bundle.origin !== 'online'"
      class="alert alert-danger border border-danger border-2 mb-2 text-dark"
      role="status"
    >
      <i class="bi bi-clock-history me-2" aria-hidden="true" />
      <strong>Data Cache Kedaluwarsa (&gt; 24 jam):</strong> Data ini bukan informasi terkini. Segera perbarui laporan saat terhubung ke internet.
    </div>

    <div
      v-if="lastErrorNotice"
      class="alert alert-secondary border border-secondary mb-0 text-dark small"
      role="status"
    >
      <i class="bi bi-exclamation-circle me-2" aria-hidden="true" />
      {{ lastErrorNotice }}
    </div>
  </div>
</template>
