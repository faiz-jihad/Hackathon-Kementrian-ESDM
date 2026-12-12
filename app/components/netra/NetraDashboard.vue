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
  setSpeed,
} = useTts()

const showTextAlternative = ref(false)
const hasFocusedHeroOnce = ref(false)
const mobilePanel = ref<'home' | 'audio' | 'voice' | 'stats'>('home')

function openMobilePanel(panel: 'home' | 'audio' | 'voice' | 'stats', speechCue?: string) {
  mobilePanel.value = panel
  if (speechCue) announce(speechCue)
}

const formattedSyncTime = computed(() => {
  if (!props.fetchedAt) {
    return props.dataMode === 'simulation' ? 'Data simulasi lokal' : 'Belum disinkronkan'
  }
  const date = new Date(props.fetchedAt)
  if (Number.isNaN(date.getTime())) return props.fetchedAt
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

const featuredTerm = computed(() => {
  const first = props.explanation?.glossary?.[0]
  if (first) return first
  return {
    term: props.report.activityStatus,
    meaning: props.report.officialRecommendations[0] || props.report.hazardPotential,
  }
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

function handleReplayControl() {
  announce('Mengulang pemutaran audio informasi Merapi dari awal.')
  if (isSpeaking.value) {
    replay()
  } else {
    speak(audioScript.value)
  }
}

function togglePlaybackSpeed() {
  const next = ttsRate.value === 'normal' ? 'slow' : 'normal'
  setSpeed(next)
  announce(`Kecepatan suara diubah menjadi ${next === 'slow' ? 'Pelan 0.8 kali' : 'Normal 1 kali'}.`)
}

function speakFeaturedTerm() {
  announce(`Membacakan arti istilah ${featuredTerm.value.term}.`)
  speak(`${featuredTerm.value.term}: ${featuredTerm.value.meaning}`)
}

function speakSectorSummary() {
  announce('Membacakan sektor potensi bahaya resmi Gunung Merapi.')
  speak(`Potensi bahaya resmi Gunung Merapi dari PVMBG: ${props.report.hazardPotential}`)
}

const audioReportSubtext = computed(() => {
  if (props.dataMode === 'cache') {
    return isSpeaking.value && !isPaused.value
      ? 'Memutar data offline — ketuk untuk jeda'
      : 'Putar Laporan Offline'
  }
  if (props.dataMode === 'simulation') {
    return isSpeaking.value && !isPaused.value
      ? 'Memutar simulasi — ketuk untuk jeda'
      : 'Putar Simulasi Merapi'
  }
  if (isSpeaking.value && !isPaused.value) {
    return 'Jeda Pembacaan Audio'
  }
  if (isSpeaking.value && isPaused.value) {
    return 'Lanjutkan Pembacaan Audio'
  }
  return 'Dengarkan Laporan Terbaru'
})
</script>

<template>
  <div class="netra-shell-wide">
    <!-- Mobile Sub-View Back Header (< 992px Zero-Scroll) -->
    <div
      v-if="mobilePanel !== 'home'"
      class="netra-mobile-only d-flex align-items-center justify-content-between mb-3"
    >
      <button
        type="button"
        class="ios-nav-back"
        data-netra-cue="Kembali ke menu utama Mode Netra"
        @click="openMobilePanel('home', 'Kembali ke beranda Mode Netra.')"
      >
        <i class="bi bi-chevron-left" aria-hidden="true" />
        <span>Menu Netra</span>
      </button>

      <span class="ios-caption fw-semibold">
        {{
          mobilePanel === 'audio'
            ? 'Pemutar Audio'
            : mobilePanel === 'voice'
              ? 'Asisten Suara'
              : 'Sektor & Parameter'
        }}
      </span>
    </div>

    <!-- Desktop: Unified 12-Col Bento | Mobile: Zero-Scroll Viewport Views -->
    <div class="bento-grid">
      <!-- BENTO 1 (Col 1-7, Row 1): Midnight Navy Hero Banner -->
      <section
        class="netra-bento-hero"
        :class="{ 'netra-mobile-hidden': mobilePanel !== 'home' }"
        aria-labelledby="netra-greeting-heading"
      >
        <div class="ios-hero-navy h-100">
          <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
            <div>
              <span class="ios-hero-muted d-block mb-1">
                Mode Netra · {{ report.sourceAttribution }}
              </span>
              <h1 id="netra-greeting-heading" class="ios-title-2 mb-2" style="color: #FFFFFF; font-size: 1.45rem;">
                Halo, Siap Membantu Merapi!
              </h1>
              <div class="d-flex flex-wrap align-items-center gap-2">
                <span
                  class="ios-status-pill"
                  style="background: rgba(255, 255, 255, 0.18); color: #FFFFFF;"
                >
                  <i class="bi bi-diamond-fill" style="font-size: 0.7em;" aria-hidden="true" />
                  <span>{{ report.activityStatus }}</span>
                </span>
                <span v-if="dataMode !== 'live'" class="ios-hero-muted fw-semibold">
                  · {{ dataMode === 'cache' ? 'Cache' : 'Simulasi' }}
                </span>
              </div>
            </div>

            <button
              type="button"
              class="ios-circle-icon-btn flex-shrink-0"
              style="background: rgba(255, 255, 255, 0.16); border-color: rgba(255, 255, 255, 0.25); color: #FFFFFF;"
              :disabled="loading"
              aria-label="Segarkan data laporan terbaru Gunung Merapi"
              @click="$emit('refresh')"
            >
              <i class="bi bi-arrow-clockwise" aria-hidden="true" />
            </button>
          </div>

          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <p class="ios-hero-muted mb-0" style="font-size: 0.82rem;">
              Terbit {{ report.publishedAtWib }} · Sinkron {{ formattedSyncTime }}
            </p>

            <button
              type="button"
              class="ios-btn"
              style="min-height: 40px; padding: 6px 14px; font-size: 0.85rem; background: #FFFFFF; color: #0F2942;"
              data-netra-audio="self"
              @click="handleAudioReportAction"
            >
              <i
                class="bi"
                :class="isSpeaking && !isPaused ? 'bi-pause-fill' : 'bi-volume-up-fill'"
                aria-hidden="true"
              />
              <span>{{ isSpeaking && !isPaused ? 'Jeda' : 'Putar Cepat' }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- BENTO 2 (Col 1-7, Row 2): 2x2 Zero-Scroll Rings (Mobile) / 4-Across (Desktop) -->
      <section
        class="netra-bento-rings d-flex flex-column"
        :class="{ 'netra-mobile-hidden': mobilePanel !== 'home' }"
        aria-labelledby="netra-quick-links-heading"
      >
        <h2 id="netra-quick-links-heading" class="visually-hidden">
          Pilih Fitur Suara dan Data Mode Netra
        </h2>

        <div class="netra-ring-grid">
          <button
            type="button"
            class="netra-ring-card"
            data-netra-audio="self"
            aria-label="Buka pemutar audio laporan Gunung Merapi"
            @click="openMobilePanel('audio', 'Membuka pemutar audio laporan Merapi.'); handleAudioReportAction()"
          >
            <span class="netra-ring-icon" aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 56 56" style="position: absolute; inset: 0;">
                <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="4" />
                <circle cx="28" cy="28" r="24" fill="none" stroke="#0F2942" stroke-width="4" stroke-dasharray="110 151" stroke-linecap="round" transform="rotate(-90 28 28)" />
              </svg>
              <i class="bi bi-headphones fs-5" style="color: var(--ios-navy);" />
            </span>
            <span class="ios-headline" style="font-size: 0.975rem;">Dengar Laporan</span>
            <span class="ios-caption">{{ formatDuration(estimatedDurationSeconds) }}</span>
          </button>

          <button
            type="button"
            class="netra-ring-card"
            data-netra-cue="Membuka asisten tanya suara"
            aria-label="Buka asisten tanya jawab suara"
            @click="openMobilePanel('voice', 'Membuka asisten suara. Ketuk mikrofon untuk bertanya.')"
          >
            <span class="netra-ring-icon" aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 56 56" style="position: absolute; inset: 0;">
                <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="4" />
                <circle cx="28" cy="28" r="24" fill="none" stroke="#1E5B3A" stroke-width="4" stroke-dasharray="120 151" stroke-linecap="round" transform="rotate(-90 28 28)" />
              </svg>
              <i class="bi bi-mic-fill fs-5" style="color: var(--ios-green);" />
            </span>
            <span class="ios-headline" style="font-size: 0.975rem;">Tanya Suara</span>
            <span class="ios-caption">Asisten interaktif</span>
          </button>

          <button
            type="button"
            class="netra-ring-card"
            data-netra-audio="self"
            aria-label="Buka dan bacakan statistik sektor potensi bahaya Gunung Merapi"
            @click="openMobilePanel('stats'); speakSectorSummary()"
          >
            <span class="netra-ring-icon" aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 56 56" style="position: absolute; inset: 0;">
                <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="4" />
                <circle cx="28" cy="28" r="24" fill="none" stroke="#0F2942" stroke-width="4" stroke-dasharray="95 151" stroke-linecap="round" transform="rotate(-90 28 28)" />
              </svg>
              <i class="bi bi-bar-chart-fill fs-5" style="color: var(--ios-navy);" />
            </span>
            <span class="ios-headline" style="font-size: 0.975rem;">Sektor Bahaya</span>
            <span class="ios-caption">Zona &amp; gempa</span>
          </button>

          <NuxtLink
            to="/tersimpan"
            class="netra-ring-card"
            data-netra-cue="Membuka laporan yang sudah disimpan untuk dibaca offline"
          >
            <span class="netra-ring-icon" aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 56 56" style="position: absolute; inset: 0;">
                <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="4" />
                <circle cx="28" cy="28" r="24" fill="none" stroke="#1E5B3A" stroke-width="4" stroke-dasharray="100 151" stroke-linecap="round" transform="rotate(-90 28 28)" />
              </svg>
              <i class="bi bi-bookmark-fill fs-5" style="color: var(--ios-green);" />
            </span>
            <span class="ios-headline" style="font-size: 0.975rem;">Tersimpan</span>
            <span class="ios-caption">{{ savedReports.length }} offline</span>
          </NuxtLink>
        </div>
      </section>

      <!-- BENTO 3 (Col 8-12, Row 1-2): Voice Assistant Card -->
      <div
        class="netra-bento-voice"
        :class="{ 'netra-mobile-hidden': mobilePanel !== 'voice' }"
      >
        <NetraVoiceAssistant
          class="h-100"
          :report="report"
          :explanation="explanation"
          :data-mode="dataMode"
          :fetched-at="fetchedAt"
        />
      </div>

      <!-- BENTO 4 (Col 1-6, Row 3): Speaker Halo Orb Player Card -->
      <section
        class="netra-bento-orb ios-group-padded d-flex flex-column justify-content-between text-center h-100"
        :class="{ 'netra-mobile-hidden': mobilePanel !== 'audio' }"
        aria-labelledby="netra-audio-report-heading"
      >
        <div>
          <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
            <span id="netra-audio-report-heading" class="ios-caption fw-semibold">
              Pemutar Laporan Audio
            </span>
            <span
              class="ios-caption ios-tabular fw-semibold"
              :aria-label="`Durasi audio ${formatDuration(elapsedSeconds)} dari ${formatDuration(estimatedDurationSeconds)}`"
            >
              {{ formatDuration(elapsedSeconds) }} / {{ formatDuration(estimatedDurationSeconds) }}
            </span>
          </div>

          <div
            class="ios-progress-track mb-3"
            role="progressbar"
            aria-label="Kemajuan pemutaran audio laporan Merapi"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="progressPercent"
          >
            <div class="ios-progress-fill" :style="{ width: `${progressPercent}%` }" />
          </div>

          <div class="netra-speaker-orb-wrap">
            <button
              type="button"
              class="netra-speaker-orb"
              :class="{ 'is-active': isSpeaking && !isPaused }"
              :data-netra-audio="isSpeaking ? 'pause' : 'self'"
              :aria-pressed="isSpeaking && !isPaused"
              :aria-label="`Dengarkan laporan Merapi terbaru. Status resmi ${report.activityStatus}. ${audioReportSubtext}`"
              @focus="onPrimaryFocus"
              @click="handleAudioReportAction"
            >
              <i
                class="bi"
                style="font-size: 2.2rem;"
                :class="isSpeaking && !isPaused ? 'bi-pause-fill' : 'bi-volume-up-fill'"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              class="netra-orb-speed-badge"
              data-netra-audio="self"
              :aria-label="`Ubah kecepatan suara, saat ini ${ttsRate === 'slow' ? 'Pelan 0.8 kali' : 'Normal 1.0 kali'}`"
              @click="togglePlaybackSpeed"
            >
              {{ ttsRate === 'slow' ? '0.8x' : '1.0x' }}
            </button>
          </div>

          <p class="ios-body mx-auto mb-3 text-center">
            <span class="netra-spoken-highlight">{{ report.activityStatus }}</span>
            <span class="ms-1">{{ shortPlainSummary }}</span>
          </p>

          <div class="netra-glossary-card mb-3">
            <div>
              <span class="ios-caption fw-bold d-block" style="color: var(--ios-navy);">
                {{ featuredTerm.term }}
              </span>
              <span class="ios-caption d-block" style="color: var(--ios-label);">
                {{ featuredTerm.meaning }}
              </span>
            </div>
            <button
              type="button"
              class="ios-circle-icon-btn flex-shrink-0"
              data-netra-audio="self"
              :aria-label="`Bacakan arti istilah ${featuredTerm.term}`"
              @click="speakFeaturedTerm"
            >
              <i class="bi bi-volume-up" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div>
          <div v-if="isSupported" class="d-grid gap-2" style="grid-template-columns: 1fr auto;">
            <button
              type="button"
              class="ios-btn ios-btn-primary"
              :data-netra-audio="isSpeaking ? 'pause' : 'self'"
              :aria-pressed="isSpeaking && !isPaused"
              @click="handleAudioReportAction"
            >
              <i
                class="bi fs-5"
                :class="isSpeaking && !isPaused ? 'bi-pause-fill' : 'bi-play-fill'"
                aria-hidden="true"
              />
              <span>{{ audioReportSubtext }}</span>
            </button>

            <button
              type="button"
              class="ios-btn ios-btn-secondary"
              data-netra-audio="self"
              aria-label="Ulangi pemutaran audio laporan Merapi dari awal"
              @click="handleReplayControl"
            >
              <i class="bi bi-arrow-counterclockwise fs-5" aria-hidden="true" />
            </button>
          </div>

          <div v-else class="ios-banner-warn text-start mb-2" role="status">
            Suara browser tidak tersedia. Gunakan TalkBack atau VoiceOver untuk membaca Informasi dalam Teks.
          </div>

          <p v-if="isSupported && !hasIndonesianVoice" class="ios-caption mt-2 mb-0">
            Suara bahasa Indonesia tidak terdeteksi; menggunakan suara bawaan perangkat.
          </p>

          <p aria-live="polite" class="ios-caption mt-2 mb-0">
            {{ statusText || 'Siap diputar. Audio tidak berjalan otomatis saat halaman dibuka.' }}
          </p>

          <div class="mt-3 pt-2 text-start" style="border-top: 1px solid var(--ios-separator);">
            <button
              type="button"
              class="ios-btn-plain w-100 justify-content-between"
              style="min-height: 40px;"
              :aria-expanded="showTextAlternative"
              aria-controls="netra-text-alternative-panel"
              :data-netra-cue="showTextAlternative ? 'Menutup informasi dalam teks' : 'Membuka informasi dalam teks'"
              @click="showTextAlternative = !showTextAlternative"
            >
              <span>Informasi dalam Teks</span>
              <i class="bi" :class="showTextAlternative ? 'bi-chevron-up' : 'bi-chevron-down'" aria-hidden="true" />
            </button>

            <div v-if="showTextAlternative" id="netra-text-alternative-panel" class="pt-2 px-1">
              <span class="ios-tag-ai d-block mb-1">Penjelasan Sederhana (Non-Resmi)</span>
              <p class="ios-subhead mb-2" style="color: var(--ios-label);">{{ shortPlainSummary }}</p>
              <span class="ios-tag-official d-block mb-1">Rekomendasi Resmi PVMBG</span>
              <p class="ios-subhead fw-medium mb-1" style="color: var(--ios-label);">{{ report.officialRecommendations.join(' ') }}</p>
              <p class="ios-caption mb-0">{{ report.sourceAttribution }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- BENTO 5 (Col 7-12, Row 3): Statistics & Sectors Card -->
      <div
        class="netra-bento-stats"
        :class="{ 'netra-mobile-hidden': mobilePanel !== 'stats' }"
      >
        <MerapiSectorMap class="h-100" :report="report" mode="netra" />
      </div>
    </div>
  </div>
</template>
