<script setup lang="ts">
import type {
  BisindoGestureEntry,
  BisindoValidationChecklist,
} from '../../shared/types/bisindo'
import type { InterpreterStatusResponse } from '../../shared/types/interpreter'
import type { AdminStatusSummary } from '../../shared/types/merapi'
import type { HandshapePreset } from '../utils/fingerKinematics'

useHead({
  title: 'Panel Admin — Inclusive Merapi Assistant',
})

const accessCode = ref('')
const authenticated = ref(false)
const loading = ref(false)
const syncing = ref(false)
const errorMsg = ref('')
const summary = ref<AdminStatusSummary | null>(null)
const interpreterStatus = ref<InterpreterStatusResponse | null>(null)
const { savedReports, refreshSavedList } = useMerapiData()

const gestureLibrary = ref<BisindoGestureEntry[]>([])
const selectedGestureId = ref('')
const conceptId = ref('')
const phraseText = ref('')
const meaningText = ref('')
const regionalVariant = ref('Yogyakarta / Jawa Tengah')
const glossSequenceText = ref('')
const facialExpression = ref('fokus_informatif')
const headMovement = ref('netral_tegak')
const eyebrowState = ref('netral')
const reviewComments = ref('')
const validatorName = ref('')
const validatorRole = ref('Juru Bahasa / Perwakilan Komunitas Tuli')
const animationPath = ref('')
const referenceVideo = ref('')
const licenseText = ref('CC-BY-4.0 / PVMBG Open Access')
const reviewChecklist = ref<BisindoValidationChecklist>({
  meaningAccuracy: false,
  handshape: false,
  handMovement: false,
  handOrientation: false,
  location: false,
  facialExpression: false,
  naturalness: false,
  regionalVariation: false,
  subtitleSynchronization: false,
})
const reviewMessage = ref('')
const savingReview = ref(false)

// New concept creation form
const showCreateForm = ref(false)
const newConceptId = ref('')
const newPhrase = ref('')
const newMeaning = ref('')
const newVariant = ref('Yogyakarta / Jawa Tengah')
const creatingEntry = ref(false)

// Admin 3D Finger Calibration Preview (strictly technical rig test, never BISINDO)
const calStageRef = ref<HTMLElement | null>(null)
const calCanvasRef = ref<HTMLCanvasElement | null>(null)
const selectedCalPreset = ref<HandshapePreset>('open_five')
const calInitialized = ref(false)
const {
  status: calStatus,
  hasMorphTargets: calHasMorphTargets,
  initStage: initCalStage,
  play: playCal,
  resetPose: resetCalPose,
} = useBisindoAvatar()

const selectedEntry = computed(() =>
  gestureLibrary.value.find((g) => g.id === selectedGestureId.value) || null
)

async function loadGesturesAndInterpreter() {
  try {
    const [gRes, iStatus] = await Promise.all([
      $fetch<{ entries: BisindoGestureEntry[] }>('/api/interpreter/gestures'),
      $fetch<InterpreterStatusResponse>('/api/interpreter/status'),
    ])
    gestureLibrary.value = gRes.entries
    interpreterStatus.value = iStatus
    const first = gRes.entries[0]
    if (first && !selectedGestureId.value) {
      selectGestureForReview(first)
    }
  } catch {
    // Keep silent if offline
  }
}

function selectGestureForReview(entry: BisindoGestureEntry) {
  selectedGestureId.value = entry.id
  conceptId.value = entry.concept_id
  phraseText.value = entry.phrase
  meaningText.value = entry.meaning
  regionalVariant.value = entry.regional_variant || entry.region || 'pending_validation'
  glossSequenceText.value = (entry.gloss_sequence || []).join(', ')
  facialExpression.value = entry.non_manual_markers?.facialExpression || 'fokus_informatif'
  headMovement.value = entry.non_manual_markers?.headMovement || 'netral_tegak'
  eyebrowState.value = entry.non_manual_markers?.eyebrowState || 'netral'
  reviewComments.value = entry.review_comments || ''
  validatorName.value = entry.validator?.name || ''
  validatorRole.value = entry.validator?.role || 'Juru Bahasa / Perwakilan Komunitas Tuli'
  animationPath.value = entry.animation || ''
  referenceVideo.value = entry.reference_video || ''
  licenseText.value = entry.license || 'CC-BY-4.0 / PVMBG Open Access'
  reviewChecklist.value = { ...entry.checklist }
  reviewMessage.value = ''
}

