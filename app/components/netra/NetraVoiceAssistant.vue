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
  <section class="ios-group h-100" aria-labelledby="netra-voice-assistant-heading">
    <div class="ios-card-head">
      <div>
        <h2 id="netra-voice-assistant-heading" class="ios-headline mb-0">
          {{ state === 'listening' ? 'Sedang Mendengarkan...' : 'Asisten Suara Merapi' }}
        </h2>
        <span aria-live="polite" class="ios-caption">
          {{
            state === 'idle' && !answer
              ? 'Ketuk tombol mikrofon hijau untuk bertanya.'
              : stateLabel
          }}
        </span>
      </div>

      <span class="ios-tag-official">
        <i class="bi bi-soundwave" aria-hidden="true" />
        <span>Suara Aktif</span>
      </span>
    </div>

    <div class="ios-card-body d-flex flex-column justify-content-center flex-grow-1 text-center">
      <!-- Conversational Bubbles -->
      <div
        v-if="recognizedText || answer || errorMessage"
        class="netra-chat-stack mb-3 pb-3"
        style="border-bottom: 1px solid var(--ios-separator);"
      >
        <div v-if="recognizedText" class="netra-chat-bubble-user">
          <span class="small fw-medium d-block">{{ recognizedText }}</span>
        </div>

        <div v-if="errorMessage" class="ios-banner-warn text-start" role="alert">
          <span class="small fw-medium">{{ errorMessage }}</span>
        </div>

        <div v-if="answer" class="netra-chat-bubble-bot">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
            <h3 class="ios-headline mb-0">{{ answer.title }}</h3>
            <span class="ios-caption fw-semibold">{{ answer.officialStatus }}</span>
          </div>
          <p class="ios-body mb-2">{{ answer.answerText }}</p>
          <p class="ios-caption mb-3">
            {{ answer.sourceLabel }} · {{ answer.dataFreshnessNote }}
          </p>

          <div class="d-flex flex-wrap gap-2">
            <button
              v-if="state === 'speaking'"
              type="button"
              class="ios-btn ios-btn-primary"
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
              class="ios-btn ios-btn-primary"
              data-netra-audio="self"
              aria-label="Bacakan ulang jawaban asisten"
              @click="repeatAnswer"
            >
              <i class="bi bi-volume-up-fill" aria-hidden="true" />
              <span>Bacakan Ulang</span>
            </button>

            <button
              type="button"
              class="ios-btn ios-btn-secondary"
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

      <!-- Unified 3-Control Mic Dock: [Contoh] — [Forest Green Mic Orb] — [Selesai] -->
      <div class="netra-mic-dock">
        <button
          type="button"
          class="ios-circle-icon-btn"
          :aria-expanded="showSampleDrawer"
          aria-label="Buka atau tutup daftar contoh pertanyaan suara"
          data-netra-cue="Membuka contoh pertanyaan suara"
          @click="showSampleDrawer = !showSampleDrawer"
        >
          <i class="bi bi-chat-square-text" aria-hidden="true" />
        </button>

        <button
          type="button"
          class="netra-mic-orb"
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
            class="bi fs-1"
            :class="state === 'listening' ? 'bi-stop-fill' : 'bi-mic-fill'"
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          class="ios-circle-icon-btn"
          :disabled="state === 'idle'"
          data-netra-audio="stop"
          aria-label="Hentikan asisten suara"
          @click="cancelAssistant"
        >
          <i class="bi bi-check-lg" aria-hidden="true" />
        </button>
      </div>

      <p v-if="!recognizedText && !answer" class="ios-subhead mt-3 mb-0">
        Apa yang ingin Anda ketahui tentang aktivitas Merapi hari ini?
      </p>

      <div v-if="showSampleDrawer" class="mt-3 text-start">
        <p class="ios-caption fw-semibold mb-2">Contoh Pertanyaan:</p>
        <div class="ios-group" style="box-shadow: none;">
          <button
            v-for="cmd in sampleCommands"
            :key="cmd"
            type="button"
            class="ios-row"
            data-netra-audio="self"
            @click="handleSampleCommand(cmd)"
          >
            <span class="ios-subhead" style="color: var(--ios-label);">{{ cmd }}</span>
            <i class="bi bi-play-circle-fill" style="color: var(--ios-green);" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
