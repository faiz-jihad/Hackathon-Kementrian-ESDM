<script setup lang="ts">
import type { AiExplanationPayload, OfficialMerapiReport } from '../../../shared/types/merapi'

const props = withDefaults(
  defineProps<{
    report: OfficialMerapiReport
    explanation: AiExplanationPayload | null
    headingId?: string
    showSummaryCard?: boolean
  }>(),
  {
    headingId: 'tuli-bisindo-heading',
    showSummaryCard: true,
  }
)

const { settings, announce } = useAccessibility()

const playerContainerRef = ref<HTMLElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)

const isPlaying = ref(false)
const isFullscreen = ref(false)
const currentSeconds = ref(0)
const durationSeconds = ref(0)
const videoLoadFailed = ref(false)
const playerMessage = ref('')

const bisindo = computed(() => props.report.bisindoVideo ?? null)

const hasVerifiedVideo = computed(() => {
  return Boolean(
    bisindo.value &&
      bisindo.value.verifiedHumanInterpreter === true &&
      typeof bisindo.value.videoUrl === 'string' &&
      bisindo.value.videoUrl.trim().length > 0 &&
      !videoLoadFailed.value
  )
})

const summaryHeadline = computed(() => {
  return (
    props.explanation?.apaYangTerjadi ||
    props.report.visualOther ||
    props.report.visualSummary
  )
})

const summaryPoints = computed(() => {
  if (props.explanation?.points?.length) {
    return props.explanation.points.slice(0, 3)
  }
  return [
    `Status resmi: ${props.report.activityStatus}.`,
    props.report.officialRecommendations[0] || props.report.hazardPotential,
  ]
})

