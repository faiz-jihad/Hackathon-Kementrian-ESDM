<script setup lang="ts">
import type { WmsLayerKey, WmsMetaResponse } from '../../shared/types/merapi'

const props = defineProps<{
  isOnline: boolean
}>()

const isExpanded = ref(false)
const isLoadingMeta = ref(false)
const metaError = ref<string | null>(null)
const meta = ref<WmsMetaResponse | null>(null)
const selectedLayer = ref<WmsLayerKey>('pmbgi:KRB_GA_2023_KSP')
const failedTileKeys = ref<Record<string, true>>({})
const failedTileCount = computed(() => Object.keys(failedTileKeys.value).length)

const activeLayerOption = computed(() =>
  meta.value?.layers.find((layer) => layer.key === selectedLayer.value) ?? null
)

const activeLegendItems = computed(() => {
  if (selectedLayer.value === 'pmbgi:KRB_GA_2023_KSP') {
    return [
      {
        color: '#ef4444',
        label: 'KRB III (Zona bahaya tertinggi)',
        detail: 'Area sangat rawan awan panas, aliran lava, guguran batu pijar, dan gas beracun di sekitar puncak dan alur sungai utama.'
      },
      {
        color: '#fb7185',
        label: 'KRB II (Zona bahaya menengah)',
        detail: 'Area berpotensi terlanda awan panas, lahar, dan hujan abu lebat saat erupsi meningkat.'
      },
      {
        color: '#facc15',
        label: 'KRB I (Zona waspada lahar/abu)',
        detail: 'Area berpotensi terlanda aliran lahar/banjir material vulkanik dan sebaran abu.'
      }
    ]
  }
  return [
    {
      color: '#dc2626',
      label: 'Zona Rekomendasi Terlarang PVMBG',
      detail: 'Batas radius dan alur sungai yang dilarang untuk aktivitas warga maupun wisata sesuai rekomendasi PVMBG.'
    }
  ]
})

const tiles = computed(() => {
  if (!meta.value || meta.value.isExpired) {
    return []
  }
  const list: Array<{ x: number; y: number; src: string }> = []
  for (let y = meta.value.grid.minY; y <= meta.value.grid.maxY; y += 1) {
    for (let x = meta.value.grid.minX; x <= meta.value.grid.maxX; x += 1) {
      list.push({
        x,
        y,
        src: `/api/merapi/wms/tile?layer=${encodeURIComponent(selectedLayer.value)}&x=${x}&y=${y}`
      })
    }
  }
  return list
})

async function loadMeta(): Promise<void> {
  if (!props.isOnline) {
    metaError.value = 'Peta zona bahaya WMS hanya dapat dimuat saat koneksi internet aktif.'
    return
  }

  isLoadingMeta.value = true
  metaError.value = null
  failedTileKeys.value = {}

  try {
    meta.value = await $fetch<WmsMetaResponse>('/api/merapi/wms/meta')
  } catch {
    metaError.value = 'Gagal memuat metadata peta WMS dari server.'
  } finally {
    isLoadingMeta.value = false
  }
}

function toggleSection(): void {
  isExpanded.value = !isExpanded.value
  if (isExpanded.value && (!meta.value || metaError.value)) {
    loadMeta()
  }
}

function selectLayer(layer: WmsLayerKey): void {
  selectedLayer.value = layer
  failedTileKeys.value = {}
}

function handleTileError(x: number, y: number): void {
  const key = `${selectedLayer.value}-${x}-${y}`
  if (!failedTileKeys.value[key]) {
    failedTileKeys.value = { ...failedTileKeys.value, [key]: true }
  }
}

watch(
  () => props.isOnline,
  (online) => {
    if (online && isExpanded.value && (!meta.value || metaError.value || failedTileCount.value > 0)) {
      loadMeta()
    }
  }
)
</script>

