import {
  DEFAULT_EDGE_TTS_VOICE,
  EMPTY_OPTIONAL_TEXT
} from '../../shared/constants/merapi.ts'
import type {
  EdgeTtsVoiceId,
  MerapiReportBundle,
  SimplifiedPoint
} from '../../shared/types/merapi'
import {
  buildMerapiSpeechChunks,
  buildMerapiSpeechText,
  computeTtsTextHash,
  pickPreferredIndonesianVoice
} from '../utils/indonesianTts.ts'
import { loadTtsAudioCache, saveTtsAudioCache } from './useMerapiDb.ts'
import { hasSimplifiedGuidancePoints } from './useOfficialReportPresentation.ts'

export type TtsSpeed = 'normal' | 'slow'
export type TtsStatus = 'idle' | 'loading' | 'playing' | 'paused'
export type TtsEngine = 'edge-audio' | 'web-speech' | null

export interface TtsVoiceOption {
  voiceURI: string
  name: string
  lang: string
  localService: boolean
}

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

const VOICE_STORAGE_KEY = 'ima_tts_voice_uri_v1'
const TTS_FETCH_TIMEOUT_MS = 12_000
const UNSUPPORTED_MESSAGE =
  'Layanan audio sedang tidak tersedia saat ini. Gunakan screen reader untuk membaca laporan.'
const PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE =
  'Layanan audio utama sedang tidak tersedia. Membacakan menggunakan suara perangkat.'
const OFFLINE_FALLBACK_MESSAGE =
  'Perangkat sedang offline. Membacakan menggunakan suara perangkat.'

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

