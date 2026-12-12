import { playNetraEarcon } from '../utils/netraSound'

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

export function formatIndonesianSpeechText(raw: string): string {
  if (!raw) return ''
  let text = raw.trim()

  // Convert ISO dates (YYYY-MM-DD) into natural Indonesian dates
  text = text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_m, y, mo, d) => {
    const monthName = INDONESIAN_MONTHS[Number(mo) - 1]
    return monthName ? `${Number(d)} ${monthName} ${y}` : `${d} ${mo} ${y}`
  })

  // Convert time ranges like 00:00–06:00 WIB (including optional preceding "pukul")
  text = text.replace(
    /(?:pukul\s+)?\b(\d{1,2})[:.](\d{2})\s*[–-]\s*(?:pukul\s+)?(\d{1,2})[:.](\d{2})(?:\s*WIB)?\b/gi,
    (_m, h1, m1, h2, m2) => {
      const start = Number(m1) === 0 ? `pukul ${Number(h1)}` : `pukul ${Number(h1)} lewat ${Number(m1)}`
      const end = Number(m2) === 0 ? `pukul ${Number(h2)}` : `pukul ${Number(h2)} lewat ${Number(m2)}`
      return `${start} sampai ${end} waktu Indonesia barat`
    }
  )

  // Convert timestamps like 06:00 WIB or pukul 06.15 WIB
  text = text.replace(/(?:\bpukul\s+)?\b(\d{1,2})[:.](\d{2})\s*WIB\b/gi, (_m, hh, mm) => {
    return Number(mm) === 0
      ? `pukul ${Number(hh)} waktu Indonesia barat`
      : `pukul ${Number(hh)} lewat ${Number(mm)} waktu Indonesia barat`
  })

  // Expand abbreviations & Roman volcano levels so TTS won't spell letters stiffly
  text = text
    .replace(/\bLevel\s+IV\s*\(([^)]+)\)/gi, 'Level empat, yaitu $1')
    .replace(/\bLevel\s+III\s*\(([^)]+)\)/gi, 'Level tiga, yaitu $1')
    .replace(/\bLevel\s+II\s*\(([^)]+)\)/gi, 'Level dua, yaitu $1')
    .replace(/\bLevel\s+I\s*\(([^)]+)\)/gi, 'Level satu, yaitu $1')
    .replace(/\bLevel\s+IV\b/gi, 'Level empat')
    .replace(/\bLevel\s+III\b/gi, 'Level tiga')
    .replace(/\bLevel\s+II\b/gi, 'Level dua')
    .replace(/\bLevel\s+I\b/gi, 'Level satu')
    .replace(/\bMAGMA\b/g, 'Magma')
    .replace(/\bDILARANG\b/g, 'dilarang')
    .replace(/\bAPG\b/g, 'awan panas guguran')
    .replace(/\bWIB\b/g, 'waktu Indonesia barat')
    .replace(/(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)/g, '$1 sampai $2')
    .replace(/(\d+(?:[.,]\d+)?)\s?km\b/gi, '$1 kilometer')
    .replace(/(\d+(?:[.,]\d+)?)\s?mm\b/gi, '$1 milimeter')
    .replace(/(\d+(?:[.,]\d+)?)\s?m\b/gi, '$1 meter')
    .replace(/°C\b/g, ' derajat Celsius')
    .replace(/%/g, ' persen')
    .replace(/;/g, ',')
    .replace(/\s*·\s*/g, ', ')
    .replace(/([a-zA-Z])\/([a-zA-Z])/g, '$1 atau $2')
    .replace(/\s+/g, ' ')
    .trim()

  return text
}

export function pickBestIndonesianVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  const candidates = voices.filter((v) => {
    const lang = (v.lang || '').toLowerCase()
    const name = (v.name || '').toLowerCase()
    return (
      lang.startsWith('id') ||
      lang.startsWith('in-id') ||
      lang.startsWith('in_id') ||
      name.includes('indonesia')
    )
  })

  if (candidates.length === 0) return null

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = (v.name || '').toLowerCase()
    const lang = (v.lang || '').toLowerCase()
    let score = 0
    if (name.includes('natural') || name.includes('neural') || name.includes('online')) score += 120
    if (name.includes('gadis')) score += 90
    if (name.includes('google')) score += 85
    if (name.includes('damayanti')) score += 75
    if (name.includes('ardi')) score += 50
    if (name.includes('andika')) score -= 20
    if (lang === 'id-id' || lang === 'id_id') score += 30
    if (!v.localService) score += 10
    return score
  }

  return [...candidates].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null
}

