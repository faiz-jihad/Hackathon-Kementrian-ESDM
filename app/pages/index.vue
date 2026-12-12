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
    <div class="ios-stream-narrow text-center py-3">
      <section class="ios-section" aria-labelledby="welcome-heading">
        <p class="ios-caption fw-semibold mb-2">
          MAGMA Indonesia · PVMBG
        </p>

        <h1 id="welcome-heading" class="ios-large-title mb-3">
          Informasi Merapi yang mudah diakses semua orang.
        </h1>

        <figure class="my-4 d-flex justify-content-center">
          <img
            src="/images/logo.png"
            alt="Logo Inclusive Merapi Assistant: gunung berapi hijau dengan asap lembut, lengkung matahari kuning, dan tiga figur inklusif."
            width="240"
            height="178"
            class="img-fluid"
            style="max-width: 240px; height: auto; border-radius: 18px;"
          >
        </figure>

        <p class="ios-body mx-auto mb-4" style="color: var(--ios-label-secondary); max-width: 44ch;">
          Laporan resmi aktivitas Gunung Merapi dalam tampilan visual BISINDO untuk Mode Tuli atau panduan suara untuk Mode Netra.
        </p>

        <div class="d-grid gap-2 mx-auto" style="max-width: 340px;">
          <NuxtLink to="/mode" class="ios-btn ios-btn-primary">
            <span>Pilih Mode Aksesibilitas</span>
            <i class="bi bi-arrow-right" aria-hidden="true" />
          </NuxtLink>

          <NuxtLink
            v-if="settings.modeSelected"
            to="/dashboard"
            class="ios-btn ios-btn-tinted"
          >
            <span>Lanjutkan ke Beranda</span>
          </NuxtLink>

          <NuxtLink
            to="/bantuan"
            class="ios-btn-plain justify-content-center mt-1"
          >
            <i class="bi bi-info-circle" aria-hidden="true" />
            <span>Bantuan &amp; Sumber Resmi</span>
          </NuxtLink>
        </div>

        <p class="ios-caption mt-4 mb-0">
          Sumber resmi: <strong>MAGMA Indonesia, PVMBG</strong>. Bukan kanal peringatan resmi PVMBG.
        </p>
      </section>
    </div>
  </AppShell>
</template>
