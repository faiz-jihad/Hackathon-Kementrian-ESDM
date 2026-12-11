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

const { announce } = useAccessibility()
const {
  isSupported,
  hasIndonesianVoice,
  isSpeaking,
  isPaused,
  statusText,
  ttsRate,
  elapsedSeconds,
  estimatedDurationSeconds,
  progressPercent,
  setPreviewScript,
  speak,
  togglePause,
  replay,
} = useTts()

const showTextAlternative = ref(false)
const hasFocusedHeroOnce = ref(false)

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

const shortPlainSummary = computed(() => {
  if (props.explanation?.apaYangTerjadi && props.explanation?.apaArtinya) {
    return `${props.explanation.apaYangTerjadi} ${props.explanation.apaArtinya}`
  }
  return `Gunung Merapi berstatus resmi ${props.report.activityStatus}. Ikuti rekomendasi resmi dari ${props.report.sourceAttribution}.`
})

const audioLines = computed(() => {
  const r = props.report
  const modeNote =
    props.dataMode === 'simulation'
      ? 'Sebagai catatan, perangkat Anda belum terhubung atau belum memiliki simpanan lokal, jadi suara ini memutar contoh data simulasi.'
      : props.dataMode === 'cache'
        ? 'Sebagai catatan, perangkat Anda sedang offline. Anda sedang mendengarkan informasi tersimpan terakhir, bukan pembaruan langsung.'
        : ''

  return [
    'Halo, saya siap membantu memahami informasi Merapi dari sumber resmi MAGMA Indonesia, PVMBG.',
    modeNote,
    `Informasi resmi: saat ini status ${r.volcanoName} berada pada ${r.activityStatus}, laporan terbit pada ${r.publishedAtWib}, dengan sinkronisasi terakhir pada ${formattedSyncTime.value}.`,
    `Berikut penjelasan sederhana: ${shortPlainSummary.value}`,
    `Terkait potensi bahaya resmi: ${r.hazardPotential}`,
    `Untuk keselamatan bersama, rekomendasi resmi dari PVMBG adalah: ${r.officialRecommendations.join(' ')}`,
    'Sebagai pengingat, penjelasan sederhana membantu memahami laporan dan bukan kanal peringatan resmi PVMBG.',
  ].filter(Boolean)
})

const audioScript = computed(() => audioLines.value.join(' '))

