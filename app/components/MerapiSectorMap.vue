<script setup lang="ts">
import type { AccessibilityMode, OfficialMerapiReport } from '../../shared/types/merapi'

const props = withDefaults(
  defineProps<{
    report: OfficialMerapiReport
    mode?: AccessibilityMode
  }>(),
  {
    mode: 'standard',
  }
)

const { speak, isSupported } = useTts()
const netraStatTab = ref<'sektor' | 'gempa'>('sektor')

interface HazardSectorEntry {
  direction: string
  rivers: string
  distance: string
  icon: string
  colorStyle: string
}

const parsedSectors = computed<HazardSectorEntry[]>(() => {
  const text = `${props.report.hazardPotential} ${props.report.officialRecommendations.join(' ')}`
  const entries: HazardSectorEntry[] = []

  const swMatch = text.match(/selatan[-–\s]+barat daya[^.]*?(\d+\s*km)/i)
  const boyongMatch = text.match(/(?:Sungai|Kali)?\s*Boyong[^.;\d]*(\d+\s*km)/i)
  const krasakMatch = text.match(/(?:Bedog|Krasak|Bebeng)[^.;\d]*(\d+\s*km)/i)
  const seMatch = text.match(/tenggara[^.]*?(\d+\s*km)/i)
  const woroMatch = text.match(/(?:Sungai|Kali)?\s*Woro[^.;\d]*(\d+\s*km)/i)
  const gendolMatch = text.match(/(?:Sungai|Kali)?\s*Gendol[^.;\d]*(\d+\s*km)/i)

  if (boyongMatch) {
    entries.push({
      direction: 'Selatan–Barat Daya',
      rivers: 'Sungai Boyong',
      distance: `maks. ${boyongMatch[1]}`,
      icon: 'bi-diamond-fill',
      colorStyle: 'color: var(--ios-orange);',
    })
  }
  if (krasakMatch) {
    entries.push({
      direction: 'Selatan–Barat Daya',
      rivers: 'Sungai Bedog, Krasak, Bebeng',
      distance: `maks. ${krasakMatch[1]}`,
      icon: 'bi-octagon-fill',
      colorStyle: 'color: var(--ios-red);',
    })
  }
  if (!boyongMatch && !krasakMatch && swMatch) {
    entries.push({
      direction: 'Selatan–Barat Daya',
      rivers: 'Alur sungai sektor Selatan–Barat Daya',
      distance: `hingga ${swMatch[1]}`,
      icon: 'bi-diamond-fill',
      colorStyle: 'color: var(--ios-orange);',
    })
  }

  if (woroMatch) {
    entries.push({
      direction: 'Tenggara',
      rivers: 'Sungai Woro',
      distance: `maks. ${woroMatch[1]}`,
      icon: 'bi-exclamation-triangle-fill',
      colorStyle: 'color: var(--ios-amber);',
    })
  }
  if (gendolMatch) {
    entries.push({
      direction: 'Tenggara',
      rivers: 'Sungai Gendol',
      distance: `hingga ${gendolMatch[1]}`,
      icon: 'bi-diamond-fill',
      colorStyle: 'color: var(--ios-orange);',
    })
  }
  if (!woroMatch && !gendolMatch && seMatch) {
    entries.push({
      direction: 'Tenggara',
      rivers: 'Alur sungai sektor Tenggara',
      distance: `hingga ${seMatch[1]}`,
      icon: 'bi-exclamation-triangle-fill',
      colorStyle: 'color: var(--ios-amber);',
    })
  }

  const radiusMatch = text.match(/radius\s*(\d+\s*km)/i)
  entries.push({
    direction: 'Kawah & Puncak',
    rivers: 'Area lontaran material vulkanik',
    distance: radiusMatch ? `radius ${radiusMatch[1]}` : 'area puncak',
    icon: 'bi-diamond-fill',
    colorStyle: 'color: var(--ios-red);',
  })

  return entries
})

