<script setup lang="ts">
import type { EdgeTtsVoiceId, MerapiReportBundle } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
}>()

const tts = useMerapiTts()
const showFullOfficial = ref(false)

const pauseResumeLabel = computed(() =>
  tts.status.value === 'paused' ? 'Lanjutkan' : 'Jeda'
)

function handleVoiceChange(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (target?.value) {
    tts.setEdgeVoice(target.value as EdgeTtsVoiceId, props.bundle)
  }
}

const {
  statusClass,
  statusIcon,
  hasReporter,
  hasHazardPotential,
  hasSimplifiedGuidance,
  recommendationLines
} = useOfficialReportPresentation(() => props.bundle)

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
    <section
      class="card p-3 p-sm-4 mb-4 shadow-sm"
      :class="statusClass"
      aria-labelledby="heading-netra-utama"
    >
      <h1 id="heading-netra-utama" class="h2 fw-bold mb-0 d-flex flex-wrap align-items-center gap-2">
        <i class="bi" :class="statusIcon" aria-hidden="true" />
        <span>{{ bundle.official.volcanoName }} — {{ bundle.official.activityStatusLabel }}</span>
      </h1>
      <p class="status-hero-meta mb-0">
        Laporan resmi dari {{ bundle.official.sourceLabel }}. Waktu pembaruan: {{ bundle.official.reportTimeWib }}.
      </p>
    </section>

    <section class="card mb-4 shadow-sm" aria-labelledby="heading-kontrol-audio">
      <div class="card-body p-3 p-sm-4">
        <h2 id="heading-kontrol-audio" class="h4 fw-bold mb-3">
          Dengarkan Laporan
        </h2>

        <div class="d-flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            class="btn btn-primary touch-target fw-semibold"
            :disabled="!tts.isSupported.value || tts.status.value === 'loading'"
            :aria-busy="tts.status.value === 'loading'"
            aria-label="Putar ringkasan laporan"
            @click="tts.play(props.bundle)"
          >
            <span
              v-if="tts.status.value === 'loading'"
              class="spinner-border spinner-border-sm me-2"
              aria-hidden="true"
            />
            <i v-else class="bi bi-play-fill me-1" aria-hidden="true" />
            <span>{{ tts.status.value === 'loading' ? 'Menyiapkan Audio...' : 'Putar Ringkasan' }}</span>
          </button>

          <button
            type="button"
            class="btn btn-outline-primary touch-target fw-semibold"
            :disabled="!tts.isSupported.value || tts.status.value === 'idle' || tts.status.value === 'loading'"
            :aria-label="tts.status.value === 'paused' ? 'Lanjutkan pembacaan' : 'Jeda pembacaan'"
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
            :disabled="!tts.isSupported.value || tts.status.value === 'loading'"
            aria-label="Ulangi dari awal"
            @click="tts.replay(props.bundle)"
          >
            <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true" />
            <span>Ulangi dari Awal</span>
          </button>
        </div>

        <div class="d-flex flex-wrap align-items-center gap-2" role="group" aria-label="Kecepatan baca audio">
          <span class="fw-semibold me-1">Kecepatan Baca:</span>
          <button
            type="button"
            class="btn touch-target px-3 fw-semibold"
            :class="tts.speed.value === 'normal' ? 'btn-dark' : 'btn-outline-dark'"
            :disabled="!tts.isSupported.value"
            :aria-pressed="tts.speed.value === 'normal'"
            aria-label="Kecepatan baca Normal"
            @click="tts.setSpeed('normal', props.bundle)"
          >
            <i v-if="tts.speed.value === 'normal'" class="bi bi-check-lg me-1" aria-hidden="true" />
            <span>Normal</span>
          </button>
          <button
            type="button"
            class="btn touch-target px-3 fw-semibold"
            :class="tts.speed.value === 'slow' ? 'btn-dark' : 'btn-outline-dark'"
            :disabled="!tts.isSupported.value"
            :aria-pressed="tts.speed.value === 'slow'"
            aria-label="Kecepatan baca Pelan"
            @click="tts.setSpeed('slow', props.bundle)"
          >
            <i v-if="tts.speed.value === 'slow'" class="bi bi-check-lg me-1" aria-hidden="true" />
            <span>Pelan</span>
          </button>
        </div>

        <div
          v-if="tts.isSupported.value"
          class="mt-3"
        >
          <label for="select-suara-tts" class="form-label fw-semibold mb-1">
            Suara Bahasa Indonesia:
          </label>
          <select
            id="select-suara-tts"
            class="form-select touch-target"
            aria-label="Pilih suara Bahasa Indonesia"
            :disabled="tts.status.value === 'loading'"
            :value="tts.selectedEdgeVoice.value"
            @change="handleVoiceChange"
          >
            <option
              v-for="voice in tts.edgeVoices"
              :key="voice.id"
              :value="voice.id"
            >
              {{ voice.label }}
            </option>
          </select>
        </div>

        <p
          v-if="tts.activeEngine.value === 'web-speech' && tts.voicesLoaded.value && !tts.hasIndonesianVoice.value"
          class="alert alert-warning text-dark small mt-3 mb-0"
          role="note"
        >
          Suara Bahasa Indonesia (id-ID) belum tersedia di perangkat ini. Pembacaan memakai suara bawaan peramban.
        </p>

        <p
          class="mb-0 small fw-semibold text-dark"
          :class="tts.statusMessage.value ? 'mt-3' : ''"
          role="status"
          aria-live="polite"
        >
          {{ tts.statusMessage.value }}
        </p>
      </div>
    </section>

    <section class="card mb-4" aria-labelledby="heading-netra-bahaya-langkah">
      <div class="card-body p-3 p-sm-4">
        <div class="mb-3">
          <h2 id="heading-netra-bahaya-langkah" class="h4 fw-bold mb-1">
            Bahaya dan Langkah Aman
          </h2>
          <p v-if="hasSimplifiedGuidance" class="small text-secondary mb-0">
            Ringkasan bahasa sederhana berdasarkan laporan resmi PVMBG.
          </p>
        </div>

        <template v-if="hasSimplifiedGuidance">
          <ol class="d-grid gap-3 ps-3 mb-0">
            <li
              v-for="(point, index) in bundle.explanation.guidance.points"
              :key="`${bundle.official.reportId}-netra-guid-${index}`"
            >
              <strong>{{ point.label }}:</strong> {{ point.text }}
            </li>
          </ol>
        </template>

        <template v-else>
          <div
            v-if="bundle.explanation.guidance.notice"
            class="alert alert-info mb-3 text-dark"
            role="status"
          >
            {{ bundle.explanation.guidance.notice }}
          </div>

          <template v-if="hasHazardPotential">
            <h3 class="h6 fw-bold mb-1">
              Potensi Bahaya
            </h3>
            <p class="official-verbatim-text mb-3">
              {{ bundle.official.hazardPotential }}
            </p>
          </template>

          <h3 class="h6 fw-bold mb-2">
            Rekomendasi
          </h3>
          <div class="d-grid gap-2 official-verbatim-text">
            <p
              v-for="(line, index) in recommendationLines"
              :key="`${bundle.official.reportId}-netra-rec-${index}`"
              class="mb-0"
            >
              {{ line }}
            </p>
          </div>
        </template>
      </div>
    </section>

    <section class="card mb-4" aria-labelledby="heading-netra-kondisi">
      <div class="card-body p-3 p-sm-4">
        <h2 id="heading-netra-kondisi" class="h4 fw-bold mb-3">
          Kondisi Gunung Hari Ini
        </h2>

        <div
          v-if="bundle.explanation.notice"
          class="alert alert-info mb-3 text-dark"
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

    <section class="card mb-4" aria-labelledby="heading-netra-laporan-lengkap">
      <div class="card-body p-3 p-sm-4">
        <h2 id="heading-netra-laporan-lengkap" class="h4 fw-bold mb-3">
          {{ hasSimplifiedGuidance ? 'Laporan Resmi Lengkap PVMBG' : 'Detail Pengamatan Resmi' }}
        </h2>
        <button
          type="button"
          class="btn btn-outline-primary touch-target fw-semibold"
          :class="showFullOfficial ? 'mb-3' : 'mb-0'"
          :aria-expanded="showFullOfficial"
          aria-controls="panel-netra-teks-resmi"
          @click="showFullOfficial = !showFullOfficial"
        >
          <template v-if="hasSimplifiedGuidance">
            {{ showFullOfficial ? 'Sembunyikan laporan resmi lengkap' : 'Tampilkan laporan resmi lengkap' }}
          </template>
          <template v-else>
            {{ showFullOfficial ? 'Sembunyikan detail pengamatan' : 'Tampilkan detail pengamatan' }}
          </template>
        </button>

        <div
          id="panel-netra-teks-resmi"
          class="collapse"
          :class="{ show: showFullOfficial }"
        >
          <template v-if="hasSimplifiedGuidance">
            <template v-if="hasHazardPotential">
              <h3 class="h6 fw-bold mb-1">
                Potensi Bahaya Resmi
              </h3>
              <p class="official-verbatim-text mb-3">
                {{ bundle.official.hazardPotential }}
              </p>
            </template>

            <h3 class="h6 fw-bold mb-2">
              Rekomendasi Resmi
            </h3>
            <div class="d-grid gap-2 official-verbatim-text mb-3">
              <p
                v-for="(line, index) in recommendationLines"
                :key="`${bundle.official.reportId}-netra-full-rec-${index}`"
                class="mb-0"
              >
                {{ line }}
              </p>
            </div>

            <h3 class="h6 fw-bold mb-2">
              Detail Pengamatan Resmi
            </h3>
          </template>

          <p v-if="hasReporter" class="small text-secondary mb-2">
            Disusun oleh: {{ bundle.official.reporter }}
          </p>
          <pre class="official-verbatim-text bg-light p-3 rounded border mb-0">{{ bundle.official.technicalNarration.fullOfficialText }}</pre>
        </div>
      </div>
    </section>
  </div>
</template>
