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

const shortStatusTitle = computed(() => {
  const s = props.report.activityStatus
  if (/siaga/i.test(s)) return 'STATUS MERAPI: SIAGA'
  if (/awas/i.test(s)) return 'STATUS MERAPI: AWAS'
  if (/waspada/i.test(s)) return 'STATUS MERAPI: WASPADA'
  if (/normal/i.test(s)) return 'STATUS MERAPI: NORMAL'
  return `STATUS MERAPI: ${s.toUpperCase()}`
})

const plainMeaning = computed(() => {
  if (props.explanation?.apaArtinya && props.explanation?.apaYangTerjadi) {
    return `${props.explanation.apaArtinya} ${props.explanation.apaYangTerjadi}`
  }
  return 'Aktivitas Merapi dipantau aktif. Ikuti informasi resmi dan rekomendasi keselamatan dari PVMBG.'
})

const highlightedSafetyPoint = computed(() => {
  return (
    props.report.officialRecommendations[0] ||
    props.explanation?.rekomendasiResmi ||
    'Jangan beraktivitas di daerah potensi bahaya sesuai arahan PVMBG.'
  )
})

const formattedSyncTime = computed(() => {
  if (!props.fetchedAt) {
    return props.dataMode === 'simulation'
      ? 'Data simulasi lokal (belum sinkron daring)'
      : 'Belum disinkronkan'
  }
  const date = new Date(props.fetchedAt)
  if (Number.isNaN(date.getTime())) {
    return props.fetchedAt
  }
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date) + ' WIB'
  )
})
</script>

<template>
  <div class="ma-tuli-stream">
    <!-- LINGKAR Visual Alert (Only Shown When Official Status Actually Changed) -->
    <section
      v-if="statusChangedAlert && previousStatus"
      class="ma-section ma-card-danger"
      role="alert"
      aria-labelledby="tuli-status-alert-heading"
    >
      <div class="d-flex align-items-start gap-3">
        <i
          class="bi bi-bell-fill fs-3"
          style="color: var(--ma-danger); flex-shrink: 0;"
          aria-hidden="true"
        />
        <div>
          <span class="ma-badge ma-badge-gold mb-1">Peringatan Perubahan Status</span>
          <h2 id="tuli-status-alert-heading" class="ma-h3 mb-1">
            {{ previousStatus }} → {{ report.activityStatus }}
          </h2>
          <p class="small mb-1">
            <strong>Waktu Terbit:</strong> {{ report.publishedAtWib }} ·
            <strong>Sumber:</strong> {{ report.sourceAttribution }}
          </p>
          <p class="mb-0 ma-measure">
            Status resmi Gunung Merapi mengalami pembaruan. Perhatikan rekomendasi resmi PVMBG di bawah.
          </p>
        </div>
      </div>
    </section>

    <!-- 1. Large Official Merapi Status Card -->
    <section
      class="ma-section ma-card"
      :class="{ 'ma-card-danger': report.activityLevel >= 3 }"
      aria-labelledby="tuli-status-heading"
    >
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
        <p id="tuli-status-heading" class="small fw-bold ma-muted mb-0" style="letter-spacing: 0.04em;">
          {{ shortStatusTitle }}
        </p>

        <span
          v-if="dataMode !== 'live'"
          class="ma-badge ma-badge-gold"
        >
          <i class="bi bi-database" aria-hidden="true" />
          <span>{{ dataMode === 'cache' ? 'Cache Offline' : 'Data Simulasi' }}</span>
        </span>
      </div>

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 my-2">
        <h1 class="ma-h1 mb-0">{{ report.volcanoName }}</h1>
        <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
      </div>

      <p class="ma-measure fw-semibold mb-2">
        Artinya: {{ plainMeaning }}
      </p>

      <div
        class="p-3 rounded-3 mb-2"
        style="background: var(--ma-bg-secondary); border: 1.5px solid var(--ma-border);"
      >
        <p class="small fw-bold mb-1" style="color: var(--ma-green-deep);">
          <i class="bi bi-shield-check me-1" aria-hidden="true" />
          <span>Rekomendasi Resmi PVMBG</span>
        </p>
        <p class="mb-0 fw-semibold ma-measure">
          {{ highlightedSafetyPoint }}
        </p>
      </div>

      <p class="small ma-muted mb-0">
        <i class="bi bi-calendar3 me-1" aria-hidden="true" />
        <strong>Terakhir diperbarui:</strong> {{ report.publishedAtWib }}
      </p>
    </section>

    <!-- 2. BISINDO Video Interpreter Card -->
    <TuliBisindoVideo
      :report="report"
      :explanation="explanation"
      :show-summary-card="false"
    />

    <!-- 3. Inti Informasi (Short Plain-Language Card Below Video) -->
    <section class="ma-section ma-card-mint" aria-labelledby="tuli-inti-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h2 id="tuli-inti-heading" class="ma-h2 mb-0">Inti Informasi</h2>
        <span class="ma-badge">
          {{ explanation?.mode === 'ai' ? 'Penjelasan AI (Non-Resmi)' : 'Bahasa Sederhana' }}
        </span>
      </div>

      <p class="ma-measure mb-0" style="font-size: 1.0625rem;">
        {{ plainMeaning }}
      </p>
    </section>

    <!-- 4. Optional Voice-to-Text Question Input (Never Required) -->
    <TuliVoiceAssistant
      :report="report"
      :explanation="explanation"
      :data-mode="dataMode"
      :fetched-at="fetchedAt"
    />

    <!-- 5. Compact Official Source Information -->
    <section class="ma-section ma-card-cream" aria-labelledby="tuli-source-heading">
      <div class="d-flex align-items-start gap-2">
        <i
          class="bi bi-patch-check-fill fs-5 mt-1"
          style="color: var(--ma-green-deep); flex-shrink: 0;"
          aria-hidden="true"
        />
        <div class="small">
          <h2 id="tuli-source-heading" class="fw-bold mb-1" style="font-size: 0.95rem;">
            Sumber: {{ report.sourceAttribution }}
          </h2>
          <p class="ma-muted mb-1">
            <strong>Waktu Terbit Laporan:</strong> {{ report.publishedAtWib }}
          </p>
          <p class="ma-muted mb-1">
            <strong>Sinkronisasi Terakhir:</strong> {{ formattedSyncTime }}
          </p>
          <p class="ma-muted mb-0">
            Aplikasi ini bukan kanal peringatan resmi PVMBG.
          </p>
        </div>
      </div>
    </section>
  </div>
</template>
