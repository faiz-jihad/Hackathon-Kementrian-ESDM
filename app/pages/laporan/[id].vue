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

async function triggerExplain() {
  if (!report.value) return
  explaining.value = true
  explanation.value = await explainReport(report.value)
  explaining.value = false
}

async function handleSave() {
  if (!report.value) return
  await saveForOffline(report.value, explanation.value)
  saveMessage.value = 'Laporan dan ringkasan berhasil disimpan ke perangkat untuk dibaca saat offline.'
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
    <div v-if="loading && !report" class="ma-section ma-card text-center" role="status" aria-live="polite">
      Memuat detail laporan Gunung Merapi...
    </div>

    <template v-else-if="report">
      <div v-if="saveMessage" class="ma-section ma-card-mint" role="status">
        {{ saveMessage }}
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

      <!-- MODE C — STANDARD -->
      <template v-else>
        <section class="ma-section d-flex flex-wrap justify-content-between align-items-start gap-3">
          <div>
            <span class="small fw-bold ma-muted">{{ report.sourceAttribution }}</span>
            <h1 class="ma-h1 mb-1">
              {{ report.volcanoName }} — {{ report.reportDate }}
            </h1>
            <p class="small ma-muted mb-2">{{ report.publishedAtWib }}</p>
            <StatusBadge :level="report.activityLevel" :status-label="report.activityStatus" />
          </div>

          <button
            type="button"
            class="ma-btn ma-btn-primary"
            aria-label="Simpan laporan ini untuk akses offline"
            @click="handleSave"
          >
            <i class="bi bi-bookmark-plus-fill" aria-hidden="true" />
            <span>Simpan Laporan</span>
          </button>
        </section>

        <TtsPlayer
          v-if="settings.ttsEnabled"
          title="Pemutar Suara Laporan"
          :script-text="ttsFullScript"
          :transcript-points="ttsLines"
        />

        <section class="ma-section ma-card" aria-labelledby="official-report-heading">
          <span class="ma-badge mb-1">Data Resmi Terkunci</span>
          <h2 id="official-report-heading" class="ma-h2 mb-3">Laporan Resmi</h2>

          <div class="ma-grid">
            <div class="ma-col-half">
              <h3 class="ma-h3">1. Pengamatan Visual &amp; Klimatologi</h3>
              <p class="ma-measure mb-2">{{ report.visualSummary || 'Tidak ada keterangan tambahan dari laporan resmi.' }}</p>
              <p v-if="report.visualOther" class="ma-measure mb-2">{{ report.visualOther }}</p>
              <p v-if="report.climatologySummary" class="ma-measure mb-0 ma-muted">{{ report.climatologySummary }}</p>
            </div>

            <div class="ma-col-half">
              <h3 class="ma-h3">2. Ringkasan Kegempaan</h3>
              <ul v-if="report.seismicSummary.length > 0" class="mb-0 ps-3 ma-measure">
                <li v-for="(s, idx) in report.seismicSummary" :key="idx" class="mb-1">{{ s }}</li>
              </ul>
              <p v-else class="mb-0 ma-muted">Tidak ada keterangan tambahan dari laporan resmi.</p>
            </div>

            <div class="ma-col-full ma-card-danger">
              <h3 class="ma-h3" style="color: var(--ma-danger);">3. Potensi Bahaya Resmi</h3>
              <p class="mb-0 fw-semibold ma-measure">{{ report.hazardPotential }}</p>
            </div>

            <div class="ma-col-full">
              <h3 class="ma-h3">4. Rekomendasi Resmi PVMBG (Verbatim)</h3>
              <ol class="mb-0 ps-3 ma-measure">
                <li v-for="(rec, idx) in report.officialRecommendations" :key="idx" class="mb-2 fw-semibold">
                  {{ rec }}
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section id="penjelasan" class="ma-section ma-card-mint" aria-labelledby="ai-section-heading">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <div>
              <span class="ma-badge mb-2">
                {{ explanation?.label || 'Penjelasan AI — Bukan Informasi Resmi' }}
              </span>
              <h2 id="ai-section-heading" class="ma-h2 mb-1">Penjelasan Sederhana</h2>
            </div>

            <button
              type="button"
              class="ma-btn ma-btn-coral"
              :disabled="explaining"
              @click="triggerExplain"
            >
              <i class="bi bi-stars" aria-hidden="true" />
              <span>{{ explaining ? 'Menyederhanakan...' : 'Jelaskan dengan Bahasa Sederhana' }}</span>
            </button>
          </div>

          <p class="small ma-measure mb-3">
            {{
              explanation?.disclaimer ||
              'Penjelasan ini membantu memahami laporan resmi dan bukan pengganti informasi dari PVMBG.'
            }}
          </p>

          <div v-if="explanation" class="ma-grid">
            <article class="ma-card ma-col-half">
              <h3 class="ma-h3">1. Apa yang terjadi?</h3>
              <p class="mb-0 ma-measure">{{ explanation.apaYangTerjadi }}</p>
            </article>
            <article class="ma-card ma-col-half">
              <h3 class="ma-h3">2. Apa artinya?</h3>
              <p class="mb-0 ma-measure">{{ explanation.apaArtinya }}</p>
            </article>
            <article class="ma-card ma-col-half">
              <h3 class="ma-h3">3. Apa yang perlu dipahami?</h3>
              <p class="mb-0 ma-measure">{{ explanation.apaYangPerluDipahami }}</p>
            </article>
            <article class="ma-card ma-col-half">
              <h3 class="ma-h3">4. Rekomendasi resmi</h3>
              <p class="mb-0 fw-semibold ma-measure">{{ explanation.rekomendasiResmi }}</p>
            </article>
          </div>
        </section>
      </template>

      <SourceAttribution
        :source-attribution="report.sourceAttribution"
        :published-at-wib="report.publishedAtWib"
        :fetched-at="bundle?.fetchedAt"
        :data-mode="bundle?.dataMode"
        :disclaimer="report.disclaimer"
      />
    </template>
  </AppShell>
</template>
