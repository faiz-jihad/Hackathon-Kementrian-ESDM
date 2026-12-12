<script setup lang="ts">
import type { DataSourceMode } from '../../shared/types/merapi'

const props = defineProps<{
  sourceAttribution?: string
  publishedAtWib?: string
  fetchedAt?: string
  dataMode?: DataSourceMode
  disclaimer?: string
}>()

function formatSyncTime(iso?: string) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d) + ' WIB'
  )
}

const dataModeLabel = computed(() => {
  if (props.dataMode === 'live') return 'Data Resmi Daring'
  if (props.dataMode === 'cache') return 'Cache Tersimpan (Offline)'
  return 'Contoh Data Simulasi'
})
</script>

<template>
  <footer class="ios-section pt-3" style="border-top: 1px solid var(--ios-separator);" aria-label="Sumber informasi dan pernyataan resmi">
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
      <p class="ios-caption fw-semibold mb-0" style="color: var(--ios-label);">
        <i class="bi bi-shield-check me-1" style="color: var(--ios-green);" aria-hidden="true" />
        {{ sourceAttribution || 'MAGMA Indonesia, PVMBG' }}
      </p>
      <span class="ios-caption fw-semibold">
        {{ dataModeLabel }}
      </span>
    </div>

    <div class="ios-caption d-flex flex-wrap gap-3 mb-2">
      <span v-if="publishedAtWib">Terbit: {{ publishedAtWib }}</span>
      <span v-if="fetchedAt">Sinkronisasi: {{ formatSyncTime(fetchedAt) }}</span>
    </div>

    <p class="ios-caption mb-0">
      {{
        disclaimer ||
        'Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan platform MAGMA Indonesia.'
      }}
    </p>
  </footer>
</template>
