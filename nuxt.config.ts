// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  runtimeConfig: {
    magmaApiBaseUrl: 'https://vsi.esdm.go.id/data/api',
    magmaApiToken: '',
    magmaApiTokenExpiresAt: ''
  },
  css: [
    'bootstrap/dist/css/bootstrap.min.css',
    'bootstrap-icons/font/bootstrap-icons.min.css',
    '@fontsource-variable/atkinson-hyperlegible-next',
    '~/assets/css/main.css'
  ]
})
