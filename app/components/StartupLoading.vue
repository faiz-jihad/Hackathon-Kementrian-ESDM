<script setup lang="ts">
const props = defineProps<{
  message?: string
}>()

const statusText = computed(() =>
  props.message?.trim() || 'Menyiapkan aplikasi Inclusive Merapi Assistant...'
)
</script>

<template>
  <main
    id="main-content"
    class="startup-screen d-flex flex-column align-items-center justify-content-center px-3 text-center"
    tabindex="-1"
  >
    <h1 class="visually-hidden">
      Inclusive Merapi Assistant
    </h1>

    <div
      class="d-flex flex-column align-items-center gap-3"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div class="spinner-border text-primary startup-spinner" aria-hidden="true" />
      <p class="mb-0 fw-semibold text-dark">
        {{ statusText }}
      </p>
    </div>
  </main>
</template>