function parseGlossList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

function syncEntryInList(updated: BisindoGestureEntry) {
  const idx = gestureLibrary.value.findIndex((g) => g.id === updated.id)
  if (idx !== -1) {
    gestureLibrary.value[idx] = updated
  } else {
    gestureLibrary.value.push(updated)
  }
  selectGestureForReview(updated)
}

async function saveGestureMetadata() {
  if (!selectedGestureId.value) return
  savingReview.value = true
  reviewMessage.value = ''
  try {
    const res = await $fetch<{ ok: boolean; entry: BisindoGestureEntry }>(
      `/api/admin/bisindo-gestures/${encodeURIComponent(selectedGestureId.value)}`,
      {
        method: 'PUT',
        headers: { 'x-admin-code': accessCode.value },
        body: {
          concept_id: conceptId.value.trim(),
          phrase: phraseText.value.trim(),
          meaning: meaningText.value.trim(),
          regional_variant: regionalVariant.value.trim(),
          gloss_sequence: parseGlossList(glossSequenceText.value),
          non_manual_markers: {
            facialExpression: facialExpression.value.trim(),
            headMovement: headMovement.value.trim(),
            eyebrowState: eyebrowState.value.trim(),
          },
          animation: animationPath.value.trim() || null,
          reference_video: referenceVideo.value.trim() || null,
          review_comments: reviewComments.value.trim(),
          license: licenseText.value.trim(),
          checklist: reviewChecklist.value,
          validator: validatorName.value.trim()
            ? {
                name: validatorName.value.trim(),
                role: validatorRole.value.trim(),
                reviewedAt: new Date().toISOString(),
              }
            : null,
        },
      }
    )
    syncEntryInList(res.entry)
    reviewMessage.value = `Metadata "${res.entry.concept_id}" disimpan (v${res.entry.version}).`
  } catch (err: unknown) {
    reviewMessage.value =
      (err as { data?: { statusMessage?: string }; statusMessage?: string })?.data
        ?.statusMessage || 'Gagal memperbarui metadata gestur.'
  } finally {
    savingReview.value = false
  }
}

async function approveSelectedGesture() {
  if (!selectedGestureId.value) return
  savingReview.value = true
  reviewMessage.value = ''
  try {
    const res = await $fetch<{ ok: boolean; entry: BisindoGestureEntry }>(
      `/api/admin/bisindo-gestures/${encodeURIComponent(selectedGestureId.value)}/approve`,
      {
        method: 'POST',
        headers: { 'x-admin-code': accessCode.value },
        body: {
          regional_variant: regionalVariant.value.trim(),
          gloss_sequence: parseGlossList(glossSequenceText.value),
          non_manual_markers: {
            facialExpression: facialExpression.value.trim(),
            headMovement: headMovement.value.trim(),
            eyebrowState: eyebrowState.value.trim(),
          },
          animation: animationPath.value.trim() || null,
          reference_video: referenceVideo.value.trim() || null,
          review_comments:
            reviewComments.value.trim() || 'Disetujui oleh penutur & komunitas BISINDO.',
          validator: {
            name: validatorName.value.trim(),
            role: validatorRole.value.trim(),
            reviewedAt: new Date().toISOString(),
          },
          checklist: reviewChecklist.value,
        },
      }
    )
    syncEntryInList(res.entry)
    await loadGesturesAndInterpreter()
    reviewMessage.value = `APPROVED: "${res.entry.concept_id}" (v${res.entry.version}) kini aktif untuk pemutaran produksi.`
  } catch (err: unknown) {
    reviewMessage.value =
      (err as { data?: { statusMessage?: string }; statusMessage?: string })?.data
        ?.statusMessage || 'Approve ditolak: pastikan 9 kriteria, validator, video, dan GLB lengkap.'
  } finally {
    savingReview.value = false
  }
}

