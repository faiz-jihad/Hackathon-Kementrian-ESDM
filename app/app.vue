<script setup lang="ts">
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
  isOnline,
  liveAnnouncement,
  lastErrorNotice,
  initReport,
  refreshReport
} = useMerapiReport()

const blindViewRef = ref<{ stopTts: () => void } | null>(null)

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

    <div
      v-if="!isHydrated"
      class="container app-shell py-5 text-center"
      role="status"
      aria-live="polite"
    >
      <p class="fw-semibold mb-0">
        Menyiapkan aplikasi Inclusive Merapi Assistant...
      </p>
    </div>

    <ModeOnboarding
      v-else-if="mode === null"
      :storage-blocked="storageBlocked"
      @select="selectMode"
    />

    <template v-else>
      <AppHeader
        :mode="mode"
        :is-refreshing="isRefreshing"
        :is-online="isOnline"
        @toggle-mode="handleToggleMode"
        @refresh="refreshReport"
      />

      <main id="main-content" class="container app-shell pt-3 flex-grow-1" tabindex="-1">
        <ConnectionBanner
          :bundle="bundle"
          :live-announcement="liveAnnouncement"
          :last-error-notice="lastErrorNotice"
        />

        <div
          v-if="isLoading"
          class="alert alert-light border mb-3 text-dark"
          role="status"
          aria-live="polite"
        >
          <i class="bi bi-hourglass-split me-2" aria-hidden="true" />
          Memuat laporan resmi Gunung Merapi...
        </div>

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
    </template>
  </div>
</template>
