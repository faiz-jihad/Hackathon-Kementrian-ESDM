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
  iconBg: string
  iconFg: string
}> = [
  {
    id: 'tuli',
    title: 'Mode Tuli',
    description: 'Visual-first dengan teks ringkas, takarir, dan video atau avatar BISINDO.',
    icon: 'bi-hand-thumbs-up-fill',
    iconBg: 'var(--ios-indigo-bg)',
    iconFg: 'var(--ios-indigo)',
  },
  {
    id: 'netra',
    title: 'Mode Netra',
    description: 'Audio-first dengan asisten suara interaktif dan navigasi pembaca layar.',
    icon: 'bi-soundwave',
    iconBg: 'var(--ios-green-tint)',
    iconFg: 'var(--ios-green)',
  },
  {
    id: 'standard',
    title: 'Mode Umum',
    description: 'Tampilan informasi lengkap dengan laporan resmi, sektor, dan ringkasan AI.',
    icon: 'bi-universal-access',
    iconBg: 'var(--ios-amber-bg)',
    iconFg: 'var(--ios-amber)',
  },
]

function choose(mode: AccessibilityMode) {
  selectedMode.value = mode
  setMode(mode, true)
  if (mode === 'netra') {
    playNetraEarcon('success')
    speakQuickCue('Mode Netra dipilih. Ketuk Lanjutkan untuk mendengarkan informasi Merapi.')
  }
}

function proceed() {
  setMode(selectedMode.value, true)
  if (selectedMode.value === 'netra') {
    playNetraEarcon('tap')
    speakQuickCue('Membuka Beranda Mode Netra.')
  }
  router.push('/dashboard')
}
</script>

<template>
  <AppShell back-to="/" :show-bottom-nav="false">
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero" aria-labelledby="mode-select-title">
        <h1 id="mode-select-title" class="ios-large-title mb-2">
          Pilih Mode Aksesibilitas
        </h1>
        <p class="ios-subhead mb-0">
          Sesuaikan penyajian informasi sesuai kenyamanan Anda. Pengaturan ini dapat diubah kapan saja di Profil.
        </p>
      </section>

      <section class="ios-section" aria-label="Pilihan mode aksesibilitas">
        <div
          role="radiogroup"
          aria-labelledby="mode-select-title"
          class="ios-group"
        >
          <button
            v-for="option in modeOptions"
            :key="option.id"
            type="button"
            role="radio"
            class="ios-row"
            :aria-checked="selectedMode === option.id"
            data-netra-audio="self"
            style="padding-top: 16px; padding-bottom: 16px;"
            @click="choose(option.id)"
          >
            <div class="d-flex align-items-start gap-3">
              <span
                class="ios-squircle mt-1"
                :style="{ background: option.iconBg, color: option.iconFg }"
                aria-hidden="true"
              >
                <i class="bi" :class="option.icon" />
              </span>
              <div>
                <span class="ios-headline d-block mb-1">{{ option.title }}</span>
                <span class="ios-subhead d-block">{{ option.description }}</span>
              </div>
            </div>

            <i
              class="bi fs-4 flex-shrink-0"
              :class="selectedMode === option.id ? 'bi-check-circle-fill' : 'bi-circle'"
              :style="{ color: selectedMode === option.id ? 'var(--ios-green)' : 'var(--ios-separator-strong)' }"
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      <section class="ios-section d-grid">
        <button type="button" class="ios-btn ios-btn-primary" data-netra-audio="self" @click="proceed">
          <span>Lanjutkan</span>
          <i class="bi bi-arrow-right" aria-hidden="true" />
        </button>
      </section>
    </div>
  </AppShell>
</template>
