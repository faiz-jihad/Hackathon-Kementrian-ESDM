<script setup lang="ts">
import type { AiExplanationPayload, OfficialMerapiReport } from '../../../shared/types/merapi'

const props = defineProps<{
  report: OfficialMerapiReport
  explanation: AiExplanationPayload | null
  explaining: boolean
}>()

const emit = defineEmits<{
  (e: 'explain'): void
  (e: 'save'): void
}>()

const {
  isSupported,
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
const activeChapter = ref<'all' | 'official' | 'ai' | 'recommendations'>('all')

const fullScript = computed(() => {
  const r = props.report
  const parts = [
    `Halo, berikut detail laporan ${r.volcanoName} untuk tanggal ${r.reportDate}, terbit pada ${r.publishedAtWib}, bersumber resmi dari ${r.sourceAttribution}.`,
    `Saat ini status resmi berada pada ${r.activityStatus}.`,
    `Dari pengamatan lapangan: ${r.visualSummary} ${r.visualOther}.`,
    `Untuk catatan kegempaan: ${r.seismicSummary.join(' ')}`,
    `Terkait potensi bahaya resmi: ${r.hazardPotential}`,
  ]
  if (props.explanation) {
    parts.push(
      `Berikut ringkasan bahasa sederhana sebagai penjelas, bukan informasi resmi PVMBG.`,
      `${props.explanation.apaYangTerjadi}`,
      `${props.explanation.apaArtinya}`,
      `${props.explanation.apaYangPerluDipahami}`
    )
  }
  parts.push(
    `Untuk keselamatan bersama, rekomendasi resmi dari PVMBG adalah: ${r.officialRecommendations.join(' ')}`,
    'Sebagai pengingat, aplikasi ini bukan kanal peringatan resmi PVMBG.'
  )
  return parts.join(' ')
})

function playChapter(chapter: 'all' | 'official' | 'ai' | 'recommendations') {
  activeChapter.value = chapter
  const r = props.report

  if (chapter === 'all') {
    speak(fullScript.value)
    return
  }
  if (chapter === 'official') {
    speak(
      `Berikut laporan resmi dari ${r.sourceAttribution} untuk ${r.volcanoName}, terbit pada ${r.publishedAtWib}. Status resminya adalah ${r.activityStatus}. Pengamatan visual menunjukkan: ${r.visualSummary} ${r.visualOther}. Catatan kegempaannya: ${r.seismicSummary.join(' ')}. Sementara potensi bahaya resmi adalah: ${r.hazardPotential}.`
    )
    return
  }
  if (chapter === 'ai') {
    if (!props.explanation) {
      speak('Ringkasan sederhana belum dibuat. Silakan tekan tombol Buat Penjelasan Sederhana terlebih dahulu.')
      return
    }
    speak(
      `Berikut ringkasan bahasa sederhana sebagai penjelas, dan bukan informasi resmi PVMBG. ${props.explanation.apaYangTerjadi} ${props.explanation.apaArtinya} ${props.explanation.apaYangPerluDipahami}`
    )
    return
  }
  speak(`Berikut rekomendasi resmi keselamatan dari PVMBG: ${r.officialRecommendations.join(' ')}`)
}
</script>

<template>
  <div>
    <!-- Minimal Header Context -->
    <section class="ma-section ma-card" aria-labelledby="netra-detail-title">
      <p class="small fw-bold ma-muted mb-1">
        Mode Netra — Audio Laporan Detail
      </p>
      <h1 id="netra-detail-title" class="ma-h1 mb-1">
        {{ report.volcanoName }} — {{ report.reportDate }}
      </h1>
      <p class="small ma-muted mb-2">
        {{ report.publishedAtWib }} · {{ report.sourceAttribution }}
      </p>
      <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
    </section>

    <!-- Primary Audio Hero + Segmented Chapters -->
    <section class="ma-section ma-audio-surface" aria-labelledby="netra-audio-chapters-heading">
      <h2 id="netra-audio-chapters-heading" class="ma-h2 mb-3">
        Dengarkan Bagian Laporan
      </h2>

      <button
        type="button"
        class="ma-audio-hero mb-3"
        data-netra-audio="self"
        aria-label="Putar seluruh laporan lengkap Gunung Merapi secara berurutan"
        @click="playChapter('all')"
      >
        <span class="d-flex align-items-center gap-3">
          <i class="bi bi-play-circle-fill fs-2" aria-hidden="true" />
          <span>Putar Laporan Lengkap Berurutan</span>
        </span>
        <i class="bi bi-soundwave fs-4" aria-hidden="true" />
      </button>

      <div class="ma-grid mb-3">
        <div class="ma-col-half d-grid">
          <button
            type="button"
            class="ma-btn"
            data-netra-audio="self"
            :class="activeChapter === 'official' ? 'ma-btn-primary' : 'ma-btn-outline'"
            aria-label="Putar hanya bagian laporan resmi PVMBG"
            @click="playChapter('official')"
          >
            <i class="bi bi-shield-check" aria-hidden="true" />
            <span>1. Putar Laporan Resmi</span>
          </button>
        </div>

        <div class="ma-col-half d-grid">
          <button
            type="button"
            class="ma-btn"
            data-netra-audio="self"
            :class="activeChapter === 'ai' ? 'ma-btn-primary' : 'ma-btn-outline'"
            aria-label="Putar penjelasan sederhana buatan AI bukan informasi resmi"
            @click="playChapter('ai')"
          >
            <i class="bi bi-stars" aria-hidden="true" />
            <span>2. Putar Penjelasan AI</span>
          </button>
        </div>

        <div class="ma-col-half d-grid">
          <button
            type="button"
            class="ma-btn"
            data-netra-audio="self"
            :class="activeChapter === 'recommendations' ? 'ma-btn-primary' : 'ma-btn-outline'"
            aria-label="Putar rekomendasi resmi keselamatan PVMBG"
            @click="playChapter('recommendations')"
          >
            <i class="bi bi-check2-circle" aria-hidden="true" />
            <span>3. Putar Rekomendasi Resmi</span>
          </button>
        </div>

        <div class="ma-col-half d-grid">
          <button
            type="button"
            class="ma-btn ma-btn-coral"
            :disabled="explaining"
            aria-label="Perbarui penjelasan bahasa sederhana menggunakan AI server"
            @click="emit('explain')"
          >
            <i class="bi bi-arrow-repeat" aria-hidden="true" />
            <span>{{ explaining ? 'Menyederhanakan...' : 'Buat Penjelasan Sederhana' }}</span>
          </button>
        </div>
      </div>

      <!-- Large Playback Controls -->
      <div v-if="isSupported" class="ma-grid mb-3">
        <div class="ma-col-tile d-grid">
          <button type="button" class="ma-btn ma-btn-outline" data-netra-audio="pause" :disabled="!isSpeaking" @click="togglePause">
            <i class="bi" :class="isPaused ? 'bi-play-circle' : 'bi-pause-fill'" aria-hidden="true" />
            <span>{{ isPaused ? 'Lanjut' : 'Jeda' }}</span>
          </button>
        </div>

        <div class="ma-col-tile d-grid">
          <button type="button" class="ma-btn ma-btn-outline" data-netra-audio="stop" :disabled="!isSpeaking" @click="stop">
            <i class="bi bi-stop-fill" aria-hidden="true" />
            <span>Stop</span>
          </button>
        </div>

        <div class="ma-col-tile d-grid">
          <button type="button" class="ma-btn ma-btn-outline" data-netra-audio="self" @click="replay">
            <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
            <span>Ulangi</span>
          </button>
        </div>

        <div class="ma-col-tile d-grid">
          <button
            type="button"
            class="ma-btn ma-btn-outline"
            :aria-label="`Ubah kecepatan suara saat ini ${ttsRate === 'slow' ? 'Pelan 0.8x' : 'Normal 1.0x'}`"
            @click="setSpeed(ttsRate === 'slow' ? 'normal' : 'slow')"
          >
            <i class="bi bi-speedometer2" aria-hidden="true" />
            <span>{{ ttsRate === 'slow' ? '0.8x' : '1.0x' }}</span>
          </button>
        </div>
      </div>

      <p aria-live="polite" class="small fw-semibold ma-muted mb-3">
        {{ statusText || 'Pilih salah satu tombol di atas untuk mendengarkan.' }}
      </p>

      <div class="d-flex flex-wrap gap-2">
        <button
          type="button"
          class="ma-btn ma-btn-primary"
          aria-label="Simpan laporan ini untuk didengarkan dan dibaca saat offline"
          @click="emit('save')"
        >
          <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
          <span>Simpan Laporan</span>
        </button>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-expanded="showTranscript"
          aria-controls="netra-detail-transcript"
          @click="showTranscript = !showTranscript"
        >
          <i class="bi bi-card-text" aria-hidden="true" />
          <span>{{ showTranscript ? 'Tutup Transkrip' : 'Transkrip Teks Lengkap' }}</span>
        </button>
      </div>
    </section>

    <!-- Semantic Full Transcript (Visually Collapsed by Default; Full Logical Order for Screen Readers) -->
    <section
      id="netra-detail-transcript"
      class="ma-section ma-card"
      :class="{ 'visually-hidden': !showTranscript }"
      aria-labelledby="netra-seq-official"
    >
      <h2 id="netra-seq-official" class="ma-h2">
        Laporan Resmi — {{ report.sourceAttribution }}
      </h2>
      <p class="small ma-muted">{{ report.publishedAtWib }} · {{ report.disclaimer }}</p>
      <p class="ma-measure"><strong>Pengamatan:</strong> {{ report.visualSummary }} {{ report.visualOther }}</p>
      <p class="ma-measure"><strong>Kegempaan:</strong> {{ report.seismicSummary.join(' ') }}</p>
      <p class="ma-measure"><strong>Potensi Bahaya:</strong> {{ report.hazardPotential }}</p>

      <h2 class="ma-h2 mt-3">
        {{ explanation?.label || 'Penjelasan AI — Bukan Informasi Resmi' }}
      </h2>
      <p v-if="explanation" class="ma-measure">
        {{ explanation.apaYangTerjadi }} {{ explanation.apaArtinya }} {{ explanation.apaYangPerluDipahami }}
      </p>

      <h2 class="ma-h2 mt-3">Rekomendasi Resmi PVMBG (Verbatim)</h2>
      <ol class="mb-0 ps-3 ma-measure">
        <li v-for="(rec, idx) in report.officialRecommendations" :key="idx" class="mb-1">
          {{ rec }}
        </li>
      </ol>
    </section>
  </div>
</template>
