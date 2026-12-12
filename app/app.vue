<script setup lang="ts">
import type { AccessibilityMode } from '../shared/types/merapi'

const {
  mode,
  isHydrated,
  storageBlocked,
  hydrateMode,
  selectMode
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
const isModePickerOpen = ref(false)

const showStartupLoading = computed(
  () => !isHydrated.value || (mode.value !== null && !isInitialized.value)
)

const startupMessage = computed(() =>
  mode.value === null
    ? 'Menyiapkan aplikasi Inclusive Merapi Assistant...'
    : 'Memuat laporan resmi Gunung Merapi...'
)

function stopActiveTts(): void {
  if (import.meta.client && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
  blindViewRef.value?.stopTts()
}

async function focusMainContent(): Promise<void> {
  await nextTick()
  document.getElementById('main-content')?.focus()
}

async function handleSelectMode(selected: AccessibilityMode): Promise<void> {
  if (mode.value !== selected) {
    stopActiveTts()
    selectMode(selected)
  }
  isModePickerOpen.value = false
  liveAnnouncement.value =
    selected === 'netra'
      ? 'Mode Netra dipilih. Menampilkan laporan Gunung Merapi dengan kontrol audio manual.'
      : 'Mode Tuli dipilih. Menampilkan laporan Gunung Merapi dalam poin ringkas dan ikon.'
  await focusMainContent()
}

async function handleOpenModePicker(): Promise<void> {
  stopActiveTts()
  isModePickerOpen.value = true
  await focusMainContent()
}

async function handleCloseModePicker(): Promise<void> {
  if (mode.value === null) {
    return
  }
  isModePickerOpen.value = false
  await focusMainContent()
}

onMounted(() => {
  hydrateMode()
  initReport()
})
</script>

<template>
  <div :class="showStartupLoading ? 'overflow-hidden' : 'min-vh-100 d-flex flex-column'">
    <NuxtRouteAnnouncer />

    <StartupLoading
      v-if="showStartupLoading"
      :message="startupMessage"
    />

    <ModeOnboarding
      v-else-if="mode === null || isModePickerOpen"
      :storage-blocked="storageBlocked"
      :current-mode="mode"
      @select="handleSelectMode"
      @cancel="handleCloseModePicker"
    />

    <template v-else>
      <AppHeader
        :mode="mode"
        :is-loading="isLoading"
        :is-refreshing="isRefreshing"
        :is-online="isOnline"
        @open-mode-picker="handleOpenModePicker"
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
