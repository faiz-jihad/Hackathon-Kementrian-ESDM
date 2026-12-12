import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type { MerapiReportBundle, SimplifiedPoint } from '../../shared/types/merapi'
import { hasSimplifiedGuidancePoints } from './useOfficialReportPresentation.ts'

export type TtsSpeed = 'normal' | 'slow'
export type TtsStatus = 'idle' | 'playing' | 'paused'

const NO_ID_VOICE_MESSAGE =
  'Suara bahasa Indonesia tidak tersedia di perangkat ini. Pembacaan memakai suara bawaan perangkat.'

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

export function useMerapiTts() {
  const isSupported = ref(false)
  const hasIndonesianVoice = ref(false)
  const status = ref<TtsStatus>('idle')
  const speed = ref<TtsSpeed>('normal')
  const statusMessage = ref('')

  let activeVoice: SpeechSynthesisVoice | null = null
  let utteranceGeneration = 0

  function refreshVoices(): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      isSupported.value = false
      hasIndonesianVoice.value = false
      statusMessage.value =
        'Pembacaan suara tidak tersedia di peramban ini. Gunakan screen reader untuk membaca laporan.'
      return
    }

    isSupported.value = true
    const voices = window.speechSynthesis.getVoices()
    const idVoice =
      voices.find((voice) => voice.lang.toLowerCase() === 'id-id') ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith('id')) ??
      null

    activeVoice = idVoice
    hasIndonesianVoice.value = Boolean(idVoice)

    if (status.value !== 'idle') {
      return
    }

    if (voices.length > 0 && !idVoice) {
      if (!statusMessage.value) {
        statusMessage.value = NO_ID_VOICE_MESSAGE
      }
    } else if (idVoice && statusMessage.value === NO_ID_VOICE_MESSAGE) {
      statusMessage.value = ''
    }
  }

  function stop(): void {
    utteranceGeneration += 1
    if (import.meta.client && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    status.value = 'idle'
  }

  function speakBundle(bundle: MerapiReportBundle): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      statusMessage.value =
        'Pembacaan suara tidak tersedia di peramban ini. Gunakan screen reader untuk membaca laporan.'
      return
    }

    const generation = ++utteranceGeneration
    window.speechSynthesis.cancel()
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
    }

    const utterance = new SpeechSynthesisUtterance(buildMerapiNarrationText(bundle))
    utterance.lang = 'id-ID'
    if (activeVoice) {
      utterance.voice = activeVoice
    }
    utterance.rate = speed.value === 'slow' ? 0.78 : 1.0

    utterance.onstart = () => {
      if (generation !== utteranceGeneration) {
        return
      }
      status.value = 'playing'
      statusMessage.value = 'Sedang membacakan ringkasan laporan Gunung Merapi.'
    }

    utterance.onpause = () => {
      if (generation !== utteranceGeneration) {
        return
      }
      status.value = 'paused'
      statusMessage.value = 'Pembacaan audio dijeda.'
    }

    utterance.onresume = () => {
      if (generation !== utteranceGeneration) {
        return
      }
      status.value = 'playing'
      statusMessage.value = 'Melanjutkan pembacaan ringkasan laporan.'
    }

    utterance.onend = () => {
      if (generation !== utteranceGeneration) {
        return
      }
      status.value = 'idle'
      statusMessage.value = 'Pembacaan ringkasan selesai.'
    }

    utterance.onerror = (event) => {
      if (generation !== utteranceGeneration) {
        return
      }
      if (event.error === 'canceled' || event.error === 'interrupted') {
        status.value = 'idle'
        return
      }
      status.value = 'idle'
      statusMessage.value =
        'Pembacaan suara gagal dimulai. Gunakan screen reader untuk membaca laporan.'
    }

    status.value = 'playing'
    window.speechSynthesis.speak(utterance)
  }

  function play(bundle: MerapiReportBundle): void {
    speakBundle(bundle)
  }

  function togglePauseResume(): void {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      return
    }
    if (!window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      status.value = 'idle'
      return
    }
    if (status.value === 'playing') {
      window.speechSynthesis.pause()
      status.value = 'paused'
      statusMessage.value = 'Pembacaan audio dijeda.'
    } else if (status.value === 'paused') {
      window.speechSynthesis.resume()
      status.value = 'playing'
      statusMessage.value = 'Melanjutkan pembacaan ringkasan laporan.'
    }
  }

  function replay(bundle: MerapiReportBundle): void {
    speakBundle(bundle)
  }

  function setSpeed(nextSpeed: TtsSpeed, currentBundle?: MerapiReportBundle): void {
    if (!isSupported.value) {
      return
    }
    speed.value = nextSpeed
    if (status.value !== 'idle' && currentBundle) {
      speakBundle(currentBundle)
    } else {
      statusMessage.value =
        nextSpeed === 'slow'
          ? 'Kecepatan baca diatur ke Pelan.'
          : 'Kecepatan baca diatur ke Normal.'
    }
  }

  onMounted(() => {
    if (!import.meta.client) {
      return
    }
    refreshVoices()
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    }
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
    window.removeEventListener('pagehide', stop)
    window.removeEventListener('beforeunload', stop)
  })

  return {
    isSupported,
    hasIndonesianVoice,
    status,
    speed,
    statusMessage,
    play,
    togglePauseResume,
    replay,
    stop,
    setSpeed
  }
}
