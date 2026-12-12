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
  cancelAssistant,
  resetForNewQuestion,
} = useVoiceAssistant({ speakAnswer: false })

const typedQuestion = ref('')

function handleOptionalMic() {
  startListening(
    props.report,
    props.explanation,
    props.dataMode,
    props.fetchedAt
  )
}

function submitQuestionText(text: string) {
  const clean = text.trim()
  if (!clean) return
  typedQuestion.value = ''
  void processQuestion(
    clean,
    props.report,
    props.explanation,
    props.dataMode,
    props.fetchedAt
  )
}
</script>

<template>
  <section class="ios-group" aria-labelledby="tuli-voice-heading">
    <div class="ios-card-head">
      <h2 id="tuli-voice-heading" class="ios-headline mb-0">
        Tanya Cepat (Teks atau Suara)
      </h2>

      <button
        type="button"
        class="ios-btn-plain"
        style="min-height: 36px; padding: 4px 10px;"
        :aria-pressed="state === 'listening'"
        :aria-label="
          state === 'listening'
            ? 'Hentikan masukan suara'
            : 'Gunakan mikrofon opsional untuk bertanya dalam Bahasa Indonesia'
        "
        @click="handleOptionalMic"
      >
        <i
          class="bi"
          :class="state === 'listening' ? 'bi-stop-circle-fill' : 'bi-mic-fill'"
          :style="{ color: state === 'listening' ? 'var(--ios-red)' : 'var(--ios-green)' }"
          aria-hidden="true"
        />
        <span>{{ state === 'listening' ? 'Hentikan' : 'Gunakan Suara' }}</span>
      </button>
    </div>

    <div class="p-4">
      <div
        v-if="state === 'listening' || state === 'processing'"
        class="ios-banner-warn mb-3"
        role="status"
        aria-live="polite"
      >
        <span class="small fw-semibold">
          <i class="bi bi-record-circle-fill me-1" aria-hidden="true" />
          {{ stateLabel }}
        </span>
        <button
          type="button"
          class="ios-btn-plain"
          style="min-height: 36px; padding: 4px 10px;"
          @click="cancelAssistant"
        >
          Batalkan
        </button>
      </div>

      <form
        class="d-flex flex-wrap gap-2 mb-3"
        @submit.prevent="submitQuestionText(typedQuestion)"
      >
        <label for="tuli-question-input" class="visually-hidden">
          Ketik pertanyaan tentang Gunung Merapi
        </label>
        <input
          id="tuli-question-input"
          v-model="typedQuestion"
          type="text"
          class="ios-input flex-grow-1"
          style="min-width: 180px; width: auto;"
          placeholder="Tanya kondisi atau rekomendasi Merapi..."
        />
        <button type="submit" class="ios-btn ios-btn-primary">
          <span>Tanya</span>
        </button>
      </form>

      <div v-if="!answer" class="d-flex flex-wrap gap-2">
        <button
          v-for="cmd in sampleCommands.slice(0, 3)"
          :key="cmd"
          type="button"
          class="ios-btn ios-btn-secondary"
          style="min-height: 44px; padding: 8px 14px; font-size: 0.875rem;"
          @click="submitQuestionText(cmd)"
        >
          {{ cmd }}
        </button>
      </div>

      <div v-if="errorMessage" class="ios-banner-alert mt-3" role="alert">
        <span class="small fw-medium">{{ errorMessage }}</span>
      </div>

      <div
        v-if="answer"
        class="mt-3 pt-3"
        style="border-top: 1px solid var(--ios-separator);"
        aria-live="polite"
      >
        <p v-if="recognizedText" class="ios-caption mb-1">
          Pertanyaan: "{{ recognizedText }}"
        </p>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
          <h3 class="ios-headline mb-0">{{ answer.title }}</h3>
          <span class="ios-caption fw-semibold">{{ answer.officialStatus }}</span>
        </div>
        <p class="ios-body mb-2">{{ answer.answerText }}</p>
        <p class="ios-caption mb-2">
          {{ answer.sourceLabel }} · {{ answer.dataFreshnessNote }}
        </p>
        <button
          type="button"
          class="ios-btn-plain"
          @click="resetForNewQuestion"
        >
          <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
          <span>Ajukan Pertanyaan Lain</span>
        </button>
      </div>
    </div>
  </section>
</template>
