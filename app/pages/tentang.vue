<script setup lang="ts">
useHead({
  title: 'Tentang Aplikasi & Sumber Informasi — Inclusive Merapi Assistant',
})
</script>

<template>
  <AppShell back-to="/dashboard">
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero d-flex flex-wrap align-items-center gap-3">
        <img
          src="/images/logo.png"
          alt="Logo Inclusive Merapi Assistant"
          width="96"
          height="72"
          style="border-radius: 14px; object-fit: contain; background: #FFFFFF; padding: 6px; border: 1px solid var(--ios-separator);"
        >
        <div>
          <h1 class="ios-large-title mb-1">Tentang Aplikasi</h1>
          <p class="ios-subhead mb-0">
            Progressive Web App untuk membantu penyandang disabilitas Tuli, Netra, dan masyarakat memahami informasi aktivitas Gunung Merapi.
          </p>
        </div>
      </section>

      <section class="ios-section" aria-labelledby="about-principles">
        <h2 id="about-principles" class="ios-section-label">Prinsip Utama</h2>
        <div class="ios-group">
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 2px;">
            <strong class="ios-headline">Data Resmi Terkunci</strong>
            <span class="ios-subhead">Level aktivitas, potensi bahaya, dan rekomendasi resmi bersumber langsung dari MAGMA Indonesia (PVMBG) dan tidak diubah oleh AI.</span>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 2px;">
            <strong class="ios-headline">AI Sebagai Penerjemah Bahasa</strong>
            <span class="ios-subhead">AI hanya menyederhanakan istilah teknis dengan validasi ketat agar tidak menimbulkan misinformasi.</span>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 2px;">
            <strong class="ios-headline">Inklusif &amp; Aksesibel</strong>
            <span class="ios-subhead">Menyediakan pengalaman berbeda untuk Mode Tuli (visual &amp; BISINDO), Mode Netra (audio &amp; screen reader), dan Mode Umum.</span>
          </div>
          <div class="ios-row" style="flex-direction: column; align-items: flex-start; gap: 2px;">
            <strong class="ios-headline">Tangguh Saat Offline</strong>
            <span class="ios-subhead">Laporan tersimpan di IndexedDB tetap dapat dibuka lengkap dengan label sumber dan waktu pembaruan.</span>
          </div>
        </div>
      </section>

      <section class="ios-section" aria-labelledby="about-source">
        <h2 id="about-source" class="ios-section-label">Sumber &amp; Batasan</h2>
        <div class="ios-group-padded">
          <p class="ios-body mb-2">
            <strong>Sumber Data Resmi:</strong> MAGMA Indonesia, PVMBG — Pusat Vulkanologi dan Mitigasi Bencana Geologi, Badan Geologi, Kementerian ESDM.
          </p>
          <p class="ios-subhead fw-semibold mb-0" style="color: var(--ios-red);">
            Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan platform MAGMA Indonesia.
          </p>
        </div>
      </section>

      <section class="ios-section" aria-labelledby="about-admin">
        <h2 id="about-admin" class="ios-section-label">Pengelola</h2>
        <div class="ios-group">
          <NuxtLink to="/admin" class="ios-row">
            <div class="d-flex align-items-center gap-3">
              <span class="ios-squircle" style="background: var(--ios-surface-secondary); color: var(--ios-label);" aria-hidden="true">
                <i class="bi bi-shield-lock" />
              </span>
              <div>
                <span class="ios-headline d-block">Panel Admin &amp; Validasi BISINDO</span>
                <span class="ios-caption">Status sinkronisasi MAGMA API &amp; log AI (kode akses diperlukan)</span>
              </div>
            </div>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>
    </div>
  </AppShell>
</template>
