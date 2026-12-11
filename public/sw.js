const CACHE_NAME = 'merapi-assistant-shell-v5'
const APP_SHELL_URLS = [
  '/',
  '/mode',
  '/dashboard',
  '/laporan',
  '/tanya',
  '/bantuan',
  '/tersimpan',
  '/offline',
  '/pengaturan',
  '/tentang',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/images/logo.png',
  '/images/logo-mark.png',
  '/images/icon-192.png',
  '/images/icon-512.png',
  '/models/humanforge/body.glb',
  '/models/humanforge/suit.glb',
  '/models/humanforge/hair.glb',
  '/models/humanforge/brows.glb',
  '/models/humanforge/eyes.glb',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Never cache live API responses or protected admin route inside SW
  if (url.pathname.startsWith('/api/') || url.pathname === '/admin') return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(async () => {
          const cached = await caches.match(request)
          if (cached) return cached
          const offlineFallback = await caches.match('/offline')
          return offlineFallback || (await caches.match('/')) || Response.error()
        })
    )
    return
  }

  // Static assets (_nuxt, fonts, css, icons): cache-first with network update
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => cached)

      return cached || networkFetch
    })
  )
})

