<script setup lang="ts">
useHead({
  title: 'Tanya Merapi — Mode Netra — Inclusive Merapi Assistant',
})

const { latestBundle, loading, loadLatest } = useMerapiData()

onMounted(async () => {
  await loadLatest(false)
})

const report = computed(() => latestBundle.value?.report || null)
const explanation = computed(() => latestBundle.value?.explanation || null)
</script>

<template>
  <AppShell back-to="/dashboard">
    <div class="ma-netra-stream">
      <section class="ma-section">
        <h1 class="ma-h1 mb-1">Tanya Asisten Merapi</h1>
        <p class="ma-muted ma-measure mb-0">
          Halo, saya siap membantu memahami informasi Merapi. Tekan tombol mikrofon untuk bertanya dengan suara.
        </p>
      </section>

      <div v-if="loading && !report" class="ma-section ma-card text-center" role="status" aria-live="polite">
        <p class="fw-bold mb-0">Menyiapkan data laporan Gunung Merapi...</p>
      </div>

      <NetraVoiceAssistant
        v-else-if="report"
        :report="report"
        :explanation="explanation"
        :data-mode="latestBundle?.dataMode || 'simulation'"
        :fetched-at="latestBundle?.fetchedAt"
      />
    </div>
  </AppShell>
</template>

