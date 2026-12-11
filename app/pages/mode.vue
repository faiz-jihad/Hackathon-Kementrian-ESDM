<script setup lang="ts">
import type { AccessibilityMode } from '../../shared/types/merapi'
import { playNetraEarcon } from '../utils/netraSound'

useHead({
  title: 'Pilih Mode Aksesibilitas — Inclusive Merapi Assistant',
})

const router = useRouter()
const { settings, initAccessibility, setMode } = useAccessibility()
const { speakQuickCue } = useTts()
const selectedMode = ref<AccessibilityMode>('standard')

onMounted(() => {
  initAccessibility()
  selectedMode.value = settings.value.mode
})

const modeOptions: Array<{
  id: AccessibilityMode
  title: string
  description: string
  icon: string
  accentBg: string
  accentText: string
}> = [
  {
    id: 'tuli',
    title: 'Mode Tuli',
    description: 'Informasi visual, teks ringkas, ikon jelas, dan video BISINDO.',
    icon: 'bi-eye-fill',
    accentBg: '#E98265',
    accentText: '#1F1412',
  },
  {
    id: 'netra',
    title: 'Mode Netra',
    description: 'Asisten suara, laporan audio, dan navigasi ramah pembaca layar.',
    icon: 'bi-volume-up-fill',
    accentBg: '#557B55',
    accentText: '#FFFFFF',
  },
  {
    id: 'standard',
    title: 'Mode Umum',
    description: 'Dashboard visual konvensional dengan ringkasan resmi Merapi.',
    icon: 'bi-universal-access',
    accentBg: '#F2B84B',
    accentText: '#1F2937',
  },
]

function choose(mode: AccessibilityMode) {
  selectedMode.value = mode
  setMode(mode, true)
  if (mode === 'netra') {
    playNetraEarcon('success')
    speakQuickCue('Mode Netra dipilih. Ketuk Lanjutkan ke Dashboard untuk mendengarkan informasi Merapi.')
  }
}

function proceed() {
  setMode(selectedMode.value, true)
  if (selectedMode.value === 'netra') {
    playNetraEarcon('tap')
    speakQuickCue('Membuka Dashboard Mode Netra.')
  }
  router.push('/dashboard')
}
</script>

<template>
  <AppShell back-to="/" :show-bottom-nav="false">
    <section class="ma-section" aria-labelledby="mode-select-title">
      <h1 id="mode-select-title" class="ma-h1">
        Informasi Merapi yang mudah diakses semua orang.
      </h1>
      <p class="ma-muted ma-measure mb-0">
        Pilih pengalaman yang paling nyaman untuk Anda. Mode dapat diganti kapan saja di halaman Profil.
      </p>
    </section>

    <section class="ma-section" aria-label="Pilihan mode aksesibilitas">
      <div
        role="radiogroup"
        aria-labelledby="mode-select-title"
        class="ma-grid"
      >
        <div v-for="option in modeOptions" :key="option.id" class="ma-col-full">
          <button
            type="button"
            role="radio"
            class="ma-mode-card"
            :aria-checked="selectedMode === option.id"
            data-netra-audio="self"
            @click="choose(option.id)"
          >
            <div class="d-flex align-items-start gap-3">
              <div
                class="d-flex align-items-center justify-content-center flex-shrink-0"
                style="width: 52px; min-height: 52px; border-radius: 12px; font-size: 1.5rem;"
                :style="{ background: option.accentBg, color: option.accentText }"
                aria-hidden="true"
              >
                <i class="bi" :class="option.icon" />
              </div>

              <div class="flex-grow-1">
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                  <span class="fw-bold fs-5">{{ option.title }}</span>
                  <span
                    v-if="selectedMode === option.id"
                    class="ma-badge"
                    style="background: var(--ma-green-deep); color: #FFFFFF; border-color: transparent;"
                  >
                    <i class="bi bi-check-circle-fill" aria-hidden="true" />
                    <span>Dipilih</span>
                  </span>
                </div>
                <p class="mb-0 ma-muted ma-measure">{{ option.description }}</p>
              </div>
            </div>
          </button>
        </div>
      </div>
    </section>

    <section class="ma-section">
      <div class="ma-grid">
        <div class="ma-col-full d-grid">
          <button type="button" class="ma-btn ma-btn-primary" data-netra-audio="self" @click="proceed">
            <span>Lanjutkan</span>
            <i class="bi bi-arrow-right" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  </AppShell>
</template>
