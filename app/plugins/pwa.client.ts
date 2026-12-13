export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function collectRuntimeAssetUrls(): string[] {
  const origin = window.location.origin
  const urls = new Set<string>()

  for (const entry of performance.getEntriesByType('resource')) {
    if (entry.name.startsWith(origin)) {
      const path = entry.name.slice(origin.length)
      if (path.startsWith('/_nuxt/') || path.startsWith('/icons/')) {
        urls.add(path)
      }
    }
  }

  for (const el of document.querySelectorAll('script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]')) {
    const raw = el.getAttribute('src') || el.getAttribute('href')
    if (raw && raw.startsWith('/_nuxt/')) {
      urls.add(raw)
    }
  }

  return Array.from(urls)
}

async function cleanupDevServiceWorkers(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((registration) => registration.unregister()))
    }
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith('merapi-')).map((key) => caches.delete(key))
      )
    }
  } catch {
    // Non-fatal cleanup.
  }
}

async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) {
    return
  }

  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    const registration = await navigator.serviceWorker.ready
    const activeWorker = registration.active || navigator.serviceWorker.controller
    if (activeWorker) {
      activeWorker.postMessage({
        type: 'CACHE_URLS',
        urls: collectRuntimeAssetUrls()
      })
    }
  } catch {
    // Non-fatal: app still works online and with IndexedDB/simulation fallback.
  }
}

export default defineNuxtPlugin(() => {
  const deferredPrompt = useState<BeforeInstallPromptEvent | null>('pwa-install-prompt', () => null)
  const isInstalled = useState<boolean>('pwa-installed', () => false)

  if (!import.meta.client) {
    return
  }

  if (window.matchMedia('(display-mode: standalone)').matches) {
    isInstalled.value = true
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt.value = null
    isInstalled.value = true
  })

  if (import.meta.dev) {
    void cleanupDevServiceWorkers()
    return
  }

  if (document.readyState === 'complete') {
    void registerServiceWorker()
  } else {
    window.addEventListener('load', () => {
      void registerServiceWorker()
    }, { once: true })
  }
})
