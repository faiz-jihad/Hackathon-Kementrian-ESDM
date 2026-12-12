import { DEFAULT_EDGE_TTS_VOICE } from '../../shared/constants/merapi.ts'
import type {
  EdgeTtsVoiceId,
  MerapiReportBundle,
  MerapiTtsRequestPayload
} from '../../shared/types/merapi'
import {
  buildMerapiSpeechChunks,
  buildMerapiSpeechText,
  computeTtsTextHash,
  pickPreferredIndonesianVoice
} from '../utils/indonesianTts.ts'
import { loadTtsAudioCache, saveTtsAudioCache } from './useMerapiDb.ts'

export type TtsSpeed = 'normal' | 'slow'
export type TtsStatus = 'idle' | 'loading' | 'playing' | 'paused'
export type TtsEngine = 'edge-audio' | 'web-speech' | null

interface PreloadedAudioEntry {
  reportId: string
  textHash: string
  audioBuffer: ArrayBuffer
  mimeType: string
}

interface InFlightPreloadEntry {
  reportId: string
  textHash: string
  controller: AbortController
  promise: Promise<ArrayBuffer | null>
}

const TTS_FETCH_TIMEOUT_MS = 12_000
const UNSUPPORTED_MESSAGE =
  'Layanan audio sedang tidak tersedia saat ini. Gunakan screen reader untuk membaca laporan.'
const PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE =
  'Layanan audio utama sedang tidak tersedia. Membacakan menggunakan suara perangkat.'
const OFFLINE_FALLBACK_MESSAGE =
  'Perangkat sedang offline. Membacakan menggunakan suara perangkat.'

function isMediaAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export function useMerapiTts() {
  const isSupported = ref(false)
  const voicesLoaded = ref(false)
  const hasIndonesianVoice = ref(false)
  const activeEngine = ref<TtsEngine>(null)
  const hasStartedPlayback = ref(false)
  const status = ref<TtsStatus>('idle')
  const speed = ref<TtsSpeed>('normal')
  const statusMessage = ref('')

  const voiceId: EdgeTtsVoiceId = DEFAULT_EDGE_TTS_VOICE

  let isUnmounted = false
  let allVoices: SpeechSynthesisVoice[] = []
  let indonesianVoiceURIs = new Set<string>()
  let activeVoice: SpeechSynthesisVoice | null = null
  let activeUtterance: SpeechSynthesisUtterance | null = null
  let activeChunks: string[] = []
  let currentChunkIndex = 0
  let activeReportId: string | null = null
  let activeBundle: MerapiReportBundle | null = null
  let playbackGeneration = 0
  let preloadGeneration = 0
  let retriedLocalFallbackForChunk = false

  let audioElement: HTMLAudioElement | null = null
  let activeAudioObjectUrl: string | null = null
  let activeAudioReportId: string | null = null
  let activeAudioTextHash: string | null = null
  let activeFetchController: AbortController | null = null

  let preloadedAudio: PreloadedAudioEntry | null = null
  let inFlightPreload: InFlightPreloadEntry | null = null

  function hasSpeechSynthesis(): boolean {
    return import.meta.client && 'speechSynthesis' in window
  }

  function hasHtmlAudio(): boolean {
    return import.meta.client && typeof Audio !== 'undefined'
  }

  function clearAudioElement(): void {
    if (audioElement) {
      audioElement.onplay = null
      audioElement.onpause = null
      audioElement.onended = null
      audioElement.onerror = null
      try {
        audioElement.pause()
        audioElement.removeAttribute('src')
        audioElement.load()
      } catch {
        // Ignore cleanup errors on detached audio elements.
      }
      audioElement = null
    }
    if (activeAudioObjectUrl) {
      URL.revokeObjectURL(activeAudioObjectUrl)
      activeAudioObjectUrl = null
    }
    activeAudioReportId = null
    activeAudioTextHash = null
  }

  function abortInFlightFetch(): void {
    if (activeFetchController) {
      activeFetchController.abort()
      activeFetchController = null
    }
  }

  function abortInFlightPreload(): void {
    if (inFlightPreload) {
      inFlightPreload.controller.abort()
      inFlightPreload = null
    }
  }

  function refreshVoices(): void {
    const canAudio = hasHtmlAudio()
    const canSpeech = hasSpeechSynthesis()

    if (!canAudio && !canSpeech) {
      isSupported.value = false
      voicesLoaded.value = false
      hasIndonesianVoice.value = false
      indonesianVoiceURIs = new Set()
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    isSupported.value = true
    if (!canSpeech) {
      voicesLoaded.value = false
      hasIndonesianVoice.value = false
      indonesianVoiceURIs = new Set()
      return
    }

    const voices = window.speechSynthesis.getVoices()
    allVoices = voices

    if (voices.length > 0) {
      voicesLoaded.value = true
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    const picked = pickPreferredIndonesianVoice(voices, { isOnline })

    indonesianVoiceURIs = new Set(picked.indonesianVoices.map((voice) => voice.voiceURI))
    hasIndonesianVoice.value = picked.indonesianVoices.length > 0
    activeVoice = picked.voice
  }

  function handleConnectivityChange(): void {
    if (status.value === 'idle') {
      refreshVoices()
    }
  }

  function stop(): void {
    playbackGeneration += 1
    abortInFlightFetch()
    clearAudioElement()
    activeUtterance = null
    activeChunks = []
    currentChunkIndex = 0
    activeReportId = null
    activeBundle = null
    retriedLocalFallbackForChunk = false
    if (hasSpeechSynthesis()) {
      window.speechSynthesis.cancel()
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
    }
    hasStartedPlayback.value = false
    activeEngine.value = null
    status.value = 'idle'
    if (isSupported.value) {
      statusMessage.value = ''
    }
  }

  async function fetchEdgeAudioBuffer(
    speechText: string,
    reportId: string,
    controller: AbortController
  ): Promise<ArrayBuffer | null> {
    const timeoutId = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS)
    const payload: MerapiTtsRequestPayload = {
      text: speechText,
      voice: voiceId,
      reportId
    }

    try {
      const response = await fetch('/api/merapi/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      })

      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      if (!response.ok || !contentType.startsWith('audio/')) {
        return null
      }

      const audioBuffer = await response.arrayBuffer()
      if (audioBuffer.byteLength === 0) {
        return null
      }
      return audioBuffer
    } catch {
      return null
    } finally {
      window.clearTimeout(timeoutId)
    }
  }

  /** Silently prefetch and cache neural Indonesian audio for Mode Netra without auto-playing. */
  async function preload(bundle: MerapiReportBundle): Promise<void> {
    if (isUnmounted || !import.meta.client || !hasHtmlAudio()) {
      return
    }

    const reportId = bundle.official.reportId
    const speechText = buildMerapiSpeechText(bundle)
    if (!speechText) {
      return
    }

    const textHash = computeTtsTextHash(speechText)

    if (
      preloadedAudio &&
      preloadedAudio.reportId === reportId &&
      preloadedAudio.textHash === textHash
    ) {
      return
    }

    if (
      inFlightPreload &&
      inFlightPreload.reportId === reportId &&
      inFlightPreload.textHash === textHash
    ) {
      await inFlightPreload.promise
      return
    }

    const myPreloadGen = ++preloadGeneration
    abortInFlightPreload()

    const controller = new AbortController()
    const promise = (async (): Promise<ArrayBuffer | null> => {
      const cachedAudio = await loadTtsAudioCache(voiceId, reportId, textHash)
      if (isUnmounted || myPreloadGen !== preloadGeneration || controller.signal.aborted) {
        return null
      }
      if (cachedAudio) {
        preloadedAudio = {
          reportId,
          textHash,
          audioBuffer: cachedAudio.audioBuffer,
          mimeType: cachedAudio.mimeType
        }
        return cachedAudio.audioBuffer
      }

      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
      if (!isOnline) {
        return null
      }

      const audioBuffer = await fetchEdgeAudioBuffer(speechText, reportId, controller)
      if (
        !audioBuffer ||
        isUnmounted ||
        myPreloadGen !== preloadGeneration ||
        controller.signal.aborted
      ) {
        return null
      }

      preloadedAudio = {
        reportId,
        textHash,
        audioBuffer,
        mimeType: 'audio/mpeg'
      }
      void saveTtsAudioCache({
        reportId,
        voice: voiceId,
        textHash,
        mimeType: 'audio/mpeg',
        audioBuffer,
        cachedAtIso: new Date().toISOString()
      })
      return audioBuffer
    })().finally(() => {
      if (inFlightPreload?.controller === controller) {
        inFlightPreload = null
      }
    })

    inFlightPreload = {
      reportId,
      textHash,
      controller,
      promise
    }

    await promise
  }

  function speakChunkAt(index: number, generation: number): void {
    if (isUnmounted || !hasSpeechSynthesis()) {
      activeUtterance = null
      statusMessage.value = UNSUPPORTED_MESSAGE
      activeEngine.value = null
      status.value = 'idle'
      return
    }

    if (generation !== playbackGeneration) {
      return
    }

    if (index < 0 || index >= activeChunks.length) {
      activeUtterance = null
      status.value = 'idle'
      activeEngine.value = null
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
    // Keep a strong reference so Chromium GC does not collect the utterance and drop onend.
    activeUtterance = utterance

    utterance.onstart = () => {
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      status.value = 'playing'
    }

    utterance.onpause = () => {
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      status.value = 'paused'
    }

    utterance.onresume = () => {
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      status.value = 'playing'
    }

    utterance.onend = () => {
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      retriedLocalFallbackForChunk = false
      if (index + 1 < activeChunks.length) {
        speakChunkAt(index + 1, generation)
      } else {
        activeUtterance = null
        status.value = 'idle'
        activeEngine.value = null
        activeChunks = []
        currentChunkIndex = 0
        statusMessage.value = 'Pembacaan ringkasan selesai.'
      }
    }

    utterance.onerror = (event) => {
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      if (event.error === 'canceled' || event.error === 'interrupted') {
        return
      }

      if (activeVoice && !activeVoice.localService && !retriedLocalFallbackForChunk) {
        const localFallback = allVoices.find(
          (voice) => voice.localService && indonesianVoiceURIs.has(voice.voiceURI)
        )
        if (localFallback) {
          retriedLocalFallbackForChunk = true
          activeVoice = localFallback
          const nextGeneration = ++playbackGeneration
          statusMessage.value = 'Beralih ke suara Bahasa Indonesia lokal.'
          window.speechSynthesis.cancel()
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume()
          }
          speakChunkAt(index, nextGeneration)
          return
        }
      }

      activeUtterance = null
      status.value = 'idle'
      activeEngine.value = null
      activeChunks = []
      currentChunkIndex = 0
      retriedLocalFallbackForChunk = false
      statusMessage.value = UNSUPPORTED_MESSAGE
    }

    activeEngine.value = 'web-speech'
    hasStartedPlayback.value = true
    status.value = 'playing'
    window.speechSynthesis.speak(utterance)
  }

  function startWebSpeechFallback(bundle: MerapiReportBundle, announcement?: string): void {
    if (isUnmounted) {
      return
    }
    clearAudioElement()
    if (!hasSpeechSynthesis()) {
      activeUtterance = null
      activeEngine.value = null
      status.value = 'idle'
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    if (!voicesLoaded.value) {
      refreshVoices()
    }

    const chunks = buildMerapiSpeechChunks(bundle)
    if (chunks.length === 0) {
      activeUtterance = null
      activeEngine.value = null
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
    statusMessage.value = announcement ?? ''

    speakChunkAt(0, generation)
  }

  async function playEdgeAudioBuffer(params: {
    audioBuffer: ArrayBuffer
    mimeType: string
    bundle: MerapiReportBundle
    textHash: string
    generation: number
    announcement: string
  }): Promise<void> {
    if (isUnmounted || params.generation !== playbackGeneration || !hasHtmlAudio()) {
      return
    }

    clearAudioElement()
    const blob = new Blob([params.audioBuffer], { type: params.mimeType || 'audio/mpeg' })
    const objectUrl = URL.createObjectURL(blob)
    const targetAudio = new Audio(objectUrl)
    targetAudio.preload = 'auto'
    targetAudio.volume = 0.85
    targetAudio.playbackRate = speed.value === 'slow' ? 0.82 : 1.0

    audioElement = targetAudio
    activeAudioObjectUrl = objectUrl
    activeAudioReportId = params.bundle.official.reportId
    activeAudioTextHash = params.textHash
    activeReportId = params.bundle.official.reportId
    activeBundle = params.bundle
    activeEngine.value = 'edge-audio'
    hasStartedPlayback.value = true
    status.value = 'playing'
    statusMessage.value = params.announcement

    targetAudio.onplay = () => {
      if (isUnmounted || params.generation !== playbackGeneration || audioElement !== targetAudio) {
        return
      }
      status.value = 'playing'
    }

    targetAudio.onpause = () => {
      if (isUnmounted || params.generation !== playbackGeneration || audioElement !== targetAudio) {
        return
      }
      if (!targetAudio.ended && status.value === 'playing') {
        status.value = 'paused'
      }
    }

    targetAudio.onended = () => {
      if (isUnmounted || params.generation !== playbackGeneration || audioElement !== targetAudio) {
        return
      }
      status.value = 'idle'
      statusMessage.value = 'Pembacaan ringkasan selesai.'
    }

    targetAudio.onerror = () => {
      if (isUnmounted || params.generation !== playbackGeneration || audioElement !== targetAudio) {
        return
      }
      startWebSpeechFallback(params.bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE)
    }

    try {
      await targetAudio.play()
    } catch (err) {
      if (
        isUnmounted ||
        params.generation !== playbackGeneration ||
        audioElement !== targetAudio ||
        activeEngine.value !== 'edge-audio' ||
        status.value !== 'playing' ||
        isMediaAbortError(err)
      ) {
        return
      }
      startWebSpeechFallback(params.bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE)
    }
  }

  async function startHybridPlayback(bundle: MerapiReportBundle): Promise<void> {
    if (isUnmounted) {
      return
    }
    if (!isSupported.value) {
      refreshVoices()
    }
    if (!isSupported.value) {
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    const speechText = buildMerapiSpeechText(bundle)
    if (!speechText) {
      status.value = 'idle'
      statusMessage.value = 'Teks laporan belum tersedia untuk dibacakan.'
      return
    }

    const generation = ++playbackGeneration
    abortInFlightFetch()
    clearAudioElement()
    activeUtterance = null
    if (hasSpeechSynthesis()) {
      window.speechSynthesis.cancel()
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
    }
    activeChunks = []
    currentChunkIndex = 0
    activeReportId = bundle.official.reportId
    activeBundle = bundle

    if (!hasHtmlAudio()) {
      startWebSpeechFallback(bundle)
      return
    }

    const reportId = bundle.official.reportId
    const textHash = computeTtsTextHash(speechText)

    if (
      preloadedAudio &&
      preloadedAudio.reportId === reportId &&
      preloadedAudio.textHash === textHash
    ) {
      await playEdgeAudioBuffer({
        audioBuffer: preloadedAudio.audioBuffer,
        mimeType: preloadedAudio.mimeType,
        bundle,
        textHash,
        generation,
        announcement: ''
      })
      return
    }

    if (
      inFlightPreload &&
      inFlightPreload.reportId === reportId &&
      inFlightPreload.textHash === textHash
    ) {
      status.value = 'loading'
      activeEngine.value = 'edge-audio'
      statusMessage.value = 'Menyiapkan audio Bahasa Indonesia...'

      const preloadedBuffer = await inFlightPreload.promise
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      if (preloadedBuffer) {
        await playEdgeAudioBuffer({
          audioBuffer: preloadedBuffer,
          mimeType: 'audio/mpeg',
          bundle,
          textHash,
          generation,
          announcement: ''
        })
        return
      }

      startWebSpeechFallback(bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE)
      return
    }

    const cachedAudio = await loadTtsAudioCache(voiceId, reportId, textHash)
    if (isUnmounted || generation !== playbackGeneration) {
      return
    }

    if (cachedAudio) {
      preloadedAudio = {
        reportId,
        textHash,
        audioBuffer: cachedAudio.audioBuffer,
        mimeType: cachedAudio.mimeType
      }
      await playEdgeAudioBuffer({
        audioBuffer: cachedAudio.audioBuffer,
        mimeType: cachedAudio.mimeType,
        bundle,
        textHash,
        generation,
        announcement: ''
      })
      return
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    if (!isOnline) {
      startWebSpeechFallback(bundle, OFFLINE_FALLBACK_MESSAGE)
      return
    }

    status.value = 'loading'
    activeEngine.value = 'edge-audio'
    statusMessage.value = 'Menyiapkan audio Bahasa Indonesia...'

    const controller = new AbortController()
    activeFetchController = controller

    try {
      const audioBuffer = await fetchEdgeAudioBuffer(speechText, reportId, controller)
      if (isUnmounted || generation !== playbackGeneration) {
        return
      }
      if (!audioBuffer) {
        startWebSpeechFallback(bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE)
        return
      }

      preloadedAudio = {
        reportId,
        textHash,
        audioBuffer,
        mimeType: 'audio/mpeg'
      }
      void saveTtsAudioCache({
        reportId,
        voice: voiceId,
        textHash,
        mimeType: 'audio/mpeg',
        audioBuffer,
        cachedAtIso: new Date().toISOString()
      })

      await playEdgeAudioBuffer({
        audioBuffer,
        mimeType: 'audio/mpeg',
        bundle,
        textHash,
        generation,
        announcement: ''
      })
    } finally {
      if (activeFetchController === controller) {
        activeFetchController = null
      }
    }
  }

  function play(bundle: MerapiReportBundle): void {
    if (isUnmounted || status.value === 'loading') {
      return
    }

    if (
      status.value === 'paused' &&
      activeReportId === bundle.official.reportId &&
      (activeEngine.value === 'edge-audio'
        ? audioElement !== null
        : activeChunks.length > 0)
    ) {
      togglePauseResume()
      return
    }

    void startHybridPlayback(bundle)
  }

  function togglePauseResume(): void {
    if (isUnmounted || !import.meta.client || status.value === 'idle' || status.value === 'loading') {
      return
    }

    if (activeEngine.value === 'edge-audio' && audioElement) {
      const targetAudio = audioElement
      const generation = playbackGeneration

      if (status.value === 'playing') {
        targetAudio.pause()
        status.value = 'paused'
        statusMessage.value = 'Pembacaan audio dijeda.'
        return
      }

      if (status.value === 'paused') {
        targetAudio.playbackRate = speed.value === 'slow' ? 0.82 : 1.0
        status.value = 'playing'
        statusMessage.value = ''
        void targetAudio.play().catch((err) => {
          if (
            isUnmounted ||
            generation !== playbackGeneration ||
            audioElement !== targetAudio ||
            activeEngine.value !== 'edge-audio' ||
            status.value !== 'playing' ||
            isMediaAbortError(err)
          ) {
            return
          }
          if (activeBundle) {
            startWebSpeechFallback(activeBundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE)
          }
        })
        return
      }
    }

    if (!hasSpeechSynthesis()) {
      return
    }

    if (status.value === 'playing') {
      window.speechSynthesis.pause()
      status.value = 'paused'
      statusMessage.value = 'Pembacaan audio dijeda.'
      return
    }

    if (status.value === 'paused') {
      if (window.speechSynthesis.paused && window.speechSynthesis.speaking) {
        window.speechSynthesis.resume()
        status.value = 'playing'
        statusMessage.value = ''
        return
      }

      if (activeChunks.length > 0) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume()
        }
        statusMessage.value = ''
        speakChunkAt(currentChunkIndex, generation)
        return
      }

      if (activeBundle) {
        startWebSpeechFallback(activeBundle, '')
        return
      }

      status.value = 'idle'
      activeEngine.value = null
    }
  }

  function replay(bundle: MerapiReportBundle): void {
    if (isUnmounted || status.value === 'loading') {
      return
    }

    const speechText = buildMerapiSpeechText(bundle)
    const textHash = computeTtsTextHash(speechText)
    if (
      audioElement &&
      activeAudioReportId === bundle.official.reportId &&
      activeAudioTextHash === textHash
    ) {
      const targetAudio = audioElement
      const generation = playbackGeneration
      targetAudio.currentTime = 0
      targetAudio.playbackRate = speed.value === 'slow' ? 0.82 : 1.0
      activeEngine.value = 'edge-audio'
      hasStartedPlayback.value = true
      status.value = 'playing'
      statusMessage.value = ''
      void targetAudio.play().catch((err) => {
        if (
          isUnmounted ||
          generation !== playbackGeneration ||
          audioElement !== targetAudio ||
          status.value !== 'playing' ||
          isMediaAbortError(err)
        ) {
          return
        }
        void startHybridPlayback(bundle)
      })
      return
    }

    void startHybridPlayback(bundle)
  }

  function setSpeed(nextSpeed: TtsSpeed, currentBundle?: MerapiReportBundle): void {
    if (isUnmounted || !isSupported.value) {
      return
    }
    speed.value = nextSpeed
    const speedLabel = nextSpeed === 'slow' ? 'Pelan' : 'Normal'

    if (activeEngine.value === 'edge-audio' && audioElement) {
      audioElement.playbackRate = nextSpeed === 'slow' ? 0.82 : 1.0
      statusMessage.value =
        status.value === 'paused'
          ? `Kecepatan baca diatur ke ${speedLabel}. Tekan Lanjutkan untuk meneruskan.`
          : ''
      return
    }

    if (status.value === 'playing') {
      if (activeChunks.length > 0 && hasSpeechSynthesis()) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume()
        }
        statusMessage.value = ''
        speakChunkAt(currentChunkIndex, generation)
        return
      }
      if (currentBundle) {
        startWebSpeechFallback(currentBundle, '')
        return
      }
    }

    if (status.value === 'paused' && hasSpeechSynthesis()) {
      playbackGeneration += 1
      window.speechSynthesis.cancel()
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
      status.value = 'paused'
      statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}. Tekan Lanjutkan untuk meneruskan.`
      return
    }

    statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}.`
  }

  onMounted(() => {
    if (!import.meta.client) {
      return
    }
    isUnmounted = false
    refreshVoices()
    if (hasSpeechSynthesis()) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    }
    window.addEventListener('online', handleConnectivityChange)
    window.addEventListener('offline', handleConnectivityChange)
    window.addEventListener('pagehide', stop)
    window.addEventListener('beforeunload', stop)
  })

  onBeforeUnmount(() => {
    isUnmounted = true
    preloadGeneration += 1
    abortInFlightPreload()
    preloadedAudio = null
    stop()
    if (!import.meta.client) {
      return
    }
    if (hasSpeechSynthesis()) {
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
    activeEngine,
    hasStartedPlayback,
    status,
    speed,
    statusMessage,
    preload,
    play,
    togglePauseResume,
    replay,
    stop,
    setSpeed
  }
}
