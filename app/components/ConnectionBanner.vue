<script setup lang="ts">
import type { MerapiReportBundle } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
  isOnline: boolean
  isRefreshing: boolean
  liveAnnouncement: string
  lastErrorNotice: string | null
}>()

const bannerConfig = computed<{ variant: string; icon: string; title: string; detail?: string }>(() => {
  if (props.bundle.origin === 'online') {
    return {
      variant: 'alert-success',
      icon: 'bi-wifi',
      title: 'Online — Laporan Terbaru'
    }
  }

  if (props.bundle.origin === 'offline-cache') {
    if (props.isOnline && props.isRefreshing) {
      return {
        variant: 'alert-info',
        icon: 'bi-arrow-repeat',
        title: 'Menampilkan Laporan Tersimpan — Memeriksa Pembaruan...'
      }
    }

    return {
      variant: 'alert-warning',
      icon: 'bi-hdd-fill',
      title: props.isOnline
        ? 'Menampilkan Laporan Tersimpan'
        : 'Offline — Menampilkan Laporan Tersimpan'
    }
  }

  return {
    variant: 'alert-info',
    icon: 'bi-info-square-fill',
    title: 'Contoh Data — Bukan Laporan Asli',
    detail: props.isOnline
      ? 'Belum ada laporan tersimpan di perangkat ini. Tekan Perbarui Laporan beberapa saat lagi.'
      : 'Belum ada laporan tersimpan di perangkat ini. Sambungkan internet, lalu tekan Perbarui Laporan.'
  }
})
</script>

<template>
  <div class="mb-3">
    <div class="visually-hidden" aria-live="polite" aria-atomic="true">
      {{ liveAnnouncement }}
    </div>

    <div
      class="alert d-flex gap-2 py-2 px-3 mb-2 text-dark"
      :class="[bannerConfig.variant, bannerConfig.detail ? 'align-items-start' : 'align-items-center']"
      role="status"
    >
      <i
        class="bi flex-shrink-0"
        :class="[bannerConfig.icon, bannerConfig.detail ? 'fs-5 mt-1' : '']"
        aria-hidden="true"
      />
      <div>
        <p class="fw-bold" :class="bannerConfig.detail ? 'mb-1' : 'mb-0'">
          {{ bannerConfig.title }}
        </p>
        <p v-if="bannerConfig.detail" class="mb-0 small">
          {{ bannerConfig.detail }}
        </p>
      </div>
    </div>

    <div
      v-if="bundle.isStale && bundle.origin !== 'online'"
      class="alert alert-danger py-2 px-3 mb-2 text-dark"
      role="status"
    >
      <i class="bi bi-clock-history me-2" aria-hidden="true" />
      <strong>Laporan ini sudah lebih dari 24 jam.</strong> Kondisi gunung mungkin sudah berubah. Perbarui laporan saat ada internet.
    </div>

    <div
      v-if="lastErrorNotice"
      class="alert alert-secondary py-2 px-3 mb-0 text-dark small"
    >
      <i class="bi bi-exclamation-circle me-2" aria-hidden="true" />
      {{ lastErrorNotice }}
    </div>
  </div>
</template>
