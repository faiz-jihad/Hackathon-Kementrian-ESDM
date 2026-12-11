// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  runtimeConfig: {
    magmaApiBaseUrl: 'https://vsi.esdm.go.id/data/api',
    magmaApiToken: '',
    magmaApiTokenExpiresAt: '',
    aiProvider: process.env.NUXT_AI_PROVIDER || 'ollama',
    ollamaBaseUrl: process.env.NUXT_OLLAMA_BASE_URL || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    ollamaModel: process.env.NUXT_OLLAMA_MODEL || process.env.OLLAMA_MODEL || 'qwen3:8b',
    ollamaTimeout: Number(process.env.NUXT_OLLAMA_TIMEOUT || process.env.OLLAMA_TIMEOUT || 60000),
    geminiApiKey: process.env.NUXT_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '',
    adminAccessCode: '',
    public: {
      appName: 'Inclusive Merapi Assistant'
    }
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'id'
      },
      title: 'Inclusive Merapi Assistant',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content:
            'Aplikasi Web Progresif (PWA) penyederhana laporan resmi aktivitas Gunung Merapi dari MAGMA Indonesia (PVMBG) untuk pengguna Tuli, Netra, dan masyarakat umum.'
        },
        { name: 'theme-color', content: '#F8F3E7' }
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', href: '/favicon.ico' },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/images/icon-192.png' },
        { rel: 'apple-touch-icon', href: '/images/icon-192.png' }
      ]
    }
  },
  nitro: {
    routeRules: {
      '/**': {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      },
      '/admin': {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
      '/api/admin/**': {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    },
  },
  css: [
    'bootstrap/dist/css/bootstrap.min.css',
    'bootstrap-icons/font/bootstrap-icons.min.css',
    '@fontsource-variable/atkinson-hyperlegible-next',
    '~/assets/css/main.css'
  ]
})
