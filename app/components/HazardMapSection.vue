<script setup lang="ts">
import type { WmsLayerKey, WmsMetaResponse } from '../../shared/types/merapi'

const MERAPI_SUMMIT_LAT = -7.5407
const MERAPI_SUMMIT_LNG = 110.4457
const AUTO_RETRY_DELAY_MS = 600
const KRB_LAYER: WmsLayerKey = 'pmbgi:KRB_GA_2023_KSP'

const KRB_LEGEND_ITEMS = [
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

const props = defineProps<{
  isOnline: boolean
}>()

const isExpanded = ref(false)
const isLoadingMeta = ref(false)
const metaError = ref<string | null>(null)
const meta = ref<WmsMetaResponse | null>(null)
const failedTileKeys = ref<Record<string, true>>({})
const retryingTileKeys = ref<Record<string, true>>({})
const tileRetryNonces = ref<Record<string, number>>({})
const toggleButtonRef = ref<HTMLButtonElement | null>(null)
const retryButtonRef = ref<HTMLButtonElement | null>(null)
const autoRetryCounts = new Map<string, number>()
const pendingRetryTimers = new Map<string, ReturnType<typeof setTimeout>>()
let metaRequestSeq = 0

const failedTileCount = computed(() => Object.keys(failedTileKeys.value).length)
const retryingTileCount = computed(() => Object.keys(retryingTileKeys.value).length)

const failedMapMessage = computed(() => {
  if (failedTileCount.value === 0) {
    return ''
  }
  const totalPerLayer = tiles.value.length
  const keys = Object.keys(failedTileKeys.value)
  const failedOverlayCount = keys.filter((key) => key.startsWith('overlay:')).length
  const failedBasemapCount = keys.filter((key) => key.startsWith('basemap:')).length

  if (totalPerLayer > 0 && failedOverlayCount >= totalPerLayer && failedBasemapCount >= totalPerLayer) {
    return 'Peta gagal dimuat.'
  }
  if (totalPerLayer > 0 && failedOverlayCount >= totalPerLayer) {
    return 'Lapisan kawasan rawan bencana gagal dimuat.'
  }
  return 'Sebagian peta gagal dimuat.'
})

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
  if (retryingTileCount.value > 0 && failedTileCount.value === 0) {
    return 'Memuat ulang bagian peta yang gagal...'
  }
  if (failedTileCount.value > 0) {
    return failedMapMessage.value
  }
  return ''
})

function getTileKey(kind: 'basemap' | 'overlay', x: number, y: number): string {
  return kind === 'basemap' ? `basemap:${x}:${y}` : `overlay:${KRB_LAYER}:${x}:${y}`
}

function buildTileSrc(kind: 'basemap' | 'overlay', x: number, y: number): string {
  const key = getTileKey(kind, x, y)
  const retryNonce = tileRetryNonces.value[key]
  const base =
    kind === 'basemap'
      ? `/api/merapi/wms/basemap?x=${x}&y=${y}`
      : `/api/merapi/wms/tile?layer=${encodeURIComponent(KRB_LAYER)}&x=${x}&y=${y}`
  return retryNonce ? `${base}&retry=${retryNonce}` : base
}

const summitMarkerStyle = computed(() => {
  if (!meta.value) {
    return { left: '50%', top: '50%' }
  }
  const n = 2 ** meta.value.zoom
  const xFrac = ((MERAPI_SUMMIT_LNG + 180) / 360) * n
  const latRad = (MERAPI_SUMMIT_LAT * Math.PI) / 180
  const yFrac = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  const cols = meta.value.grid.maxX - meta.value.grid.minX + 1
  const rows = meta.value.grid.maxY - meta.value.grid.minY + 1
  const leftPct = Math.max(0, Math.min(100, ((xFrac - meta.value.grid.minX) / cols) * 100))
  const topPct = Math.max(0, Math.min(100, ((yFrac - meta.value.grid.minY) / rows) * 100))
  return {
    left: `${leftPct.toFixed(2)}%`,
    top: `${topPct.toFixed(2)}%`
  }
})

const tiles = computed(() => {
  if (!meta.value || meta.value.isExpired) {
    return []
  }
  const list: Array<{ x: number; y: number; basemapSrc: string; overlaySrc: string }> = []
  for (let y = meta.value.grid.minY; y <= meta.value.grid.maxY; y += 1) {
    for (let x = meta.value.grid.minX; x <= meta.value.grid.maxX; x += 1) {
      list.push({
        x,
        y,
        basemapSrc: buildTileSrc('basemap', x, y),
        overlaySrc: buildTileSrc('overlay', x, y)
      })
    }
  }
  return list
})

