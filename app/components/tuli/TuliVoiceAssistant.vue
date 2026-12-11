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
  <section class="ma-section ma-card" aria-labelledby="tuli-voice-heading">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
      <div>
        <h2 id="tuli-voice-heading" class="ma-h3 mb-0">
          Tanya Cepat Merapi (Opsional)
        </h2>
        <p class="small ma-muted mb-0">
          Ketik, pilih pertanyaan, atau gunakan suara untuk melihat jawaban teks.
        </p>
      </div>

      <!-- Smaller Optional Mic Button (Never Required) -->
      <button
        type="button"
        class="ma-mic-compact"
        :class="{ 'is-listening': state === 'listening' }"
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
          :class="state === 'listening' ? 'bi-stop-fill' : 'bi-mic-fill'"
          aria-hidden="true"
        />
        <span>{{ state === 'listening' ? 'Hentikan' : 'Suara (Opsional)' }}</span>
      </button>
    </div>

    <!-- Clear Visual Recording Indicator (Never Sound or Animation Alone) -->
    <div
      v-if="state === 'listening' || state === 'processing'"
      class="ma-banner mb-3"
      style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
      role="status"
      aria-live="polite"
    >
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <span class="fw-bold">
          <i class="bi bi-record-circle-fill me-1" aria-hidden="true" />
          {{ stateLabel }}
        </span>
        <button
          type="button"
          class="ma-btn ma-btn-outline"
          @click="cancelAssistant"
        >
          <span>Batalkan</span>
        </button>
      </div>
      <p v-if="recognizedText" class="mb-0 mt-2 fw-semibold">
        Teks Terdeteksi: "{{ recognizedText }}"
      </p>
    </div>

    <!-- Text Fallback Input (Primary or Alternative to Voice) -->
    <form
      class="d-flex flex-wrap gap-2 mb-2"
      @submit.prevent="submitQuestionText(typedQuestion)"
    >
      <label for="tuli-question-input" class="visually-hidden">
        Ketik pertanyaan tentang Gunung Merapi
      </label>
      <input
        id="tuli-question-input"
        v-model="typedQuestion"
        type="text"
        class="ma-input flex-grow-1"
        style="min-width: 180px; width: auto;"
        placeholder="Tulis pertanyaan, misal: Apa rekomendasi resmi?"
      />
      <button type="submit" class="ma-btn ma-btn-primary">
        <i class="bi bi-search" aria-hidden="true" />
        <span>Lihat Jawaban</span>
      </button>
    </form>

    <!-- Quick Sample Question Chips -->
    <div v-if="!answer" class="d-flex flex-wrap gap-2">
      <button
        v-for="cmd in sampleCommands.slice(0, 3)"
        :key="cmd"
        type="button"
        class="ma-pill-link"
        @click="submitQuestionText(cmd)"
      >
        <span>{{ cmd }}</span>
      </button>
    </div>

    <div
      v-if="errorMessage"
      class="ma-banner mt-3"
      style="background: #FEF2F2; color: #991B1B; border-color: #B42318;"
      role="alert"
    >
      {{ errorMessage }}
    </div>

    <!-- Visual Text Answer Card (Zero Auto-Play Audio) -->
    <div v-if="answer" class="ma-card-mint mt-3" aria-live="polite">
      <p v-if="recognizedText" class="small ma-muted mb-1">
        <strong>Pertanyaan:</strong> "{{ recognizedText }}"
      </p>
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h3 class="ma-h3 mb-0">{{ answer.title }}</h3>
        <span class="ma-badge">{{ answer.officialStatus }}</span>
      </div>
      <p class="ma-measure mb-2">{{ answer.answerText }}</p>
      <p class="small ma-muted mb-3">
        {{ answer.sourceLabel }} · {{ answer.dataFreshnessNote }}
      </p>
      <button
        type="button"
        class="ma-btn ma-btn-outline"
        @click="resetForNewQuestion"
      >
        <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
        <span>Tanya Lagi</span>
      </button>
    </div>
  </section>
</template>

