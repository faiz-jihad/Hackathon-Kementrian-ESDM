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
    <div class="netra-shell-wide">
      <div class="ios-stream-narrow">
        <section class="ios-section ios-hero">
          <h1 class="ios-large-title mb-1">Tanya Merapi</h1>
          <p class="ios-subhead mb-0">
            Ketuk tombol mikrofon biru di bawah untuk bertanya mengenai status atau rekomendasi Merapi.
          </p>
        </section>

        <UiLoadingSkeleton
          v-if="loading && !report"
          variant="compact"
          label="Menyiapkan data laporan Gunung Merapi..."
        />

        <NetraVoiceAssistant
          v-else-if="report"
          :report="report"
          :explanation="explanation"
          :data-mode="latestBundle?.dataMode || 'simulation'"
          :fetched-at="latestBundle?.fetchedAt"
        />
      </div>
    </div>
  </AppShell>
</template>
