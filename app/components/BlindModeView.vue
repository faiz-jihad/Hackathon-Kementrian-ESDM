<script setup lang="ts">
import type { MerapiReportBundle } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
}>()

const tts = useMerapiTts()
const showFullOfficial = ref(false)
const EMPTY_REPORTER_SENTINEL = 'Tidak ada keterangan tambahan dari laporan resmi'

const pauseResumeLabel = computed(() =>
  tts.status.value === 'paused' ? 'Lanjutkan' : 'Jeda'
)

const reporterLabel = computed(() =>
  props.bundle.official.reporter === EMPTY_REPORTER_SENTINEL
    ? 'Petugas penyusun laporan tidak tercantum pada laporan resmi.'
    : `Petugas penyusun laporan: ${props.bundle.official.reporter}`
)

watch(
  () => props.bundle.official.reportId,
  () => {
    tts.stop()
  }
)

defineExpose({
  stopTts: () => tts.stop()
})
</script>

<template>
  <div class="pb-2">
    <section class="mb-4" aria-labelledby="heading-netra-utama">
      <h1 id="heading-netra-utama" class="h2 fw-bold mb-2">
        {{ bundle.official.volcanoName }} — {{ bundle.official.activityStatusLabel }}
      </h1>
      <p class="mb-0 text-secondary">
        Laporan resmi dari {{ bundle.official.sourceLabel }}. Waktu pembaruan: {{ bundle.official.reportTimeWib }}.
      </p>
    </section>

    <section class="card border-2 border-primary mb-4 shadow-sm" aria-labelledby="heading-kontrol-audio">
      <div class="card-body p-4">
        <h2 id="heading-kontrol-audio" class="h4 fw-bold mb-2">
          Kontrol Audio (TTS)
        </h2>
        <p class="small text-secondary mb-3">
          Audio tidak diputar otomatis. Gunakan tombol di bawah ini untuk mendengarkan ringkasan laporan secara manual.
        </p>

        <div class="d-flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            class="btn btn-primary touch-target fw-semibold"
            :disabled="!tts.isSupported.value"
            :aria-label="
              tts.status.value === 'playing'
                ? 'Sedang memutar ringkasan laporan Gunung Merapi'
                : 'Putar Ringkasan laporan Gunung Merapi dalam bahasa Indonesia'
            "
            @click="tts.play(props.bundle)"
          >
            <i class="bi bi-play-fill me-1" aria-hidden="true" />
            <span>Putar Ringkasan</span>
          </button>

          <button
            type="button"
            class="btn btn-outline-primary touch-target fw-semibold"
            :disabled="!tts.isSupported.value || tts.status.value === 'idle'"
            :aria-label="
              tts.status.value === 'paused'
                ? 'Lanjutkan pembacaan audio ringkasan'
                : 'Jeda pembacaan audio ringkasan'
            "
            @click="tts.togglePauseResume()"
          >
            <i
              class="bi me-1"
              :class="tts.status.value === 'paused' ? 'bi-play-circle' : 'bi-pause-fill'"
              aria-hidden="true"
            />
            <span>{{ pauseResumeLabel }}</span>
          </button>

          <button
            type="button"
            class="btn btn-outline-dark touch-target fw-semibold"
            :disabled="!tts.isSupported.value"
            aria-label="Ulangi dari Awal pembacaan ringkasan laporan Gunung Merapi"
            @click="tts.replay(props.bundle)"
          >
            <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true" />
            <span>Ulangi dari Awal</span>
          </button>
        </div>

        <div class="d-flex flex-wrap align-items-center gap-2 mb-3" role="group" aria-label="Kecepatan baca audio">
          <span class="fw-semibold small me-1">Kecepatan Baca:</span>
          <button
            type="button"
            class="btn btn-sm touch-target px-3 fw-semibold"
            :class="tts.speed.value === 'normal' ? 'btn-dark' : 'btn-outline-dark'"
            :aria-pressed="tts.speed.value === 'normal'"
            aria-label="Kecepatan baca Normal"
            @click="tts.setSpeed('normal', props.bundle)"
          >
            Normal
          </button>
          <button
            type="button"
            class="btn btn-sm touch-target px-3 fw-semibold"
            :class="tts.speed.value === 'slow' ? 'btn-dark' : 'btn-outline-dark'"
            :aria-pressed="tts.speed.value === 'slow'"
            aria-label="Kecepatan baca Pelan"
            @click="tts.setSpeed('slow', props.bundle)"
          >
            Pelan
          </button>
        </div>

        <p class="mb-0 small fw-semibold text-dark" role="status" aria-live="polite">
          {{ tts.statusMessage.value }}
        </p>
      </div>
    </section>

    <section class="card border-2 mb-4" aria-labelledby="heading-netra-status-resmi">
      <div class="card-body p-4">
        <h2 id="heading-netra-status-resmi" class="h4 fw-bold mb-3">
          Status dan Rekomendasi Resmi PVMBG
        </h2>

        <p class="fw-bold mb-2">
          Tingkat Aktivitas: {{ bundle.official.activityStatusLabel }}
        </p>

        <h3 class="h6 fw-bold mt-3 mb-1">
          Potensi Bahaya Resmi
        </h3>
        <p class="official-verbatim-text mb-3">
          {{ bundle.official.hazardPotential }}
        </p>

        <h3 class="h6 fw-bold mb-1">
          Rekomendasi Resmi PVMBG
        </h3>
        <p class="official-verbatim-text mb-0">
          {{ bundle.official.recommendations }}
        </p>
      </div>
    </section>

    <section class="card border-2 mb-4" aria-labelledby="heading-netra-penjelasan">
      <div class="card-body p-4">
        <h2 id="heading-netra-penjelasan" class="h4 fw-bold mb-3">
          Penjelasan Bahasa Sederhana
        </h2>

        <div
          v-if="bundle.explanation.notice"
          class="alert alert-info border mb-3 text-dark"
          role="status"
        >
          {{ bundle.explanation.notice }}
        </div>

        <ol class="d-grid gap-3 ps-3 mb-0">
          <li
            v-for="(point, index) in bundle.explanation.points"
            :key="`${bundle.official.reportId}-netra-${index}`"
          >
            <strong>{{ point.label }}:</strong> {{ point.text }}
          </li>
        </ol>
      </div>
    </section>

    <section class="card border-2 mb-4" aria-labelledby="heading-netra-laporan-lengkap">
      <div class="card-body p-4">
        <h2 id="heading-netra-laporan-lengkap" class="h4 fw-bold mb-3">
          Teks Laporan Resmi Lengkap
        </h2>
        <button
          type="button"
          class="btn btn-outline-primary touch-target fw-semibold mb-3"
          :aria-expanded="showFullOfficial"
          aria-controls="panel-netra-teks-resmi"
          @click="showFullOfficial = !showFullOfficial"
        >
          {{ showFullOfficial ? 'Tutup Teks Laporan Resmi Lengkap' : 'Lihat Teks Laporan Resmi Lengkap' }}
        </button>

        <div
          id="panel-netra-teks-resmi"
          class="collapse"
          :class="{ show: showFullOfficial }"
        >
          <p class="small text-secondary mb-2">
            {{ reporterLabel }}
          </p>
          <pre class="official-verbatim-text bg-light p-3 rounded border mb-0">{{ bundle.official.technicalNarration.fullOfficialText }}</pre>
        </div>
      </div>
    </section>

    <section class="card border-2 mb-4" aria-labelledby="heading-netra-sumber">
      <div class="card-body p-4">
        <h2 id="heading-netra-sumber" class="h4 fw-bold mb-2">
          Sumber dan Waktu Pembaruan
        </h2>
        <p class="mb-1">
          <strong>Sumber Resmi:</strong> {{ bundle.official.sourceLabel }}
        </p>
        <p class="mb-1">
          <strong>Waktu Pembaruan Laporan:</strong> {{ bundle.official.reportTimeWib }}
        </p>
        <p class="mb-0">
          {{ bundle.official.disclaimer }}
        </p>
      </div>
    </section>
  </div>
</template>
