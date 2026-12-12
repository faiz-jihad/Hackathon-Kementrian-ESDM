import type { MerapiReportBundle } from '../../shared/types/merapi'

export type TtsSpeed = 'normal' | 'slow'
export type TtsStatus = 'idle' | 'playing' | 'paused'

export function buildMerapiNarrationText(bundle: MerapiReportBundle): string {
  const { official, explanation } = bundle
  const pointsNarration = explanation.points
    .map((point, index) => `Poin ${index + 1}, ${point.label}. ${point.text}`)
    .join(' ')

  return [
    `${official.volcanoName}.`,
    `Status resmi saat ini: ${official.activityStatusLabel}.`,
    `Potensi bahaya resmi: ${official.hazardPotential}.`,
    `Rekomendasi resmi PVMBG: ${official.recommendations}.`,
    `Penjelasan bahasa sederhana: ${pointsNarration}`,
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
        'Suara TTS bawaan tidak tersedia di peramban ini. Anda tetap dapat membaca seluruh laporan menggunakan screen reader.'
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
      statusMessage.value =
        'Paket suara bahasa Indonesia (id-ID) tidak ditemukan di perangkat ini. Pemutaran TTS akan memakai suara bawaan atau gunakan screen reader perangkat.'
    } else if (!statusMessage.value) {
      statusMessage.value = 'Audio siap diputar secara manual saat Anda menekan tombol Putar Ringkasan.'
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
        'Suara TTS bawaan tidak didukung di peramban ini. Silakan baca melalui screen reader.'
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
        'Pembacaan audio tidak dapat dimulai. Anda dapat tetap menggunakan screen reader perangkat.'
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
