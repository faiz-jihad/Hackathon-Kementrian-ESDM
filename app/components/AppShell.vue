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
  <div class="ios-app">
    <a href="#main-content" class="ma-skip-link">
      Langsung ke Konten Utama
    </a>

    <div aria-live="polite" class="visually-hidden">
      {{ announcement }}
    </div>

    <header class="ios-navbar" aria-label="Header navigasi utama">
      <div class="ios-navbar-inner">
        <div class="d-flex align-items-center gap-2">
          <NuxtLink
            v-if="props.backTo"
            :to="props.backTo"
            class="ios-nav-back"
            aria-label="Kembali ke halaman sebelumnya"
          >
            <i class="bi bi-chevron-left fs-5" aria-hidden="true" />
            <span>Kembali</span>
          </NuxtLink>

          <NuxtLink
            v-else
            to="/dashboard"
            class="ios-brand-link"
          >
            <span class="ios-avatar-badge" aria-hidden="true">
              <img
                src="/images/logo-mark.png"
                alt=""
                width="24"
                height="18"
                class="ios-brand-mark"
              >
            </span>
            <span>
              <span class="d-block ios-caption" style="line-height: 1.1;">MAGMA Indonesia · PVMBG</span>
              <span class="fw-bold" style="font-size: 1rem;">Inclusive Merapi</span>
            </span>
          </NuxtLink>
        </div>

        <nav class="d-flex align-items-center gap-2" aria-label="Kontrol aksesibilitas">
          <NuxtLink
            v-if="!isOnline"
            to="/offline"
            class="ios-mode-pill"
            style="background: var(--ios-amber-bg); color: var(--ios-amber);"
            aria-label="Perangkat sedang offline, lihat detail mode offline"
          >
            <i class="bi bi-wifi-off" aria-hidden="true" />
            <span>Offline</span>
          </NuxtLink>

          <NuxtLink
            to="/mode"
            class="ios-mode-pill"
            :aria-label="`Mode aktif: ${modeBadgeText}. Ketuk untuk mengganti mode.`"
          >
            <i
              class="bi"
              :class="isNetraMode ? 'bi-waveform' : isTuliMode ? 'bi-hand-thumbs-up' : 'bi-sliders2'"
              aria-hidden="true"
            />
            <span>{{ modeBadgeText }}</span>
          </NuxtLink>

          <NuxtLink
            v-if="!isTuliMode && !isNetraMode"
            to="/pengaturan"
            class="ios-circle-icon-btn"
            aria-label="Pengaturan aksesibilitas"
          >
            <i class="bi bi-gear" aria-hidden="true" />
          </NuxtLink>
        </nav>
      </div>
    </header>

    <main id="main-content" tabindex="-1" class="ios-main">
      <div
        v-if="!isOnline && route.path !== '/offline'"
        class="ios-section ios-banner-warn"
        role="status"
      >
        <div class="small fw-medium">
          <i class="bi bi-wifi-off me-1" aria-hidden="true" />
          Offline — Menampilkan salinan lokal atau simulasi.
        </div>
        <NuxtLink to="/offline" class="small fw-semibold text-decoration-underline flex-shrink-0" style="color: inherit;">
          Detail
        </NuxtLink>
      </div>

      <slot />
    </main>

    <div v-if="props.showBottomNav" class="ios-tabbar-dock-wrap">
      <nav
        class="ios-tabbar"
        aria-label="Navigasi utama aplikasi"
      >
        <div class="ios-tabbar-inner">
          <NuxtLink
            to="/dashboard"
            class="ios-tab-item"
            :class="{ 'is-active': route.path === '/dashboard' }"
            :aria-current="route.path === '/dashboard' ? 'page' : undefined"
            data-netra-cue="Membuka Beranda"
          >
            <i class="bi fs-6" :class="route.path === '/dashboard' ? 'bi-house-door-fill' : 'bi-house-door'" aria-hidden="true" />
            <span>Beranda</span>
          </NuxtLink>

          <NuxtLink
            to="/laporan"
            class="ios-tab-item"
            :class="{ 'is-active': route.path.startsWith('/laporan') }"
            :aria-current="route.path.startsWith('/laporan') ? 'page' : undefined"
            data-netra-cue="Membuka daftar laporan"
          >
            <i class="bi fs-6" :class="route.path.startsWith('/laporan') ? 'bi-file-text-fill' : 'bi-file-text'" aria-hidden="true" />
            <span>Laporan</span>
          </NuxtLink>

          <NuxtLink
            v-if="isTuliMode"
            to="/bantuan"
            class="ios-tab-item"
            :class="{ 'is-active': route.path === '/bantuan' || route.path === '/tentang' }"
            :aria-current="route.path === '/bantuan' || route.path === '/tentang' ? 'page' : undefined"
          >
            <i class="bi fs-6" :class="route.path === '/bantuan' ? 'bi-question-circle-fill' : 'bi-question-circle'" aria-hidden="true" />
            <span>Bantuan</span>
          </NuxtLink>

          <NuxtLink
            v-else-if="isNetraMode"
            to="/tanya"
            class="ios-tab-item"
            :class="{ 'is-active': route.path === '/tanya' }"
            :aria-current="route.path === '/tanya' ? 'page' : undefined"
            data-netra-cue="Membuka asisten tanya jawab suara"
          >
            <i class="bi fs-6" :class="route.path === '/tanya' ? 'bi-mic-fill' : 'bi-mic'" aria-hidden="true" />
            <span>Tanya</span>
          </NuxtLink>

          <NuxtLink
            v-else
            to="/tersimpan"
            class="ios-tab-item"
            :class="{ 'is-active': route.path === '/tersimpan' }"
            :aria-current="route.path === '/tersimpan' ? 'page' : undefined"
          >
            <i class="bi fs-6" :class="route.path === '/tersimpan' ? 'bi-bookmark-fill' : 'bi-bookmark'" aria-hidden="true" />
            <span>Tersimpan</span>
          </NuxtLink>

          <NuxtLink
            to="/pengaturan"
            class="ios-tab-item"
            :class="{ 'is-active': route.path === '/pengaturan' || ((isTuliMode || isNetraMode) && route.path === '/tersimpan') }"
            :aria-current="route.path === '/pengaturan' || ((isTuliMode || isNetraMode) && route.path === '/tersimpan') ? 'page' : undefined"
            :data-netra-cue="isNetraMode ? 'Membuka profil dan pengaturan aksesibilitas' : undefined"
          >
            <i
              class="bi fs-6"
              :class="route.path === '/pengaturan' ? 'bi-person-fill' : 'bi-person'"
              aria-hidden="true"
            />
            <span>{{ isTuliMode || isNetraMode ? 'Profil' : 'Pengaturan' }}</span>
          </NuxtLink>
        </div>
      </nav>
    </div>
  </div>
</template>
