<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    count?: number
    variant?: 'dashboard' | 'list' | 'compact'
    label?: string
  }>(),
  {
    count: 2,
    variant: 'dashboard',
    label: 'Memuat data resmi Gunung Merapi dari server...',
  }
)
</script>

<template>
  <section
    class="ios-section"
    role="status"
    aria-live="polite"
    aria-busy="true"
    :aria-label="props.label"
  >
    <p class="visually-hidden">{{ props.label }}</p>

    <div v-if="props.variant === 'compact'" class="ios-group-padded">
      <div class="ios-skeleton mb-2" style="height: 22px; width: 56%;" />
      <div class="ios-skeleton mb-2" style="height: 15px; width: 88%;" />
      <div class="ios-skeleton" style="height: 15px; width: 68%;" />
    </div>

    <div v-else>
      <div class="mb-5">
        <div class="ios-skeleton mb-2" style="height: 18px; width: 130px;" />
        <div class="ios-skeleton mb-2" style="height: 36px; width: 70%;" />
        <div class="ios-skeleton" style="height: 16px; width: 45%;" />
      </div>

      <div class="ios-group">
        <div
          v-for="idx in props.count"
          :key="idx"
          class="ios-row"
        >
          <div class="w-100">
            <div class="ios-skeleton mb-2" style="height: 18px; width: 48%;" />
            <div class="ios-skeleton" style="height: 14px; width: 84%;" />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
