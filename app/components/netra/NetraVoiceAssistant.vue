<script setup lang="ts">
import type {
  AiExplanationPayload,
  DataSourceMode,
  OfficialMerapiReport,
} from '../../../shared/types/merapi'

const props = defineProps<{
  report: OfficialMerapiReport
  explanation: AiExplanationPayload | null
  dataMode: DataSourceMode
  fetchedAt?: string
}>()

const {
  state,
  stateLabel,
  recognizedText,
  answer,
  errorMessage,
  sampleCommands,
  startListening,
  processQuestion,
  repeatAnswer,
  togglePauseAnswer,
  cancelAssistant,
  resetForNewQuestion,
} = useVoiceAssistant({ speakAnswer: true })

const showSampleDrawer = ref(false)

function handleMicPress() {
  startListening(
    props.report,
    props.explanation,
    props.dataMode,
    props.fetchedAt
  )
}

function handleSampleCommand(cmd: string) {
  showSampleDrawer.value = false
  void processQuestion(
    cmd,
    props.report,
    props.explanation,
    props.dataMode,
    props.fetchedAt
  )
}
</script>

<template>
  <section class="ma-section ma-card" aria-labelledby="netra-voice-assistant-heading">
    <!-- Prominent 76px Circular Forest Green Mic Trigger Near Main Audio Hero -->
    <div class="d-flex align-items-center justify-content-between gap-3">
      <div class="d-flex align-items-center gap-3">
        <button
          type="button"
          class="ma-mic-hero"
          data-netra-audio="mic"
          :class="{ 'is-listening': state === 'listening' }"
          :aria-pressed="state === 'listening'"
          :aria-label="
            state === 'listening'
              ? 'Mikrofon aktif. Ketuk untuk menghentikan rekaman suara.'
              : 'Tekan untuk bertanya status Merapi atau rekomendasi terbaru.'
          "
          @click="handleMicPress"
        >
          <i
            class="bi fs-2"
            :class="state === 'listening' ? 'bi-stop-fill' : 'bi-mic-fill'"
            aria-hidden="true"
          />
        </button>

        <div>
          <h2 id="netra-voice-assistant-heading" class="ma-h3 mb-1">
            {{ state === 'listening' ? 'Sedang Mendengarkan...' : 'Tekan untuk bertanya.' }}
          </h2>
          <p aria-live="polite" class="small ma-muted mb-0">
            {{
              state === 'idle' && !answer
                ? 'Tanyakan status Merapi atau rekomendasi terbaru.'
                : stateLabel
            }}
          </p>
        </div>
      </div>

      <button
        v-if="state === 'listening' || state === 'processing' || state === 'speaking'"
        type="button"
        class="ma-btn ma-btn-outline"
        data-netra-audio="stop"
        aria-label="Hentikan asisten suara"
        @click="cancelAssistant"
      >
        <i class="bi bi-x-circle" aria-hidden="true" />
        <span>Hentikan</span>
      </button>
    </div>

    <!-- Minimal Assistant Interaction Interface (Shown During/After Interaction) -->
    <div
      v-if="recognizedText || answer || errorMessage"
      class="mt-3 pt-3 border-top"
    >
      <p v-if="recognizedText" class="small fw-semibold mb-2">
        <span class="ma-muted">Pertanyaan Anda:</span> "{{ recognizedText }}"
      </p>

      <div
        v-if="errorMessage"
        class="ma-banner mb-2"
        style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
        role="alert"
      >
        {{ errorMessage }}
      </div>

      <div v-if="answer" class="ma-card-mint">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h3 class="ma-h3 mb-0">{{ answer.title }}</h3>
          <span class="ma-badge">{{ answer.officialStatus }}</span>
        </div>

        <p class="ma-measure mb-2">
          {{ answer.answerText }}
        </p>

        <p class="small ma-muted mb-3">
          {{ answer.sourceLabel }} · {{ answer.dataFreshnessNote }}
        </p>

        <div class="d-flex flex-wrap gap-2">
          <button
            v-if="state === 'speaking'"
            type="button"
            class="ma-btn ma-btn-primary"
            data-netra-audio="pause"
            :aria-label="ttsPaused ? 'Lanjutkan jawaban suara' : 'Jeda jawaban suara'"
            @click="togglePauseAnswer"
          >
            <i class="bi" :class="ttsPaused ? 'bi-play-fill' : 'bi-pause-fill'" aria-hidden="true" />
            <span>{{ ttsPaused ? 'Lanjutkan' : 'Jeda' }}</span>
          </button>

          <button
            v-else
            type="button"
            class="ma-btn ma-btn-primary"
            data-netra-audio="self"
            aria-label="Bacakan ulang jawaban asisten"
            @click="repeatAnswer"
          >
            <i class="bi bi-volume-up-fill" aria-hidden="true" />
            <span>Bacakan Ulang</span>
          </button>

          <button
            type="button"
            class="ma-btn ma-btn-outline"
            data-netra-cue="Siap untuk pertanyaan baru"
            aria-label="Ajukan pertanyaan lain kepada asisten suara"
            @click="resetForNewQuestion"
          >
            <i class="bi bi-mic" aria-hidden="true" />
            <span>Tanya Lagi</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Fallback / Discoverable Sample Voice Commands -->
    <div v-if="!answer" class="mt-3">
      <button
        type="button"
        class="ma-btn ma-btn-outline"
        :aria-expanded="showSampleDrawer"
        @click="showSampleDrawer = !showSampleDrawer"
      >
        <i class="bi bi-chat-quote" aria-hidden="true" />
        <span>{{ showSampleDrawer ? 'Tutup Contoh Pertanyaan' : 'Contoh Pertanyaan Suara' }}</span>
      </button>

      <div v-if="showSampleDrawer" class="d-flex flex-wrap gap-2 mt-2">
        <button
          v-for="cmd in sampleCommands"
          :key="cmd"
          type="button"
          class="ma-pill-link"
          data-netra-audio="self"
          @click="handleSampleCommand(cmd)"
        >
          <span>{{ cmd }}</span>
        </button>
      </div>
    </div>
  </section>
</template>