async function rejectSelectedGesture(targetStatus: 'rejected' | 'needs_revision') {
  if (!selectedGestureId.value) return
  savingReview.value = true
  reviewMessage.value = ''
  try {
    const res = await $fetch<{ ok: boolean; entry: BisindoGestureEntry }>(
      `/api/admin/bisindo-gestures/${encodeURIComponent(selectedGestureId.value)}/reject`,
      {
        method: 'POST',
        headers: { 'x-admin-code': accessCode.value },
        body: {
          status: targetStatus,
          review_comments: reviewComments.value.trim(),
          validator: validatorName.value.trim()
            ? {
                name: validatorName.value.trim(),
                role: validatorRole.value.trim(),
                reviewedAt: new Date().toISOString(),
              }
            : null,
        },
      }
    )
    syncEntryInList(res.entry)
    await loadGesturesAndInterpreter()
    reviewMessage.value = `Status "${res.entry.concept_id}" ditetapkan ke ${res.entry.validation_status} (v${res.entry.version}).`
  } catch (err: unknown) {
    reviewMessage.value =
      (err as { data?: { statusMessage?: string }; statusMessage?: string })?.data
        ?.statusMessage || 'Gagal menolak/meminta revisi: isi review_comments terlebih dahulu.'
  } finally {
    savingReview.value = false
  }
}

async function createNewConceptEntry() {
  creatingEntry.value = true
  reviewMessage.value = ''
  try {
    const res = await $fetch<{ ok: boolean; entry: BisindoGestureEntry }>(
      '/api/admin/bisindo-gestures',
      {
        method: 'POST',
        headers: { 'x-admin-code': accessCode.value },
        body: {
          concept_id: newConceptId.value.trim(),
          phrase: newPhrase.value.trim(),
          meaning: newMeaning.value.trim(),
          regional_variant: newVariant.value.trim(),
        },
      }
    )
    syncEntryInList(res.entry)
    showCreateForm.value = false
    newConceptId.value = ''
    newPhrase.value = ''
    newMeaning.value = ''
    reviewMessage.value = `Entri baru "${res.entry.concept_id}" ditambahkan dengan status draft.`
  } catch (err: unknown) {
    reviewMessage.value =
      (err as { data?: { statusMessage?: string }; statusMessage?: string })?.data
        ?.statusMessage || 'Gagal membuat konsep baru.'
  } finally {
    creatingEntry.value = false
  }
}

async function runCalibrationPreview(preset: HandshapePreset) {
  selectedCalPreset.value = preset
  if (!calCanvasRef.value || !calStageRef.value) return
  await initCalStage(calCanvasRef.value, calStageRef.value, {
    avatarModelUrl: '/models/humanforge/body.glb',
    playbackQueue: [],
    calibrationPreset: preset,
  })
  calInitialized.value = true
  playCal()
}

async function loadStatus() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await $fetch<AdminStatusSummary>('/api/admin/status', {
      headers: { 'x-admin-code': accessCode.value },
    })
    summary.value = res
    authenticated.value = true
    await Promise.all([refreshSavedList(), loadGesturesAndInterpreter()])
  } catch {
    authenticated.value = false
    errorMsg.value = 'Kode akses admin tidak valid atau gagal memuat status.'
  } finally {
    loading.value = false
  }
}

async function triggerSync() {
  syncing.value = true
  errorMsg.value = ''
  try {
    const res = await $fetch<{ summary: AdminStatusSummary }>('/api/admin/sync', {
      method: 'POST',
      headers: { 'x-admin-code': accessCode.value },
    })
    summary.value = res.summary
  } catch {
    errorMsg.value = 'Sinkronisasi manual gagal dijalankan.'
  } finally {
    syncing.value = false
  }
}
</script>

