<script setup lang="ts">
import type { AiExplanationPayload, OfficialMerapiReport, ReportBundle } from '../../../shared/types/merapi'

const route = useRoute()
const reportId = computed(() => String(route.params.id || ''))

const { settings } = useAccessibility()
const { loading, loadReportById, explainReport, saveForOffline } = useMerapiData()

const bundle = ref<ReportBundle | null>(null)
const explanation = ref<AiExplanationPayload | null>(null)
const explaining = ref(false)
const saveMessage = ref('')
const showTtsBar = ref(false)

useHead({
  title: computed(() =>
    bundle.value
      ? `Detail Laporan ${bundle.value.report.reportDate} — Inclusive Merapi Assistant`
      : 'Detail Laporan Merapi — Inclusive Merapi Assistant'
  ),
})

onMounted(async () => {
  const loaded = await loadReportById(reportId.value)
  bundle.value = loaded
  explanation.value = loaded.explanation
})

const report = computed<OfficialMerapiReport | null>(() => bundle.value?.report || null)

const maxHazardDistance = computed(() => {
  if (!report.value) return '3 km'
  const matches = `${report.value.hazardPotential} ${report.value.officialRecommendations.join(' ')}`.match(
    /\b\d+(?:[.,]\d+)?\s*km\b/gi
  )
  if (!matches || matches.length === 0) return '3 km'
  let maxVal = 0
  for (const m of matches) {
    const n = Number.parseFloat(m.replace(',', '.'))
    if (Number.isFinite(n) && n > maxVal) maxVal = n
  }
  return maxVal > 0 ? `${maxVal} km` : '3 km'
})

async function triggerExplain() {
  if (!report.value) return
  explaining.value = true
  explanation.value = await explainReport(report.value)
  explaining.value = false
}

async function handleSave() {
  if (!report.value) return
  await saveForOffline(report.value, explanation.value)
  saveMessage.value = 'Laporan dan ringkasan tersimpan untuk akses offline.'
}

const ttsLines = computed(() => {
  if (!report.value) return []
  const r = report.value
  const lines = [
    `Halo, berikut laporan aktivitas ${r.volcanoName} dari sumber resmi ${r.sourceAttribution}, terbit pada ${r.publishedAtWib}.`,
    `Saat ini status resminya berada pada ${r.activityStatus}.`,
    `Potensi bahaya resmi yang perlu diwaspadai: ${r.hazardPotential}`,
    `Untuk keselamatan bersama, rekomendasi resmi dari PVMBG adalah: ${r.officialRecommendations.join(' ')}`,
  ]
  if (explanation.value) {
    lines.push(
      'Berikut ringkasan bahasa sederhana sebagai penjelas, bukan informasi resmi.',
      explanation.value.apaYangTerjadi,
      explanation.value.apaArtinya,
      explanation.value.apaYangPerluDipahami
    )
  }
  lines.push('Sebagai pengingat, aplikasi ini bukan kanal peringatan resmi PVMBG.')
  return lines
})

const ttsFullScript = computed(() => ttsLines.value.join(' '))
</script>

