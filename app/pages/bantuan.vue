<script setup lang="ts">
useHead({
  title: 'Bantuan Mode Tuli — Inclusive Merapi Assistant',
})

const { latestBundle, loadLatest } = useMerapiData()

onMounted(async () => {
  await loadLatest(false)
})
</script>

<template>
  <AppShell back-to="/dashboard">
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero">
        <h1 class="ios-large-title mb-1">Bantuan &amp; Informasi</h1>
        <p class="ios-subhead mb-0">
          Panduan memahami status Gunung Merapi dan tanya jawab visual.
        </p>
      </section>

      <TuliVoiceAssistant
        v-if="latestBundle?.report"
        :report="latestBundle.report"
        :explanation="latestBundle.explanation"
        :data-mode="latestBundle.dataMode"
        :fetched-at="latestBundle.fetchedAt"
      />

      <section class="ios-section" aria-labelledby="bantuan-level-heading">
        <h2 id="bantuan-level-heading" class="ios-section-label">
          Arti 4 Level Aktivitas Merapi
        </h2>
        <div class="ios-group">
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <StatusBadge :level="1" status-label="Level I — Normal" />
            <p class="ios-subhead mb-0" style="color: var(--ios-label);">
              Aktivitas dasar normal, belum ada peningkatan gejala erupsi.
            </p>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <StatusBadge :level="2" status-label="Level II — Waspada" />
            <p class="ios-subhead mb-0" style="color: var(--ios-label);">
              Aktivitas mulai meningkat di atas normal. Hindari area puncak.
            </p>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <StatusBadge :level="3" status-label="Level III — Siaga" />
            <p class="ios-subhead mb-0" style="color: var(--ios-label);">
              Potensi bahaya guguran lava &amp; awan panas meningkat. Zona bahaya dilarang dimasuki.
            </p>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 6px;">
            <StatusBadge :level="4" status-label="Level IV — Awas" />
            <p class="ios-subhead mb-0" style="color: var(--ios-label);">
              Tingkat bahaya tertinggi. Ikuti seluruh arahan resmi PVMBG dan otoritas setempat.
            </p>
          </div>
        </div>
      </section>

      <section class="ios-section" aria-labelledby="bantuan-links-heading">
        <h2 id="bantuan-links-heading" class="ios-section-label">
          Sumber Resmi &amp; Offline
        </h2>
        <div class="ios-group">
          <NuxtLink to="/tersimpan" class="ios-row">
            <span class="ios-headline">Laporan Tersimpan</span>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink to="/tentang" class="ios-row">
            <span class="ios-headline">Tentang Aplikasi</span>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink to="/offline" class="ios-row">
            <span class="ios-headline">Status Mode Offline</span>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>