<template>
  <section class="card border-2 mb-4" aria-labelledby="heading-peta-krb">
    <div class="card-header bg-white p-0">
      <h2 id="heading-peta-krb" class="h5 mb-0">
        <button
          type="button"
          class="btn btn-link text-decoration-none text-dark fw-bold w-100 text-start p-3 d-flex align-items-center justify-content-between touch-target"
          :aria-expanded="isExpanded"
          aria-controls="panel-peta-krb"
          @click="toggleSection"
        >
          <span>
            <i class="bi bi-map-fill text-primary me-2" aria-hidden="true" />
            Peta KRB &amp; Zona Rekomendasi Gunung Merapi (Opsional)
          </span>
          <i
            class="bi"
            :class="isExpanded ? 'bi-chevron-up' : 'bi-chevron-down'"
            aria-hidden="true"
          />
        </button>
      </h2>
    </div>

    <div
      id="panel-peta-krb"
      class="collapse"
      :class="{ show: isExpanded }"
    >
      <div class="card-body">
        <div v-if="!isOnline" class="alert alert-warning border mb-0 text-dark" role="status">
          <i class="bi bi-wifi-off me-2" aria-hidden="true" />
          Peta tile WMS tidak tersedia saat offline. Silakan mengacu pada kolom Potensi Bahaya Resmi dan Rekomendasi PVMBG di atas.
        </div>

        <div v-else-if="isLoadingMeta" class="py-3 text-secondary" role="status">
          <i class="bi bi-hourglass-split me-2" aria-hidden="true" />
          Memuat informasi peta KRB Merapi...
        </div>

        <div v-else-if="metaError" class="alert alert-secondary border mb-0 text-dark" role="status">
          <p class="mb-2">
            {{ metaError }}
          </p>
          <button
            type="button"
            class="btn btn-outline-primary btn-sm touch-target fw-semibold"
            @click="loadMeta"
          >
            <i class="bi bi-arrow-clockwise me-1" aria-hidden="true" />
            Coba Muat Ulang Peta
          </button>
        </div>

        <div v-else-if="meta">
          <div v-if="meta.isExpired" class="alert alert-danger border mb-3 text-dark" role="status">
            <p class="mb-2">
              Cache tile peta sudah kedaluwarsa dan tidak ditampilkan sebagai data terkini.
            </p>
            <button
              type="button"
              class="btn btn-outline-dark btn-sm touch-target fw-semibold"
              @click="loadMeta"
            >
              <i class="bi bi-arrow-clockwise me-1" aria-hidden="true" />
              Muat Ulang Metadata Peta
            </button>
          </div>

          <template v-else>
            <div class="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Pilih lapisan peta">
              <button
                v-for="layer in meta.layers"
                :key="layer.key"
                type="button"
                class="btn touch-target fw-semibold"
                :class="selectedLayer === layer.key ? 'btn-primary' : 'btn-outline-primary'"
                :aria-pressed="selectedLayer === layer.key"
                @click="selectLayer(layer.key)"
              >
                {{ layer.label }}
              </button>
            </div>

            <p v-if="activeLayerOption" class="small text-secondary mb-2">
              {{ activeLayerOption.description }}
            </p>

            <div
              v-if="failedTileCount > 0"
              class="alert alert-warning border mb-3 small text-dark"
              role="status"
            >
              Sebagian tile peta ({{ failedTileCount }}) gagal dimuat dari layanan WMS MAGMA.
            </div>

            <div class="wms-grid-viewport mb-2">
              <div
                class="wms-tile-grid mx-auto"
                role="img"
                :aria-label="`Grid peta ${selectedLayer === 'pmbgi:KRB_GA_2023_KSP' ? 'Kawasan Rawan Bencana' : 'Zona Rekomendasi'} Gunung Merapi berpusat di Puncak Merapi pada zoom ${meta.zoom}`"
              >
                <img
                  v-for="tile in tiles"
                  :key="`${selectedLayer}-${tile.x}-${tile.y}`"
                  :src="tile.src"
                  width="96"
                  height="96"
                  alt=""
                  loading="lazy"
                  class="wms-tile-img"
                  :class="{ 'opacity-0': failedTileKeys[`${selectedLayer}-${tile.x}-${tile.y}`] }"
                  @error="handleTileError(tile.x, tile.y)"
                >
                <span class="wms-summit-marker" aria-hidden="true">
                  <i class="bi bi-triangle-fill" style="font-size: 0.7rem" />
                </span>
              </div>
            </div>

            <p class="small text-secondary text-center mb-3">
              Pusat penanda biru: Puncak Gunung Merapi (7,542° LS, 110,442° BT · Zoom {{ meta.zoom }} · Utara di atas)
            </p>

            <div class="border rounded bg-light p-3 mb-3">
              <h3 class="h6 fw-bold mb-2">
                Legenda Peta ({{ activeLayerOption?.label || selectedLayer }})
              </h3>
              <ul class="list-unstyled d-grid gap-2 mb-0 small">
                <li
                  v-for="item in activeLegendItems"
                  :key="item.label"
                  class="d-flex align-items-start gap-2"
                >
                  <span
                    class="wms-legend-swatch mt-1"
                    :style="{ backgroundColor: item.color }"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{{ item.label }}:</strong> {{ item.detail }}
                  </span>
                </li>
              </ul>
            </div>
          </template>

          <p class="small text-secondary mb-1">
            <strong>Sumber Peta:</strong> {{ meta.sourceLabel }}
            <span v-if="meta.lastUpdatedWib"> · Diperbarui: {{ meta.lastUpdatedWib }}</span>
            <span v-else> · Cache tile server 24 jam (zoom {{ meta.zoom }}, 5×5 tile)</span>
          </p>
          <p class="small text-secondary mb-0">
            {{ meta.disclaimer }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
