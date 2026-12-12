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
}>()

defineEmits<{
  (e: 'refresh'): void
}>()

const LAST_STATUS_KEY = 'merapi_tuli_last_status_v1'
const previousStatus = ref<string | null>(null)
const statusChangedAlert = ref(false)

onMounted(() => {
  if (!import.meta.client) return
  try {
    const stored = window.localStorage.getItem(LAST_STATUS_KEY)
    if (stored && stored !== props.report.activityStatus) {
      previousStatus.value = stored
      statusChangedAlert.value = true
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate([180, 90, 180])
      }
    }
    window.localStorage.setItem(LAST_STATUS_KEY, props.report.activityStatus)
  } catch {
    // Ignore restricted private storage
  }
})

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

const plainMeaning = computed(() => {
  if (props.explanation?.apaArtinya && props.explanation?.apaYangTerjadi) {
    return `${props.explanation.apaArtinya} ${props.explanation.apaYangTerjadi}`
  }
  return 'Aktivitas Merapi dipantau aktif. Ikuti informasi resmi dan rekomendasi keselamatan dari PVMBG.'
})

const KEYWORD_PATTERN =
  /(\b\d+(?:[.,]\d+)?\s?(?:km|meter|m)\b|\b(?:Sungai|Kali)\s+[A-Z][a-zA-Z/]+\b|\bDILARANG\b|\b(?:SIAGA|AWAS|WASPADA|NORMAL)\b)/g

const keywordChunks = computed(() => {
  return plainMeaning.value
    .split(KEYWORD_PATTERN)
    .filter((p) => p.length > 0)
    .map((part) => {
      KEYWORD_PATTERN.lastIndex = 0
      return { text: part, isKeyword: KEYWORD_PATTERN.test(part) }
    })
})
</script>

<template>
  <div>
    <!-- Status-Change Alert Banner -->
    <section
      v-if="statusChangedAlert && previousStatus"
      class="ios-section ios-banner-alert"
      role="alert"
      aria-labelledby="tuli-status-alert-heading"
    >
      <i class="bi bi-bell-fill fs-5 mt-1 flex-shrink-0" aria-hidden="true" />
      <div>
        <h2 id="tuli-status-alert-heading" class="ios-headline mb-1" style="color: inherit;">
          Perubahan Status: {{ previousStatus }} → {{ report.activityStatus }}
        </h2>
        <p class="ios-subhead mb-0" style="color: inherit; opacity: 0.92;">
          Terbit {{ report.publishedAtWib }} · {{ report.sourceAttribution }}
        </p>
      </div>
    </section>

    <!-- Page Title -->
    <div class="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-4">
      <div>
        <span class="ios-caption d-block">Mode Tuli · Visual-First</span>
        <h1 id="tuli-hero-title" class="ios-large-title">{{ report.volcanoName }}</h1>
      </div>
      <button
        type="button"
        class="ios-btn-plain"
        :disabled="loading"
        aria-label="Segarkan laporan terbaru Gunung Merapi"
        @click="$emit('refresh')"
      >
        <i class="bi bi-arrow-clockwise" aria-hidden="true" />
        <span>{{ loading ? 'Menyegarkan...' : 'Perbarui' }}</span>
      </button>
    </div>

    <!-- Clean Row-Aligned Bento Grid -->
    <div class="bento-grid">
      <!-- BENTO ROW 1: Midnight Navy Hero (7 cols) + Parameter Overview Card (5 cols) -->
      <section class="bento-span-7" aria-labelledby="tuli-hero-title">
        <div class="ios-hero-navy h-100">
          <div class="d-flex justify-content-between align-items-start gap-3">
            <div>
              <span class="ios-hero-muted d-block mb-1">Status Resmi PVMBG</span>
              <div class="d-flex flex-wrap align-items-baseline gap-2 mb-2">
                <span class="ios-hero-display">0{{ report.activityLevel }}</span>
                <span class="fs-4 fw-bold">{{ report.activityStatus }}</span>
              </div>
              <p class="ios-hero-muted mb-0">
                Terbit {{ report.publishedAtWib }}
                <template v-if="dataMode !== 'live'">
                  · {{ dataMode === 'cache' ? 'Cache Offline' : 'Data Simulasi' }}
                </template>
              </p>
            </div>

            <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
          </div>
        </div>
      </section>

      <section class="bento-span-5" aria-label="Parameter aktivitas Merapi">
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 class="ios-headline mb-0">Ringkasan Angka</h2>
            <span class="ios-caption">{{ report.reportDate }}</span>
          </div>
          <div class="ios-card-body d-flex align-items-center h-100">
            <div class="ios-metric-well w-100">
              <div class="ios-metric-item">
                <span class="ios-caption">Level</span>
                <span class="ios-metric-val">Lv. {{ report.activityLevel }}</span>
              </div>
              <div class="ios-metric-item">
                <span class="ios-caption">Bahaya Maks.</span>
                <span class="ios-metric-val">{{ maxHazardDistance }}</span>
              </div>
              <div class="ios-metric-item">
                <span class="ios-caption">Gempa</span>
                <span class="ios-metric-val">{{ report.seismicSummary.length }} jenis</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- BENTO ROW 2: 16:9 BISINDO Player (7 cols) + Inti Informasi (5 cols) -->
      <div class="bento-span-7">
        <TuliBisindoVideo
          class="h-100"
          :report="report"
          :explanation="explanation"
          :show-summary-card="false"
        />
      </div>

      <section class="bento-span-5" aria-labelledby="tuli-inti-heading">
        <div class="ios-group h-100">
          <div class="ios-card-head">
            <h2 id="tuli-inti-heading" class="ios-headline mb-0">Inti Informasi</h2>
            <span class="ios-tag-ai">
              {{ explanation?.mode === 'ai' ? 'AI · Bukan Resmi' : 'Bahasa Sederhana' }}
            </span>
          </div>

          <div class="ios-row" style="padding-top: 18px; padding-bottom: 18px;">
            <p class="ios-body mb-0">
              <template v-for="(chunk, idx) in keywordChunks" :key="idx">
                <mark v-if="chunk.isKeyword" class="ios-keyword-mark">{{ chunk.text }}</mark>
                <span v-else>{{ chunk.text }}</span>
              </template>
            </p>
          </div>

          <div class="mt-auto">
            <NuxtLink :to="`/laporan/${report.id}`" class="ios-row">
              <span class="ios-headline" style="color: var(--ios-navy);">
                Detail Lengkap &amp; Simpan
              </span>
              <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
            </NuxtLink>

            <NuxtLink to="/tersimpan" class="ios-row">
              <span class="ios-subhead" style="color: var(--ios-label);">
                Laporan Tersimpan
              </span>
              <span class="d-inline-flex align-items-center gap-2 ios-subhead">
                <span>{{ savedReports.length }}</span>
                <i class="bi bi-chevron-right" aria-hidden="true" />
              </span>
            </NuxtLink>
          </div>
        </div>
      </section>

      <!-- BENTO ROW 3: Volcanic Sectors (6 cols) + Visual Alert & Quick Q&A (6 cols) -->
      <div class="bento-span-6">
        <MerapiSectorMap :report="report" mode="tuli" />
      </div>

      <div class="bento-span-6 d-flex flex-column gap-4">
        <TuliNotifications
          :report="report"
          :data-mode="dataMode"
          :fetched-at="fetchedAt"
        />

        <TuliVoiceAssistant
          class="flex-grow-1"
          :report="report"
          :explanation="explanation"
          :data-mode="dataMode"
          :fetched-at="fetchedAt"
        />
      </div>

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