function clearRetryTimers(): void {
  for (const timerId of pendingRetryTimers.values()) {
    clearTimeout(timerId)
  }
  pendingRetryTimers.clear()
}

function omitTileKey<T>(mapObj: Record<string, T>, key: string): Record<string, T> {
  if (!(key in mapObj)) {
    return mapObj
  }
  const { [key]: _removed, ...rest } = mapObj
  return rest
}

function resetTransientTileState(): void {
  clearRetryTimers()
  autoRetryCounts.clear()
  retryingTileKeys.value = {}
  failedTileKeys.value = {}
  tileRetryNonces.value = {}
}

async function loadMeta(): Promise<void> {
  const seq = ++metaRequestSeq
  if (!props.isOnline) {
    metaError.value = 'Peta hanya bisa dimuat saat ada koneksi internet.'
    isLoadingMeta.value = false
    return
  }

  resetTransientTileState()
  isLoadingMeta.value = true
  metaError.value = null

  try {
    const result = await $fetch<WmsMetaResponse>('/api/merapi/wms/meta')
    if (seq !== metaRequestSeq) {
      return
    }
    meta.value = result
  } catch {
    if (seq !== metaRequestSeq) {
      return
    }
    metaError.value = 'Peta gagal dimuat.'
  } finally {
    if (seq === metaRequestSeq) {
      isLoadingMeta.value = false
    }
  }
}

function toggleSection(): void {
  isExpanded.value = !isExpanded.value
  if (!isExpanded.value) {
    resetTransientTileState()
    return
  }
  if (!isLoadingMeta.value && (!meta.value || metaError.value)) {
    loadMeta()
  }
}

function handleTileLoad(kind: 'basemap' | 'overlay', x: number, y: number): void {
  const key = getTileKey(kind, x, y)
  const pending = pendingRetryTimers.get(key)
  if (pending) {
    clearTimeout(pending)
    pendingRetryTimers.delete(key)
  }
  retryingTileKeys.value = omitTileKey(retryingTileKeys.value, key)
  failedTileKeys.value = omitTileKey(failedTileKeys.value, key)
}

function handleTileError(kind: 'basemap' | 'overlay', x: number, y: number): void {
  const key = getTileKey(kind, x, y)
  if (props.isOnline && isExpanded.value && (autoRetryCounts.get(key) ?? 0) < 1) {
    autoRetryCounts.set(key, 1)
    retryingTileKeys.value = { ...retryingTileKeys.value, [key]: true }
    const existingTimer = pendingRetryTimers.get(key)
    if (existingTimer) {
      clearTimeout(existingTimer)
    }
    const timerId = setTimeout(() => {
      pendingRetryTimers.delete(key)
      if (!props.isOnline || !isExpanded.value) {
        return
      }
      tileRetryNonces.value = {
        ...tileRetryNonces.value,
        [key]: (tileRetryNonces.value[key] ?? 0) + 1
      }
    }, AUTO_RETRY_DELAY_MS)
    pendingRetryTimers.set(key, timerId)
    return
  }

  retryingTileKeys.value = omitTileKey(retryingTileKeys.value, key)
  if (!failedTileKeys.value[key]) {
    failedTileKeys.value = { ...failedTileKeys.value, [key]: true }
  }
}

function retryFailedTiles(): void {
  if (!props.isOnline || failedTileCount.value === 0 || retryingTileCount.value > 0) {
    return
  }
  const keysToRetry = Object.keys(failedTileKeys.value)
  const nextNonces = { ...tileRetryNonces.value }
  const nextRetrying: Record<string, true> = { ...retryingTileKeys.value }
  for (const key of keysToRetry) {
    const existingTimer = pendingRetryTimers.get(key)
    if (existingTimer) {
      clearTimeout(existingTimer)
      pendingRetryTimers.delete(key)
    }
    nextRetrying[key] = true
    nextNonces[key] = (nextNonces[key] ?? 0) + 1
  }
  retryingTileKeys.value = nextRetrying
  tileRetryNonces.value = nextNonces
  failedTileKeys.value = {}
}

onBeforeUnmount(() => {
  clearRetryTimers()
})