<template>
  <AppShell back-to="/laporan">
    <UiLoadingSkeleton
      v-if="loading && !report"
      variant="dashboard"
      :count="2"
      label="Memuat detail laporan Gunung Merapi..."
    />

    <template v-else-if="report">
      <div
        v-if="saveMessage"
        class="ios-section ios-group-padded"
        style="color: var(--ios-green); border-color: var(--ios-green);"
        role="status"
      >
        <span class="ios-subhead fw-semibold" style="color: inherit;">
          <i class="bi bi-check-circle-fill me-1" aria-hidden="true" />
          {{ saveMessage }}
        </span>
      </div>

      <!-- MODE A — TULI (Visual-First) -->
      <TuliReportDetail
        v-if="settings.mode === 'tuli'"
        :report="report"
        :explanation="explanation"
        :explaining="explaining"
        @explain="triggerExplain"
        @save="handleSave"
      />

      <!-- MODE B — NETRA (Screen-Reader-First) -->
      <NetraReportDetail
        v-else-if="settings.mode === 'netra'"
        :report="report"
        :explanation="explanation"
        :explaining="explaining"
        @explain="triggerExplain"
        @save="handleSave"
      />

      <!-- MODE C — STANDARD (Clean Editorial Desktop Bento + Mobile Sheet) -->
      <template v-else>
        <!-- Crisp Editorial Top Header (Zero Negative Margin Overlap Glitches) -->
        <section class="ios-section" aria-labelledby="std-detail-title">
          <div class="d-flex flex-wrap justify-content-between align-items-end gap-3">
            <div>
              <span class="ios-tag-official d-block mb-1">{{ report.sourceAttribution }}</span>
              <h1 id="std-detail-title" class="ios-large-title mb-2">
                {{ report.volcanoName }} — {{ report.reportDate }}
              </h1>
              <div class="d-flex flex-wrap align-items-center gap-2">
                <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
                <span class="ios-caption">· {{ report.publishedAtWib }} ({{ report.periodLabel }})</span>
              </div>
            </div>

            <div class="d-flex flex-wrap align-items-center gap-2">
              <button
                v-if="settings.ttsEnabled"
                type="button"
                class="ios-btn ios-btn-tinted"
                :aria-expanded="showTtsBar"
                @click="showTtsBar = !showTtsBar"
              >
                <i class="bi bi-volume-up-fill" aria-hidden="true" />
                <span>{{ showTtsBar ? 'Tutup Suara' : 'Dengar Laporan' }}</span>
              </button>

              <button
                type="button"
                class="ios-btn ios-btn-primary"
                aria-label="Simpan laporan ini untuk akses offline"
                @click="handleSave"
              >
                <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
                <span>Simpan Offline</span>
              </button>
            </div>
          </div>
        </section>

        <TtsPlayer
          v-if="settings.ttsEnabled && showTtsBar"
          title="Pemutar Suara Laporan"
          :script-text="ttsFullScript"
          :transcript-points="ttsLines"
        />

        <!-- 12-Col Bento Grid Detail -->
        <div class="bento-grid">
          <!-- LEFT COLUMN (7 Cols): Verbatim Official PVMBG Report Card -->
          <section class="bento-span-7" aria-labelledby="official-report-heading">
            <div class="ios-group h-100">
              <div class="ios-card-head">
                <h2 id="official-report-heading" class="ios-headline mb-0">
                  Laporan Resmi PVMBG (Terkunci)
                </h2>
                <span class="ios-tag-official">Verbatim</span>
              </div>

              <div class="ios-card-body">
                <!-- Clean 3-Metric Inset Well -->
                <div class="ios-metric-well mb-4">
                  <div class="ios-metric-item">
                    <span class="ios-caption">Level Resmi</span>
                    <strong class="ios-metric-val">Lv. {{ report.activityLevel }}</strong>
                  </div>
                  <div class="ios-metric-item">
                    <span class="ios-caption">Jarak Bahaya</span>
                    <strong class="ios-metric-val">{{ maxHazardDistance }}</strong>
                  </div>
                  <div class="ios-metric-item">
                    <span class="ios-caption">Jenis Gempa</span>
                    <strong class="ios-metric-val">{{ report.seismicSummary.length }} jenis</strong>
                  </div>
                </div>

                <div class="ios-callout-danger">
                  <span class="ios-caption fw-bold d-block mb-1" style="color: var(--ios-red);">
                    <i class="bi bi-exclamation-octagon-fill me-1" aria-hidden="true" />
                    Potensi Bahaya Resmi PVMBG
                  </span>
                  <p class="ios-body fw-medium mb-0">{{ report.hazardPotential }}</p>
                </div>
              </div>

              <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
                <span class="ios-caption fw-semibold">Pengamatan Visual &amp; Klimatologi</span>
                <p class="ios-body mb-1">{{ report.visualSummary || 'Tidak ada keterangan tambahan.' }}</p>
                <p v-if="report.visualOther" class="ios-body mb-1">{{ report.visualOther }}</p>
                <p v-if="report.climatologySummary" class="ios-subhead mb-0">{{ report.climatologySummary }}</p>
              </div>

              <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
                <span class="ios-caption fw-semibold">Ringkasan Kegempaan</span>
                <ul v-if="report.seismicSummary.length > 0" class="mb-0 ps-3 ios-body">
                  <li v-for="(s, idx) in report.seismicSummary" :key="idx" class="mb-1">{{ s }}</li>
                </ul>
                <p v-else class="ios-subhead mb-0">Tidak ada keterangan tambahan.</p>
              </div>

              <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
                <span class="ios-caption fw-semibold" style="color: var(--ios-green);">
                  Rekomendasi Resmi PVMBG (Verbatim)
                </span>
                <ol class="mb-0 ps-3 ios-body fw-medium">
                  <li v-for="(rec, idx) in report.officialRecommendations" :key="idx" class="mb-1">
                    {{ rec }}
                  </li>
                </ol>
              </div>
            </div>
          </section>

          <!-- RIGHT COLUMN (5 Cols): AI Explanation + Sector Map Stacked Cleanly -->
          <div class="bento-span-5 d-flex flex-column gap-4">
            <section id="penjelasan" aria-labelledby="ai-section-heading">
              <div class="ios-group">
                <div class="ios-card-head">
                  <div>
                    <h2 id="ai-section-heading" class="ios-headline mb-0">
                      Penjelasan Sederhana
                    </h2>
                    <span class="ios-tag-ai">AI · Bukan Resmi</span>
                  </div>
                  <button
                    type="button"
                    class="ios-btn-plain"
                    style="min-height: 38px; padding: 4px 10px;"
                    :disabled="explaining"
                    @click="triggerExplain"
                  >
                    <i class="bi bi-stars" aria-hidden="true" />
                    <span>{{ explaining ? 'Memproses...' : 'Perbarui' }}</span>
                  </button>
                </div>

                <template v-if="explanation">
                  <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                    <span class="ios-caption fw-semibold">Apa yang terjadi?</span>
                    <p class="ios-body mb-0">{{ explanation.apaYangTerjadi }}</p>
                  </div>
                  <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                    <span class="ios-caption fw-semibold">Apa artinya?</span>
                    <p class="ios-body mb-0">{{ explanation.apaArtinya }}</p>
                  </div>
                  <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                    <span class="ios-caption fw-semibold">Apa yang perlu dipahami?</span>
                    <p class="ios-body mb-0">{{ explanation.apaYangPerluDipahami }}</p>
                  </div>
                  <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                    <span class="ios-caption fw-semibold" style="color: var(--ios-green);">Rekomendasi resmi</span>
                    <p class="ios-body fw-medium mb-0">{{ explanation.rekomendasiResmi }}</p>
                  </div>
                </template>

                <div class="ios-card-foot">
                  <p class="ios-caption mb-0">
                    {{
                      explanation?.disclaimer ||
                      'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi PVMBG.'
                    }}
                  </p>
                </div>
              </div>
            </section>

            <MerapiSectorMap :report="report" mode="standard" />
          </div>

          <div class="bento-span-12">
            <SourceAttribution
              :source-attribution="report.sourceAttribution"
              :published-at-wib="report.publishedAtWib"
              :fetched-at="bundle?.fetchedAt"
              :data-mode="bundle?.dataMode"
              :disclaimer="report.disclaimer"
            />
          </div>
        </div>
      </template>

      <SourceAttribution
        v-if="settings.mode !== 'standard'"
        :source-attribution="report.sourceAttribution"
        :published-at-wib="report.publishedAtWib"
        :fetched-at="bundle?.fetchedAt"
        :data-mode="bundle?.dataMode"
        :disclaimer="report.disclaimer"
      />
    </template>
  </AppShell>
</template>
