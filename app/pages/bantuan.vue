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
    <div class="ma-tuli-stream">
      <section class="ma-section">
        <h1 class="ma-h1 mb-1">Bantuan &amp; Informasi Visual</h1>
        <p class="ma-muted ma-measure mb-0">
          Panduan cepat memahami status Gunung Merapi, notifikasi visual perubahan status, dan tanya jawab teks.
        </p>
      </section>

      <TuliVoiceAssistant
        v-if="latestBundle?.report"
        :report="latestBundle.report"
        :explanation="latestBundle.explanation"
        :data-mode="latestBundle.dataMode"
        :fetched-at="latestBundle.fetchedAt"
      />

      <section class="ma-section ma-card" aria-labelledby="bantuan-level-heading">
        <h2 id="bantuan-level-heading" class="ma-h2 mb-3">Arti 4 Level Aktivitas Gunung Merapi</h2>
        <div class="d-grid gap-2">
          <div class="p-3 rounded-3 border">
            <StatusBadge :level="1" status-label="Level I (Normal)" />
            <p class="small ma-muted mb-0 mt-1">Aktivitas dasar normal, belum ada peningkatan gejala erupsi.</p>
          </div>
          <div class="p-3 rounded-3 border">
            <StatusBadge :level="2" status-label="Level II (Waspada)" />
            <p class="small ma-muted mb-0 mt-1">Aktivitas mulai meningkat di atas normal. Hindari area puncak.</p>
          </div>
          <div class="p-3 rounded-3 border">
            <StatusBadge :level="3" status-label="Level III (Siaga)" />
            <p class="small ma-muted mb-0 mt-1">Potensi bahaya guguran lava &amp; awan panas meningkat. Zona bahaya dilarang dimasuki.</p>
          </div>
          <div class="p-3 rounded-3 border">
            <StatusBadge :level="4" status-label="Level IV (Awas)" />
            <p class="small ma-muted mb-0 mt-1">Tingkat bahaya tertinggi. Ikuti seluruh arahan resmi PVMBG dan otoritas setempat.</p>
          </div>
        </div>
      </section>

      <section class="ma-section ma-card-cream" aria-labelledby="bantuan-links-heading">
        <h2 id="bantuan-links-heading" class="ma-h3 mb-2">Sumber Resmi &amp; Akses Offline</h2>
        <p class="small ma-muted ma-measure mb-3">
          Seluruh status resmi berasal dari MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG.
        </p>
        <div class="d-flex flex-wrap gap-2">
          <NuxtLink to="/tersimpan" class="ma-btn ma-btn-primary">
            <i class="bi bi-bookmark-heart-fill" aria-hidden="true" />
            <span>Laporan Tersimpan</span>
          </NuxtLink>
          <NuxtLink to="/tentang" class="ma-btn ma-btn-outline">
            <i class="bi bi-info-circle" aria-hidden="true" />
            <span>Tentang Aplikasi</span>
          </NuxtLink>
          <NuxtLink to="/offline" class="ma-btn ma-btn-outline">
            <i class="bi bi-wifi-off" aria-hidden="true" />
            <span>Cek Mode Offline</span>
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>

