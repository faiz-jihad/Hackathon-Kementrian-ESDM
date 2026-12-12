<script setup lang="ts">
import type { AccessibilityMode } from '../../shared/types/merapi'
import type { BeforeInstallPromptEvent } from '../plugins/pwa.client'

const props = defineProps<{
  mode: AccessibilityMode
  isLoading: boolean
  isRefreshing: boolean
  isOnline: boolean
}>()

const emit = defineEmits<{
  toggleMode: []
  refresh: []
}>()

const deferredPrompt = useState<BeforeInstallPromptEvent | null>('pwa-install-prompt', () => null)
const isInstalled = useState<boolean>('pwa-installed', () => false)

const nextModeLabel = computed(() =>
  props.mode === 'tuli' ? 'Mode Netra (Screen Reader & TTS)' : 'Mode Tuli (Teks & Ikon)'
)

const currentModeText = computed(() =>
  props.mode === 'tuli' ? 'Mode Tuli aktif' : 'Mode Netra aktif'
)

async function handleInstall(): Promise<void> {
  if (!deferredPrompt.value) {
    return
  }
  await deferredPrompt.value.prompt()
  await deferredPrompt.value.userChoice
  deferredPrompt.value = null
}
</script>

<template>
  <header class="border-bottom bg-white sticky-md-top shadow-sm">
    <a class="visually-hidden-focusable skip-link touch-target" href="#main-content">
      Lewati ke konten utama
    </a>

    <div class="container app-shell py-2">
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div>
          <p class="fw-bold mb-0 fs-5 text-dark">
            <i class="bi bi-geo-alt-fill text-primary me-1" aria-hidden="true" />
            Inclusive Merapi Assistant
          </p>
          <p class="mb-0 small text-secondary">
            {{ currentModeText }}
          </p>
        </div>

        <div class="d-flex flex-wrap gap-2">
          <button
            type="button"
            class="btn btn-outline-primary touch-target fw-semibold"
            :disabled="isLoading || isRefreshing"
            :aria-label="
              isOnline
                ? 'Perbarui laporan Gunung Merapi terbaru dari server'
                : 'Perbarui laporan (perangkat sedang offline)'
            "
            @click="emit('refresh')"
          >
            <i
              class="bi me-1"
              :class="isLoading || isRefreshing ? 'bi-hourglass-split' : 'bi-arrow-clockwise'"
              aria-hidden="true"
            />
            <span>{{ isRefreshing ? 'Memperbarui...' : 'Perbarui Laporan' }}</span>
          </button>

          <button
            type="button"
            class="btn btn-primary touch-target fw-semibold"
            :aria-label="`Ganti Mode ke ${nextModeLabel}`"
            @click="emit('toggleMode')"
          >
            <i class="bi bi-arrow-left-right me-1" aria-hidden="true" />
            <span>Ganti Mode</span>
          </button>

          <button
            v-if="deferredPrompt && !isInstalled"
            type="button"
            class="btn btn-dark touch-target fw-semibold"
            aria-label="Pasang aplikasi Inclusive Merapi Assistant ke layar beranda"
            @click="handleInstall"
          >
            <i class="bi bi-download me-1" aria-hidden="true" />
            <span>Pasang Aplikasi</span>
          </button>
        </div>
      </div>
    </div>
  </header>
</template>
