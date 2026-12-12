import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type { MerapiReportBundle, SimplifiedPoint } from '../../shared/types/merapi'
import {
  buildMerapiSpeechChunks,
  pickPreferredIndonesianVoice
} from '../utils/indonesianTts.ts'
import { hasSimplifiedGuidancePoints } from './useOfficialReportPresentation.ts'

export type TtsSpeed = 'normal' | 'slow'
export type TtsStatus = 'idle' | 'playing' | 'paused'

export interface TtsVoiceOption {
  voiceURI: string
  name: string
  lang: string
  localService: boolean
}

const VOICE_STORAGE_KEY = 'ima_tts_voice_uri_v1'
const UNSUPPORTED_MESSAGE =
  'Pembacaan suara tidak tersedia di peramban ini. Gunakan screen reader untuk membaca laporan.'

function ensureSentenceEnding(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) {
    return ''
  }
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

function formatPointsNarration(points: SimplifiedPoint[]): string {
  return points
    .map((point, index) => {
      const cleanLabel = point.label.trim().replace(/[.:]+$/, '')
      const cleanText = ensureSentenceEnding(point.text)
      return `Poin ${index + 1}, ${cleanLabel}. ${cleanText}`
    })
    .join(' ')
}

function formatOfficialRecommendationSpeech(rawRecommendations: string): string {
  return rawRecommendations
    .split(/\r?\n/)
    .map((line) => ensureSentenceEnding(line))
    .filter(Boolean)
    .join(' ')
}

export function buildMerapiNarrationText(bundle: MerapiReportBundle): string {
  const { official, explanation } = bundle
  const hasSimplifiedGuidance = hasSimplifiedGuidancePoints(explanation)

  const hazardText = official.hazardPotential?.trim() ?? ''
  const hasHazard = Boolean(hazardText && hazardText !== EMPTY_OPTIONAL_TEXT)
  const recommendationsSpeech = formatOfficialRecommendationSpeech(official.recommendations)

  const sectionTwoNarration = hasSimplifiedGuidance
    ? [
        `Bahaya dan langkah aman, ringkasan dari laporan resmi PVMBG: ${formatPointsNarration(explanation.guidance.points)}`
      ]
    : [
        ...(hasHazard ? [`Potensi bahaya resmi: ${ensureSentenceEnding(hazardText)}`] : []),
        ...(recommendationsSpeech ? [`Rekomendasi resmi PVMBG: ${recommendationsSpeech}`] : [])
      ]

  const observationNotice = explanation.notice?.trim()
    ? `${ensureSentenceEnding(explanation.notice)} `
    : ''
  const observationNarration = formatPointsNarration(explanation.points)

  return [
    `${official.volcanoName}.`,
    `Status resmi saat ini: ${official.activityStatusLabel}.`,
    ...sectionTwoNarration,
    `Kondisi gunung hari ini: ${observationNotice}${observationNarration}`,
    `Sumber data: ${official.sourceLabel}. Waktu laporan: ${official.reportTimeWib}.`,
    official.disclaimer
  ].join(' ')
}

