<script setup lang="ts">
import type { OfficialMerapiReport } from '../../../shared/types/merapi'

useHead({
  title: 'Laporan Aktivitas Merapi — Inclusive Merapi Assistant',
})

const { reportList, loading, errorMessage, loadReportList, saveForOffline, explainReport } =
  useMerapiData()

const searchQuery = ref('')
const startDate = ref('')
const endDate = ref('')
const listDataMode = ref<'live' | 'cache' | 'simulation'>('live')
const listFetchedAt = ref('')
const savedFeedback = ref('')

async function applyFilter(refresh = false) {
  const res = await loadReportList({
    q: searchQuery.value,
    startDate: startDate.value,
    endDate: endDate.value,
    refresh,
  })
  listDataMode.value = res.dataMode
  listFetchedAt.value = res.fetchedAt
}

async function handleSave(report: OfficialMerapiReport) {
  const explanation = await explainReport(report)
  await saveForOffline(report, explanation)
  savedFeedback.value = `Laporan ${report.reportDate} (${report.periodLabel}) berhasil disimpan ke perangkat.`
}

onMounted(() => {
  applyFilter(false)
})
</script>

<template>
  <AppShell back-to="/dashboard">
    <section class="ma-section">
      <h1 class="ma-h1">Laporan Aktivitas Merapi</h1>
      <p class="ma-muted ma-measure mb-0">
        Daftar laporan resmi Gunung Merapi dari MAGMA Indonesia, PVMBG.
      </p>
    </section>

    <section class="ma-section" aria-label="Pencarian dan filter laporan">
      <form class="ma-card" @submit.prevent="applyFilter(false)">
        <div class="ma-grid align-items-end">
          <div class="ma-col-full">
            <label for="search-reports" class="form-label fw-bold small">Cari Laporan</label>
            <input
              id="search-reports"
              v-model="searchQuery"
              type="search"
              class="ma-input"
              placeholder="Kata kunci (mis. guguran, Boyong, Siaga)..."
            />
          </div>

          <div class="ma-col-half">
            <label for="start-date" class="form-label fw-bold small">Dari Tanggal</label>
            <input
              id="start-date"
              v-model="startDate"
              type="date"
              class="ma-input"
            />
          </div>

          <div class="ma-col-half">
            <label for="end-date" class="form-label fw-bold small">Sampai Tanggal</label>
            <input
              id="end-date"
              v-model="endDate"
              type="date"
              class="ma-input"
            />
          </div>

          <div class="ma-col-full d-flex flex-wrap gap-2">
            <button type="submit" class="ma-btn ma-btn-primary">
              <i class="bi bi-search" aria-hidden="true" />
              <span>Terapkan Filter</span>
            </button>

            <button
              type="button"
              class="ma-btn ma-btn-outline"
              @click="searchQuery = ''; startDate = ''; endDate = ''; applyFilter(false)"
            >
              Reset
            </button>
          </div>
        </div>
      </form>
    </section>

    <div
      v-if="savedFeedback"
      class="ma-section ma-card-mint"
      role="status"
    >
      {{ savedFeedback }}
    </div>

    <div
      v-if="errorMessage"
      class="ma-section ma-banner"
      style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
      role="status"
    >
      {{ errorMessage }}
    </div>

    <div v-if="loading" class="ma-section ma-card text-center" role="status" aria-live="polite">
      Memuat daftar laporan Gunung Merapi...
    </div>

    <div v-else-if="reportList.length === 0" class="ma-section ma-card text-center">
      <h2 class="ma-h3">Tidak Ada Laporan yang Cocok</h2>
      <p class="ma-muted ma-measure mx-auto mb-3">
        Coba ubah kata kunci pencarian atau rentang tanggal laporan.
      </p>
      <button
        type="button"
        class="ma-btn ma-btn-outline"
        @click="searchQuery = ''; startDate = ''; endDate = ''; applyFilter(false)"
      >
        Reset Filter
      </button>
    </div>

    <section v-else class="ma-section" aria-label="Daftar kartu laporan">
      <div class="ma-grid">
        <article
          v-for="item in reportList"
          :key="item.id"
          class="ma-card ma-col-half d-flex flex-column justify-content-between"
          :aria-labelledby="`rep-${item.id}`"
        >
          <div>
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
              <div>
                <span class="small fw-bold ma-muted">{{ item.sourceAttribution }}</span>
                <h2 :id="`rep-${item.id}`" class="ma-h3 mb-1">
                  {{ item.volcanoName }} — {{ item.reportDate }}
                </h2>
                <p class="small ma-muted mb-0">{{ item.publishedAtWib }}</p>
              </div>
              <StatusBadge :level="item.activityLevel" :status-label="item.activityStatus" />
            </div>

            <p class="ma-measure mb-3">
              {{ item.visualOther || item.visualSummary }}
            </p>
          </div>

          <div class="d-flex flex-wrap gap-2">
            <NuxtLink :to="`/laporan/${item.id}`" class="ma-btn ma-btn-primary">
              <span>Buka Detail</span>
              <i class="bi bi-arrow-right" aria-hidden="true" />
            </NuxtLink>

            <button
              type="button"
              class="ma-btn ma-btn-outline"
              :aria-label="`Simpan laporan ${item.reportDate} untuk akses offline`"
              @click="handleSave(item)"
            >
              <i class="bi bi-bookmark-plus" aria-hidden="true" />
              <span>Simpan</span>
            </button>
          </div>
        </article>
      </div>
    </section>

    <SourceAttribution
      :fetched-at="listFetchedAt"
      :data-mode="listDataMode"
    />
  </AppShell>
</template>
