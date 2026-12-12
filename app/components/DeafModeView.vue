<script setup lang="ts">
import type { MerapiReportBundle, PointIcon } from '../../shared/types/merapi'

const props = defineProps<{
  bundle: MerapiReportBundle
  isOnline: boolean
}>()

const showFullOfficial = ref(false)
const officialPanelSectionRef = ref<HTMLElement | null>(null)
const officialPanelBodyRef = ref<HTMLElement | null>(null)

const hasSimplifiedGuidance = computed(
  () =>
    props.bundle.explanation.guidance.source !== 'official-fallback' &&
    props.bundle.explanation.guidance.points.length > 0
)

async function openOfficialFullReport(): Promise<void> {
  showFullOfficial.value = true
  await nextTick()
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  officialPanelSectionRef.value?.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'start'
  })
  officialPanelBodyRef.value?.focus({ preventScroll: true })
}

const POINT_ICON_MAP: Record<PointIcon, string> = {
  volcano: 'bi-triangle-fill',
  activity: 'bi-activity',
  wind: 'bi-wind',
  shield: 'bi-shield-check',
  info: 'bi-info-circle-fill'
}

const {
  statusClass,
  statusIcon,
  hasReporter,
  recommendationLines
} = useOfficialReportPresentation(() => props.bundle)

function getPointIconClass(icon: PointIcon): string {
  return POINT_ICON_MAP[icon] ?? 'bi-info-circle-fill'
}
</script>

<template>
  <div class="pb-2">
    <section
      class="card p-3 p-sm-4 mb-4 shadow-sm"
      :class="statusClass"
      aria-labelledby="heading-status-merapi"
    >
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <h1 id="heading-status-merapi" class="h2 fw-bold mb-0">
          {{ bundle.official.volcanoName }}
        </h1>
        <span class="badge bg-light text-dark fs-6 px-3 py-2 d-inline-flex align-items-center gap-2">
          <i class="bi" :class="statusIcon" aria-hidden="true" />
          <span>{{ bundle.official.activityStatusLabel }}</span>
        </span>
      </div>

      <div class="status-hero-meta">
        <p class="mb-0 fw-semibold">
          <i class="bi bi-clock-fill me-2" aria-hidden="true" />
          Waktu Laporan: {{ bundle.official.reportTimeWib }}
        </p>
      </div>
    </section>

    <section class="card mb-4 shadow-sm" aria-labelledby="heading-bahaya-langkah-aman">
      <div class="card-body p-3 p-sm-4">
        <div class="d-flex flex-wrap align-items-start justify-content-between gap-2 mb-3">
          <div>
            <h2 id="heading-bahaya-langkah-aman" class="h4 fw-bold mb-1 d-flex align-items-center gap-2">
              <i class="bi bi-shield-fill-check text-primary" aria-hidden="true" />
              <span>Bahaya &amp; Langkah Aman</span>
            </h2>
            <p v-if="hasSimplifiedGuidance" class="small text-secondary mb-0">
              Ringkasan bahasa sederhana berdasarkan laporan resmi PVMBG.
            </p>
          </div>
          <button
            v-if="hasSimplifiedGuidance"
            type="button"
            class="btn btn-outline-primary btn-sm touch-target fw-semibold"
            @click="openOfficialFullReport"
          >
            <i class="bi bi-file-earmark-text me-1" aria-hidden="true" />
            <span>Lihat teks resmi PVMBG</span>
          </button>
        </div>

        <template v-if="hasSimplifiedGuidance">
          <ul class="list-unstyled d-grid gap-3 mb-0">
            <li
              v-for="(point, index) in bundle.explanation.guidance.points"
              :key="`${bundle.official.reportId}-guid-${index}`"
              class="border rounded-3 p-3 bg-light"
            >
              <div class="d-flex align-items-start gap-3">
                <span
                  class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary text-white flex-shrink-0 mt-1"
                  style="width: 44px; height: 44px"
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
        </template>

        <template v-else>
          <div
            v-if="bundle.explanation.guidance.notice"
            class="alert alert-info mb-3 text-dark"
            role="status"
          >
            <i class="bi bi-info-circle-fill me-2" aria-hidden="true" />
            {{ bundle.explanation.guidance.notice }}
          </div>

          <div class="mb-3">
            <h3 class="h6 fw-bold text-uppercase text-secondary mb-1">
              Potensi Bahaya
            </h3>
            <p class="mb-0 official-verbatim-text">
              {{ bundle.official.hazardPotential }}
            </p>
          </div>

          <hr class="my-3">

          <div>
            <h3 class="h6 fw-bold text-uppercase text-secondary mb-2">
              Rekomendasi
            </h3>
            <div class="d-grid gap-2 official-verbatim-text">
              <p
                v-for="(line, index) in recommendationLines"
                :key="`${bundle.official.reportId}-rec-${index}`"
                class="mb-0"
              >
                {{ line }}
              </p>
            </div>
          </div>
        </template>
      </div>
    </section>

    <section class="card mb-4 shadow-sm" aria-labelledby="heading-kondisi-gunung">
      <div class="card-body p-3 p-sm-4">
        <h2 id="heading-kondisi-gunung" class="h4 fw-bold mb-3 d-flex align-items-center gap-2">
          <i class="bi bi-chat-square-text-fill text-primary" aria-hidden="true" />
          <span>Kondisi Gunung Hari Ini</span>
        </h2>

        <div
          v-if="bundle.explanation.notice"
          class="alert alert-info mb-3 text-dark"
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
                style="width: 44px; height: 44px"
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

    <HazardMapSection :is-online="isOnline" />

    <section ref="officialPanelSectionRef" class="card mb-4" aria-labelledby="heading-teks-resmi">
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
              {{ hasSimplifiedGuidance ? 'Laporan Resmi Lengkap PVMBG' : 'Detail Pengamatan Resmi' }}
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
        ref="officialPanelBodyRef"
        class="collapse"
        :class="{ show: showFullOfficial }"
        tabindex="-1"
      >
        <div class="card-body p-3 p-sm-4">
          <template v-if="hasSimplifiedGuidance">
            <div class="mb-3">
              <h3 class="h6 fw-bold text-uppercase text-secondary mb-1">
                Potensi Bahaya Resmi
              </h3>
              <p class="mb-0 official-verbatim-text">
                {{ bundle.official.hazardPotential }}
              </p>
            </div>

            <hr class="my-3">

            <div class="mb-3">
              <h3 class="h6 fw-bold text-uppercase text-secondary mb-2">
                Rekomendasi Resmi
              </h3>
              <div class="d-grid gap-2 official-verbatim-text">
                <p
                  v-for="(line, index) in recommendationLines"
                  :key="`${bundle.official.reportId}-full-rec-${index}`"
                  class="mb-0"
                >
                  {{ line }}
                </p>
              </div>
            </div>

            <hr class="my-3">

            <h3 class="h6 fw-bold text-uppercase text-secondary mb-2">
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
