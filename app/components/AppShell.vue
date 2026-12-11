<script setup lang="ts">
import { playNetraEarcon } from '../utils/netraSound'

const props = withDefaults(
  defineProps<{
    backTo?: string
    showBottomNav?: boolean
  }>(),
  {
    backTo: '',
    showBottomNav: true,
  }
)

const route = useRoute()
const { settings, announcement, initAccessibility } = useAccessibility()
const { isOnline, syncNetworkStatus } = useMerapiData()
const { speakQuickCue } = useTts()

const modeBadgeText = computed(() => {
  if (settings.value.mode === 'tuli') return 'Mode Tuli'
  if (settings.value.mode === 'netra') return 'Mode Netra'
  return 'Mode Umum'
})

const isNetraMode = computed(() => settings.value.mode === 'netra')
const isTuliMode = computed(() => settings.value.mode === 'tuli')

let lastNetraFeedbackMs = 0

function extractButtonCue(el: HTMLElement): string {
  const customCue = el.dataset.netraCue?.trim()
  if (customCue) return customCue

  const visibleText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
  if (visibleText && visibleText.length <= 64) {
    return el.tagName === 'A' ? `Membuka ${visibleText}` : visibleText
  }

  const aria = (el.getAttribute('aria-label') || '').trim()
  if (aria) {
    const shortAria = aria.split(/[.:]/)[0]?.trim() || aria
    return shortAria.slice(0, 64)
  }

  return el.tagName === 'A' ? 'Membuka halaman' : 'Tombol dipilih'
}

function handleNetraControlActivation(event: Event) {
  if (!isNetraMode.value || !import.meta.client) return
  const target = event.target as HTMLElement | null
  if (!target) return

  const el = target.closest(
    'button, a[href], input[type="checkbox"][role="switch"]'
  ) as HTMLElement | null
  if (!el) return

  const now = Date.now()
  if (now - lastNetraFeedbackMs < 80) return
  lastNetraFeedbackMs = now

  const isDisabled =
    el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'
  if (isDisabled) {
    playNetraEarcon('error')
    speakQuickCue('Tombol sedang tidak aktif.')
    return
  }

  const modeAttr = el.dataset.netraAudio
  if (modeAttr === 'self') {
    playNetraEarcon('tap')
    return
  }
  if (modeAttr === 'pause' || modeAttr === 'mic') {
    return
  }
  if (modeAttr === 'stop') {
    playNetraEarcon('listen_stop')
    speakQuickCue('Dihentikan.')
    return
  }

  playNetraEarcon('tap')
  const cue = extractButtonCue(el)
  if (cue) {
    speakQuickCue(cue)
  }
}

onMounted(() => {
  initAccessibility()
  syncNetworkStatus()
  window.addEventListener('online', syncNetworkStatus)
  window.addEventListener('offline', syncNetworkStatus)
  document.addEventListener('click', handleNetraControlActivation, true)
})

onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('online', syncNetworkStatus)
    window.removeEventListener('offline', syncNetworkStatus)
    document.removeEventListener('click', handleNetraControlActivation, true)
  }
})
</script>

