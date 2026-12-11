<script setup lang="ts">
useHead({
  title: 'Tentang Aplikasi & Sumber Informasi — Inclusive Merapi Assistant',
})
</script>

<template>
  <AppShell back-to="/dashboard">
    <section class="ma-section">
      <div class="ma-grid align-items-center">
        <div class="ma-col-full d-flex flex-wrap align-items-center gap-3">
          <div class="ma-welcome-logo-frame" style="padding: 12px 18px;">
            <img
              src="/images/logo.png"
              alt="Logo Inclusive Merapi Assistant"
              width="156"
              height="116"
              class="ma-welcome-logo"
              style="max-width: 156px;"
            >
          </div>
          <div>
            <h1 class="ma-h1">Tentang Aplikasi &amp; Sumber Informasi</h1>
            <p class="ma-muted ma-measure mb-0">
              Inclusive Merapi Assistant adalah Progressive Web App (PWA) yang membantu penyandang disabilitas Tuli, Netra, dan masyarakat umum memahami laporan aktivitas Gunung Merapi.
            </p>
          </div>
        </div>
      </div>
    </section>

    <section class="ma-section">
      <div class="ma-grid">
        <article class="ma-card ma-col-half" aria-labelledby="about-principles">
          <h2 id="about-principles" class="ma-h3 mb-2">Prinsip Utama</h2>
          <ul class="mb-0 ps-3 ma-measure">
            <li class="mb-1"><strong>Data Resmi Terkunci:</strong> Level aktivitas, potensi bahaya, dan rekomendasi resmi bersumber langsung dari MAGMA Indonesia (PVMBG) dan tidak diubah oleh AI.</li>
            <li class="mb-1"><strong>AI Sebagai Penerjemah Bahasa:</strong> AI hanya menyederhanakan istilah teknis dan selalu disertai pelindung validasi (*guardrail*).</li>
            <li class="mb-1"><strong>Inklusif &amp; Aksesibel:</strong> Menyediakan Mode Tuli (visual-first), Mode Netra (screen reader &amp; TTS manual), dan Mode Umum.</li>
            <li><strong>Tangguh Saat Offline:</strong> Laporan tersimpan di IndexedDB tetap dapat dibuka dengan label waktu pembaruan yang jelas.</li>
          </ul>
        </article>

        <article class="ma-card ma-col-half d-flex flex-column justify-content-between" aria-labelledby="about-source">
          <div>
            <h2 id="about-source" class="ma-h3 mb-2">Sumber Data &amp; Batasan</h2>
            <p class="ma-measure mb-2">
              <strong>Sumber Data Resmi:</strong> MAGMA Indonesia, PVMBG — Pusat Vulkanologi dan Mitigasi Bencana Geologi, Badan Geologi, Kementerian ESDM.
            </p>
            <p class="mb-0 fw-semibold ma-measure" style="color: var(--ma-danger);">
              Aplikasi ini bukan kanal peringatan resmi PVMBG dan tidak menggantikan platform MAGMA Indonesia.
            </p>
          </div>
        </article>

        <article class="ma-card-cream ma-col-full" aria-labelledby="about-admin">
          <h2 id="about-admin" class="ma-h3 mb-2">Area Pengelola / Admin</h2>
          <p class="small ma-muted ma-measure mb-3">
            Untuk memeriksa status sinkronisasi MAGMA API, masa berlaku token server, dan log proses AI (terlindungi kode akses).
          </p>
          <NuxtLink to="/admin" class="ma-btn ma-btn-outline">
            <i class="bi bi-shield-lock" aria-hidden="true" />
            <span>Buka Panel Admin</span>
          </NuxtLink>
        </article>
      </div>
    </section>
  </AppShell>
</template>
