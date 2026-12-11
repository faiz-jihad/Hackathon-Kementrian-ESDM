<script setup lang="ts">
import type {
  ComposedBisindoSequence,
  InterpretReportResponse,
  SemanticInterpretationPayload,
} from '../../../shared/types/interpreter'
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

const { settings } = useAccessibility()
const {
  status,
  errorText,
  playbackSpeed,
  elapsedSeconds,
  totalDurationSeconds,
  progressPercent,
  activePhrase,
  activeSubtitle,
  activeExpressionLabel,
  initStage,
  updateBackgroundContrast,
  togglePlayPause,
  replay,
  resetPose,
  setSpeed,
} = useBisindoAvatar()

const playerShellRef = ref<HTMLElement | null>(null)
const stageContainerRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)

const isFullscreen = ref(false)
const showSequenceList = ref(false)
const interpretation = ref<SemanticInterpretationPayload | null>(null)
const composedSequence = ref<ComposedBisindoSequence | null>(null)

const fallbackSummaryText = computed(() => {
  return (
    interpretation.value?.summary_id ||
    props.explanation?.apaYangTerjadi ||
    props.report.visualOther ||
    props.report.visualSummary
  )
})

const displaySubtitle = computed(() => {
  if (activeSubtitle.value) return activeSubtitle.value
  return fallbackSummaryText.value
})

