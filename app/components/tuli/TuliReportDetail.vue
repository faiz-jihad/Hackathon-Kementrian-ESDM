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

const showOfficialAccordion = ref(false)

const KEYWORD_PATTERN =
  /(\b\d+(?:[.,]\d+)?\s?(?:km|meter|m)\b|\b(?:Sungai|Kali)\s+[A-Z][a-zA-Z/]+\b|\bDILARANG\b)/g

function highlightKeywords(text: string): Array<{ text: string; isKeyword: boolean }> {
  return text
    .split(KEYWORD_PATTERN)
    .filter((p) => p.length > 0)
    .map((part) => {
      KEYWORD_PATTERN.lastIndex = 0
      return { text: part, isKeyword: KEYWORD_PATTERN.test(part) }
    })
}
</script>

<template>
  <div>
    <!-- Clean Editorial Header -->
    <section class="ios-section">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-3">
        <div>
          <span class="ios-tag-official d-block mb-1">Mode Tuli · Ringkasan Visual</span>
          <h1 class="ios-large-title mb-2">{{ report.volcanoName }} — {{ report.reportDate }}</h1>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
            <span class="ios-caption">· {{ report.publishedAtWib }} ({{ report.periodLabel }})</span>
          </div>
        </div>

        <button type="button" class="ios-btn ios-btn-primary" @click="emit('save')">
          <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
          <span>Simpan Offline</span>
        </button>
      </div>
    </section>

    <!-- Desktop 12-Col Bento | Mobile Clean Vertical Stack -->
    <div class="bento-grid">
      <div class="bento-span-7 d-flex flex-column gap-4">
        <TuliBisindoVideo
          :report="report"
          :explanation="explanation"
          heading-id="tuli-detail-bisindo"
        />

        <section class="ios-group" aria-labelledby="tuli-detail-rec">
          <div class="ios-card-head">
            <h2 id="tuli-detail-rec" class="ios-headline mb-0">
              Rekomendasi Resmi PVMBG (Verbatim)
            </h2>
            <span class="ios-tag-official">Terkunci</span>
          </div>

          <div
            v-for="(rec, idx) in report.officialRecommendations"
            :key="idx"
            class="ios-row"
            style="align-items: flex-start;"
          >
            <span class="ios-body fw-medium mb-0">{{ idx + 1 }}. {{ rec }}</span>
          </div>
        </section>

        <!-- Collapsible Full Official Report -->
        <section class="ios-group" aria-labelledby="tuli-raw-heading">
          <button
            type="button"
            class="ios-row"
            :aria-expanded="showOfficialAccordion"
            aria-controls="tuli-official-raw-body"
            @click="showOfficialAccordion = !showOfficialAccordion"
          >
            <span id="tuli-raw-heading" class="ios-headline">Teks Resmi Lengkap PVMBG</span>
            <i
              class="bi"
              :class="showOfficialAccordion ? 'bi-chevron-up' : 'bi-chevron-down'"
              style="color: var(--ios-label-secondary);"
              aria-hidden="true"
            />
          </button>

          <div v-if="showOfficialAccordion" id="tuli-official-raw-body">
            <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
              <span class="ios-caption fw-semibold">Pengamatan Visual &amp; Klimatologi</span>
              <p class="ios-body mb-1">{{ report.visualSummary }}</p>
              <p v-if="report.visualOther" class="ios-body mb-1">{{ report.visualOther }}</p>
              <p class="ios-subhead mb-0">{{ report.climatologySummary }}</p>
            </div>
            <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
              <span class="ios-caption fw-semibold">Ringkasan Kegempaan</span>
              <ul class="mb-0 ps-3 ios-body">
                <li v-for="(s, idx) in report.seismicSummary" :key="idx" class="mb-1">{{ s }}</li>
              </ul>
            </div>
            <div class="ios-card-body">
              <div class="ios-callout-danger">
                <span class="ios-caption fw-bold d-block mb-1" style="color: var(--ios-red);">Potensi Bahaya Resmi</span>
                <p class="ios-body fw-medium mb-0">{{ report.hazardPotential }}</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div class="bento-span-5 d-flex flex-column gap-4">
        <section id="penjelasan" class="ios-group" aria-labelledby="tuli-interpret-heading">
          <div class="ios-card-head">
            <div>
              <h2 id="tuli-interpret-heading" class="ios-headline mb-0">Penjelasan Sederhana</h2>
              <span class="ios-tag-ai">AI · Bukan Resmi</span>
            </div>
            <button
              type="button"
              class="ios-btn-plain"
              style="min-height: 38px; padding: 4px 10px;"
              :disabled="explaining"
              @click="emit('explain')"
            >
              <i class="bi bi-stars" aria-hidden="true" />
              <span>{{ explaining ? 'Memproses...' : 'Perbarui' }}</span>
            </button>
          </div>

          <template v-if="explanation">
            <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
              <span class="ios-caption fw-semibold">Apa yang terjadi?</span>
              <p class="ios-body mb-0">
                <template v-for="(chunk, idx) in highlightKeywords(explanation.apaYangTerjadi)" :key="idx">
                  <mark v-if="chunk.isKeyword" class="ios-keyword-mark">{{ chunk.text }}</mark>
                  <span v-else>{{ chunk.text }}</span>
                </template>
              </p>
            </div>

            <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
              <span class="ios-caption fw-semibold">Apa artinya?</span>
              <p class="ios-body mb-0">{{ explanation.apaArtinya }}</p>
            </div>

            <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
              <span class="ios-caption fw-semibold">Apa yang perlu dipahami?</span>
              <p class="ios-body mb-0">
                <template v-for="(chunk, idx) in highlightKeywords(explanation.apaYangPerluDipahami)" :key="idx">
                  <mark v-if="chunk.isKeyword" class="ios-keyword-mark">{{ chunk.text }}</mark>
                  <span v-else>{{ chunk.text }}</span>
                </template>
              </p>
            </div>

            <div v-if="explanation.glossary?.length" class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
              <span class="ios-caption fw-semibold">Glosarium Istilah Teknis</span>
              <dl class="mb-0 ios-subhead" style="color: var(--ios-label);">
                <div v-for="g in explanation.glossary" :key="g.term" class="mb-1">
                  <dt class="d-inline fw-bold">{{ g.term }}:</dt>
                  <dd class="d-inline ms-1 mb-0">{{ g.meaning }}</dd>
                </div>
              </dl>
            </div>
          </template>

          <div class="ios-card-foot">
            <p class="ios-caption mb-0">
              {{ explanation?.disclaimer || 'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi PVMBG.' }}
            </p>
          </div>
        </section>

        <MerapiSectorMap :report="report" mode="tuli" />
      </div>
    </div>
  </div>
</template>
