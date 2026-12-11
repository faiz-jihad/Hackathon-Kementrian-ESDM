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
    <!-- Visual-First Top Header -->
    <section class="ma-section d-flex flex-wrap justify-content-between align-items-start gap-3">
      <div>
        <span class="ma-badge mb-2">
          <i class="bi bi-eye-fill" aria-hidden="true" />
          <span>Mode Tuli — Ringkasan Visual</span>
        </span>
        <h1 class="ma-h1 mb-1">{{ report.volcanoName }} — {{ report.reportDate }}</h1>
        <p class="small ma-muted mb-2">{{ report.publishedAtWib }} · {{ report.sourceAttribution }}</p>
        <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
      </div>

      <button type="button" class="ma-btn ma-btn-primary" @click="emit('save')">
        <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
        <span>Simpan Laporan</span>
      </button>
    </section>

    <!-- 4 Visually Separated Cards (Apa yang terjadi? / Apa artinya? / Apa yang perlu dipahami? / Rekomendasi resmi?) -->
    <section id="penjelasan" class="ma-section ma-card-mint" aria-labelledby="tuli-interpret-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div>
          <span class="ma-badge mb-2">
            {{ explanation?.label || 'Penjelasan AI — Bukan Informasi Resmi' }}
          </span>
          <h2 id="tuli-interpret-heading" class="ma-h2 mb-0">Penjelasan Bahasa Sederhana</h2>
        </div>

        <button
          type="button"
          class="ma-btn ma-btn-coral"
          :disabled="explaining"
          @click="emit('explain')"
        >
          <i class="bi bi-stars" aria-hidden="true" />
          <span>{{ explaining ? 'Menyederhanakan...' : 'Jelaskan dengan Bahasa Sederhana' }}</span>
        </button>
      </div>

      <p class="small ma-measure mb-3">
        {{ explanation?.disclaimer || 'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi dari PVMBG.' }}
      </p>

      <div v-if="explanation" class="ma-grid">
        <article class="ma-card ma-col-half">
          <div class="d-flex align-items-center gap-2 mb-2">
            <i class="bi bi-eye-fill fs-5" style="color: var(--ma-coral-deep);" aria-hidden="true" />
            <h3 class="ma-h3 mb-0">Apa yang terjadi?</h3>
          </div>
          <p class="mb-0 ma-measure">
            <template v-for="(chunk, idx) in highlightKeywords(explanation.apaYangTerjadi)" :key="idx">
              <span v-if="chunk.isKeyword" class="ma-keyword-pill">{{ chunk.text }}</span>
              <span v-else>{{ chunk.text }}</span>
            </template>
          </p>
        </article>

        <article class="ma-card ma-col-half">
          <div class="d-flex align-items-center gap-2 mb-2">
            <i class="bi bi-activity fs-5" style="color: var(--ma-purple-deep);" aria-hidden="true" />
            <h3 class="ma-h3 mb-0">Apa artinya?</h3>
          </div>
          <p class="mb-0 ma-measure">{{ explanation.apaArtinya }}</p>
        </article>

        <article class="ma-card ma-col-half">
          <div class="d-flex align-items-center gap-2 mb-2">
            <i class="bi bi-geo-alt-fill fs-5" style="color: var(--ma-coral-deep);" aria-hidden="true" />
            <h3 class="ma-h3 mb-0">Apa yang perlu dipahami?</h3>
          </div>
          <p class="mb-0 ma-measure">
            <template v-for="(chunk, idx) in highlightKeywords(explanation.apaYangPerluDipahami)" :key="idx">
              <span v-if="chunk.isKeyword" class="ma-keyword-pill">{{ chunk.text }}</span>
              <span v-else>{{ chunk.text }}</span>
            </template>
          </p>
        </article>

        <article class="ma-card ma-col-half">
          <div class="d-flex align-items-center gap-2 mb-2">
            <i class="bi bi-shield-check fs-5" style="color: var(--ma-green-deep);" aria-hidden="true" />
            <h3 class="ma-h3 mb-0">Apa rekomendasi resmi?</h3>
          </div>
          <p class="mb-0 fw-semibold ma-measure">{{ explanation.rekomendasiResmi }}</p>
        </article>

        <article v-if="explanation.glossary?.length" class="ma-card ma-col-full">
          <h3 class="ma-h3">Glosarium Istilah Teknis</h3>
          <dl class="mb-0 ma-measure">
            <div v-for="g in explanation.glossary" :key="g.term" class="mb-2">
              <dt class="fw-bold">{{ g.term }}</dt>
              <dd class="ma-muted mb-0">{{ g.meaning }}</dd>
            </div>
          </dl>
        </article>
      </div>
    </section>

    <!-- Prominent Text-Based Official Recommendations -->
    <section class="ma-section ma-card" aria-labelledby="tuli-detail-rec">
      <div class="d-flex align-items-center gap-2 mb-2">
        <i class="bi bi-check2-circle fs-4" style="color: var(--ma-green-deep);" aria-hidden="true" />
        <h2 id="tuli-detail-rec" class="ma-h2 mb-0">Rekomendasi Resmi PVMBG (Verbatim)</h2>
      </div>
      <ol class="mb-0 ps-3 ma-measure">
        <li v-for="(rec, idx) in report.officialRecommendations" :key="idx" class="mb-2 fw-semibold">
          {{ rec }}
        </li>
      </ol>
    </section>

    <!-- BISINDO Video Explanation Component -->
    <TuliBisindoVideo
      :report="report"
      :explanation="explanation"
      heading-id="tuli-detail-bisindo"
    />

    <!-- Collapsible Full Official PVMBG Report -->
    <section class="ma-section ma-card" aria-labelledby="tuli-raw-heading">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <span class="ma-badge mb-1">Verifikasi Teks Resmi</span>
          <h2 id="tuli-raw-heading" class="ma-h2 mb-0">Laporan Resmi Lengkap PVMBG</h2>
        </div>

        <button
          type="button"
          class="ma-btn ma-btn-outline"
          :aria-expanded="showOfficialAccordion"
          aria-controls="tuli-official-raw-body"
          @click="showOfficialAccordion = !showOfficialAccordion"
        >
          <i class="bi bi-file-text" aria-hidden="true" />
          <span>{{ showOfficialAccordion ? 'Tutup Teks Asli' : 'Lihat Teks Asli Lengkap' }}</span>
        </button>
      </div>

      <div v-if="showOfficialAccordion" id="tuli-official-raw-body" class="mt-3 pt-3 border-top ma-grid">
        <div class="ma-col-half">
          <h3 class="ma-h3">Pengamatan Visual &amp; Klimatologi</h3>
          <p class="ma-measure mb-2">{{ report.visualSummary }}</p>
          <p v-if="report.visualOther" class="ma-measure mb-2">{{ report.visualOther }}</p>
          <p class="ma-measure mb-0 ma-muted">{{ report.climatologySummary }}</p>
        </div>

        <div class="ma-col-half">
          <h3 class="ma-h3">Ringkasan Kegempaan</h3>
          <ul class="mb-0 ps-3 ma-measure">
            <li v-for="(s, idx) in report.seismicSummary" :key="idx" class="mb-1">{{ s }}</li>
          </ul>
        </div>

        <div class="ma-col-full ma-card-danger">
          <h3 class="ma-h3" style="color: var(--ma-danger);">Potensi Bahaya Resmi</h3>
          <p class="mb-0 fw-semibold ma-measure">{{ report.hazardPotential }}</p>
        </div>
      </div>
    </section>
  </div>
</template>