function splitSpeechChunks(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  if (sentences.length === 0) return text ? [text] : []

  const chunks: string[] = []
  let buffer = ''
  for (const s of sentences) {
    if (!buffer) {
      buffer = s
    } else if (buffer.length + s.length + 1 <= 200) {
      buffer = `${buffer} ${s}`
    } else {
      chunks.push(buffer)
      buffer = s
    }
  }
  if (buffer) chunks.push(buffer)
  return chunks
}

export function useTts() {
  const isSupported = ref(false)
  const hasIndonesianVoice = ref(true)
  const selectedVoiceName = ref('')
  const isSpeaking = ref(false)
  const isPaused = ref(false)
  const lastScript = ref('')
  const statusText = ref('')
  const elapsedSeconds = ref(0)
  const estimatedDurationSeconds = ref(0)

  const { settings, updateSetting } = useAccessibility()

  let progressTimer: ReturnType<typeof setInterval> | null = null
  let chunkPauseTimer: ReturnType<typeof setTimeout> | null = null
  let playbackSessionId = 0

  function clearTimers() {
    if (progressTimer !== null) {
      clearInterval(progressTimer)
      progressTimer = null
    }
    if (chunkPauseTimer !== null) {
      clearTimeout(chunkPauseTimer)
      chunkPauseTimer = null
    }
  }

  function estimateSecondsForText(text: string): number {
    const friendly = formatIndonesianSpeechText(text)
    const cleanLen = friendly.length
    if (cleanLen === 0) return 0
    const charsPerSec = settings.value.ttsRate === 'slow' ? 10.5 : 13.0
    return Math.max(4, Math.round(cleanLen / charsPerSec))
  }

  function setPreviewScript(text: string) {
    lastScript.value = text
    if (!isSpeaking.value) {
      estimatedDurationSeconds.value = estimateSecondsForText(text)
    }
  }

  function startProgressTimer() {
    if (progressTimer !== null) {
      clearInterval(progressTimer)
    }
    progressTimer = setInterval(() => {
      if (!isSpeaking.value || isPaused.value) return
      if (elapsedSeconds.value < estimatedDurationSeconds.value) {
        elapsedSeconds.value += 1
      }
    }, 1000)
  }

  const progressPercent = computed(() => {
    if (estimatedDurationSeconds.value <= 0) return 0
    return Math.min(
      100,
      Math.round((elapsedSeconds.value / estimatedDurationSeconds.value) * 100)
    )
  })

  function refreshCapabilities() {
    if (!import.meta.client || !('speechSynthesis' in window)) {
      isSupported.value = false
      hasIndonesianVoice.value = false
      selectedVoiceName.value = ''
      return
    }
    isSupported.value = true
    const voices = window.speechSynthesis.getVoices()
    if (voices.length > 0) {
      const best = pickBestIndonesianVoice(voices)
      hasIndonesianVoice.value = Boolean(best)
      selectedVoiceName.value = best?.name || ''
    }
  }

  if (import.meta.client) {
    refreshCapabilities()
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = refreshCapabilities
    }
  }

  function speak(text: string) {
    lastScript.value = text
    const friendlyText = formatIndonesianSpeechText(text)
    estimatedDurationSeconds.value = estimateSecondsForText(text)
    elapsedSeconds.value = 0

    if (!settings.value.ttsEnabled) {
      statusText.value = 'Pembacaan suara sedang dinonaktifkan di Pengaturan Aksesibilitas.'
      return
    }
    if (!import.meta.client || !('speechSynthesis' in window)) {
      statusText.value =
        'Suara browser tidak tersedia di perangkat ini. Gunakan screen reader TalkBack atau VoiceOver.'
      return
    }

    clearTimers()
    playbackSessionId += 1
    const activeSession = playbackSessionId

    window.speechSynthesis.cancel()

    const chunks = splitSpeechChunks(friendlyText)
    if (chunks.length === 0) return

    const voices = window.speechSynthesis.getVoices()
    const bestVoice = pickBestIndonesianVoice(voices)
    if (bestVoice) {
      selectedVoiceName.value = bestVoice.name
    }

    const totalChars = friendlyText.length || 1
    let spokenCharsBeforeChunk = 0

    const speakChunkAt = (index: number) => {
      if (activeSession !== playbackSessionId) return
      if (index >= chunks.length) {
        clearTimers()
        isSpeaking.value = false
        isPaused.value = false
        elapsedSeconds.value = estimatedDurationSeconds.value
        statusText.value = 'Pembacaan informasi selesai.'
        return
      }

      const chunkText = chunks[index] || ''
      const utterance = new SpeechSynthesisUtterance(chunkText)
      utterance.lang = bestVoice?.lang || 'id-ID'
      utterance.rate = settings.value.ttsRate === 'slow' ? 0.82 : 0.95
      utterance.pitch = 1.03

      if (bestVoice) {
        utterance.voice = bestVoice
      }

      utterance.onstart = () => {
        if (activeSession !== playbackSessionId) return
        if (index === 0) {
          isSpeaking.value = true
          isPaused.value = false
          statusText.value = 'Memutar penjelasan audio Gunung Merapi.'
          startProgressTimer()
        }
      }

      utterance.onboundary = (event) => {
        if (activeSession !== playbackSessionId) return
        if (typeof event.charIndex === 'number') {
          const totalSoFar = spokenCharsBeforeChunk + event.charIndex
          const ratio = Math.min(1, Math.max(0, totalSoFar / totalChars))
          elapsedSeconds.value = Math.round(ratio * estimatedDurationSeconds.value)
        }
      }

      utterance.onpause = () => {
        if (activeSession !== playbackSessionId) return
        isPaused.value = true
        statusText.value = 'Audio dijeda sementara.'
      }

      utterance.onresume = () => {
        if (activeSession !== playbackSessionId) return
        isPaused.value = false
        statusText.value = 'Melanjutkan pembacaan audio.'
      }

      utterance.onend = () => {
        if (activeSession !== playbackSessionId) return
        spokenCharsBeforeChunk += chunkText.length + 1
        chunkPauseTimer = setTimeout(() => {
          speakChunkAt(index + 1)
        }, 120)
      }

      utterance.onerror = () => {
        if (activeSession !== playbackSessionId) return
        clearTimers()
        isSpeaking.value = false
        isPaused.value = false
        statusText.value =
          'Gagal memutar suara browser. Silakan gunakan screen reader perangkat Anda.'
      }

      window.speechSynthesis.speak(utterance)
    }

    speakChunkAt(0)
  }

  function togglePause() {
    if (!import.meta.client || !('speechSynthesis' in window) || !isSpeaking.value) return
    if (isPaused.value) {
      playNetraEarcon('tap')
      window.speechSynthesis.resume()
    } else {
      playNetraEarcon('listen_stop')
      window.speechSynthesis.pause()
    }
  }

  function stop() {
    playbackSessionId += 1
    clearTimers()
    if (!import.meta.client || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    isSpeaking.value = false
    isPaused.value = false
    elapsedSeconds.value = 0
    statusText.value = 'Audio dihentikan.'
  }

  function replay() {
    if (lastScript.value) {
      speak(lastScript.value)
    }
  }

  function setSpeed(speed: 'normal' | 'slow') {
    updateSetting('ttsRate', speed, `Kecepatan suara diatur ke ${speed === 'slow' ? 'Pelan' : 'Normal'}.`)
  }

  function speakQuickCue(cueText: string) {
    const clean = formatIndonesianSpeechText(cueText)
    if (!clean || !settings.value.ttsEnabled) return
    if (!import.meta.client || !('speechSynthesis' in window)) return

    playbackSessionId += 1
    clearTimers()
    window.speechSynthesis.cancel()

    const utterance = new SpeechSynthesisUtterance(clean)
    const voices = window.speechSynthesis.getVoices()
    const bestVoice = pickBestIndonesianVoice(voices)
    utterance.lang = bestVoice?.lang || 'id-ID'
    utterance.rate = settings.value.ttsRate === 'slow' ? 0.85 : 1.0
    utterance.pitch = 1.04
    if (bestVoice) {
      utterance.voice = bestVoice
    }

    utterance.onend = () => {
      isSpeaking.value = false
      isPaused.value = false
    }
    utterance.onerror = () => {
      isSpeaking.value = false
      isPaused.value = false
    }

    window.speechSynthesis.speak(utterance)
  }

  onBeforeUnmount(() => {
    stop()
  })

  return {
    isSupported,
    hasIndonesianVoice,
    selectedVoiceName,
    isSpeaking,
    isPaused,
    statusText,
    elapsedSeconds,
    estimatedDurationSeconds,
    progressPercent,
    ttsRate: computed(() => settings.value.ttsRate),
    setPreviewScript,
    speak,
    speakQuickCue,
    togglePause,
    stop,
    replay,
    setSpeed,
  }
}