const hasApprovedPlayback = computed(() =>
  Boolean(composedSequence.value?.has_approved_playback && composedSequence.value.playback_queue.length > 0)
)
const hasPlayableSegments = computed(() =>
  Boolean(
    (composedSequence.value?.playback_queue?.length || 0) > 0 ||
      (composedSequence.value?.fallback_concepts?.length || 0) > 0
  )
)

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00'
  const total = Math.floor(sec)
  const m = String(Math.floor(total / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${m}:${s}`
}

async function loadInterpreterAndInitAvatar() {
  if (!import.meta.client || !canvasRef.value || !stageContainerRef.value) return

  try {
    const res = await $fetch<InterpretReportResponse>('/api/interpreter/interpret', {
      method: 'POST',
      body: {
        report_id: props.report.id,
      },
    })
    interpretation.value = res.interpretation
    composedSequence.value = res.sequence
  } catch {
    interpretation.value = null
    composedSequence.value = {
      sequence_id: `seq_${props.report.id}`,
      report_id: props.report.id,
      source_report_id: props.report.id,
      avatar_model_url: '/models/humanforge/body.glb',
      regional_variant: 'Yogyakarta / Jawa Tengah',
      total_duration_seconds: 0,
      has_approved_playback: false,
      is_fully_covered: false,
      status_summary:
        'Mode offline: tidak ada klip GLB BISINDO tervalidasi yang tersedia. Menampilkan ringkasan teks sederhana dari laporan tersimpan.',
      playback_queue: [],
      fallback_concepts: [
        {
          order: 1,
          concept_id: 'VOLCANO_STATUS',
          meaning: `Status resmi Gunung Merapi: ${props.report.activityStatus}`,
          priority: 'critical',
          validation_status: 'draft',
          regional_variant: 'pending_validation',
          reference_video: props.report.bisindoVideo?.videoUrl || null,
          reason: 'Klip animasi 3D BISINDO berstatus approved belum tersedia.',
        },
        {
          order: 2,
          concept_id: 'OFFICIAL_RECOMMENDATION',
          meaning:
            props.report.officialRecommendations[0] ||
            'Ikuti rekomendasi resmi keselamatan PVMBG.',
          priority: 'critical',
          validation_status: 'draft',
          regional_variant: 'pending_validation',
          reference_video: null,
          reason: 'Menampilkan fallback teks resmi untuk menjaga akurasi informasi.',
        },
      ],
      conflict_warnings: [],
      composed_at: new Date().toISOString(),
    }
  }

  await initStage(canvasRef.value, stageContainerRef.value, {
    avatarModelUrl: composedSequence.value?.avatar_model_url || '/models/humanforge/body.glb',
    playbackQueue: composedSequence.value?.playback_queue || [],
    fallbackConcepts: composedSequence.value?.fallback_concepts || [],
    highContrast: settings.value.highContrast,
  })
}

async function handleFullscreen() {
  if (!import.meta.client || !playerShellRef.value) return
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    if (typeof playerShellRef.value.requestFullscreen === 'function') {
      await playerShellRef.value.requestFullscreen()
    }
  } catch {
    // Ignore unsupported fullscreen API cleanly
  }
}

function syncFullscreen() {
  if (!import.meta.client) return
  isFullscreen.value = Boolean(document.fullscreenElement)
}

watch(
  () => settings.value.highContrast,
  (hc) => {
    updateBackgroundContrast(hc)
  }
)

const reportFingerprint = computed(() =>
  [
    props.report.id,
    props.report.publishedAtWib,
    props.report.activityLevel,
    props.report.activityStatus,
    props.report.visualOther,
    props.report.hazardPotential,
    props.report.officialRecommendations.join('|'),
  ].join('::')
)

watch(reportFingerprint, () => {
  void loadInterpreterAndInitAvatar()
})

onMounted(() => {
  if (import.meta.client) {
    document.addEventListener('fullscreenchange', syncFullscreen)
    void loadInterpreterAndInitAvatar()
  }
})

onBeforeUnmount(() => {
  if (import.meta.client) {
    document.removeEventListener('fullscreenchange', syncFullscreen)
  }
})
</script>

<template>
  <section class="ma-section ma-card" :aria-labelledby="headingId">
    <!-- Header -->
    <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div>
        <h2 :id="headingId" class="ma-h2 mb-1">
          Penjelasan Aktivitas Merapi (Avatar 3D BISINDO)
        </h2>
        <p class="small ma-muted mb-0">
          Laporan Aktif: <strong>{{ report.publishedAtWib }}</strong> ({{ report.id }}) · Model 3D: HumanForge (CC0)
        </p>
      </div>

      <span class="ma-badge" :class="hasApprovedPlayback ? 'ma-badge-gold' : ''">
        <i
          class="bi"
          :class="hasApprovedPlayback ? 'bi-patch-check-fill' : 'bi-shield-exclamation'"
          aria-hidden="true"
        />
        <span>
          {{
            hasApprovedPlayback
              ? 'BISINDO Tervalidasi Komunitas Tuli'
              : 'Pratinjau Prototipe (Belum Validasi BISINDO)'
          }}
        </span>
      </span>
    </div>

    <!-- 3D Avatar Player Container -->
    <div ref="playerShellRef" class="ma-bisindo-player-shell">
      <div
        ref="stageContainerRef"
        class="ma-bisindo-stage"
        style="background: #EFE7D3;"
        role="region"
        aria-label="Panggung avatar 3D BISINDO 16 banding 9 tampak pinggang ke atas"
      >
        <div
          v-if="status === 'error'"
          class="ma-bisindo-stage-fallback w-100 h-100 d-flex align-items-center justify-content-center"
        >
          <p class="fw-bold mb-0 ma-measure">{{ errorText }}</p>
        </div>

        <canvas
          v-show="status !== 'error'"
          ref="canvasRef"
          class="w-100 h-100 d-block"
          aria-label="Avatar 3D penutur BISINDO tampak pinggang ke atas"
        />
      </div>

      <!-- Honest Status Banner (Never Fabricate Unapproved BISINDO Signing) -->
      <div
        v-if="!hasApprovedPlayback"
        class="ma-banner small"
        style="background: #FFF8E9; color: #5C3D00; border-color: #F2B84B;"
        role="status"
      >
        <strong>Pratinjau Prototipe &amp; Fallback Teks (Belum Tervalidasi Komunitas Tuli):</strong>
        Menjalankan simulasi pose tangan anatomis berurutan dari {{ composedSequence?.fallback_concepts?.length || 0 }} konsep laporan aktif ({{ report.activityStatus }}). Gerakan ini merupakan simulasi rig prototipe—bukan terjemahan BISINDO tervalidasi—hingga berkas .glb disetujui penutur BISINDO di /admin.
      </div>

      <!-- Optional Human Reference Video Fallback when available -->
      <div
        v-if="!hasApprovedPlayback && report.bisindoVideo?.verifiedHumanInterpreter && report.bisindoVideo.videoUrl"
        class="ma-card-cream"
      >
        <p class="small fw-bold mb-2">
          <i class="bi bi-camera-video-fill me-1" aria-hidden="true" />
          Video Referensi Penutur Manusia Tersedia ({{ report.bisindoVideo.interpreterName }}):
        </p>
        <video
          :src="report.bisindoVideo.videoUrl"
          controls
          playsinline
          preload="metadata"
          class="w-100 rounded-3"
          aria-label="Video referensi penutur manusia BISINDO"
        />
      </div>

      <!-- Progress Bar & Duration -->
      <div v-if="hasPlayableSegments" class="d-flex align-items-center gap-2">
        <div
          class="ma-audio-progress-track flex-grow-1"
          role="progressbar"
          aria-label="Kemajuan pemutaran animasi avatar"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="progressPercent"
        >
          <div class="ma-audio-progress-fill" :style="{ width: `${progressPercent}%` }" />
        </div>
        <span class="ma-bisindo-duration-pill">
          <i class="bi bi-clock" aria-hidden="true" />
          <span>
            {{ formatTime(elapsedSeconds) }} / {{ formatTime(totalDurationSeconds) }}
          </span>
        </span>
      </div>

      <!-- Playback Controls -->
      <div
        class="d-flex flex-wrap align-items-center gap-2"
        role="group"
        aria-label="Kontrol pemutar avatar 3D BISINDO"
      >
        <button
          type="button"
          class="ma-btn ma-btn-primary"
          :disabled="!hasPlayableSegments || status === 'loading' || status === 'error'"
          @click="togglePlayPause"
        >
          <i
            class="bi fs-5"
            :class="status === 'playing' ? 'bi-pause-fill' : 'bi-play-fill'"
            aria-hidden="true"
          />
          <span>
            {{
              status === 'playing'
                ? 'Jeda'
                : status === 'paused'
                  ? 'Lanjutkan'
                  : hasApprovedPlayback
                    ? 'Putar BISINDO'
                    : 'Putar Pratinjau Avatar'
            }}
          </span>
        </button>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :disabled="!hasPlayableSegments || status === 'loading' || status === 'error'"
          @click="replay"
        >
          <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
          <span>Ulangi</span>
        </button>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          @click="resetPose"
        >
          <i class="bi bi-person-standing" aria-hidden="true" />
          <span>Reset Pose</span>
        </button>

        <div
          v-if="hasPlayableSegments"
          class="d-inline-flex gap-1"
          role="group"
          aria-label="Kecepatan animasi"
        >
          <button
            v-for="spd in ([0.75, 1, 1.25] as const)"
            :key="spd"
            type="button"
            class="ma-btn"
            :class="playbackSpeed === spd ? 'ma-btn-gold' : 'ma-btn-outline'"
            :aria-pressed="playbackSpeed === spd"
            @click="setSpeed(spd)"
          >
            {{ spd }}x
          </button>
        </div>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-pressed="isFullscreen"
          @click="handleFullscreen"
        >
          <i
            class="bi"
            :class="isFullscreen ? 'bi-fullscreen-exit' : 'bi-fullscreen'"
            aria-hidden="true"
          />
          <span>{{ isFullscreen ? 'Keluar' : 'Layar Penuh' }}</span>
        </button>
      </div>

      <!-- Synchronized Indonesian Subtitles -->
      <div
        v-if="settings.captionsEnabled"
        class="ma-bisindo-subtitle-box"
        role="region"
        aria-label="Takarir Bahasa Indonesia Avatar 3D"
        aria-live="polite"
      >
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
          <span class="small fw-bold" style="color: #FDE68A;">
            Takarir Bahasa Indonesia
          </span>
          <span v-if="activePhrase" class="small fw-bold" style="color: #A7F3D0;">
            Segmen: {{ activePhrase }}
            <template v-if="activeExpressionLabel">
              · Ekspresi: {{ activeExpressionLabel }}
            </template>
          </span>
        </div>
        <p class="mb-0 ma-measure" style="font-size: 1.05rem; line-height: 1.55;">
          {{ displaySubtitle }}
        </p>
      </div>
    </div>

    <!-- Fallback & Semantic Message Breakdown -->
    <div v-if="composedSequence" class="mt-3">
      <button
        type="button"
        class="ma-btn ma-btn-outline"
        :aria-expanded="showSequenceList"
        @click="showSequenceList = !showSequenceList"
      >
        <i class="bi bi-list-check" aria-hidden="true" />
        <span>
          {{
            showSequenceList
              ? 'Tutup Rincian Konsep & Fallback'
              : `Rincian Konsep BISINDO (${composedSequence.playback_queue.length} approved, ${composedSequence.fallback_concepts.length} fallback)`
          }}
        </span>
      </button>

      <div v-if="showSequenceList" class="mt-2 d-grid gap-2 small">
        <div
          v-for="clip in composedSequence.playback_queue"
          :key="`clip-${clip.concept_id}`"
          class="ma-card-mint"
        >
          <strong>[APPROVED · {{ clip.regional_variant }}] {{ clip.phrase }}</strong>
          <div>{{ clip.subtitle }}</div>
        </div>

        <div
          v-for="fb in composedSequence.fallback_concepts"
          :key="`fb-${fb.concept_id}`"
          class="ma-card-cream"
        >
          <strong>[FALLBACK TEKS · {{ fb.validation_status }}] {{ fb.concept_id }}</strong>
          <div>{{ fb.meaning }}</div>
          <div class="ma-muted">{{ fb.reason }}</div>
        </div>
      </div>
    </div>

    <!-- Official vs AI Separation Card -->
    <div v-if="showSummaryCard" class="ma-card-mint mt-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
        <h3 class="ma-h3 mb-0">
          {{
            interpretation?.interpreter_mode === 'ollama'
              ? 'Ringkasan Sederhana (AI Ollama Lokal — Bukan Sumber Resmi)'
              : 'Ringkasan Sederhana (Template Resmi MAGMA)'
          }}
        </h3>
        <span class="ma-badge">
          Status MAGMA Terkunci: {{ report.activityStatus }}
        </span>
      </div>
      <p class="mb-1 ma-measure">{{ fallbackSummaryText }}</p>
      <p class="small ma-muted mb-0">
        Sumber Resmi: {{ report.sourceAttribution }} · Terbit: {{ report.publishedAtWib }}
      </p>
    </div>
  </section>
</template>
