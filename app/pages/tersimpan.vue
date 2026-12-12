<script setup lang="ts">
useHead({
  title: 'Laporan Tersimpan — Inclusive Merapi Assistant',
})

const { savedReports, refreshSavedList, deleteSaved } = useMerapiData()

onMounted(() => {
  refreshSavedList()
})

function formatSavedDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d)
}
</script>

<template>
  <AppShell back-to="/dashboard">
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero">
        <h1 class="ios-large-title mb-1">Laporan Tersimpan</h1>
        <p class="ios-subhead mb-0">
          Salinan laporan di perangkat agar tetap dapat dibuka tanpa koneksi internet.
        </p>
      </section>

      <div class="ios-section ios-banner-warn" role="note">
        <div class="small">
          <strong>Catatan Cache Lokal:</strong> Laporan tersimpan merupakan arsip saat penyimpanan, bukan pembaruan langsung (<em>live</em>) dari MAGMA Indonesia.
        </div>
      </div>

      <UiEmptyState
        v-if="savedReports.length === 0"
        icon="bi-bookmark"
        title="Belum Ada Laporan Tersimpan"
        description="Buka daftar laporan atau detail laporan Gunung Merapi, lalu tekan Simpan untuk menyimpannya di perangkat."
        action-label="Lihat Daftar Laporan"
        action-to="/laporan"
      />

      <section v-else class="ios-section" aria-label="Daftar laporan tersimpan">
        <span class="ios-section-label">Tersedia Offline ({{ savedReports.length }})</span>

        <div class="ios-group">
          <article
            v-for="item in savedReports"
            :key="item.id"
            class="ios-row"
            style="flex-direction: column; align-items: stretch; gap: 8px; padding-top: 16px; padding-bottom: 16px;"
            :aria-labelledby="`saved-${item.id}`"
          >
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
              <div>
                <h2 :id="`saved-${item.id}`" class="ios-headline mb-1">
                  {{ item.report.volcanoName }} — {{ item.report.reportDate }}
                </h2>
                <p class="ios-caption mb-0">Terbit: {{ item.report.publishedAtWib }}</p>
                <p class="ios-caption mb-0">Disimpan: {{ formatSavedDate(item.savedAt) }}</p>
              </div>
              <StatusBadge :level="item.report.activityLevel" :status-label="item.report.activityStatus" />
            </div>

            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-1">
              <NuxtLink :to="`/laporan/${item.id}`" class="ios-btn-plain" style="padding-left: 0;">
                <span>Buka Laporan</span>
                <i class="bi bi-chevron-right" aria-hidden="true" />
              </NuxtLink>

              <button
                type="button"
                class="ios-btn-plain"
                style="color: var(--ios-red);"
                :aria-label="`Hapus laporan tersimpan tanggal ${item.report.reportDate}`"
                @click="deleteSaved(item.id)"
              >
                <i class="bi bi-trash" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  </AppShell>
</template>