<template>
  <div class="ma-canvas">
    <a href="#main-content" class="ma-skip-link">
      Langsung ke Konten Utama
    </a>

    <div aria-live="polite" class="visually-hidden">
      {{ announcement }}
    </div>

    <div class="ma-shell">
      <header class="ma-header" aria-label="Header navigasi utama">
        <div class="d-flex align-items-center gap-2">
          <NuxtLink
            v-if="props.backTo"
            :to="props.backTo"
            :class="isNetraMode ? 'ma-pill-link' : 'ma-icon-btn'"
            aria-label="Kembali ke halaman sebelumnya"
          >
            <i class="bi bi-arrow-left" aria-hidden="true" />
            <span v-if="isNetraMode">Kembali</span>
          </NuxtLink>

          <NuxtLink
            to="/dashboard"
            class="text-decoration-none d-inline-flex align-items-center gap-2 fw-bold"
            style="color: var(--ma-text-main); min-height: 48px; font-size: 1.05rem;"
          >
            <img
              src="/images/logo-mark.png"
              alt=""
              width="34"
              height="24"
              class="ma-brand-mark"
              aria-hidden="true"
            >
            <span>
              <span>Inclusive</span>
              <span class="ms-1" style="color: var(--ma-green-deep);">Merapi</span>
            </span>
          </NuxtLink>
        </div>

        <nav class="d-flex flex-wrap align-items-center gap-2" aria-label="Kontrol aksesibilitas dan status jaringan">
          <NuxtLink
            to="/mode"
            class="ma-pill-link"
            :aria-label="`Mode aktif: ${modeBadgeText}. Ketuk untuk mengganti mode aksesibilitas.`"
          >
            <i
              class="bi"
              :class="isNetraMode ? 'bi-universal-access-circle' : isTuliMode ? 'bi-eye-fill' : 'bi-sliders'"
              aria-hidden="true"
            />
            <span>{{ modeBadgeText }}</span>
          </NuxtLink>

          <NuxtLink
            v-if="!isOnline"
            to="/offline"
            class="ma-pill-link"
            style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
            aria-label="Perangkat sedang offline, buka halaman mode offline"
          >
            <i class="bi bi-wifi-off" aria-hidden="true" />
            <span>Offline</span>
          </NuxtLink>

          <NuxtLink
            v-if="!isTuliMode && !isNetraMode"
            to="/pengaturan"
            class="ma-icon-btn"
            aria-label="Pengaturan aksesibilitas"
          >
            <i class="bi bi-gear-fill" aria-hidden="true" />
          </NuxtLink>
        </nav>
      </header>

      <div
        v-if="!isOnline && route.path !== '/offline'"
        class="ma-section ma-banner"
        style="background: #FEF3C7; color: #78350F; border-color: #B45309;"
        role="status"
      >
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <span class="fw-semibold">
            <i class="bi bi-wifi-off me-1" aria-hidden="true" />
            Anda sedang offline. Menampilkan data tersimpan atau simulasi.
          </span>
          <NuxtLink to="/offline" class="fw-bold text-decoration-underline" style="color: inherit;">
            Detail Mode Offline
          </NuxtLink>
        </div>
      </div>

      <main id="main-content" tabindex="-1">
        <slot />
      </main>
    </div>

    <nav
      v-if="props.showBottomNav"
      class="ma-bottom-nav"
      aria-label="Navigasi utama aplikasi"
    >
      <NuxtLink
        to="/dashboard"
        class="ma-nav-item"
        :class="{ 'is-active': route.path === '/dashboard' }"
        data-netra-cue="Membuka Beranda"
      >
        <i class="bi bi-house-door-fill fs-5" aria-hidden="true" />
        <span>Beranda</span>
      </NuxtLink>

      <NuxtLink
        to="/laporan"
        class="ma-nav-item"
        :class="{ 'is-active': route.path.startsWith('/laporan') }"
        data-netra-cue="Membuka daftar laporan"
      >
        <i class="bi bi-file-earmark-text-fill fs-5" aria-hidden="true" />
        <span>Laporan</span>
      </NuxtLink>

      <!-- Mode Tuli: Bantuan -->
      <NuxtLink
        v-if="isTuliMode"
        to="/bantuan"
        class="ma-nav-item"
        :class="{ 'is-active': route.path === '/bantuan' || route.path === '/tentang' }"
      >
        <i class="bi bi-life-preserver fs-5" aria-hidden="true" />
        <span>Bantuan</span>
      </NuxtLink>

      <!-- Mode Netra: Tanya (Voice Assistant) -->
      <NuxtLink
        v-else-if="isNetraMode"
        to="/tanya"
        class="ma-nav-item"
        :class="{ 'is-active': route.path === '/tanya' }"
        data-netra-cue="Membuka asisten tanya jawab suara"
      >
        <i class="bi bi-mic-fill fs-5" aria-hidden="true" />
        <span>Tanya</span>
      </NuxtLink>

      <!-- Mode Umum: Tersimpan -->
      <NuxtLink
        v-else
        to="/tersimpan"
        class="ma-nav-item"
        :class="{ 'is-active': route.path === '/tersimpan' }"
      >
        <i class="bi bi-bookmark-heart-fill fs-5" aria-hidden="true" />
        <span>Tersimpan</span>
      </NuxtLink>

      <NuxtLink
        to="/pengaturan"
        class="ma-nav-item"
        :class="{ 'is-active': route.path === '/pengaturan' || ( (isTuliMode || isNetraMode) && route.path === '/tersimpan' ) }"
        :data-netra-cue="isNetraMode ? 'Membuka profil dan pengaturan aksesibilitas' : undefined"
      >
        <i
          class="bi fs-5"
          :class="isTuliMode || isNetraMode ? 'bi-person-circle' : 'bi-universal-access-circle'"
          aria-hidden="true"
        />
        <span>{{ isTuliMode || isNetraMode ? 'Profil' : 'Pengaturan' }}</span>
      </NuxtLink>
    </nav>
  </div>
</template>
