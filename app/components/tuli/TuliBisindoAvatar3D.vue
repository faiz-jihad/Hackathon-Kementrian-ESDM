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
    const levelKw =
      props.report.activityLevel === 1
        ? 'NORMAL'
        : props.report.activityLevel === 2
          ? 'WASPADA'
          : props.report.activityLevel === 4
            ? 'AWAS'
            : 'SIAGA'
    const obsText = [
      props.report.visualOther || props.report.visualSummary,
      props.report.seismicSummary[0] ? `Tercatat ${props.report.seismicSummary[0]}` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim()
    const actionableRec =
      props.report.officialRecommendations.find((r) =>
        /masyarakat|warga|tidak melakukan|dilarang|hindari/i.test(r)
      ) ||
      props.report.officialRecommendations[0] ||
      'Ikuti rekomendasi resmi keselamatan PVMBG.'

    const offlineConcepts = [
      {
        order: 1,
        concept_id: `ALERT_LEVEL_${levelKw}`,
        meaning: `Status terbaru Gunung Merapi: ${props.report.activityStatus} (${props.report.publishedAtWib}).`,
        priority: 'critical' as const,
        validation_status: 'draft' as const,
        regional_variant: 'pending_validation',
        reference_video: props.report.bisindoVideo?.videoUrl || null,
        reason: 'Klip animasi 3D BISINDO berstatus approved belum tersedia.',
      },
      {
        order: 2,
        concept_id: 'VOLCANIC_ACTIVITY',
        meaning: obsText || 'Pemantauan visual dan kegempaan Gunung Merapi berlangsung aktif.',
        priority: 'high' as const,
        validation_status: 'draft' as const,
        regional_variant: 'pending_validation',
        reference_video: null,
        reason: 'Klip animasi 3D BISINDO berstatus approved belum tersedia.',
      },
      ...(props.report.hazardPotential
        ? [
            {
              order: 3,
              concept_id: 'HAZARD_AREA_WARNING',
              meaning: props.report.hazardPotential,
              priority: 'critical' as const,
              validation_status: 'draft' as const,
              regional_variant: 'pending_validation',
              reference_video: null,
              reason: 'Menampilkan fallback daerah potensi bahaya resmi.',
            },
          ]
        : []),
      {
        order: 4,
        concept_id: 'OFFICIAL_RECOMMENDATION',
        meaning: actionableRec,
        priority: 'critical' as const,
        validation_status: 'draft' as const,
        regional_variant: 'pending_validation',
        reference_video: null,
        reason: 'Menampilkan fallback rekomendasi resmi PVMBG.',
      },
    ]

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
        'Mode offline: tidak ada klip GLB BISINDO tervalidasi yang tersedia. Menampilkan ringkasan bahasa Indonesia dari pemberitahuan tersimpan.',
      playback_queue: [],
      fallback_concepts: offlineConcepts,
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
    props.report.visualSummary,
    props.report.visualOther,
    props.report.seismicSummary.join('|'),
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
  <section class="ios-group" :aria-labelledby="headingId">
    <div class="ios-card-head">
      <div>
        <h2 :id="headingId" class="ios-headline mb-0">
          Bahasa Isyarat BISINDO (Avatar 3D)
        </h2>
        <span class="ios-caption">HumanForge · {{ report.publishedAtWib }}</span>
      </div>
      <span
        class="ios-caption fw-semibold"
        :style="{ color: hasApprovedPlayback ? 'var(--ios-green)' : 'var(--ios-amber)' }"
      >
        <i
          class="bi me-1"
          :class="hasApprovedPlayback ? 'bi-patch-check-fill' : 'bi-info-circle'"
          aria-hidden="true"
        />
        {{ hasApprovedPlayback ? 'Tervalidasi' : 'Pratinjau Prototipe' }}
      </span>
    </div>

    <div class="ios-card-body">

      <!-- Clean 16:9 Media Stage + Controls Directly Underneath -->
      <div ref="playerShellRef" class="ios-media-shell d-flex flex-column gap-3">
        <div
          ref="stageContainerRef"
          class="ios-media-stage ios-media-stage-warm"
          role="region"
          aria-label="Panggung avatar 3D BISINDO 16 banding 9 tampak pinggang ke atas"
        >
          <div
            v-if="status === 'error'"
            class="p-4 text-center w-100 h-100 d-flex align-items-center justify-content-center"
          >
            <p class="ios-headline mb-0">{{ errorText }}</p>
          </div>

          <canvas
            v-show="status !== 'error'"
            ref="canvasRef"
            class="w-100 h-100 d-block"
            aria-label="Avatar 3D penutur BISINDO tampak pinggang ke atas"
          />
        </div>

        <!-- Scrubber & Duration -->
        <div v-if="hasPlayableSegments" class="d-flex align-items-center gap-3">
          <div
            class="ios-progress-track flex-grow-1"
            role="progressbar"
            aria-label="Kemajuan pemutaran animasi avatar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="progressPercent"
          >
            <div class="ios-progress-fill" :style="{ width: `${progressPercent}%` }" />
          </div>
          <span class="ios-caption ios-tabular fw-semibold flex-shrink-0">
            {{ formatTime(elapsedSeconds) }} / {{ formatTime(totalDurationSeconds) }}
          </span>
        </div>

        <!-- Controls Directly Below Stage -->
        <div
          class="d-flex flex-wrap align-items-center justify-content-between gap-2"
          role="group"
          aria-label="Kontrol pemutar avatar 3D BISINDO"
        >
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              class="ios-btn ios-btn-primary"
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
                        : 'Putar Pratinjau'
                }}
              </span>
            </button>

            <button
              type="button"
              class="ios-btn ios-btn-secondary"
              :disabled="!hasPlayableSegments || status === 'loading' || status === 'error'"
              aria-label="Ulangi animasi BISINDO"
              @click="replay"
            >
              <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
              <span>Ulangi</span>
            </button>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <div
              v-if="hasPlayableSegments"
              class="ios-segmented"
              role="group"
              aria-label="Kecepatan animasi"
            >
              <button
                v-for="spd in ([0.75, 1, 1.25] as const)"
                :key="spd"
                type="button"
                class="ios-segmented-item"
                :class="{ 'is-active': playbackSpeed === spd }"
                :aria-pressed="playbackSpeed === spd"
                @click="setSpeed(spd)"
              >
                {{ spd }}x
              </button>
            </div>

            <button
              type="button"
              class="ios-btn ios-btn-secondary"
              :aria-pressed="isFullscreen"
              :aria-label="isFullscreen ? 'Keluar layar penuh' : 'Buka layar penuh'"
              @click="handleFullscreen"
            >
              <i
                class="bi"
                :class="isFullscreen ? 'bi-fullscreen-exit' : 'bi-fullscreen'"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <!-- Synchronized Indonesian Subtitles -->
        <div
          v-if="settings.captionsEnabled"
          class="ios-caption-bar"
          role="region"
          aria-label="Takarir Bahasa Indonesia Avatar 3D"
          aria-live="polite"
        >
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
            <span class="ios-caption fw-bold" style="color: #FFD60A;">
              Takarir Bahasa Indonesia
            </span>
            <span v-if="activePhrase" class="ios-caption fw-semibold" style="color: #A7F3D0;">
              {{ activePhrase }}
              <template v-if="activeExpressionLabel"> · {{ activeExpressionLabel }}</template>
            </span>
          </div>
          <p class="mb-0 ios-body" style="color: #FFFFFF; font-size: 1rem;">
            {{ displaySubtitle }}
          </p>
        </div>
      </div>

      <!-- Subtle Status Note & Technical Disclosure (Clean, Non-Noisy) -->
      <div
        v-if="!hasApprovedPlayback"
        class="ios-caption mt-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
        role="status"
      >
        <span>
          <i class="bi bi-info-circle me-1" aria-hidden="true" />
          Pratinjau simulasi ({{ composedSequence?.fallback_concepts?.length || 0 }} konsep · belum divalidasi penutur BISINDO).
        </span>
        <button
          type="button"
          class="ios-btn-plain"
          style="min-height: 36px; padding: 2px 8px; font-size: 0.8125rem;"
          @click="resetPose"
        >
          Reset Pose
        </button>
      </div>

      <!-- Optional Human Reference Video Fallback when available -->
      <div
        v-if="!hasApprovedPlayback && report.bisindoVideo?.verifiedHumanInterpreter && report.bisindoVideo.videoUrl"
        class="mt-3 pt-3"
        style="border-top: 1px solid var(--ios-separator);"
      >
        <p class="ios-caption fw-semibold mb-2">
          <i class="bi bi-camera-video-fill me-1" aria-hidden="true" />
          Video Referensi Penutur Manusia ({{ report.bisindoVideo.interpreterName }}):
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

      <!-- Collapsible Sequence Details -->
      <div v-if="composedSequence" class="mt-2">
        <button
          type="button"
          class="ios-btn-plain"
          :aria-expanded="showSequenceList"
          @click="showSequenceList = !showSequenceList"
        >
          <i class="bi" :class="showSequenceList ? 'bi-chevron-up' : 'bi-chevron-down'" aria-hidden="true" />
          <span>
            {{
              showSequenceList
                ? 'Sembunyikan Rincian Segmen'
                : `Rincian Segmen BISINDO (${composedSequence.playback_queue.length} tervalidasi, ${composedSequence.fallback_concepts.length} teks)`
            }}
          </span>
        </button>

        <div v-if="showSequenceList" class="ios-group mt-2">
          <div
            v-for="clip in composedSequence.playback_queue"
            :key="`clip-${clip.concept_id}`"
            class="ios-row"
            style="flex-direction: column; align-items: flex-start; gap: 4px;"
          >
            <span class="ios-caption fw-bold" style="color: var(--ios-green);">
              APPROVED ({{ clip.regional_variant }}) · {{ clip.phrase }}
            </span>
            <span class="ios-subhead" style="color: var(--ios-label);">{{ clip.subtitle }}</span>
          </div>

          <div
            v-for="fb in composedSequence.fallback_concepts"
            :key="`fb-${fb.concept_id}`"
            class="ios-row"
            style="flex-direction: column; align-items: flex-start; gap: 2px;"
          >
            <span class="ios-caption fw-bold">
              {{ fb.concept_id }} · {{ fb.validation_status }}
            </span>
            <span class="ios-subhead" style="color: var(--ios-label);">{{ fb.meaning }}</span>
            <span class="ios-caption">{{ fb.reason }}</span>
          </div>
        </div>
      </div>

      <div v-if="showSummaryCard" class="mt-3 pt-3" style="border-top: 1px solid var(--ios-separator);">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
          <span class="ios-tag-ai">
            {{
              interpretation?.interpreter_mode === 'ollama'
                ? 'Ringkasan AI Lokal — Bukan Resmi'
                : 'Template Resmi MAGMA'
            }}
          </span>
          <span class="ios-caption fw-semibold">Status Terkunci: {{ report.activityStatus }}</span>
        </div>
        <p class="ios-body mb-1">{{ fallbackSummaryText }}</p>
        <p class="ios-caption mb-0">
          {{ report.sourceAttribution }} · Terbit: {{ report.publishedAtWib }}
        </p>
      </div>
    </div>
  </section>
</template>
