<script setup lang="ts">
import type { ActivityLevel, MerapiReportBundle, PointIcon } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
  isOnline: boolean
}>()

const showFullOfficial = ref(false)

const LEVEL_ICON: Record<ActivityLevel, string> = {
  1: 'bi-check-circle-fill',
  2: 'bi-exclamation-circle-fill',
  3: 'bi-exclamation-triangle-fill',
  4: 'bi-shield-fill-exclamation'
}

const POINT_ICON_MAP: Record<PointIcon, string> = {
  volcano: 'bi-triangle-fill',
  activity: 'bi-activity',
  wind: 'bi-wind',
  shield: 'bi-shield-check',
  info: 'bi-info-circle-fill'
}

const statusClass = computed(() => `merapi-level-${props.bundle.official.activityLevel}`)
const statusIcon = computed(() => LEVEL_ICON[props.bundle.official.activityLevel])

function getPointIconClass(icon: PointIcon): string {
  return POINT_ICON_MAP[icon] ?? 'bi-info-circle-fill'
}
</script>

<template>
  <div class="pb-4">
    <section
      class="rounded-3 p-4 mb-4 shadow-sm"
      :class="statusClass"
      aria-labelledby="heading-status-merapi"
    >
      <p class="small text-uppercase fw-bold mb-1 opacity-90">
        Status Resmi PVMBG
      </p>
      <h1 id="heading-status-merapi" class="h2 fw-bold mb-3 d-flex flex-wrap align-items-center gap-2">
        <span>{{ bundle.official.volcanoName }}</span>
        <span class="badge bg-light text-dark fs-6 px-3 py-2 d-inline-flex align-items-center gap-2">
          <i class="bi" :class="statusIcon" aria-hidden="true" />
          <span>{{ bundle.official.activityStatusLabel }}</span>
        </span>
      </h1>
      <p class="mb-1 fw-semibold">
        <i class="bi bi-clock-fill me-2" aria-hidden="true" />
        Waktu Laporan: {{ bundle.official.reportTimeWib }}
      </p>
      <p class="mb-0 small">
        <i class="bi bi-building-check me-2" aria-hidden="true" />
        Sumber Resmi: {{ bundle.official.sourceLabel }}
      </p>
    </section>

    <section class="card border-2 border-dark mb-4 shadow-sm" aria-labelledby="heading-rekomendasi-resmi">
      <div class="card-body p-4">
        <h2 id="heading-rekomendasi-resmi" class="h4 fw-bold mb-3 d-flex align-items-center gap-2">
          <i class="bi bi-shield-fill-check text-primary" aria-hidden="true" />
          <span>Potensi Bahaya &amp; Rekomendasi Resmi PVMBG</span>
        </h2>

        <div class="mb-3">
          <h3 class="h6 fw-bold text-uppercase text-secondary mb-1">
            Potensi Bahaya Resmi
          </h3>
          <p class="mb-0 official-verbatim-text">
            {{ bundle.official.hazardPotential }}
          </p>
        </div>

        <hr class="my-3">

        <div>
          <h3 class="h6 fw-bold text-uppercase text-secondary mb-1">
            Rekomendasi Resmi PVMBG
          </h3>
          <p class="mb-0 official-verbatim-text">
            {{ bundle.official.recommendations }}
          </p>
        </div>
      </div>
    </section>

    <section class="card border-2 mb-4 shadow-sm" aria-labelledby="heading-ringkasan-sederhana">
      <div class="card-body p-4">
        <h2 id="heading-ringkasan-sederhana" class="h4 fw-bold mb-3 d-flex align-items-center gap-2">
          <i class="bi bi-chat-square-text-fill text-primary" aria-hidden="true" />
          <span>Penjelasan Bahasa Sederhana</span>
        </h2>

        <div
          v-if="bundle.explanation.notice"
          class="alert alert-info border mb-3 text-dark"
          role="status"
        >
          <i class="bi bi-info-circle-fill me-2" aria-hidden="true" />
          {{ bundle.explanation.notice }}
        </div>

        <ul class="list-unstyled d-grid gap-3 mb-0">
          <li
            v-for="(point, index) in bundle.explanation.points"
            :key="`${bundle.official.reportId}-pt-${index}`"
            class="border rounded-3 p-3 bg-light"
          >
            <div class="d-flex align-items-start gap-3">
              <span
                class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary text-white flex-shrink-0 mt-1"
                style="width: 40px; height: 40px"
                aria-hidden="true"
              >
                <i class="bi fs-5" :class="getPointIconClass(point.icon)" />
              </span>
              <div>
                <h3 class="h6 fw-bold mb-1">
                  {{ point.label }}
                </h3>
                <p class="mb-0">
                  {{ point.text }}
                </p>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <section class="card border-2 mb-4" aria-labelledby="heading-teks-resmi">
      <div class="card-header bg-white p-0">
        <h2 id="heading-teks-resmi" class="h5 mb-0">
          <button
            type="button"
            class="btn btn-link text-decoration-none text-dark fw-bold w-100 text-start p-3 d-flex align-items-center justify-content-between touch-target"
            :aria-expanded="showFullOfficial"
            aria-controls="panel-teks-resmi"
            @click="showFullOfficial = !showFullOfficial"
          >
            <span>
              <i class="bi bi-file-earmark-text-fill text-primary me-2" aria-hidden="true" />
              Lihat Teks Laporan Resmi Lengkap
            </span>
            <i
              class="bi"
              :class="showFullOfficial ? 'bi-chevron-up' : 'bi-chevron-down'"
              aria-hidden="true"
            />
          </button>
        </h2>
      </div>

      <div
        id="panel-teks-resmi"
        class="collapse"
        :class="{ show: showFullOfficial }"
      >
        <div class="card-body">
          <p class="small text-secondary mb-2">
            Petugas penyusun laporan: {{ bundle.official.reporter }}
          </p>
          <pre class="official-verbatim-text bg-light p-3 rounded border mb-0 font-sans">{{ bundle.official.technicalNarration.fullOfficialText }}</pre>
        </div>
      </div>
    </section>

    <HazardMapSection :is-online="isOnline" />

    <footer class="border-top pt-3 small text-secondary">
      <p class="mb-1 fw-semibold text-dark">
        Sumber informasi: {{ bundle.official.sourceLabel }} · Waktu laporan: {{ bundle.official.reportTimeWib }}
      </p>
      <p class="mb-0">
        {{ bundle.official.disclaimer }}
      </p>
    </footer>
  </div>
</template>
