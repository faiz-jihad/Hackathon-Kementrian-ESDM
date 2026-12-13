// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  app: {
    head: {
      htmlAttrs: {
        lang: 'id'
      },
      title: 'Inclusive Merapi Assistant | Informasi Gunung Merapi Aksesibel',
      meta: [
        {
          name: 'description',
          content:
            'Aplikasi Web Progresif (PWA) penyederhana informasi resmi aktivitas Gunung Merapi dari MAGMA Indonesia (PVMBG) untuk pengguna Tuli dan netra.'
        },
        {
          name: 'theme-color',
          content: '#0b3d91'
        }
      ],
      link: [
        {
          rel: 'manifest',
          href: '/manifest.webmanifest'
        },
        {
          rel: 'icon',
          type: 'image/png',
          sizes: '192x192',
          href: '/icons/icon-192.png'
        },
        {
          rel: 'apple-touch-icon',
          href: '/icons/icon-192.png'
        }
      ]
    }
  },
  runtimeConfig: {
    magmaApiBaseUrl: 'https://vsi.esdm.go.id/data/api',
    magmaAppId: '',
    magmaSecretKey: '',
    magmaApiToken: '',
    magmaApiTokenExpiresAt: '',
    cronSecret: '',
    aiBaseUrl: '',
    aiApiKey: '',
    aiModel: ''
  },
  routeRules: {
    '/sw.js': {
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Service-Worker-Allowed': '/'
      }
    },
    '/manifest.webmanifest': {
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8'
      }
    }
  },
  vite: {
    server: {
      allowedHosts: ['.trycloudflare.com']
    }
  },
  hooks: {
    'vite:extendConfig'(viteConfig) {
      // @nuxt/vite-builder 4.7.1 still sets deprecated css.devSourcemap under Vite 8.4+.
      const cssConfig = viteConfig.css as Record<string, unknown> | undefined
      if (cssConfig && typeof cssConfig.devSourcemap === 'boolean') {
        const cssSourcemap = cssConfig.devSourcemap
        delete cssConfig.devSourcemap
        const existingSourcemap = viteConfig.dev?.sourcemap
        // @ts-ignore
        viteConfig.dev = {
          ...viteConfig.dev,
          sourcemap:
            typeof existingSourcemap === 'boolean'
              ? { js: existingSourcemap, css: cssSourcemap }
              : { ...existingSourcemap, css: existingSourcemap?.css ?? cssSourcemap }
        }
      }
    }
  },
  css: [
    'bootstrap/dist/css/bootstrap.min.css',
    'bootstrap-icons/font/bootstrap-icons.min.css',
    '@fontsource-variable/atkinson-hyperlegible-next',
    '~/assets/css/main.css'
  ]
})