const activeSubtitleText = computed(() => {
  if (!hasVerifiedVideo.value) {
    return summaryHeadline.value
  }

  const cues = bisindo.value?.subtitles ?? []
  const t = currentSeconds.value
  const matched = cues.find((c) => t >= c.startSeconds && t <= c.endSeconds)
  if (matched) return matched.text
  if (cues.length > 0 && t === 0) return cues[0]?.text || summaryHeadline.value
  return summaryHeadline.value
})

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00'
  const total = Math.floor(sec)
  const m = String(Math.floor(total / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${m}:${s}`
}

async function handleTogglePlayPause() {
  if (!hasVerifiedVideo.value || !videoRef.value) return
  playerMessage.value = ''

  if (isPlaying.value) {
    videoRef.value.pause()
    return
  }

  try {
    if (
      durationSeconds.value > 0 &&
      videoRef.value.currentTime >= durationSeconds.value - 0.1
    ) {
      videoRef.value.currentTime = 0
    }
    await videoRef.value.play()
  } catch {
    playerMessage.value = 'Pemutaran video tidak dapat dimulai oleh peramban.'
  }
}

async function handleFullscreen() {
  if (!import.meta.client || !playerContainerRef.value) return
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    if (typeof playerContainerRef.value.requestFullscreen === 'function') {
      await playerContainerRef.value.requestFullscreen()
    } else {
      playerMessage.value = 'Mode layar penuh tidak didukung pada peramban ini.'
    }
  } catch {
    playerMessage.value = 'Tidak dapat membuka mode layar penuh saat ini.'
  }
}

function syncFullscreenState() {
  if (!import.meta.client) return
  isFullscreen.value = Boolean(document.fullscreenElement)
}

function onVideoLoadedMetadata() {
  if (!videoRef.value) return
  durationSeconds.value = Number.isFinite(videoRef.value.duration)
    ? videoRef.value.duration
    : 0
}

function onVideoTimeUpdate() {
  if (!videoRef.value) return
  currentSeconds.value = videoRef.value.currentTime || 0
}

function onVideoError() {
  videoLoadFailed.value = true
  isPlaying.value = false
  playerMessage.value = 'Berkas video BISINDO gagal dimuat. Menampilkan ringkasan teks sederhana.'
  announce(playerMessage.value)
}

watch(
  () => props.report.id,
  () => {
    videoLoadFailed.value = false
    isPlaying.value = false
    currentSeconds.value = 0
    durationSeconds.value = 0
    playerMessage.value = ''
  }
)

onMounted(() => {
  if (import.meta.client) {
    document.addEventListener('fullscreenchange', syncFullscreenState)
  }
})

onBeforeUnmount(() => {
  if (import.meta.client) {
    document.removeEventListener('fullscreenchange', syncFullscreenState)
  }
})
</script>

<template>
  <!-- Priority 1: Verified Human Interpreter Video When Available -->
  <section
    v-if="hasVerifiedVideo && bisindo"
    class="ma-section ma-card"
    :aria-labelledby="headingId"
  >
    <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div>
        <h2 :id="headingId" class="ma-h2 mb-1">
          Penjelasan Aktivitas Merapi
        </h2>
        <p class="small ma-muted mb-0">
          Penjelasan dalam Bahasa Isyarat Indonesia
        </p>
      </div>

      <span class="ma-badge ma-badge-gold">
        <i class="bi bi-person-check-fill" aria-hidden="true" />
        <span>BISINDO Terverifikasi</span>
      </span>
    </div>

    <div ref="playerContainerRef" class="ma-bisindo-player-shell">
      <div
        class="ma-bisindo-stage"
        aria-label="Pemutar video juru bahasa BISINDO 16 banding 9"
      >
        <video
          ref="videoRef"
          class="ma-bisindo-video"
          :src="bisindo.videoUrl"
          :poster="bisindo.posterUrl || undefined"
          playsinline
          preload="metadata"
          aria-label="Video juru bahasa BISINDO manusia dari pinggang ke atas"
          @loadedmetadata="onVideoLoadedMetadata"
          @timeupdate="onVideoTimeUpdate"
          @play="isPlaying = true"
          @pause="isPlaying = false"
          @ended="isPlaying = false"
          @error="onVideoError"
        >
          <track
            v-if="bisindo.captionsVttUrl"
            kind="captions"
            srclang="id"
            label="Bahasa Indonesia"
            :src="bisindo.captionsVttUrl"
          />
        </video>
      </div>

      <p class="small ma-muted mb-0">
        <i class="bi bi-person-bounding-box me-1" aria-hidden="true" />
        Juru Bahasa: <strong>{{ bisindo.interpreterName }}</strong>
        ({{ bisindo.framingNote || 'Pinggang ke atas · tangan & ekspresi jelas' }})
      </p>

      <div class="ma-bisindo-controls" role="group" aria-label="Kontrol pemutar video BISINDO">
        <button
          type="button"
          class="ma-btn ma-btn-primary ma-bisindo-play-btn"
          :aria-label="isPlaying ? 'Jeda video BISINDO' : 'Putar video BISINDO'"
          @click="handleTogglePlayPause"
        >
          <i
            class="bi fs-5"
            :class="isPlaying ? 'bi-pause-fill' : 'bi-play-fill'"
            aria-hidden="true"
          />
          <span>{{ isPlaying ? 'Jeda Video' : 'Putar Video BISINDO' }}</span>
        </button>

        <span
          class="ma-bisindo-duration-pill"
          aria-label="Durasi pemutaran video"
        >
          <i class="bi bi-clock" aria-hidden="true" />
          <span>
            {{
              durationSeconds > 0
                ? `${formatTime(currentSeconds)} / ${formatTime(durationSeconds)}`
                : '00:00'
            }}
          </span>
        </span>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-pressed="isFullscreen"
          :aria-label="isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'"
          @click="handleFullscreen"
        >
          <i
            class="bi fs-5"
            :class="isFullscreen ? 'bi-fullscreen-exit' : 'bi-fullscreen'"
            aria-hidden="true"
          />
          <span>{{ isFullscreen ? 'Keluar' : 'Layar Penuh' }}</span>
        </button>
      </div>

      <div v-if="playerMessage" class="ma-banner small fw-semibold" role="status">
        {{ playerMessage }}
      </div>

      <div
        v-if="settings.captionsEnabled"
        class="ma-bisindo-subtitle-box"
        role="region"
        aria-label="Takarir Bahasa Indonesia"
        aria-live="polite"
      >
        <p class="small fw-bold mb-1" style="color: #FDE68A;">
          Takarir Bahasa Indonesia
        </p>
        <p class="mb-0 ma-measure" style="font-size: 1.05rem; line-height: 1.55;">
          {{ activeSubtitleText }}
        </p>
      </div>
    </div>

    <template v-if="showSummaryCard">
      <div class="ma-card-mint mt-3">
        <h3 class="ma-h3 mb-2">Inti Informasi</h3>
        <ul class="mb-0 ps-3 ma-measure">
          <li v-for="(pt, idx) in summaryPoints" :key="idx" class="mb-1 fw-semibold">
            {{ pt }}
          </li>
        </ul>
      </div>

      <div class="mt-3 pt-2 border-top d-flex flex-wrap justify-content-between align-items-center gap-2 small ma-muted">
        <span><strong>Terbit:</strong> {{ report.publishedAtWib }}</span>
        <span><strong>Sumber:</strong> {{ report.sourceAttribution }}</span>
      </div>
    </template>
  </section>

  <!-- Priority 2: Open-Source 3D BISINDO Avatar Module (Strict Honest Validation State) -->
  <TuliBisindoAvatar3D
    v-else
    :report="report"
    :explanation="explanation"
    :heading-id="headingId"
    :show-summary-card="showSummaryCard"
  />
</template>
