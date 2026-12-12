<script setup lang="ts">
import type {
  AiExplanationPayload,
  DataSourceMode,
  OfficialMerapiReport,
  SavedReportRecord,
} from '../../../shared/types/merapi'

const props = defineProps<{
  report: OfficialMerapiReport
  explanation: AiExplanationPayload | null
  dataMode: DataSourceMode
  fetchedAt?: string
  loading: boolean
  savedReports: SavedReportRecord[]
  recentReports: OfficialMerapiReport[]
}>()

defineEmits<{
  (e: 'refresh'): void
}>()

const maxHazardDistance = computed(() => {
  const matches = `${props.report.hazardPotential} ${props.report.officialRecommendations.join(' ')}`.match(
    /\b\d+(?:[.,]\d+)?\s*km\b/gi
  )
  if (!matches || matches.length === 0) return '3 km'
  let maxVal = 0
  for (const m of matches) {
    const n = Number.parseFloat(m.replace(',', '.'))
    if (Number.isFinite(n) && n > maxVal) maxVal = n
  }
  return maxVal > 0 ? `${maxVal} km` : '3 km'
})

const topRecommendations = computed(() => props.report.officialRecommendations.slice(0, 2))
const topSeismicItems = computed(() => props.report.seismicSummary.slice(0, 3))
</script>

