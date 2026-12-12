const SHELL_CACHE = 'merapi-shell-v1'
const ASSET_CACHE = 'merapi-assets-v1'
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png'
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, ASSET_CACHE])
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !validCaches.has(key)).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') {
    return
  }

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  // Never serve cached /api/** responses from Service Worker; IndexedDB handles valid report pairs
  // and expired WMS tiles must never appear as current data.
  if (url.pathname.startsWith('/api/')) {
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy)).catch(() => {})
          }
          return response
        })
        .catch(async () => {
          const cachedRoot = await caches.match('/')
          return cachedRoot || new Response('Offline', { status: 503, statusText: 'Offline' })
        })
    )
    return
  }

  const isStaticAsset =
    url.pathname.startsWith('/_nuxt/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.ico' ||
    /\.(?:css|js|woff2?|png|svg|ico)$/i.test(url.pathname)

  if (isStaticAsset) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok) {
              cache.put(request, response.clone()).catch(() => {})
            }
            return response
          })
          .catch(() => null)

        if (cached) {
          event.waitUntil(networkPromise)
          return cached
        }

        const networkResponse = await networkPromise
        return networkResponse || new Response('Offline', { status: 503, statusText: 'Offline' })
      })
    )
  }
})