watch(
  () => failedTileCount.value + retryingTileCount.value,
  (currentTotal, previousTotal) => {
    if (
      previousTotal > 0 &&
      currentTotal === 0 &&
      import.meta.client &&
      document.activeElement === retryButtonRef.value
    ) {
      nextTick(() => {
        toggleButtonRef.value?.focus()
      })
    }
  }
)

watch(
  () => props.isOnline,
  (online) => {
    if (!online) {
      clearRetryTimers()
      autoRetryCounts.clear()
      retryingTileKeys.value = {}
      tileRetryNonces.value = {}
      return
    }
    if (isExpanded.value && (!meta.value || metaError.value || failedTileCount.value > 0)) {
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
          ref="toggleButtonRef"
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
      <div v-if="isExpanded" class="card-body p-3 p-sm-4">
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
          <div v-if="meta.isExpired" class="alert alert-danger mb-0 text-dark">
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
            <div
              v-if="failedTileCount > 0 || retryingTileCount > 0"
              class="alert alert-warning mb-3 small text-dark d-flex flex-wrap align-items-center justify-content-between gap-2"
            >
              <span>
                {{
                  retryingTileCount > 0 && failedTileCount === 0
                    ? 'Memuat ulang bagian peta yang gagal...'
                    : failedMapMessage
                }}
              </span>
              <button
                ref="retryButtonRef"
                type="button"
                class="btn btn-sm btn-outline-dark touch-target fw-semibold"
                :class="{ 'opacity-75': retryingTileCount > 0 }"
                :aria-disabled="retryingTileCount > 0 ? 'true' : undefined"
                @click="retryFailedTiles"
              >
                <i class="bi bi-arrow-clockwise me-1" aria-hidden="true" />
                {{ retryingTileCount > 0 ? 'Memuat ulang...' : 'Muat Ulang Bagian Gagal' }}
              </button>
            </div>

            <div class="wms-grid-viewport mb-2">
              <div
                class="wms-tile-grid mx-auto"
                role="img"
                aria-label="Peta Kawasan Rawan Bencana Gunung Merapi dengan penanda puncak gunung"
              >
                <div class="wms-tile-layer wms-tile-layer--basemap" aria-hidden="true">
                  <img
                    v-for="tile in tiles"
                    :key="`basemap-${tile.x}-${tile.y}`"
                    :src="tile.basemapSrc"
                    width="96"
                    height="96"
                    alt=""
                    decoding="async"
                    class="wms-tile-img"
                    :class="{
                      'opacity-0': Boolean(
                        failedTileKeys[`basemap:${tile.x}:${tile.y}`] ||
                          retryingTileKeys[`basemap:${tile.x}:${tile.y}`]
                      )
                    }"
                    @load="handleTileLoad('basemap', tile.x, tile.y)"
                    @error="handleTileError('basemap', tile.x, tile.y)"
                  >
                </div>
                <div class="wms-tile-layer wms-tile-layer--overlay" aria-hidden="true">
                  <img
                    v-for="tile in tiles"
                    :key="`overlay-${tile.x}-${tile.y}`"
                    :src="tile.overlaySrc"
                    width="96"
                    height="96"
                    alt=""
                    decoding="async"
                    class="wms-tile-img"
                    :class="{
                      'opacity-0': Boolean(
                        failedTileKeys[`overlay:${KRB_LAYER}:${tile.x}:${tile.y}`] ||
                          retryingTileKeys[`overlay:${KRB_LAYER}:${tile.x}:${tile.y}`]
                      )
                    }"
                    @load="handleTileLoad('overlay', tile.x, tile.y)"
                    @error="handleTileError('overlay', tile.x, tile.y)"
                  >
                </div>
                <span class="wms-summit-marker" :style="summitMarkerStyle" aria-hidden="true">
                  <i class="bi bi-triangle-fill" style="font-size: 0.7rem" />
                </span>
              </div>
            </div>

            <p class="small text-secondary text-center mb-3">
              Lingkaran biru menandai puncak Gunung Merapi. Arah utara di bagian atas peta.
            </p>

            <div class="border rounded bg-light p-3 mb-0">
              <h3 class="h6 fw-bold mb-2">
                Keterangan Warna
              </h3>
              <ul class="list-unstyled d-grid gap-2 mb-0">
                <li
                  v-for="item in KRB_LEGEND_ITEMS"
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
        </div>
      </div>
    </div>
  </section>
</template>
