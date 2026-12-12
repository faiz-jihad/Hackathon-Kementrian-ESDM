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
const showDateFilters = ref(false)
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
  savedFeedback.value = `Laporan ${report.reportDate} (${report.periodLabel}) tersimpan untuk akses offline.`
}

onMounted(() => {
  applyFilter(false)
})

const featuredReport = computed(() => reportList.value[0] || null)
const remainingReports = computed(() => reportList.value.slice(1))
</script>

<template>
  <AppShell back-to="/dashboard">
    <!-- Unified Navy Header Card for Search & Filter -->
    <section class="ios-section" aria-label="Pencarian dan filter laporan">
      <div class="ios-hero-navy">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
          <span class="ios-hero-muted fw-semibold">
            MAGMA Indonesia · PVMBG
          </span>
          <button
            type="button"
            class="ios-circle-icon-btn"
            style="background: rgba(255, 255, 255, 0.14); border-color: rgba(255, 255, 255, 0.22); color: #FFFFFF;"
            :aria-expanded="showDateFilters"
            aria-label="Tampilkan atau sembunyikan filter rentang tanggal"
            @click="showDateFilters = !showDateFilters"
          >
            <i class="bi bi-sliders" aria-hidden="true" />
          </button>
        </div>

        <h1 class="ios-large-title mb-3" style="color: #FFFFFF;">
          Cari Laporan Aktivitas Merapi
        </h1>

        <form class="d-flex align-items-center gap-2" @submit.prevent="applyFilter(false)">
          <label for="search-reports" class="visually-hidden">Cari kata kunci laporan</label>
          <input
            id="search-reports"
            v-model="searchQuery"
            type="search"
            class="ios-input flex-grow-1"
            style="background: #FFFFFF; color: #1C1C1E; border-color: transparent;"
            placeholder="Cari guguran, Boyong, Siaga..."
          />

          <button
            type="submit"
            class="ios-circle-icon-btn flex-shrink-0"
            style="width: 48px; height: 48px; background: #FFFFFF; color: #0F2942; border-color: transparent;"
            aria-label="Terapkan pencarian laporan"
          >
            <i class="bi bi-arrow-right fs-5" aria-hidden="true" />
          </button>
        </form>

        <!-- Clean Collapsible Date Filter Strip -->
        <div
          v-if="showDateFilters"
          class="mt-3 pt-3"
          style="border-top: 1px solid rgba(255, 255, 255, 0.18);"
        >
          <div class="ios-grid-2 mb-3">
            <div>
              <label for="start-date" class="small d-block mb-1" style="color: rgba(255, 255, 255, 0.9);">Dari Tanggal</label>
              <input id="start-date" v-model="startDate" type="date" class="ios-input" style="background: #FFFFFF; color: #1C1C1E;" />
            </div>
            <div>
              <label for="end-date" class="small d-block mb-1" style="color: rgba(255, 255, 255, 0.9);">Sampai Tanggal</label>
              <input id="end-date" v-model="endDate" type="date" class="ios-input" style="background: #FFFFFF; color: #1C1C1E;" />
            </div>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button
              type="button"
              class="ios-btn"
              style="min-height: 44px; padding: 8px 18px; background: #FFFFFF; color: #0F2942;"
              @click="applyFilter(false)"
            >
              Terapkan Tanggal
            </button>
            <button
              type="button"
              class="ios-btn"
              style="min-height: 44px; padding: 8px 18px; background: rgba(255, 255, 255, 0.16); color: #FFFFFF; border-color: rgba(255, 255, 255, 0.25);"
              @click="searchQuery = ''; startDate = ''; endDate = ''; applyFilter(false)"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </section>

    <div
      v-if="savedFeedback"
      class="ios-section ios-group-padded"
      style="color: var(--ios-green); border-color: var(--ios-green);"
      role="status"
    >
      <span class="ios-subhead fw-semibold" style="color: inherit;">
        <i class="bi bi-check-circle-fill me-1" aria-hidden="true" />
        {{ savedFeedback }}
      </span>
    </div>

    <UiErrorState
      v-if="errorMessage"
      :message="errorMessage"
      retry-label="Coba Lagi"
      @retry="applyFilter(true)"
    />

    <UiLoadingSkeleton
      v-if="loading"
      variant="list"
      :count="4"
      label="Memuat daftar laporan Gunung Merapi..."
    />

    <UiEmptyState
      v-else-if="reportList.length === 0"
      icon="bi-search"
      title="Tidak Ada Laporan yang Cocok"
      description="Ubah kata kunci pencarian atau rentang tanggal laporan."
      action-label="Reset Filter"
      @action="searchQuery = ''; startDate = ''; endDate = ''; applyFilter(false)"
    />

    <template v-else>
      <div class="bento-grid ios-section">
        <!-- Featured Primary Report Card -->
        <section v-if="featuredReport" class="bento-span-12" aria-label="Laporan terbaru utama">
          <article class="ios-group" :aria-labelledby="`rep-${featuredReport.id}`">
            <div class="ios-card-head">
              <div>
                <span class="ios-caption fw-semibold d-block">Laporan Terbaru</span>
                <h2 :id="`rep-${featuredReport.id}`" class="ios-title-2 mb-0">
                  {{ featuredReport.reportDate }} · {{ featuredReport.periodLabel }}
                </h2>
              </div>
              <StatusBadge :level="featuredReport.activityLevel" :status-label="featuredReport.activityStatus" />
            </div>

            <div class="ios-card-body">
              <p class="ios-caption mb-2">{{ featuredReport.publishedAtWib }}</p>
              <p class="ios-body mb-0">
                {{ featuredReport.visualOther || featuredReport.visualSummary }}
              </p>
            </div>

            <div class="ios-card-foot d-flex align-items-center justify-content-between gap-2">
              <button
                type="button"
                class="ios-btn-plain"
                style="padding-left: 0;"
                :aria-label="`Simpan laporan ${featuredReport.reportDate} untuk akses offline`"
                @click="handleSave(featuredReport)"
              >
                <i class="bi bi-bookmark-plus" aria-hidden="true" />
                <span>Simpan Offline</span>
              </button>

              <NuxtLink
                :to="`/laporan/${featuredReport.id}`"
                class="ios-arrow-circle"
                :aria-label="`Buka detail laporan ${featuredReport.reportDate}`"
              >
                <i class="bi bi-arrow-right fs-5" aria-hidden="true" />
              </NuxtLink>
            </div>
          </article>
        </section>

        <!-- Uniform 2-Column Report Cards -->
        <article
          v-for="item in remainingReports"
          :key="item.id"
          class="bento-span-6 ios-group h-100"
          :aria-labelledby="`rep-${item.id}`"
        >
          <div class="ios-card-head">
            <div>
              <h2 :id="`rep-${item.id}`" class="ios-headline mb-0">
                {{ item.reportDate }} · {{ item.periodLabel }}
              </h2>
              <span class="ios-caption">{{ item.publishedAtWib }}</span>
            </div>
            <StatusBadge :level="item.activityLevel" :status-label="item.activityStatus" />
          </div>

          <div class="ios-card-body">
            <p class="ios-subhead mb-0" style="color: var(--ios-label);">
              {{ item.visualOther || item.visualSummary }}
            </p>
          </div>

          <div class="ios-card-foot d-flex align-items-center justify-content-between gap-2">
            <button
              type="button"
              class="ios-btn-plain"
              style="padding-left: 0;"
              :aria-label="`Simpan laporan ${item.reportDate} untuk akses offline`"
              @click="handleSave(item)"
            >
              <i class="bi bi-bookmark-plus" aria-hidden="true" />
              <span>Simpan</span>
            </button>

            <NuxtLink
              :to="`/laporan/${item.id}`"
              class="ios-arrow-circle"
              :aria-label="`Buka detail laporan ${item.reportDate}`"
            >
              <i class="bi bi-arrow-right fs-5" aria-hidden="true" />
            </NuxtLink>
          </div>
        </article>
      </div>

      <!-- Unified Bottom Guidance Banner -->
      <section class="ios-section" aria-label="Bantuan istilah dan status">
        <NuxtLink
          to="/bantuan"
          class="ios-group-padded d-flex align-items-center justify-content-between gap-3 text-decoration-none"
          style="background: var(--ios-ice); border-color: rgba(15, 41, 66, 0.14);"
        >
          <div>
            <span class="ios-headline d-block mb-1" style="color: var(--ios-navy);">
              Pahami Istilah &amp; Status Merapi
            </span>
            <span class="ios-subhead" style="color: var(--ios-label);">
              Tanyakan langsung arti status atau rekomendasi resmi PVMBG.
            </span>
          </div>
          <span class="ios-arrow-circle flex-shrink-0" style="background: var(--ios-surface);" aria-hidden="true">
            <i class="bi bi-arrow-right fs-5" />
          </span>
        </NuxtLink>
      </section>
    </template>

    <SourceAttribution
      :fetched-at="listFetchedAt"
      :data-mode="listDataMode"
    />
  </AppShell>
</template>