function readStoredVoiceURI(): string {
  if (!import.meta.client) {
    return ''
  }
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveStoredVoiceURI(voiceURI: string): void {
  if (!import.meta.client) {
    return
  }
  try {
    if (voiceURI) {
      window.localStorage.setItem(VOICE_STORAGE_KEY, voiceURI)
    } else {
      window.localStorage.removeItem(VOICE_STORAGE_KEY)
    }
  } catch {
    // Ignore private-mode storage restrictions and keep in-memory selection.
  }
}

export function useMerapiTts() {
  const isSupported = ref(false)
  const voicesLoaded = ref(false)
  const hasIndonesianVoice = ref(false)
  const indonesianVoices = ref<TtsVoiceOption[]>([])
  const selectedVoiceURI = ref('')
  const status = ref<TtsStatus>('idle')
  const speed = ref<TtsSpeed>('normal')
  const statusMessage = ref('')

  let allVoices: SpeechSynthesisVoice[] = []
  let activeVoice: SpeechSynthesisVoice | null = null
  let activeChunks: string[] = []
  let currentChunkIndex = 0
  let activeReportId: string | null = null
  let activeBundle: MerapiReportBundle | null = null
  let playbackGeneration = 0
  let retriedLocalFallbackForChunk = false

  function refreshVoices(): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      isSupported.value = false
      voicesLoaded.value = false
      hasIndonesianVoice.value = false
      indonesianVoices.value = []
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    isSupported.value = true
    const voices = window.speechSynthesis.getVoices()
    allVoices = voices

    if (voices.length > 0) {
      voicesLoaded.value = true
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    const preferredURI = selectedVoiceURI.value || readStoredVoiceURI()
    const picked = pickPreferredIndonesianVoice(voices, {
      isOnline,
      preferredVoiceURI: preferredURI
    })

    indonesianVoices.value = picked.indonesianVoices.map((voice) => ({
      voiceURI: voice.voiceURI,
      name: voice.name,
      lang: voice.lang,
      localService: voice.localService
    }))
    hasIndonesianVoice.value = picked.indonesianVoices.length > 0
    activeVoice = picked.voice

    if (picked.voice) {
      selectedVoiceURI.value = picked.voice.voiceURI
    } else if (!preferredURI) {
      selectedVoiceURI.value = ''
    }
  }

  function handleConnectivityChange(): void {
    if (status.value === 'idle') {
      refreshVoices()
    }
  }

  function stop(): void {
    playbackGeneration += 1
    activeChunks = []
    currentChunkIndex = 0
    activeReportId = null
    activeBundle = null
    retriedLocalFallbackForChunk = false
    if (import.meta.client && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    status.value = 'idle'
  }

  function speakChunkAt(index: number, generation: number): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      statusMessage.value = UNSUPPORTED_MESSAGE
      status.value = 'idle'
      return
    }

    if (generation !== playbackGeneration) {
      return
    }

    if (index < 0 || index >= activeChunks.length) {
      status.value = 'idle'
      activeChunks = []
      currentChunkIndex = 0
      retriedLocalFallbackForChunk = false
      statusMessage.value = 'Pembacaan ringkasan selesai.'
      return
    }

    currentChunkIndex = index
    const chunkText = activeChunks[index]
    const utterance = new SpeechSynthesisUtterance(chunkText)
    utterance.lang = 'id-ID'
    if (activeVoice) {
      utterance.voice = activeVoice
    }
    utterance.rate = speed.value === 'slow' ? 0.8 : 1.0

    utterance.onstart = () => {
      if (generation !== playbackGeneration) {
        return
      }
      status.value = 'playing'
    }

    utterance.onpause = () => {
      if (generation !== playbackGeneration) {
        return
      }
      status.value = 'paused'
    }

    utterance.onresume = () => {
      if (generation !== playbackGeneration) {
        return
      }
      status.value = 'playing'
    }

    utterance.onend = () => {
      if (generation !== playbackGeneration) {
        return
      }
      retriedLocalFallbackForChunk = false
      if (index + 1 < activeChunks.length) {
        speakChunkAt(index + 1, generation)
      } else {
        status.value = 'idle'
        activeChunks = []
        currentChunkIndex = 0
        statusMessage.value = 'Pembacaan ringkasan selesai.'
      }
    }

    utterance.onerror = (event) => {
      if (generation !== playbackGeneration) {
        return
      }
      if (event.error === 'canceled' || event.error === 'interrupted') {
        return
      }

      if (activeVoice && !activeVoice.localService && !retriedLocalFallbackForChunk) {
        const localFallback = allVoices.find(
          (voice) =>
            voice.localService &&
            indonesianVoices.value.some((option) => option.voiceURI === voice.voiceURI)
        )
        if (localFallback) {
          retriedLocalFallbackForChunk = true
          activeVoice = localFallback
          selectedVoiceURI.value = localFallback.voiceURI
          statusMessage.value =
            'Suara online tidak dapat diakses. Beralih ke suara Bahasa Indonesia lokal.'
          window.speechSynthesis.cancel()
          speakChunkAt(index, generation)
          return
        }
      }

      status.value = 'idle'
      activeChunks = []
      currentChunkIndex = 0
      retriedLocalFallbackForChunk = false
      statusMessage.value =
        'Pembacaan suara gagal dimulai. Gunakan screen reader untuk membaca laporan.'
    }

    status.value = 'playing'
    window.speechSynthesis.speak(utterance)
  }

  function startFromBundle(bundle: MerapiReportBundle, startIndex = 0, announcement?: string): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    if (!voicesLoaded.value) {
      refreshVoices()
    }

    const chunks = buildMerapiSpeechChunks(bundle)
    if (chunks.length === 0) {
      status.value = 'idle'
      statusMessage.value = 'Teks laporan belum tersedia untuk dibacakan.'
      return
    }

    const generation = ++playbackGeneration
    window.speechSynthesis.cancel()
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
    }

    activeChunks = chunks
    activeReportId = bundle.official.reportId
    activeBundle = bundle
    retriedLocalFallbackForChunk = false
    const safeIndex = Math.min(Math.max(0, startIndex), chunks.length - 1)
    statusMessage.value =
      announcement ?? 'Sedang membacakan ringkasan laporan Gunung Merapi.'

    speakChunkAt(safeIndex, generation)
  }

  function play(bundle: MerapiReportBundle): void {
    if (
      status.value === 'paused' &&
      activeReportId === bundle.official.reportId &&
      activeChunks.length > 0
    ) {
      togglePauseResume()
      return
    }
    startFromBundle(bundle, 0)
  }

  function togglePauseResume(): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      return
    }
    if (status.value === 'idle') {
      return
    }

    if (status.value === 'playing') {
      window.speechSynthesis.pause()
      status.value = 'paused'
      statusMessage.value = 'Pembacaan audio dijeda.'
      return
    }

    if (status.value === 'paused') {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
        status.value = 'playing'
        statusMessage.value = 'Melanjutkan pembacaan ringkasan laporan.'
        return
      }

      if (activeChunks.length > 0) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        statusMessage.value = 'Melanjutkan pembacaan ringkasan laporan.'
        speakChunkAt(currentChunkIndex, generation)
        return
      }

      if (activeBundle) {
        startFromBundle(activeBundle, currentChunkIndex, 'Melanjutkan pembacaan ringkasan laporan.')
        return
      }

      status.value = 'idle'
    }
  }

  function replay(bundle: MerapiReportBundle): void {
    startFromBundle(bundle, 0)
  }

  function setSpeed(nextSpeed: TtsSpeed, currentBundle?: MerapiReportBundle): void {
    if (!isSupported.value) {
      return
    }
    speed.value = nextSpeed
    const speedLabel = nextSpeed === 'slow' ? 'Pelan' : 'Normal'

    if (status.value === 'playing') {
      if (activeChunks.length > 0) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}.`
        speakChunkAt(currentChunkIndex, generation)
        return
      }
      if (currentBundle) {
        startFromBundle(
          currentBundle,
          currentChunkIndex,
          `Kecepatan baca diatur ke ${speedLabel}.`
        )
        return
      }
    }

    if (status.value === 'paused') {
      playbackGeneration += 1
      window.speechSynthesis.cancel()
      status.value = 'paused'
      statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}. Tekan Lanjutkan untuk meneruskan.`
      return
    }

    statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}.`
  }

  function setVoice(voiceURI: string, currentBundle?: MerapiReportBundle): void {
    if (!isSupported.value) {
      return
    }
    const matched = allVoices.find((voice) => voice.voiceURI === voiceURI)
    if (!matched) {
      return
    }

    activeVoice = matched
    selectedVoiceURI.value = matched.voiceURI
    saveStoredVoiceURI(matched.voiceURI)

    if (status.value === 'playing') {
      if (activeChunks.length > 0) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        statusMessage.value = `Suara pembacaan diubah ke ${matched.name}.`
        speakChunkAt(currentChunkIndex, generation)
        return
      }
      if (currentBundle) {
        startFromBundle(
          currentBundle,
          currentChunkIndex,
          `Suara pembacaan diubah ke ${matched.name}.`
        )
        return
      }
    }

    if (status.value === 'paused') {
      playbackGeneration += 1
      window.speechSynthesis.cancel()
      status.value = 'paused'
      statusMessage.value = `Suara pembacaan diubah ke ${matched.name}. Tekan Lanjutkan untuk meneruskan.`
      return
    }

    statusMessage.value = `Suara pembacaan diatur ke ${matched.name}.`
  }

  onMounted(() => {
    if (!import.meta.client) {
      return
    }
    selectedVoiceURI.value = readStoredVoiceURI()
    refreshVoices()
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    }
    window.addEventListener('online', handleConnectivityChange)
    window.addEventListener('offline', handleConnectivityChange)
    window.addEventListener('pagehide', stop)
    window.addEventListener('beforeunload', stop)
  })

  onBeforeUnmount(() => {
    stop()
    if (!import.meta.client) {
      return
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices)
    }
    window.removeEventListener('online', handleConnectivityChange)
    window.removeEventListener('offline', handleConnectivityChange)
    window.removeEventListener('pagehide', stop)
    window.removeEventListener('beforeunload', stop)
  })

  return {
    isSupported,
    voicesLoaded,
    hasIndonesianVoice,
    indonesianVoices,
    selectedVoiceURI,
    status,
    speed,
    statusMessage,
    play,
    togglePauseResume,
    replay,
    stop,
    setSpeed,
    setVoice
  }
}