const maxHazardDistance = computed(() => {
  const matches = `${props.report.hazardPotential} ${props.report.officialRecommendations.join(' ')}`.match(
    /\b\d+(?:[.,]\d+)?\s*km\b/gi
  )
  if (!matches || matches.length === 0) return '3 km'
  let maxVal = 0
  for (const m of matches) {
    const n = Number.parseFloat(m.replace(',', '.'))
    if (Number.isFinite(n) && n > maxVal) maxVal = n
  }
  return maxVal > 0 ? `${maxVal} km` : '3 km'
})

const seismicBars = computed(() => {
  const base = props.report.seismicSummary.slice(0, 5)
  const heights = [38, 62, 100, 54, 42]
  return [0, 1, 2, 3, 4].map((idx) => ({
    label: base[idx] || 'Aktivitas terpantau',
    height: heights[idx] || 40,
    isPeak: idx === 2,
  }))
})

const mapAudioSummary = computed(() => {
  const sectorSentences = parsedSectors.value.map(
    (item) => `Sektor ${item.direction}: ${item.rivers}, jarak bahaya ${item.distance}.`
  )
  return `Ringkasan sektor potensi bahaya resmi ${props.report.volcanoName}. ${sectorSentences.join(' ')} Sumber resmi: ${props.report.hazardPotential}`
})
</script>