<template>
  <AppShell back-to="/tentang">
    <section class="ma-section">
      <h1 class="ma-h1">Panel Monitoring &amp; Validasi BISINDO (Admin)</h1>
      <p class="ma-muted ma-measure mb-0">
        Area terproteksi untuk memantau sinkronisasi MAGMA API, layanan Ollama lokal, kamus konsep BISINDO, dan validasi komunitas Tuli. Admin tidak dapat mengubah status resmi MAGMA.
      </p>
    </section>

    <section v-if="!authenticated" class="ma-section">
      <form class="ma-card" @submit.prevent="loadStatus">
        <h2 class="ma-h3 mb-2">Autentikasi Admin</h2>
        <p class="small ma-muted mb-3">
          Masukkan kode akses admin (konfigurasi server <code>NUXT_ADMIN_ACCESS_CODE</code>).
        </p>

        <div class="mb-3">
          <label for="admin-code-input" class="form-label fw-bold">Kode Akses Admin</label>
          <input
            id="admin-code-input"
            v-model="accessCode"
            type="password"
            class="ma-input"
            required
            autocomplete="off"
          />
        </div>

        <div v-if="errorMsg" class="ma-card-danger mb-3" role="alert">
          <span class="fw-semibold" style="color: var(--ma-danger);">{{ errorMsg }}</span>
        </div>

        <button type="submit" class="ma-btn ma-btn-primary" :disabled="loading">
          <i class="bi bi-unlock-fill" aria-hidden="true" />
          <span>{{ loading ? 'Memeriksa...' : 'Masuk ke Panel Admin' }}</span>
        </button>
      </form>
    </section>

    <template v-else-if="summary">
      <section class="ma-section d-flex flex-wrap gap-2">
        <button type="button" class="ma-btn ma-btn-primary" :disabled="syncing" @click="triggerSync">
          <i class="bi bi-arrow-repeat" aria-hidden="true" />
          <span>{{ syncing ? 'Menyinkronkan...' : 'Sinkronkan MAGMA Sekarang' }}</span>
        </button>

        <button type="button" class="ma-btn ma-btn-outline" @click="loadStatus">
          Muat Ulang Status
        </button>
      </section>

      <div v-if="errorMsg" class="ma-section ma-card-danger" role="alert">
        <span class="fw-semibold" style="color: var(--ma-danger);">{{ errorMsg }}</span>
      </div>

      <section class="ma-section">
        <div class="ma-grid">
          <article class="ma-card ma-col-half">
            <h2 class="ma-h3 mb-2">Status Integrasi MAGMA</h2>
            <ul class="list-unstyled mb-0 d-grid gap-1 small">
              <li><strong>Konfigurasi Base URL &amp; Token:</strong> {{ summary.magmaConfigured ? 'Aktif' : 'Belum Lengkap' }}</li>
              <li><strong>Token Kedaluwarsa:</strong> {{ summary.tokenExpiresAt }}</li>
              <li><strong>Status Sinkronisasi Terakhir:</strong> {{ summary.lastSyncStatus }}</li>
              <li><strong>Waktu Sinkronisasi:</strong> {{ summary.lastSyncAt || '-' }}</li>
              <li><strong>Laporan di Cache Server:</strong> {{ summary.cachedReportCount }} laporan</li>
            </ul>
          </article>

          <article class="ma-card ma-col-half">
            <h2 class="ma-h3 mb-2">Status Ollama Lokal &amp; Kamus BISINDO</h2>
            <ul class="list-unstyled mb-0 d-grid gap-1 small">
              <li>
                <strong>Daemon Ollama:</strong>
                {{ interpreterStatus?.ollama.reachable ? `Aktif (v${interpreterStatus.ollama.version || '-'})` : 'Tidak Terhubung' }}
              </li>
              <li><strong>Model Konfigurasi:</strong> {{ interpreterStatus?.ollama.configured_model || '-' }}</li>
              <li>
                <strong>Model Terpasang:</strong>
                {{ interpreterStatus?.ollama.installed_models.length ? interpreterStatus.ollama.installed_models.join(', ') : 'Belum ada model (/api/tags kosong)' }}
              </li>
              <li>
                <strong>Entri Kamus BISINDO:</strong>
                {{ interpreterStatus?.dictionary.approved_entries || 0 }} approved / {{ interpreterStatus?.dictionary.total_entries || 0 }} total
              </li>
              <li><strong>Laporan Tersimpan Lokal:</strong> {{ savedReports.length }} laporan</li>
            </ul>
          </article>

          <!-- Curated BISINDO Validation Workflow -->
          <article class="ma-card ma-col-full" aria-labelledby="admin-bisindo-heading">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <h2 id="admin-bisindo-heading" class="ma-h3 mb-0">
                Workflow Validasi Kamus Konsep BISINDO
              </h2>
              <button
                type="button"
                class="ma-btn ma-btn-outline"
                @click="showCreateForm = !showCreateForm"
              >
                <i class="bi bi-plus-circle" aria-hidden="true" />
                <span>{{ showCreateForm ? 'Tutup Form Konsep' : 'Tambah Konsep Baru' }}</span>
              </button>
            </div>
            <p class="small ma-muted ma-measure mb-3">
              Hanya entri berstatus <strong>approved</strong> (9 kriteria + validator + video referensi + klip .glb) yang dapat diputar di Mode Tuli.
            </p>

            <!-- Create Concept Form -->
            <form
              v-if="showCreateForm"
              class="ma-card-mint d-grid gap-2 mb-3"
              @submit.prevent="createNewConceptEntry"
            >
              <h3 class="ma-h3 mb-1">Tambah Entri Konsep BISINDO (Draft)</h3>
              <div class="ma-grid">
                <div class="ma-col-half">
                  <label for="new-concept-id" class="form-label fw-bold small">Concept ID</label>
                  <input id="new-concept-id" v-model="newConceptId" type="text" class="ma-input" placeholder="HAZARD_SECTOR_SOUTH" required>
                </div>
                <div class="ma-col-half">
                  <label for="new-phrase" class="form-label fw-bold small">Frasa Target</label>
                  <input id="new-phrase" v-model="newPhrase" type="text" class="ma-input" placeholder="BAHAYA SELATAN" required>
                </div>
                <div class="ma-col-half">
                  <label for="new-meaning" class="form-label fw-bold small">Makna Bahasa Indonesia</label>
                  <input id="new-meaning" v-model="newMeaning" type="text" class="ma-input" placeholder="Sektor potensi bahaya di lereng selatan." required>
                </div>
                <div class="ma-col-half">
                  <label for="new-variant" class="form-label fw-bold small">Varian Regional BISINDO</label>
                  <input id="new-variant" v-model="newVariant" type="text" class="ma-input">
                </div>
              </div>
              <div>
                <button type="submit" class="ma-btn ma-btn-primary" :disabled="creatingEntry">
                  <span>{{ creatingEntry ? 'Menyimpan...' : 'Simpan Draft Baru' }}</span>
                </button>
              </div>
            </form>

            <!-- Concept Selector Pills -->
            <div class="d-flex flex-wrap gap-2 mb-3">
              <button
                v-for="item in gestureLibrary"
                :key="item.id"
                type="button"
                class="ma-btn"
                :class="selectedGestureId === item.id ? 'ma-btn-primary' : 'ma-btn-outline'"
                @click="selectGestureForReview(item)"
              >
                <span>{{ item.concept_id }} (v{{ item.version }} · {{ item.validation_status }})</span>
              </button>
            </div>

            <!-- Selected Concept Review Form -->
            <div v-if="selectedEntry" class="ma-card-cream d-grid gap-3">
              <div class="ma-grid">
                <div class="ma-col-half">
                  <label for="bisindo-concept-id" class="form-label fw-bold small">Semantic Concept ID</label>
                  <input id="bisindo-concept-id" v-model="conceptId" type="text" class="ma-input">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-phrase" class="form-label fw-bold small">Label Frasa</label>
                  <input id="bisindo-phrase" v-model="phraseText" type="text" class="ma-input">
                </div>

                <div class="ma-col-full">
                  <label for="bisindo-meaning" class="form-label fw-bold small">Makna Indonesia Sederhana</label>
                  <input id="bisindo-meaning" v-model="meaningText" type="text" class="ma-input">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-variant" class="form-label fw-bold small">Varian Regional BISINDO</label>
                  <input id="bisindo-variant" v-model="regionalVariant" type="text" class="ma-input" placeholder="Yogyakarta / Jawa Tengah">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-gloss" class="form-label fw-bold small">Urutan Gloss Tervalidasi (pisahkan koma)</label>
                  <input id="bisindo-gloss" v-model="glossSequenceText" type="text" class="ma-input" placeholder="Diisi penutur BISINDO">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-anim-path" class="form-label fw-bold small">Path Aset Animasi GLB (.glb)</label>
                  <input id="bisindo-anim-path" v-model="animationPath" type="text" class="ma-input" placeholder="/animations/status-siaga.glb">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-ref-vid" class="form-label fw-bold small">Referensi Video Penutur BISINDO</label>
                  <input id="bisindo-ref-vid" v-model="referenceVideo" type="text" class="ma-input" placeholder="/references/siaga-ref.mp4">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-expr" class="form-label fw-bold small">Ekspresi Wajah (Non-Manual Marker)</label>
                  <input id="bisindo-expr" v-model="facialExpression" type="text" class="ma-input">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-head" class="form-label fw-bold small">Gerak Kepala (Non-Manual)</label>
                  <input id="bisindo-head" v-model="headMovement" type="text" class="ma-input">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-val-name" class="form-label fw-bold small">Nama Penutur / Validator Tuli</label>
                  <input id="bisindo-val-name" v-model="validatorName" type="text" class="ma-input" placeholder="Nama validator komunitas Tuli">
                </div>

                <div class="ma-col-half">
                  <label for="bisindo-val-role" class="form-label fw-bold small">Peran Validator</label>
                  <input id="bisindo-val-role" v-model="validatorRole" type="text" class="ma-input">
                </div>

                <div class="ma-col-full">
                  <label for="bisindo-review-comments" class="form-label fw-bold small">Catatan Review &amp; Alasan Persetujuan / Penolakan</label>
                  <textarea id="bisindo-review-comments" v-model="reviewComments" rows="2" class="ma-input" />
                </div>
              </div>

              <div>
                <p class="fw-bold small mb-2">9 Kriteria Evaluasi BISINDO:</p>
                <div class="d-flex flex-wrap gap-3 small">
                  <label
                    v-for="(label, key) in ({
                      meaningAccuracy: 'Akurasi makna',
                      handshape: 'Handshape',
                      handMovement: 'Gerak tangan',
                      handOrientation: 'Orientasi tangan',
                      location: 'Lokasi isyarat',
                      facialExpression: 'Ekspresi wajah',
                      naturalness: 'Kealamian',
                      regionalVariation: 'Variasi regional',
                      subtitleSynchronization: 'Sinkron takarir',
                    } as Record<keyof BisindoValidationChecklist, string>)"
                    :key="key"
                    class="d-inline-flex align-items-center gap-1"
                  >
                    <input v-model="reviewChecklist[key]" type="checkbox" class="form-check-input">
                    <span>{{ label }}</span>
                  </label>
                </div>
              </div>

              <div v-if="reviewMessage" class="ma-banner small fw-semibold" role="status">
                {{ reviewMessage }}
              </div>

              <div class="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  class="ma-btn ma-btn-outline"
                  :disabled="savingReview"
                  @click="saveGestureMetadata"
                >
                  <span>Simpan Metadata (PUT)</span>
                </button>
                <button
                  type="button"
                  class="ma-btn ma-btn-primary"
                  :disabled="savingReview"
                  @click="approveSelectedGesture"
                >
                  <i class="bi bi-check-circle-fill" aria-hidden="true" />
                  <span>Setujui (Approve)</span>
                </button>
                <button
                  type="button"
                  class="ma-btn ma-btn-coral"
                  :disabled="savingReview"
                  @click="rejectSelectedGesture('needs_revision')"
                >
                  <span>Minta Revisi</span>
                </button>
                <button
                  type="button"
                  class="ma-btn ma-btn-outline"
                  :disabled="savingReview"
                  @click="rejectSelectedGesture('rejected')"
                >
                  <span>Tolak (Reject)</span>
                </button>
              </div>

              <!-- Revision History -->
              <div v-if="selectedEntry.revision_history?.length" class="pt-2 border-top">
                <h3 class="ma-h3 mb-2">Riwayat Revisi ({{ selectedEntry.revision_history.length }})</h3>
                <ul class="list-unstyled mb-0 d-grid gap-1 small">
                  <li v-for="rev in [...selectedEntry.revision_history].reverse()" :key="rev.version + rev.timestamp">
                    <strong>v{{ rev.version }} [{{ rev.action }} → {{ rev.status_after }}]</strong>
                    oleh {{ rev.actor }} ({{ rev.timestamp }}): {{ rev.comment }}
                  </li>
                </ul>
              </div>
            </div>
          </article>

          <!-- Technical Hand/Finger Rig Calibration Tool (Admin Only) -->
          <article class="ma-card ma-col-full" aria-labelledby="admin-rig-cal-heading">
            <h2 id="admin-rig-cal-heading" class="ma-h3 mb-1">
              Kalibrasi Teknis Rig Jari &amp; Morph Target (Khusus Admin)
            </h2>
            <p class="small ma-muted ma-measure mb-3">
              Menguji anatomi tekukan 30 sendi jari Mixamo pada HumanForge GLB (bukan terjemahan BISINDO). Status Morph Target GLB:
              <strong>{{ calInitialized ? (calHasMorphTargets ? 'Tersedia' : '0 Morph Target (Fallback Kepala)') : 'Belum dimuat' }}</strong>.
            </p>
            <div class="d-flex flex-wrap gap-2 mb-3">
              <button
                v-for="preset in (['open_five', 'index_point', 'flat_calm', 'alert_stop'] as const)"
                :key="preset"
                type="button"
                class="ma-btn"
                :class="calInitialized && selectedCalPreset === preset ? 'ma-btn-gold' : 'ma-btn-outline'"
                @click="runCalibrationPreview(preset)"
              >
                <span>Uji Pose Jari: {{ preset }}</span>
              </button>
              <button type="button" class="ma-btn ma-btn-outline" @click="resetCalPose">
                Reset Pose
              </button>
            </div>
            <div
              ref="calStageRef"
              class="ma-bisindo-stage"
              style="max-width: 420px; background: #EFE7D3;"
            >
              <canvas ref="calCanvasRef" class="w-100 h-100 d-block" />
            </div>
            <p class="small ma-muted mt-2 mb-0">Status Kalibrasi Rig: {{ calStatus }}</p>
          </article>

          <article class="ma-card ma-col-full" aria-labelledby="admin-logs-heading">
            <h2 id="admin-logs-heading" class="ma-h3 mb-2">Log Sinkronisasi Terbaru</h2>
            <p v-if="summary.recentLogs.length === 0" class="small ma-muted mb-0">
              Belum ada catatan sinkronisasi pada sesi server ini.
            </p>
            <ul v-else class="list-unstyled mb-0 d-grid gap-2">
              <li
                v-for="(log, idx) in summary.recentLogs"
                :key="idx"
                class="ma-card-cream small"
              >
                <strong>[{{ log.status.toUpperCase() }}] {{ log.event }}</strong> — {{ log.detail }}
                <div class="ma-muted">{{ log.timestamp }}</div>
              </li>
            </ul>
          </article>
        </div>
      </section>
    </template>
  </AppShell>
</template>
