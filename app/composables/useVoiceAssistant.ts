import type {
  AiExplanationPayload,
  DataSourceMode,
  OfficialMerapiReport,
  VoiceAnswerPayload,
  VoiceAssistantState,
} from '../../shared/types/merapi'
import { answerMerapiQuestion, SAMPLE_VOICE_COMMANDS } from '../../shared/utils/voiceAssistant'
import { playNetraEarcon } from '../utils/netraSound'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0?: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error?: string
}

interface SpeechRecognitionInstanceLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (!import.meta.client) return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition || win.webkitSpeechRecognition || null
}

export function useVoiceAssistant(options: { speakAnswer: boolean }) {
  const { announce } = useAccessibility()
  const {
    isSupported: isTtsSupported,
    isSpeaking: ttsSpeaking,
    isPaused: ttsPaused,
    speak,
    speakQuickCue,
    togglePause,
    stop: stopTts,
  } = useTts()

  const state = ref<VoiceAssistantState>('idle')
  const isMicSupported = ref(false)
  const recognizedText = ref('')
  const answer = ref<VoiceAnswerPayload | null>(null)
  const errorMessage = ref('')

  let activeRecognition: SpeechRecognitionInstanceLike | null = null
  let finalizedTranscript = false
  let cancelledByUser = false

  if (import.meta.client) {
    isMicSupported.value = Boolean(getSpeechRecognitionCtor())
  }

  const stateLabel = computed(() => {
    switch (state.value) {
      case 'listening':
        return 'Mikrofon Aktif — Mendengarkan...'
      case 'processing':
        return 'Memproses pertanyaan Anda...'
      case 'speaking':
        return ttsPaused.value ? 'Pembacaan Jawaban Dijeda' : 'Membacakan Jawaban...'
      case 'error':
        return 'Terjadi Kendala Suara'
      case 'idle':
      default:
        return answer.value ? 'Jawaban Siap' : 'Siap Mendengarkan'
    }
  })

  watch(ttsSpeaking, (speakingNow) => {
    if (options.speakAnswer && state.value === 'speaking' && !speakingNow) {
      state.value = 'idle'
      announce('Pembacaan jawaban asisten selesai.')
    }
  })

  function abortRecognitionOnly() {
    if (activeRecognition) {
      try {
        activeRecognition.onresult = null
        activeRecognition.onerror = null
        activeRecognition.onend = null
        activeRecognition.abort()
      } catch {
        // Ignore teardown errors
      }
      activeRecognition = null
    }
  }

  async function processQuestion(
    rawQuestion: string,
    report: OfficialMerapiReport,
    explanation: AiExplanationPayload | null,
    dataMode: DataSourceMode,
    fetchedAt?: string
  ) {
    const cleanQuestion = rawQuestion.trim()
    if (!cleanQuestion) {
      state.value = 'error'
      errorMessage.value = 'Pertanyaan tidak terdengar. Silakan coba lagi atau pilih contoh pertanyaan.'
      announce(errorMessage.value)
      return
    }

    recognizedText.value = cleanQuestion
    errorMessage.value = ''
    state.value = 'processing'
    announce('Memproses pertanyaan Anda berdasarkan data resmi Merapi.')

    let resolved: VoiceAnswerPayload | null = null

    // Only call server endpoint when online with live data; offline/cache stays strictly local & transparent
    if (
      import.meta.client &&
      navigator.onLine &&
      dataMode === 'live'
    ) {
      try {
        resolved = await $fetch<VoiceAnswerPayload>('/api/merapi/ask', {
          method: 'POST',
          body: { question: cleanQuestion },
          timeout: 6_000,
        })
      } catch {
        resolved = null
      }
    }

    if (!resolved) {
      resolved = answerMerapiQuestion(
        cleanQuestion,
        report,
        explanation,
        dataMode,
        fetchedAt
      )
    }

    if (cancelledByUser) return

    answer.value = resolved

    if (options.speakAnswer) {
      if (isTtsSupported.value) {
        state.value = 'speaking'
        speak(resolved.spokenText)
      } else {
        state.value = 'idle'
        announce(`${resolved.title}. ${resolved.answerText}`)
      }
    } else {
      state.value = 'idle'
      announce(`Jawaban visual siap dibaca: ${resolved.title}.`)
    }
  }

  function startListening(
    report: OfficialMerapiReport,
    explanation: AiExplanationPayload | null,
    dataMode: DataSourceMode,
    fetchedAt?: string
  ) {
    if (!import.meta.client) return

    // If currently listening, act as explicit Stop/Cancel
    if (state.value === 'listening') {
      cancelAssistant()
      return
    }

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      state.value = 'error'
      errorMessage.value =
        'Mikrofon suara tidak didukung di peramban ini. Silakan pilih contoh pertanyaan di bawah.'
      if (options.speakAnswer) {
        playNetraEarcon('error')
        speakQuickCue(errorMessage.value)
      }
      announce(errorMessage.value)
      return
    }

    // Stop any playing TTS immediately so user can interrupt cleanly
    stopTts()
    abortRecognitionOnly()
    if (options.speakAnswer) {
      playNetraEarcon('listen_start')
    }

    cancelledByUser = false
    finalizedTranscript = false
    errorMessage.value = ''
    recognizedText.value = ''

    const recognition = new Ctor()
    recognition.lang = 'id-ID'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      state.value = 'listening'
      announce('Mikrofon aktif. Sedang mendengarkan pertanyaan Anda dalam bahasa Indonesia.')
    }

    recognition.onresult = (event) => {
      let combined = ''
      let hasFinal = false
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i]
        const part = res?.[0]?.transcript || ''
        combined += part
        if (res?.isFinal) hasFinal = true
      }

      recognizedText.value = combined.trim()

      if (hasFinal && recognizedText.value && !finalizedTranscript) {
        finalizedTranscript = true
        abortRecognitionOnly()
        void processQuestion(
          recognizedText.value,
          report,
          explanation,
          dataMode,
          fetchedAt
        )
      }
    }

    recognition.onerror = (event) => {
      activeRecognition = null
      if (cancelledByUser) return
      const errCode = event?.error || 'unknown'
      state.value = 'error'
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        errorMessage.value =
          'Izin mikrofon ditolak. Aktifkan izin mikrofon di peramban atau gunakan tombol contoh pertanyaan.'
      } else if (errCode === 'no-speech') {
        errorMessage.value =
          'Suara belum terdengar. Tekan tombol mikrofon dan ucapkan pertanyaan dengan jelas.'
      } else {
        errorMessage.value =
          'Pengenalan suara sedang terkendala. Silakan coba lagi atau pilih contoh pertanyaan.'
      }
      if (options.speakAnswer) {
        playNetraEarcon('error')
        speakQuickCue(errorMessage.value)
      }
      announce(errorMessage.value)
    }

    recognition.onend = () => {
      activeRecognition = null
      if (cancelledByUser || finalizedTranscript) return

      if (recognizedText.value.trim()) {
        finalizedTranscript = true
        void processQuestion(
          recognizedText.value,
          report,
          explanation,
          dataMode,
          fetchedAt
        )
      } else if (state.value === 'listening') {
        state.value = 'error'
        errorMessage.value =
          'Tidak ada ucapan yang tertangkap. Silakan tekan mikrofon untuk mencoba lagi.'
        if (options.speakAnswer) {
          playNetraEarcon('error')
          speakQuickCue(errorMessage.value)
        }
        announce(errorMessage.value)
      }
    }

    activeRecognition = recognition
    try {
      recognition.start()
    } catch {
      activeRecognition = null
      state.value = 'error'
      errorMessage.value = 'Tidak dapat menyalakan mikrofon saat ini.'
      announce(errorMessage.value)
    }
  }

  function repeatAnswer() {
    if (!answer.value) return
    if (options.speakAnswer && isTtsSupported.value) {
      state.value = 'speaking'
      announce('Membacakan ulang jawaban asisten.')
      speak(answer.value.spokenText)
    } else {
      announce(`${answer.value.title}. ${answer.value.answerText}`)
    }
  }

  function togglePauseAnswer() {
    if (!options.speakAnswer || state.value !== 'speaking') return
    togglePause()
  }

  function cancelAssistant() {
    cancelledByUser = true
    abortRecognitionOnly()
    stopTts()
    state.value = 'idle'
    announce('Asisten suara dihentikan.')
  }

  function resetForNewQuestion() {
    cancelledByUser = true
    abortRecognitionOnly()
    stopTts()
    recognizedText.value = ''
    answer.value = null
    errorMessage.value = ''
    state.value = 'idle'
    announce('Siap untuk pertanyaan baru.')
  }

  onBeforeUnmount(() => {
    cancelledByUser = true
    abortRecognitionOnly()
    stopTts()
  })

  return {
    state,
    stateLabel,
    isMicSupported,
    isTtsSupported,
    ttsPaused,
    recognizedText,
    answer,
    errorMessage,
    sampleCommands: SAMPLE_VOICE_COMMANDS,
    startListening,
    processQuestion,
    repeatAnswer,
    togglePauseAnswer,
    cancelAssistant,
    resetForNewQuestion,
  }
}

