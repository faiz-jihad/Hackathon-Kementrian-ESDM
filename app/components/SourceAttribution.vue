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
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d)
}

const dataModeLabel = computed(() => {
  if (props.dataMode === 'live') return 'Data Resmi Online'
  if (props.dataMode === 'cache') return 'Cache Tersimpan (Bukan Data Live)'
  return 'Mode Simulasi (Contoh Data)'
})
</script>

<template>
  <footer class="ma-section ma-card" aria-label="Sumber informasi dan pernyataan resmi">
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
      <span class="fw-bold d-inline-flex align-items-center gap-2">
        <i class="bi bi-shield-check" aria-hidden="true" />
        <span>Sumber informasi: {{ sourceAttribution || 'MAGMA Indonesia, PVMBG' }}</span>
      </span>
      <span class="ma-badge">
        {{ dataModeLabel }}
      </span>
    </div>

    <div class="small ma-muted d-flex flex-wrap gap-3 mb-2">
      <span v-if="publishedAtWib">
        <strong>Waktu Laporan:</strong> {{ publishedAtWib }}
      </span>
      <span v-if="fetchedAt">
        <strong>Sinkronisasi Terakhir:</strong> {{ formatSyncTime(fetchedAt) }}
      </span>
    </div>

    <p class="small fw-semibold mb-0 ma-muted">
      {{
        disclaimer ||
        'Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan MAGMA Indonesia.'
      }}
    </p>
  </footer>
</template>
