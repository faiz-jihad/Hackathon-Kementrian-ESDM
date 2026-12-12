<script setup lang="ts">
import type { AccessibilityMode } from '../shared/types/merapi'

const {
  mode,
  isHydrated,
  storageBlocked,
  hydrateMode,
  selectMode,
  toggleMode
} = useAccessibilityMode()

const {
  bundle,
  isLoading,
  isRefreshing,
  isInitialized,
  isOnline,
  liveAnnouncement,
  lastErrorNotice,
  initReport,
  refreshReport
} = useMerapiReport()

const blindViewRef = ref<{ stopTts: () => void } | null>(null)

const showStartupLoading = computed(
  () => !isHydrated.value || (mode.value !== null && !isInitialized.value)
)

const startupMessage = computed(() =>
  mode.value === null
    ? 'Menyiapkan aplikasi Inclusive Merapi Assistant...'
    : 'Memuat laporan resmi Gunung Merapi...'
)

async function handleSelectMode(selected: AccessibilityMode): Promise<void> {
  selectMode(selected)
  liveAnnouncement.value =
    selected === 'netra'
      ? 'Mode Netra dipilih. Menampilkan laporan Gunung Merapi dengan kontrol audio manual.'
      : 'Mode Tuli dipilih. Menampilkan laporan Gunung Merapi dalam poin ringkas dan ikon.'
  await nextTick()
  const mainEl = document.getElementById('main-content')
  mainEl?.focus()
}

function handleToggleMode(): void {
  if (import.meta.client && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
  blindViewRef.value?.stopTts()
  const nextMode = toggleMode()
  liveAnnouncement.value =
    nextMode === 'netra'
      ? 'Tampilan beralih ke Mode Netra dengan struktur screen reader dan kontrol suara TTS.'
      : 'Tampilan beralih ke Mode Tuli dengan teks ringkas dan ikon.'
}

onMounted(() => {
  hydrateMode()
  initReport()
})
</script>

<template>
  <div class="min-vh-100 d-flex flex-column">
    <NuxtRouteAnnouncer />

    <StartupLoading
      v-if="showStartupLoading"
      :mode="mode"
      :message="startupMessage"
    />

    <ModeOnboarding
      v-else-if="mode === null"
      :storage-blocked="storageBlocked"
      @select="handleSelectMode"
    />

    <template v-else>
      <AppHeader
        :mode="mode"
        :is-loading="isLoading"
        :is-refreshing="isRefreshing"
        :is-online="isOnline"
        @toggle-mode="handleToggleMode"
        @refresh="refreshReport"
      />

      <main id="main-content" class="container app-shell pt-3 flex-grow-1" tabindex="-1">
        <ConnectionBanner
          :bundle="bundle"
          :is-online="isOnline"
          :is-refreshing="isRefreshing"
          :live-announcement="liveAnnouncement"
          :last-error-notice="lastErrorNotice"
        />

        <DeafModeView
          v-if="mode === 'tuli'"
          :bundle="bundle"
          :is-online="isOnline"
        />

        <BlindModeView
          v-else
          ref="blindViewRef"
          :bundle="bundle"
        />
      </main>

      <footer class="container app-shell border-top py-3 small text-secondary">
        <p class="mb-1 fw-semibold text-dark">
          Sumber informasi: {{ bundle.official.sourceLabel }} · Waktu laporan: {{ bundle.official.reportTimeWib }}
        </p>
        <p class="mb-0">
          {{ bundle.official.disclaimer }}
        </p>
      </footer>
    </template>
  </div>
</template>
