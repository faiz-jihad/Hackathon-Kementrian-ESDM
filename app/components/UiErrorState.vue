<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    title?: string
    message: string
    retryLabel?: string
  }>(),
  {
    title: 'Gagal Memuat Data Terbaru',
    retryLabel: 'Coba Lagi',
  }
)

const emit = defineEmits<{
  (e: 'retry'): void
}>()
</script>

<template>
  <section
    class="ios-section ios-banner-warn"
    role="alert"
    aria-live="assertive"
  >
    <div class="d-flex align-items-start gap-3">
      <i class="bi bi-exclamation-triangle-fill fs-5 mt-1 flex-shrink-0" aria-hidden="true" />
      <div>
        <h2 class="ios-headline mb-1" style="color: inherit;">{{ props.title }}</h2>
        <p class="ios-subhead mb-0" style="color: inherit; opacity: 0.9;">{{ props.message }}</p>
      </div>
    </div>

    <button
      v-if="props.retryLabel"
      type="button"
      class="ios-btn ios-btn-secondary flex-shrink-0"
      style="min-height: 44px; padding: 8px 16px;"
      @click="emit('retry')"
    >
      <span>{{ props.retryLabel }}</span>
    </button>
  </section>
</template>
