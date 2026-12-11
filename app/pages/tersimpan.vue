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
    <section class="ma-section">
      <h1 class="ma-h1">Laporan Tersimpan</h1>
      <p class="ma-muted ma-measure mb-0">
        Daftar laporan yang telah Anda simpan di perangkat agar tetap dapat dibaca saat koneksi terputus.
      </p>
    </section>

    <div
      class="ma-section ma-banner"
      style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
      role="note"
    >
      <strong>Perhatian:</strong> Laporan tersimpan merupakan salinan cache lokal pada waktu penyimpanan, bukan pembaruan langsung (*live*) dari MAGMA Indonesia.
    </div>

    <section v-if="savedReports.length === 0" class="ma-section ma-card text-center">
      <i class="bi bi-bookmark fs-1 mb-2 d-block ma-muted" aria-hidden="true" />
      <h2 class="ma-h3">Belum Ada Laporan Tersimpan</h2>
      <p class="ma-muted ma-measure mx-auto mb-3">
        Buka daftar laporan atau detail laporan Gunung Merapi, lalu tekan tombol <strong>Simpan</strong> untuk menyimpannya di perangkat.
      </p>
      <NuxtLink to="/laporan" class="ma-btn ma-btn-primary">
        <span>Lihat Daftar Laporan</span>
        <i class="bi bi-arrow-right" aria-hidden="true" />
      </NuxtLink>
    </section>

    <section v-else class="ma-section" aria-label="Daftar laporan tersimpan">
      <div class="ma-grid">
        <article
          v-for="item in savedReports"
          :key="item.id"
          class="ma-card ma-col-half d-flex flex-column justify-content-between"
          :aria-labelledby="`saved-${item.id}`"
        >
          <div>
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
              <div>
                <span class="ma-badge mb-1">Tersedia Offline (Cache Lokal)</span>
                <h2 :id="`saved-${item.id}`" class="ma-h3 mb-1">
                  {{ item.report.volcanoName }} — {{ item.report.reportDate }}
                </h2>
                <p class="small ma-muted mb-0">
                  <strong>Waktu Laporan Asli:</strong> {{ item.report.publishedAtWib }}
                </p>
                <p class="small ma-muted mb-0">
                  <strong>Disimpan pada:</strong> {{ formatSavedDate(item.savedAt) }}
                </p>
              </div>
              <StatusBadge :level="item.report.activityLevel" :status-label="item.report.activityStatus" />
            </div>
          </div>

          <div class="d-flex flex-wrap gap-2 mt-3">
            <NuxtLink :to="`/laporan/${item.id}`" class="ma-btn ma-btn-primary">
              <span>Buka Laporan</span>
              <i class="bi bi-arrow-right" aria-hidden="true" />
            </NuxtLink>

            <button
              type="button"
              class="ma-btn ma-btn-outline"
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
  </AppShell>
</template>
