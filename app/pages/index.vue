<script setup lang="ts">
useHead({
  title: 'Selamat Datang — Inclusive Merapi Assistant',
})

const { settings, initAccessibility } = useAccessibility()

onMounted(() => {
  initAccessibility()
})
</script>

<template>
  <AppShell :show-bottom-nav="false">
    <section class="ma-section ma-grid align-items-center" aria-labelledby="welcome-heading">
      <div class="ma-col-full text-center py-2">
        <p class="small fw-bold ma-muted mb-1">MAGMA Indonesia · Layanan Informasi Inklusif</p>
        <h1 id="welcome-heading" class="ma-h1 mb-3">
          Informasi Merapi yang mudah diakses semua orang.
        </h1>

        <figure class="ma-welcome-logo-frame mx-auto my-3">
          <img
            src="/images/logo.png"
            alt="Logo Inclusive Merapi Assistant: gunung berapi hijau dengan asap lembut, lengkung matahari kuning, dan tiga figur inklusif."
            width="280"
            height="208"
            class="ma-welcome-logo"
          >
        </figure>

        <p class="mx-auto ma-muted ma-measure my-3" style="font-size: 1.05rem;">
          Laporan resmi Gunung Merapi dari PVMBG dalam tampilan visual BISINDO untuk Mode Tuli atau panduan suara untuk Mode Netra.
        </p>

        <div class="d-grid gap-3 mx-auto mt-4" style="max-width: 340px;">
          <NuxtLink to="/mode" class="ma-btn ma-btn-primary">
            <span>Pilih Mode Aksesibilitas</span>
            <i class="bi bi-arrow-right" aria-hidden="true" />
          </NuxtLink>

          <NuxtLink
            v-if="settings.modeSelected"
            to="/dashboard"
            class="ma-btn ma-btn-outline"
          >
            <span>Lanjutkan ke Beranda</span>
          </NuxtLink>

          <NuxtLink
            to="/bantuan"
            class="ma-btn ma-btn-outline"
          >
            <i class="bi bi-info-circle" aria-hidden="true" />
            <span>Bantuan &amp; Sumber Resmi</span>
          </NuxtLink>
        </div>

        <p class="small ma-muted mt-4 mb-0">
          Sumber resmi: <strong>MAGMA Indonesia, PVMBG</strong>. Bukan kanal peringatan resmi PVMBG.
        </p>
      </div>
    </section>
  </AppShell>
</template>