function readStoredString(key: string): string {
  if (!import.meta.client) {
    return ''
  }
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function useMerapiTts() {
  const isSupported = ref(false)
  const voicesLoaded = ref(false)
  const hasIndonesianVoice = ref(false)
  const indonesianVoices = ref<TtsVoiceOption[]>([])
  const selectedVoiceURI = ref('')
  const activeEngine = ref<TtsEngine>(null)
  const status = ref<TtsStatus>('idle')
  const speed = ref<TtsSpeed>('normal')
  const statusMessage = ref('')

  const voiceId: EdgeTtsVoiceId = DEFAULT_EDGE_TTS_VOICE

  let allVoices: SpeechSynthesisVoice[] = []
  let activeVoice: SpeechSynthesisVoice | null = null
  let activeChunks: string[] = []
  let currentChunkIndex = 0
  let activeReportId: string | null = null
  let activeBundle: MerapiReportBundle | null = null
  let playbackGeneration = 0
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
      indonesianVoices.value = []
      statusMessage.value = UNSUPPORTED_MESSAGE
      return
    }

    isSupported.value = true
    if (!canSpeech) {
      voicesLoaded.value = false
      hasIndonesianVoice.value = false
      indonesianVoices.value = []
      return
    }

    const voices = window.speechSynthesis.getVoices()
    allVoices = voices

    if (voices.length > 0) {
      voicesLoaded.value = true
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    const preferredURI = selectedVoiceURI.value || readStoredString(VOICE_STORAGE_KEY)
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
    abortInFlightFetch()
    clearAudioElement()
    activeChunks = []
    currentChunkIndex = 0
    activeReportId = null
    activeBundle = null
    retriedLocalFallbackForChunk = false
    if (hasSpeechSynthesis()) {
      window.speechSynthesis.cancel()
    }
    activeEngine.value = null
    status.value = 'idle'
  }

  async function fetchEdgeAudioBuffer(
    speechText: string,
    reportId: string,
    controller: AbortController
  ): Promise<ArrayBuffer | null> {
    const timeoutId = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS)
    try {
      const response = await fetch('/api/merapi/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: speechText,
          voice: voiceId,
          reportId
        }),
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
    if (!import.meta.client || !hasHtmlAudio()) {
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

    abortInFlightPreload()

    const cachedAudio = await loadTtsAudioCache(voiceId, reportId, textHash)
    if (cachedAudio) {
      preloadedAudio = {
        reportId,
        textHash,
        audioBuffer: cachedAudio.audioBuffer,
        mimeType: cachedAudio.mimeType
      }
      return
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    if (!isOnline) {
      return
    }

    const controller = new AbortController()
    const promise = (async (): Promise<ArrayBuffer | null> => {
      const audioBuffer = await fetchEdgeAudioBuffer(speechText, reportId, controller)
      if (!audioBuffer || controller.signal.aborted) {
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
    if (!hasSpeechSynthesis()) {
      statusMessage.value = UNSUPPORTED_MESSAGE
      activeEngine.value = null
      status.value = 'idle'
      return
    }

    if (generation !== playbackGeneration) {
      return
    }

    if (index < 0 || index >= activeChunks.length) {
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
        activeEngine.value = null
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
          statusMessage.value = 'Beralih ke suara Bahasa Indonesia lokal.'
          window.speechSynthesis.cancel()
          speakChunkAt(index, generation)
          return
        }
      }

      status.value = 'idle'
      activeEngine.value = null
      activeChunks = []
      currentChunkIndex = 0
      retriedLocalFallbackForChunk = false
      statusMessage.value = UNSUPPORTED_MESSAGE
    }

    activeEngine.value = 'web-speech'
    status.value = 'playing'
    window.speechSynthesis.speak(utterance)
  }

  function startWebSpeechFallback(
    bundle: MerapiReportBundle,
    announcement?: string,
    generationOverride?: number
  ): void {
    clearAudioElement()
    if (!hasSpeechSynthesis()) {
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
      activeEngine.value = null
      status.value = 'idle'
      statusMessage.value = 'Teks laporan belum tersedia untuk dibacakan.'
      return
    }

    const generation = generationOverride ?? ++playbackGeneration
    if (generation !== playbackGeneration) {
      return
    }

    window.speechSynthesis.cancel()
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
    }

    activeChunks = chunks
    activeReportId = bundle.official.reportId
    activeBundle = bundle
    retriedLocalFallbackForChunk = false
    statusMessage.value =
      announcement ?? 'Sedang membacakan ringkasan laporan Gunung Merapi.'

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
    if (params.generation !== playbackGeneration || !hasHtmlAudio()) {
      return
    }

    clearAudioElement()
    const blob = new Blob([params.audioBuffer], { type: params.mimeType || 'audio/mpeg' })
    const objectUrl = URL.createObjectURL(blob)
    const audio = new Audio(objectUrl)
    audio.preload = 'auto'
    audio.playbackRate = speed.value === 'slow' ? 0.82 : 1.0

    audioElement = audio
    activeAudioObjectUrl = objectUrl
    activeAudioReportId = params.bundle.official.reportId
    activeAudioTextHash = params.textHash
    activeReportId = params.bundle.official.reportId
    activeBundle = params.bundle
    activeEngine.value = 'edge-audio'
    status.value = 'playing'
    statusMessage.value = params.announcement

    audio.onplay = () => {
      if (params.generation !== playbackGeneration) {
        return
      }
      status.value = 'playing'
    }

    audio.onpause = () => {
      if (params.generation !== playbackGeneration) {
        return
      }
      if (!audio.ended && status.value === 'playing') {
        status.value = 'paused'
      }
    }

    audio.onended = () => {
      if (params.generation !== playbackGeneration) {
        return
      }
      status.value = 'idle'
      statusMessage.value = 'Pembacaan ringkasan selesai.'
    }

    audio.onerror = () => {
      if (params.generation !== playbackGeneration) {
        return
      }
      startWebSpeechFallback(
        params.bundle,
        PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE,
        params.generation
      )
    }

    try {
      await audio.play()
    } catch {
      if (params.generation === playbackGeneration) {
        startWebSpeechFallback(
          params.bundle,
          PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE,
          params.generation
        )
      }
    }
  }

  async function startHybridPlayback(bundle: MerapiReportBundle): Promise<void> {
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
      startWebSpeechFallback(bundle, undefined, generation)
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
        announcement: 'Sedang membacakan ringkasan laporan Gunung Merapi.'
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
      if (generation !== playbackGeneration) {
        return
      }
      if (preloadedBuffer) {
        await playEdgeAudioBuffer({
          audioBuffer: preloadedBuffer,
          mimeType: 'audio/mpeg',
          bundle,
          textHash,
          generation,
          announcement: 'Sedang membacakan ringkasan laporan Gunung Merapi.'
        })
        return
      }

      startWebSpeechFallback(bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE, generation)
      return
    }

    const cachedAudio = await loadTtsAudioCache(voiceId, reportId, textHash)
    if (generation !== playbackGeneration) {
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
        announcement: 'Sedang membacakan ringkasan laporan Gunung Merapi.'
      })
      return
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
    if (!isOnline) {
      startWebSpeechFallback(bundle, OFFLINE_FALLBACK_MESSAGE, generation)
      return
    }

    status.value = 'loading'
    activeEngine.value = 'edge-audio'
    statusMessage.value = 'Menyiapkan audio Bahasa Indonesia...'

    const controller = new AbortController()
    activeFetchController = controller

    try {
      const audioBuffer = await fetchEdgeAudioBuffer(speechText, reportId, controller)
      if (generation !== playbackGeneration) {
        return
      }
      if (!audioBuffer) {
        startWebSpeechFallback(bundle, PRIMARY_UNAVAILABLE_FALLBACK_MESSAGE, generation)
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
        announcement: 'Sedang membacakan ringkasan laporan Gunung Merapi.'
      })
    } finally {
      if (activeFetchController === controller) {
        activeFetchController = null
      }
    }
  }

  function play(bundle: MerapiReportBundle): void {
    if (status.value === 'loading') {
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
    if (!import.meta.client || status.value === 'idle' || status.value === 'loading') {
      return
    }

    if (activeEngine.value === 'edge-audio' && audioElement) {
      if (status.value === 'playing') {
        audioElement.pause()
        status.value = 'paused'
        statusMessage.value = 'Pembacaan audio dijeda.'
        return
      }

      if (status.value === 'paused') {
        audioElement.playbackRate = speed.value === 'slow' ? 0.82 : 1.0
        status.value = 'playing'
        statusMessage.value = 'Melanjutkan pembacaan ringkasan laporan.'
        void audioElement.play().catch(() => {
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
        startWebSpeechFallback(activeBundle, 'Melanjutkan pembacaan ringkasan laporan.')
        return
      }

      status.value = 'idle'
      activeEngine.value = null
    }
  }

  function replay(bundle: MerapiReportBundle): void {
    if (status.value === 'loading') {
      return
    }

    const speechText = buildMerapiSpeechText(bundle)
    const textHash = computeTtsTextHash(speechText)
    if (
      audioElement &&
      activeAudioReportId === bundle.official.reportId &&
      activeAudioTextHash === textHash
    ) {
      audioElement.currentTime = 0
      audioElement.playbackRate = speed.value === 'slow' ? 0.82 : 1.0
      activeEngine.value = 'edge-audio'
      status.value = 'playing'
      statusMessage.value = 'Mengulang pembacaan ringkasan laporan Gunung Merapi.'
      void audioElement.play().catch(() => {
        void startHybridPlayback(bundle)
      })
      return
    }

    void startHybridPlayback(bundle)
  }

  function setSpeed(nextSpeed: TtsSpeed, currentBundle?: MerapiReportBundle): void {
    if (!isSupported.value) {
      return
    }
    speed.value = nextSpeed
    const speedLabel = nextSpeed === 'slow' ? 'Pelan' : 'Normal'

    if (activeEngine.value === 'edge-audio' && audioElement) {
      audioElement.playbackRate = nextSpeed === 'slow' ? 0.82 : 1.0
      statusMessage.value =
        status.value === 'paused'
          ? `Kecepatan baca diatur ke ${speedLabel}. Tekan Lanjutkan untuk meneruskan.`
          : `Kecepatan baca diatur ke ${speedLabel}.`
      return
    }

    if (status.value === 'playing') {
      if (activeChunks.length > 0 && hasSpeechSynthesis()) {
        const generation = ++playbackGeneration
        window.speechSynthesis.cancel()
        statusMessage.value = `Kecepatan baca diatur ke ${speedLabel}.`
        speakChunkAt(currentChunkIndex, generation)
        return
      }
      if (currentBundle) {
        startWebSpeechFallback(currentBundle, `Kecepatan baca diatur ke ${speedLabel}.`)
        return
      }
    }

    if (status.value === 'paused' && hasSpeechSynthesis()) {
      playbackGeneration += 1
      window.speechSynthesis.cancel()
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
    selectedVoiceURI.value = readStoredString(VOICE_STORAGE_KEY)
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
    indonesianVoices,
    selectedVoiceURI,
    activeEngine,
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
