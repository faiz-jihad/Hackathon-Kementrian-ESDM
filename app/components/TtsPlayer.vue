<script setup lang="ts">
const props = defineProps<{
  title?: string
  scriptText: string
  transcriptPoints?: string[]
}>()

const {
  isSupported,
  hasIndonesianVoice,
  isSpeaking,
  isPaused,
  statusText,
  ttsRate,
  speak,
  togglePause,
  stop,
  replay,
  setSpeed,
} = useTts()

const showTranscript = ref(false)
</script>

<template>
  <section class="ma-section ma-card" aria-labelledby="tts-player-heading">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
      <h2 id="tts-player-heading" class="ma-h3 mb-0 d-flex align-items-center gap-2">
        <i class="bi bi-volume-up-fill" aria-hidden="true" />
        <span>{{ title || 'Pemutar Suara (Text-to-Speech)' }}</span>
      </h2>
      <span class="ma-badge">Manual — Tidak Auto-Play</span>
    </div>

    <p class="small ma-muted ma-measure mb-3">
      Tekan Putar untuk mendengarkan laporan secara berurutan. TTS adalah alat bantu dan tidak menggantikan screen reader.
    </p>

    <div v-if="isSupported" class="d-flex flex-wrap gap-2 mb-3">
      <button
        type="button"
        class="ma-btn ma-btn-primary"
        data-netra-audio="self"
        aria-label="Putar suara laporan Gunung Merapi"
        @click="speak(props.scriptText)"
      >
        <i class="bi bi-play-fill" aria-hidden="true" />
        <span>{{ isSpeaking ? 'Putar Ulang' : 'Putar' }}</span>
      </button>

      <button
        type="button"
        class="ma-btn ma-btn-outline"
        data-netra-audio="pause"
        :disabled="!isSpeaking"
        :aria-label="isPaused ? 'Lanjutkan pembacaan audio' : 'Jeda pembacaan audio'"
        @click="togglePause"
      >
        <i class="bi" :class="isPaused ? 'bi-play-circle' : 'bi-pause-fill'" aria-hidden="true" />
        <span>{{ isPaused ? 'Lanjut' : 'Jeda' }}</span>
      </button>

      <button
        type="button"
        class="ma-btn ma-btn-outline"
        data-netra-audio="stop"
        :disabled="!isSpeaking"
        aria-label="Hentikan pembacaan audio"
        @click="stop"
      >
        <i class="bi bi-stop-fill" aria-hidden="true" />
        <span>Hentikan</span>
      </button>

      <button
        type="button"
        class="ma-btn ma-btn-outline"
        data-netra-audio="self"
        aria-label="Ulangi pembacaan audio dari awal"
        @click="replay"
      >
        <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
        <span>Ulangi</span>
      </button>
    </div>

    <div v-else class="ma-banner mb-3" style="background: #FEF3C7; color: #78350F; border-color: #B45309;" role="status">
      Fitur Text-to-Speech tidak tersedia pada peramban ini. Gunakan TalkBack, VoiceOver, atau NVDA untuk membaca halaman secara langsung.
    </div>

    <p v-if="isSupported && !hasIndonesianVoice" class="small ma-muted mb-2">
      Paket suara bahasa Indonesia (id-ID) tidak terdeteksi; menggunakan suara bawaan perangkat.
    </p>

    <div v-if="isSupported" class="d-flex flex-wrap align-items-center gap-2 mb-3" role="group" aria-label="Kecepatan pembacaan TTS">
      <span class="small fw-bold me-1">Kecepatan:</span>
      <button
        type="button"
        class="ma-btn"
        :class="ttsRate === 'normal' ? 'ma-btn-primary' : 'ma-btn-outline'"
        :aria-pressed="ttsRate === 'normal'"
        @click="setSpeed('normal')"
      >
        Normal (1.0x)
      </button>
      <button
        type="button"
        class="ma-btn"
        :class="ttsRate === 'slow' ? 'ma-btn-primary' : 'ma-btn-outline'"
        :aria-pressed="ttsRate === 'slow'"
        @click="setSpeed('slow')"
      >
        Pelan (0.8x)
      </button>
    </div>

    <div v-if="transcriptPoints && transcriptPoints.length > 0" class="mb-2">
      <button
        type="button"
        class="ma-btn ma-btn-outline"
        :aria-expanded="showTranscript"
        @click="showTranscript = !showTranscript"
      >
        <i class="bi bi-card-text" aria-hidden="true" />
        <span>{{ showTranscript ? 'Tutup Transkrip Bacaan' : 'Lihat Transkrip Bacaan' }}</span>
      </button>

      <div v-if="showTranscript" class="ma-card-cream mt-3">
        <p class="fw-bold small mb-2">Transkrip Pembacaan Terstruktur:</p>
        <ol class="mb-0 ps-3 ma-measure">
          <li v-for="(line, i) in transcriptPoints" :key="i" class="mb-1">
            {{ line }}
          </li>
        </ol>
      </div>
    </div>

    <p aria-live="polite" class="small fw-semibold ma-muted mt-2 mb-0">
      {{ statusText || 'Siap memutar pembacaan suara apabila diminta.' }}
    </p>
  </section>
</template>