<template>
  <div>
    <!-- Page Header -->
    <div class="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-4">
      <div>
        <p class="ios-subhead mb-1">Informasi Vulkanik Resmi</p>
        <h1 id="std-hero-title" class="ios-large-title">
          {{ report.volcanoName }}
        </h1>
      </div>

      <button
        type="button"
        class="ios-btn-plain"
        :disabled="loading"
        aria-label="Muat ulang laporan terbaru dari MAGMA Indonesia"
        @click="$emit('refresh')"
      >
        <i class="bi bi-arrow-clockwise" aria-hidden="true" />
        <span>{{ loading ? 'Menyegarkan...' : 'Perbarui' }}</span>
      </button>
    </div>

    <!-- Clean 12-Col Bento Grid -->
    <div class="bento-grid">
      <!-- BENTO ROW 1: Midnight Navy Hero (7 cols) + Parameter & Quick Actions Card (5 cols) -->
      <section class="bento-span-7" aria-label="Status resmi terkini">
        <div class="ios-hero-navy h-100">
          <div class="d-flex justify-content-between align-items-start gap-3">
            <div>
              <span class="ios-hero-muted d-block mb-1">Status Resmi PVMBG</span>
              <div class="d-flex flex-wrap align-items-baseline gap-2 mb-2">
                <span class="ios-hero-display">0{{ report.activityLevel }}</span>
                <span class="fs-4 fw-bold">{{ report.activityStatus }}</span>
              </div>
              <p class="ios-hero-muted mb-0">
                {{ report.publishedAtWib }} · {{ report.periodLabel }}
              </p>
            </div>

            <NuxtLink
              :to="`/laporan/${report.id}`"
              class="ios-arrow-circle"
              aria-label="Buka detail laporan terbaru Gunung Merapi"
            >
              <i class="bi bi-arrow-right fs-5" aria-hidden="true" />
            </NuxtLink>
          </div>
        </div>
      </section>

      <section class="bento-span-5" aria-labelledby="quick-access-heading">
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 id="quick-access-heading" class="ios-headline mb-0">Parameter &amp; Akses Cepat</h2>
            <span class="ios-caption">{{ report.reportDate }}</span>
          </div>

          <div class="ios-card-body d-flex flex-column justify-content-between gap-3 h-100">
            <div class="ios-metric-well">
              <div class="ios-metric-item">
                <span class="ios-caption">Level</span>
                <span class="ios-metric-val">Lv. {{ report.activityLevel }}</span>
              </div>
              <div class="ios-metric-item">
                <span class="ios-caption">Bahaya Maks.</span>
                <span class="ios-metric-val">{{ maxHazardDistance }}</span>
              </div>
              <div class="ios-metric-item">
                <span class="ios-caption">Kegempaan</span>
                <span class="ios-metric-val">{{ report.seismicSummary.length }} jenis</span>
              </div>
            </div>

            <div class="ios-quick-strip">
              <NuxtLink to="/laporan" class="ios-quick-btn">
                <span class="ios-quick-circle" aria-hidden="true">
                  <i class="bi bi-journal-text" />
                </span>
                <span class="ios-caption fw-semibold">Laporan</span>
              </NuxtLink>

              <NuxtLink to="/tersimpan" class="ios-quick-btn">
                <span class="ios-quick-circle" aria-hidden="true">
                  <i class="bi bi-bookmark" />
                </span>
                <span class="ios-caption fw-semibold">Tersimpan</span>
              </NuxtLink>

              <NuxtLink to="/mode" class="ios-quick-btn">
                <span class="ios-quick-circle" aria-hidden="true">
                  <i class="bi bi-universal-access" />
                </span>
                <span class="ios-caption fw-semibold">Mode</span>
              </NuxtLink>

              <NuxtLink to="/tentang" class="ios-quick-btn">
                <span class="ios-quick-circle" aria-hidden="true">
                  <i class="bi bi-info-circle" />
                </span>
                <span class="ios-caption fw-semibold">Tentang</span>
              </NuxtLink>
            </div>
          </div>
        </div>
      </section>

      <!-- BENTO ROW 2: Official Data (6 cols) + AI Explanation (6 cols) -->
      <section class="bento-span-6" aria-label="Data resmi terkunci">
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 class="ios-headline mb-0">Data Resmi Terkunci</h2>
            <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
          </div>

          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
            <span class="ios-caption fw-semibold">Pengamatan Visual</span>
            <p class="ios-body mb-0">{{ report.visualOther || report.visualSummary }}</p>
          </div>

          <div
            v-if="topSeismicItems.length > 0"
            class="ios-row"
            style="flex-direction: column; align-items: flex-start; gap: 6px;"
          >
            <span class="ios-caption fw-semibold">Ringkasan Kegempaan</span>
            <ul class="mb-0 ps-3 ios-subhead" style="color: var(--ios-label);">
              <li v-for="(s, idx) in topSeismicItems" :key="idx">{{ s }}</li>
            </ul>
          </div>

          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <span class="ios-caption fw-semibold" style="color: var(--ios-green);">
              Rekomendasi Resmi PVMBG (Verbatim)
            </span>
            <ul class="mb-0 ps-3 ios-subhead fw-medium" style="color: var(--ios-label);">
              <li v-for="(rec, idx) in topRecommendations" :key="idx" class="mb-1">{{ rec }}</li>
            </ul>
          </div>

          <NuxtLink :to="`/laporan/${report.id}`" class="ios-row mt-auto">
            <span class="ios-headline" style="color: var(--ios-navy);">
              Lihat Detail Laporan Resmi
            </span>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>

      <section class="bento-span-6" aria-label="Penjelasan AI">
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 class="ios-headline mb-0">Penjelasan Sederhana</h2>
            <span class="ios-tag-ai">AI · Bukan Resmi</span>
          </div>

          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 8px;">
            <p class="ios-body mb-0">
              {{
                explanation?.apaYangTerjadi ||
                'Penjelasan bahasa sederhana membantu memahami istilah teknis vulkanologi tanpa mengubah status resmi.'
              }}
            </p>
            <p v-if="explanation?.apaArtinya" class="ios-subhead mb-0" style="color: var(--ios-label);">
              <strong>Artinya:</strong> {{ explanation.apaArtinya }}
            </p>
          </div>

          <div
            v-if="explanation?.glossary?.length"
            class="ios-row"
            style="flex-direction: column; align-items: flex-start; gap: 6px;"
          >
            <span class="ios-caption fw-semibold">Glosarium Singkat</span>
            <ul class="mb-0 ps-3 ios-subhead" style="color: var(--ios-label);">
              <li v-for="(g, idx) in explanation.glossary.slice(0, 2)" :key="idx">
                <strong>{{ g.term }}:</strong> {{ g.meaning }}
              </li>
            </ul>
          </div>

          <NuxtLink :to="`/laporan/${report.id}#penjelasan`" class="ios-row mt-auto">
            <span class="ios-headline" style="color: var(--ios-navy);">
              Buka Penjelasan &amp; Glosarium
            </span>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>

      <!-- BENTO ROW 3: Sector Map (6 cols) + Recent Activity History (6 cols) -->
      <div class="bento-span-6">
        <MerapiSectorMap :report="report" mode="standard" />
      </div>

      <section
        v-if="recentReports.length > 0"
        class="bento-span-6"
        aria-labelledby="std-history-heading"
      >
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 id="std-history-heading" class="ios-headline mb-0">Riwayat Laporan Terkini</h2>
            <NuxtLink to="/laporan" class="ios-btn-plain" style="min-height: 36px; padding: 2px 8px; font-size: 0.85rem;">
              Semua <i class="bi bi-chevron-right" aria-hidden="true" />
            </NuxtLink>
          </div>

          <NuxtLink
            v-for="item in recentReports.slice(0, 4)"
            :key="item.id"
            :to="`/laporan/${item.id}`"
            class="ios-row"
          >
            <div>
              <span class="ios-headline d-block">{{ item.reportDate }} · {{ item.periodLabel }}</span>
              <span class="ios-caption">{{ item.publishedAtWib }}</span>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
              <StatusBadge :level="item.activityLevel" :status-label="item.activityStatus" />
              <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
            </div>
          </NuxtLink>
        </div>
      </section>

      <div class="bento-span-12">
        <SourceAttribution
          :source-attribution="report.sourceAttribution"
          :published-at-wib="report.publishedAtWib"
          :fetched-at="fetchedAt"
          :data-mode="dataMode"
          :disclaimer="report.disclaimer"
        />
      </div>
    </div>
  </div>
</template>