<template>
  <!-- Mode Netra: Screen 6 Statistics Layout (Unified 22px Card + Full Bento Height) -->
  <section
    v-if="props.mode === 'netra'"
    class="ios-group-padded h-100 d-flex flex-column justify-content-between"
    aria-labelledby="sector-map-heading"
  >
    <div>
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <h2 id="sector-map-heading" class="ios-headline mb-0">
          Statistik Sektor &amp; Parameter
        </h2>

        <button
          v-if="isSupported"
          type="button"
          class="ios-btn-plain"
          style="min-height: 40px; padding: 4px 10px;"
          data-netra-audio="self"
          aria-label="Bacakan daftar sektor potensi bahaya Gunung Merapi"
          @click="speak(mapAudioSummary)"
        >
          <i class="bi bi-volume-up-fill" aria-hidden="true" />
          <span>Bacakan</span>
        </button>
      </div>

      <div class="ios-segmented w-100 mb-3" role="group" aria-label="Pilih tampilan parameter Netra">
        <button
          type="button"
          class="ios-segmented-item"
          :class="{ 'is-active': netraStatTab === 'sektor' }"
          :aria-pressed="netraStatTab === 'sektor'"
          @click="netraStatTab = 'sektor'"
        >
          Sektor Bahaya
        </button>
        <button
          type="button"
          class="ios-segmented-item"
          :class="{ 'is-active': netraStatTab === 'gempa' }"
          :aria-pressed="netraStatTab === 'gempa'"
          @click="netraStatTab = 'gempa'"
        >
          Kegempaan ({{ props.report.seismicSummary.length }})
        </button>
      </div>

      <!-- Decorative Activity Pulse Bars -->
      <div class="netra-mini-bars mb-3" aria-hidden="true">
        <div
          v-for="(bar, idx) in seismicBars"
          :key="idx"
          class="netra-mini-bar"
          :class="{ 'is-peak': bar.isPeak }"
          :style="{ height: `${bar.height}%` }"
        />
      </div>

      <!-- Dual Summary Pills (Unified Navy/Ice & Forest Green Tints) -->
      <div class="netra-stat-pills mb-3">
        <div class="netra-stat-pill-a">
          <span class="ios-caption d-block">Bahaya Maks.</span>
          <strong class="fs-5 ios-tabular">{{ maxHazardDistance }}</strong>
        </div>
        <div class="netra-stat-pill-b">
          <span class="ios-caption d-block">Data Gempa</span>
          <strong class="fs-5 ios-tabular">{{ props.report.seismicSummary.length }} jenis</strong>
        </div>
      </div>
    </div>

    <div v-if="netraStatTab === 'sektor'" class="ios-group" style="box-shadow: none;">
      <div v-for="(item, idx) in parsedSectors" :key="idx" class="ios-row">
        <div class="d-flex align-items-center gap-3">
          <i class="bi flex-shrink-0" :class="item.icon" :style="item.colorStyle" aria-hidden="true" style="font-size: 0.85rem;" />
          <div>
            <span class="ios-headline d-block">{{ item.rivers }}</span>
            <span class="ios-caption">{{ item.direction }}</span>
          </div>
        </div>
        <span class="ios-headline ios-tabular flex-shrink-0" style="color: var(--ios-label-secondary);">
          {{ item.distance }}
        </span>
      </div>
    </div>

    <div v-else class="ios-group" style="box-shadow: none;">
      <div v-for="(s, idx) in props.report.seismicSummary" :key="idx" class="ios-row">
        <span class="ios-subhead" style="color: var(--ios-label);">{{ s }}</span>
      </div>
    </div>
  </section>

  <!-- Mode Tuli & Standard: Unified Header Inside Card + Full Bento Height -->
  <section v-else class="ios-group h-100" aria-labelledby="sector-map-heading">
    <div class="ios-card-head">
      <h2 id="sector-map-heading" class="ios-headline mb-0">
        Parameter &amp; Sektor Bahaya
      </h2>
      <span class="ios-tag-official">PVMBG Resmi</span>
    </div>

    <div
      class="ios-row"
      style="justify-content: center; flex-direction: column; padding-top: 16px; padding-bottom: 14px;"
    >
      <svg
        viewBox="0 0 260 210"
        width="210"
        height="170"
        role="img"
        aria-hidden="true"
        style="max-width: 210px; height: auto;"
      >
        <circle cx="130" cy="105" r="88" fill="none" stroke="currentColor" stroke-opacity="0.16" stroke-dasharray="4 4" stroke-width="1.2" />
        <circle cx="130" cy="105" r="62" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="3 3" stroke-width="1.2" />
        <path d="M 130 105 L 54 152 A 88 88 0 0 0 130 193 Z" fill="#C62828" fill-opacity="0.14" stroke="#C62828" stroke-width="2" />
        <path d="M 130 105 L 130 167 A 62 62 0 0 0 186 130 Z" fill="#9A4D00" fill-opacity="0.14" stroke="#9A4D00" stroke-width="1.7" stroke-dasharray="5 3" />
        <circle cx="130" cy="105" r="36" fill="#B84400" fill-opacity="0.16" stroke="#B84400" stroke-width="2" />
        <polygon points="130,92 140,114 120,114" fill="currentColor" />

        <text x="130" y="12" text-anchor="middle" font-size="10" font-weight="600" fill="currentColor" fill-opacity="0.7">U</text>
        <text x="130" y="206" text-anchor="middle" font-size="10" font-weight="600" fill="currentColor" fill-opacity="0.7">S</text>
        <text x="26" y="108" text-anchor="start" font-size="10" font-weight="600" fill="currentColor" fill-opacity="0.7">B</text>
        <text x="234" y="108" text-anchor="end" font-size="10" font-weight="600" fill="currentColor" fill-opacity="0.7">T</text>

        <text x="86" y="168" text-anchor="middle" font-size="10" font-weight="700" fill="#C62828">Barat Daya</text>
        <text x="176" y="152" text-anchor="middle" font-size="10" font-weight="700" fill="#9A4D00">Tenggara</text>
      </svg>
      <p class="ios-caption mb-0 text-center">
        Skema arah sektor bahaya (bukan peta navigasi lapangan).
      </p>
    </div>

    <div v-for="(item, idx) in parsedSectors" :key="idx" class="ios-row">
      <div class="d-flex align-items-center gap-3">
        <i class="bi flex-shrink-0" :class="item.icon" :style="item.colorStyle" aria-hidden="true" style="font-size: 0.85rem;" />
        <div>
          <span class="ios-headline d-block">{{ item.rivers }}</span>
          <span class="ios-caption">{{ item.direction }}</span>
        </div>
      </div>
      <span class="ios-headline ios-tabular flex-shrink-0" style="color: var(--ios-label-secondary);">
        {{ item.distance }}
      </span>
    </div>

    <div class="ios-card-foot">
      <p class="ios-caption mb-0">
        <strong>Teks asli PVMBG:</strong> {{ props.report.hazardPotential }}
      </p>
    </div>
  </section>
</template>