watch(
  [audioScript, ttsRate],
  ([nextScript]) => {
    setPreviewScript(nextScript)
  },
  { immediate: true }
)

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00'
  const total = Math.floor(sec)
  const m = String(Math.floor(total / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${m}:${s}`
}

function onPrimaryFocus() {
  if (hasFocusedHeroOnce.value) return
  hasFocusedHeroOnce.value = true
  announce(
    `Fokus pada tombol Dengarkan laporan Merapi terbaru. Status resmi ${props.report.activityStatus}.`
  )
}

function handleAudioReportAction() {
  if (!isSpeaking.value) {
    announce('Memulai pemutaran audio laporan Merapi terbaru.')
    speak(audioScript.value)
    return
  }
  togglePause()
  announce(isPaused.value ? 'Melanjutkan laporan audio Merapi.' : 'Laporan audio Merapi dijeda.')
}

function handlePlayPauseControl() {
  if (!isSpeaking.value) {
    announce('Memulai pemutaran audio laporan Merapi.')
    speak(audioScript.value)
    return
  }
  togglePause()
  announce(isPaused.value ? 'Audio dilanjutkan.' : 'Audio dijeda.')
}

function handleReplayControl() {
  announce('Mengulang pemutaran audio informasi Merapi dari awal.')
  if (isSpeaking.value) {
    replay()
  } else {
    speak(audioScript.value)
  }
}

const audioReportSubtext = computed(() => {
  if (props.dataMode === 'cache') {
    return isSpeaking.value && !isPaused.value
      ? 'Sedang memutar data tersimpan offline — ketuk untuk jeda'
      : 'Putar laporan tersimpan offline (tanpa internet)'
  }
  if (props.dataMode === 'simulation') {
    return isSpeaking.value && !isPaused.value
      ? 'Sedang memutar contoh simulasi — ketuk untuk jeda'
      : 'Putar contoh simulasi laporan Gunung Merapi'
  }
  if (isSpeaking.value && !isPaused.value) {
    return 'Sedang memutar — ketuk untuk jeda'
  }
  if (isSpeaking.value && isPaused.value) {
    return 'Dijeda — ketuk untuk melanjutkan audio'
  }
  return 'Laporan resmi terbaru & penjelasan sederhana'
})
</script>

<template>
  <div class="ma-netra-stream">
    <!-- A. Warm Greeting + Compact Official Status Context -->
    <section class="ma-section ma-card" aria-labelledby="netra-greeting-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
        <h1 id="netra-greeting-heading" class="ma-h2 mb-0">
          Halo, saya siap membantu memahami informasi Merapi.
        </h1>
        <span
          v-if="dataMode !== 'live'"
          class="ma-badge ma-badge-gold"
          role="status"
        >
          <i class="bi bi-wifi-off" aria-hidden="true" />
          <span>{{ dataMode === 'cache' ? 'Data Tersimpan (Offline)' : 'Data Simulasi' }}</span>
        </span>
      </div>

      <div class="d-flex flex-wrap align-items-center gap-2 my-2">
        <span class="fw-bold">{{ report.volcanoName }}:</span>
        <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
      </div>

      <dl class="mb-0 small ma-muted d-grid gap-1">
        <div>
          <dt class="d-inline fw-bold">Sumber Resmi:</dt>
          <dd class="d-inline ms-1 mb-0">{{ report.sourceAttribution }}</dd>
        </div>
        <div>
          <dt class="d-inline fw-bold">Terbit Laporan:</dt>
          <dd class="d-inline ms-1 mb-0">{{ report.publishedAtWib }}</dd>
        </div>
        <div>
          <dt class="d-inline fw-bold">Sinkronisasi Terakhir:</dt>
          <dd class="d-inline ms-1 mb-0">{{ formattedSyncTime }}</dd>
        </div>
      </dl>
    </section>

    <!-- 1. Prominent Voice Assistant Action FIRST -->
    <NetraVoiceAssistant
      :report="report"
      :explanation="explanation"
      :data-mode="dataMode"
      :fetched-at="fetchedAt"
    />

    <!-- 2. Secondary Action: Listen to Latest Official Report + Simple Audio Player -->
    <section class="ma-section ma-audio-surface" aria-labelledby="netra-audio-report-heading">
      <button
        type="button"
        class="ma-audio-hero mb-3"
        :data-netra-audio="isSpeaking ? 'pause' : 'self'"
        :aria-pressed="isSpeaking && !isPaused"
        :aria-label="`Dengarkan laporan Merapi terbaru. Status resmi ${report.activityStatus}. ${audioReportSubtext}`"
        @focus="onPrimaryFocus"
        @click="handleAudioReportAction"
      >
        <span class="d-flex align-items-center gap-3">
          <i
            class="bi fs-1"
            :class="isSpeaking && !isPaused ? 'bi-soundwave' : 'bi-volume-up-fill'"
            aria-hidden="true"
          />
          <span>
            <span id="netra-audio-report-heading" class="d-block">
              Dengarkan laporan Merapi terbaru
            </span>
            <span class="d-block small fw-normal mt-1" style="opacity: 0.94;">
              {{ audioReportSubtext }}
            </span>
          </span>
        </span>
      </button>

      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <span class="small fw-bold">Pemutar Audio Laporan</span>
        <span
          class="ma-bisindo-duration-pill"
          :aria-label="`Durasi audio ${formatDuration(elapsedSeconds)} dari ${formatDuration(estimatedDurationSeconds)}`"
        >
          <i class="bi bi-clock" aria-hidden="true" />
          <span>{{ formatDuration(elapsedSeconds) }} / {{ formatDuration(estimatedDurationSeconds) }}</span>
        </span>
      </div>

      <div
        class="ma-audio-progress-track mb-3"
        role="progressbar"
        aria-label="Kemajuan pemutaran audio laporan Merapi"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progressPercent"
      >
        <div
          class="ma-audio-progress-fill"
          :style="{ width: `${progressPercent}%` }"
        />
      </div>

      <div v-if="isSupported" class="d-grid gap-2" style="grid-template-columns: repeat(2, minmax(0, 1fr));">
        <button
          type="button"
          class="ma-btn ma-btn-primary"
          :data-netra-audio="isSpeaking ? 'pause' : 'self'"
          :aria-pressed="isSpeaking && !isPaused"
          :aria-label="!isSpeaking ? 'Putar laporan audio Merapi' : isPaused ? 'Lanjutkan pemutaran audio' : 'Jeda pemutaran audio'"
          @click="handlePlayPauseControl"
        >
          <i
            class="bi fs-5"
            :class="isSpeaking && !isPaused ? 'bi-pause-fill' : 'bi-play-fill'"
            aria-hidden="true"
          />
          <span>{{ !isSpeaking ? 'Putar' : isPaused ? 'Lanjutkan' : 'Jeda' }}</span>
        </button>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          data-netra-audio="self"
          aria-label="Ulangi pemutaran audio laporan Merapi dari awal"
          @click="handleReplayControl"
        >
          <i class="bi bi-arrow-counterclockwise fs-5" aria-hidden="true" />
          <span>Ulangi</span>
        </button>
      </div>

      <div
        v-else
        class="ma-banner mb-2"
        style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
        role="status"
      >
        Suara browser tidak tersedia pada perangkat ini. Gunakan TalkBack atau VoiceOver untuk membaca bagian Informasi dalam Teks di bawah.
      </div>

      <p
        v-if="isSupported && !hasIndonesianVoice"
        class="small ma-muted mt-2 mb-0"
      >
        Suara bahasa Indonesia tidak terdeteksi; menggunakan suara bawaan perangkat.
      </p>

      <p aria-live="polite" class="small fw-semibold ma-muted mt-3 mb-0">
        {{ statusText || 'Siap diputar. Audio tidak berjalan otomatis saat halaman dibuka.' }}
      </p>
    </section>

    <!-- 3. Short Text Alternative (Collapsed by Default) -->
    <section class="ma-section ma-card-cream" aria-labelledby="netra-text-alt-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <h2 id="netra-text-alt-heading" class="ma-h3 mb-0">
          Informasi dalam Teks
        </h2>
        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-expanded="showTextAlternative"
          aria-controls="netra-text-alternative-panel"
          :data-netra-cue="showTextAlternative ? 'Menutup informasi dalam teks' : 'Membuka informasi dalam teks'"
          :aria-label="showTextAlternative ? 'Tutup Informasi dalam Teks' : 'Buka Informasi dalam Teks'"
          @click="showTextAlternative = !showTextAlternative"
        >
          <i
            class="bi"
            :class="showTextAlternative ? 'bi-chevron-up' : 'bi-chevron-down'"
            aria-hidden="true"
          />
          <span>{{ showTextAlternative ? 'Tutup Teks' : 'Baca Teks' }}</span>
        </button>
      </div>

      <div v-if="showTextAlternative" id="netra-text-alternative-panel" class="mt-3">
        <h3 class="ma-h3">Penjelasan Sederhana (Non-Resmi)</h3>
        <p class="ma-measure mb-3">
          {{ shortPlainSummary }}
        </p>

        <h3 class="ma-h3">Rekomendasi Resmi PVMBG</h3>
        <p class="ma-measure fw-semibold mb-2">
          {{ report.officialRecommendations.join(' ') }}
        </p>

        <p class="small ma-muted mb-0">
          Sumber: {{ report.sourceAttribution }}. {{ report.disclaimer }}
        </p>
      </div>
    </section>
  </div>
</template>
