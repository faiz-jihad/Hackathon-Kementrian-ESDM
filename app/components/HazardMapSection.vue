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
const mapStatusAnnouncement = computed(() => {
  if (!isExpanded.value) {
    return ''
  }
  if (!props.isOnline) {
    return 'Peta hanya bisa dimuat saat ada koneksi internet.'
  }
  if (isLoadingMeta.value) {
    return 'Memuat peta...'
  }
  if (metaError.value) {
    return metaError.value
  }
  if (meta.value?.isExpired) {
    return 'Data peta sudah terlalu lama sehingga tidak ditampilkan.'
  }
  if (failedTileCount.value > 0) {
    return 'Sebagian peta gagal dimuat.'
  }
  return ''
})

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
    metaError.value = 'Peta hanya bisa dimuat saat ada koneksi internet.'
    return
  }

  isLoadingMeta.value = true
  metaError.value = null
  failedTileKeys.value = {}

  try {
    meta.value = await $fetch<WmsMetaResponse>('/api/merapi/wms/meta')
  } catch {
    metaError.value = 'Peta gagal dimuat.'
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
  <section class="card mb-4" aria-labelledby="heading-peta-krb">
    <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
      {{ mapStatusAnnouncement }}
    </div>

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
            Peta Kawasan Rawan Bencana Gunung Merapi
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
      <div class="card-body p-3 p-sm-4">
        <div v-if="!isOnline" class="alert alert-warning mb-0 text-dark">
          <i class="bi bi-wifi-off me-2" aria-hidden="true" />
          Peta hanya bisa dimuat saat ada koneksi internet.
        </div>

        <div v-else-if="isLoadingMeta" class="py-3 text-secondary">
          <i class="bi bi-hourglass-split me-2" aria-hidden="true" />
          Memuat peta...
        </div>

        <div v-else-if="metaError" class="alert alert-secondary mb-0 text-dark">
          <p class="mb-2">
            {{ metaError }}
          </p>
          <button
            type="button"
            class="btn btn-outline-primary touch-target fw-semibold"
            @click="loadMeta"
          >
            <i class="bi bi-arrow-clockwise me-1" aria-hidden="true" />
            Coba Lagi
          </button>
        </div>

        <div v-else-if="meta">
          <div v-if="meta.isExpired" class="alert alert-danger mb-3 text-dark">
            <p class="mb-2">
              Data peta sudah terlalu lama sehingga tidak ditampilkan.
            </p>
            <button
              type="button"
              class="btn btn-outline-dark touch-target fw-semibold"
              @click="loadMeta"
            >
              <i class="bi bi-arrow-clockwise me-1" aria-hidden="true" />
              Muat Ulang Peta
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

            <div
              v-if="failedTileCount > 0"
              class="alert alert-warning mb-3 small text-dark"
            >
              Sebagian peta gagal dimuat.
            </div>

            <div class="wms-grid-viewport mb-2">
              <div
                class="wms-tile-grid mx-auto"
                role="img"
                :aria-label="`Peta ${selectedLayer === 'pmbgi:KRB_GA_2023_KSP' ? 'Kawasan Rawan Bencana' : 'Zona Rekomendasi'} Gunung Merapi dengan puncak di tengah peta`"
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
              Lingkaran biru di tengah adalah puncak Gunung Merapi. Arah utara di bagian atas peta.
            </p>

            <div class="border rounded bg-light p-3 mb-3">
              <h3 class="h6 fw-bold mb-2">
                Keterangan Warna
              </h3>
              <ul class="list-unstyled d-grid gap-2 mb-0">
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

          <p class="small text-secondary mb-0">
            Sumber peta: {{ meta.sourceLabel }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
