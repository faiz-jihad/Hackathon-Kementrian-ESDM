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
  <section class="ios-section ios-group" aria-labelledby="tts-player-heading">
    <div class="ios-card-head">
      <h2 id="tts-player-heading" class="ios-headline mb-0">
        {{ title || 'Pemutar Suara (Text-to-Speech)' }}
      </h2>
      <span class="ios-caption">Manual · Tidak Auto-Play</span>
    </div>

    <div class="ios-card-body">
      <p class="ios-subhead mb-3">
        Tekan Putar untuk mendengarkan laporan secara berurutan. TTS adalah alat bantu dan tidak menggantikan screen reader.
      </p>

      <div v-if="isSupported" class="d-flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          class="ios-btn ios-btn-primary"
          data-netra-audio="self"
          aria-label="Putar suara laporan Gunung Merapi"
          @click="speak(props.scriptText)"
        >
          <i class="bi bi-play-fill" aria-hidden="true" />
          <span>{{ isSpeaking ? 'Putar Ulang' : 'Putar' }}</span>
        </button>

        <button
          type="button"
          class="ios-btn ios-btn-secondary"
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
          class="ios-btn ios-btn-secondary"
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
          class="ios-btn ios-btn-secondary"
          data-netra-audio="self"
          aria-label="Ulangi pembacaan audio dari awal"
          @click="replay"
        >
          <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
          <span>Ulangi</span>
        </button>
      </div>

      <div v-else class="ios-banner-warn mb-3" role="status">
        Fitur Text-to-Speech tidak tersedia pada peramban ini. Gunakan TalkBack, VoiceOver, atau NVDA.
      </div>

      <p v-if="isSupported && !hasIndonesianVoice" class="ios-caption mb-2">
        Suara bahasa Indonesia (id-ID) tidak terdeteksi; menggunakan suara bawaan perangkat.
      </p>

      <div v-if="isSupported" class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <span class="ios-subhead fw-semibold">Kecepatan Suara</span>
        <div class="ios-segmented" role="group" aria-label="Kecepatan pembacaan TTS">
          <button
            type="button"
            class="ios-segmented-item"
            :class="{ 'is-active': ttsRate === 'normal' }"
            :aria-pressed="ttsRate === 'normal'"
            @click="setSpeed('normal')"
          >
            Normal (1.0x)
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="{ 'is-active': ttsRate === 'slow' }"
            :aria-pressed="ttsRate === 'slow'"
            @click="setSpeed('slow')"
          >
            Pelan (0.8x)
          </button>
        </div>
      </div>

      <div v-if="transcriptPoints && transcriptPoints.length > 0" class="mb-2">
        <button
          type="button"
          class="ios-btn-plain"
          :aria-expanded="showTranscript"
          @click="showTranscript = !showTranscript"
        >
          <i class="bi" :class="showTranscript ? 'bi-chevron-up' : 'bi-chevron-down'" aria-hidden="true" />
          <span>{{ showTranscript ? 'Tutup Transkrip Bacaan' : 'Lihat Transkrip Bacaan' }}</span>
        </button>

        <div v-if="showTranscript" class="mt-2 pt-3" style="border-top: 1px solid var(--ios-separator);">
          <ol class="mb-0 ps-3 ios-body">
            <li v-for="(line, i) in transcriptPoints" :key="i" class="mb-1">
              {{ line }}
            </li>
          </ol>
        </div>
      </div>

      <p aria-live="polite" class="ios-caption mb-0">
        {{ statusText || 'Siap memutar pembacaan suara apabila diminta.' }}
      </p>
    </div>
  </section>
</template>
