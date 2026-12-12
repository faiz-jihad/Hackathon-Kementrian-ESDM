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
      speak('Ringkasan sederhana belum dibuat. Silakan tekan tombol Perbarui Penjelasan terlebih dahulu.')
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
    <section class="ios-section" aria-labelledby="netra-detail-title">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span class="ios-tag-official d-block mb-1" style="color: var(--ios-green);">
            Mode Netra · Audio Laporan Detail
          </span>
          <h1 id="netra-detail-title" class="ios-large-title mb-2">
            {{ report.volcanoName }} — {{ report.reportDate }}
          </h1>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
            <span class="ios-caption">· {{ report.publishedAtWib }}</span>
          </div>
        </div>

        <button
          type="button"
          class="ios-btn ios-btn-primary"
          aria-label="Simpan laporan ini untuk didengarkan dan dibaca saat offline"
          @click="emit('save')"
        >
          <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
          <span>Simpan Offline</span>
        </button>
      </div>
    </section>

    <div class="bento-grid">
      <section class="bento-span-6 ios-group-padded h-100 d-flex flex-column justify-content-between" aria-labelledby="netra-audio-chapters-heading">
        <div>
          <h2 id="netra-audio-chapters-heading" class="ios-headline mb-3">
            Dengarkan Bagian Laporan
          </h2>

          <button
            type="button"
            class="ios-btn ios-btn-green w-100 justify-content-between mb-3"
            style="min-height: 60px;"
            data-netra-audio="self"
            aria-label="Putar seluruh laporan lengkap Gunung Merapi secara berurutan"
            @click="playChapter('all')"
          >
            <span class="d-flex align-items-center gap-2">
              <i class="bi bi-play-circle-fill fs-4" aria-hidden="true" />
              <span>Putar Laporan Lengkap</span>
            </span>
            <i class="bi bi-soundwave fs-5" aria-hidden="true" />
          </button>

          <div class="ios-group mb-3" style="box-shadow: none;">
            <button
              type="button"
              class="ios-row"
              data-netra-audio="self"
              aria-label="Putar hanya bagian laporan resmi PVMBG"
              @click="playChapter('official')"
            >
              <span class="ios-headline">1. Putar Laporan Resmi</span>
              <i class="bi bi-play-fill" style="color: var(--ios-navy);" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="ios-row"
              data-netra-audio="self"
              aria-label="Putar penjelasan sederhana buatan AI bukan informasi resmi"
              @click="playChapter('ai')"
            >
              <span class="ios-headline">2. Putar Penjelasan AI</span>
              <i class="bi bi-play-fill" style="color: var(--ios-navy);" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="ios-row"
              data-netra-audio="self"
              aria-label="Putar rekomendasi resmi keselamatan PVMBG"
              @click="playChapter('recommendations')"
            >
              <span class="ios-headline">3. Putar Rekomendasi Resmi</span>
              <i class="bi bi-play-fill" style="color: var(--ios-navy);" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div>
          <div v-if="isSupported" class="d-flex flex-wrap gap-2 mb-3">
            <button type="button" class="ios-btn ios-btn-tinted" data-netra-audio="pause" :disabled="!isSpeaking" @click="togglePause">
              <i class="bi" :class="isPaused ? 'bi-play-circle' : 'bi-pause-fill'" aria-hidden="true" />
              <span>{{ isPaused ? 'Lanjut' : 'Jeda' }}</span>
            </button>

            <button type="button" class="ios-btn ios-btn-secondary" data-netra-audio="stop" :disabled="!isSpeaking" @click="stop">
              <i class="bi bi-stop-fill" aria-hidden="true" />
              <span>Stop</span>
            </button>

            <button type="button" class="ios-btn ios-btn-secondary" data-netra-audio="self" @click="replay">
              <i class="bi bi-arrow-counterclockwise" aria-hidden="true" />
              <span>Ulangi</span>
            </button>

            <button
              type="button"
              class="ios-btn ios-btn-secondary"
              :aria-label="`Ubah kecepatan suara saat ini ${ttsRate === 'slow' ? 'Pelan 0.8x' : 'Normal 1.0x'}`"
              @click="setSpeed(ttsRate === 'slow' ? 'normal' : 'slow')"
            >
              <span>{{ ttsRate === 'slow' ? '0.8x' : '1.0x' }}</span>
            </button>
          </div>

          <p aria-live="polite" class="ios-caption mb-2">
            {{ statusText || 'Pilih bagian laporan di atas untuk mendengarkan.' }}
          </p>

          <button
            type="button"
            class="ios-btn ios-btn-secondary w-100"
            :disabled="explaining"
            aria-label="Perbarui penjelasan bahasa sederhana menggunakan AI server"
            @click="emit('explain')"
          >
            <i class="bi bi-stars" aria-hidden="true" />
            <span>{{ explaining ? 'Menyederhanakan...' : 'Perbarui Penjelasan AI' }}</span>
          </button>
        </div>
      </section>

      <div class="bento-span-6 d-flex flex-column gap-4">
        <MerapiSectorMap :report="report" mode="netra" />

        <section class="ios-group" aria-labelledby="netra-seq-official">
          <button
            type="button"
            class="ios-row"
            :aria-expanded="showTranscript"
            aria-controls="netra-detail-transcript"
            @click="showTranscript = !showTranscript"
          >
            <span class="ios-headline">Transkrip Teks Lengkap</span>
            <i
              class="bi"
              :class="showTranscript ? 'bi-chevron-up' : 'bi-chevron-down'"
              style="color: var(--ios-label-secondary);"
              aria-hidden="true"
            />
          </button>

          <div
            id="netra-detail-transcript"
            :class="showTranscript ? 'px-4 pb-4 pt-2' : 'visually-hidden'"
            style="border-top: 1px solid var(--ios-separator);"
          >
            <h2 id="netra-seq-official" class="ios-headline mb-1">
              Laporan Resmi — {{ report.sourceAttribution }}
            </h2>
            <p class="ios-caption mb-2">{{ report.publishedAtWib }} · {{ report.disclaimer }}</p>
            <p class="ios-body mb-2"><strong>Pengamatan:</strong> {{ report.visualSummary }} {{ report.visualOther }}</p>
            <p class="ios-body mb-2"><strong>Kegempaan:</strong> {{ report.seismicSummary.join(' ') }}</p>
            <p class="ios-body mb-3"><strong>Potensi Bahaya:</strong> {{ report.hazardPotential }}</p>

            <h2 class="ios-headline mb-1">
              {{ explanation?.label || 'Penjelasan AI — Bukan Informasi Resmi' }}
            </h2>
            <p v-if="explanation" class="ios-body mb-3">
              {{ explanation.apaYangTerjadi }} {{ explanation.apaArtinya }} {{ explanation.apaYangPerluDipahami }}
            </p>

            <h2 class="ios-headline mb-1">Rekomendasi Resmi PVMBG (Verbatim)</h2>
            <ol class="mb-0 ps-3 ios-body">
              <li v-for="(rec, idx) in report.officialRecommendations" :key="idx" class="mb-1">
                {{ rec }}
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
