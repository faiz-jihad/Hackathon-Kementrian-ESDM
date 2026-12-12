<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    icon?: string
    title: string
    description: string
    actionLabel?: string
    actionTo?: string
  }>(),
  {
    icon: 'bi-inbox',
    actionLabel: '',
    actionTo: '',
  }
)

const emit = defineEmits<{
  (e: 'action'): void
}>()
</script>

<template>
  <section class="ios-section ios-group-padded text-center py-5" role="status" aria-live="polite">
    <i
      class="bi fs-1 mb-3 d-block"
      :class="props.icon"
      style="color: var(--ios-label-secondary);"
      aria-hidden="true"
    />
    <h2 class="ios-title-2 mb-2">{{ props.title }}</h2>
    <p class="ios-subhead mx-auto mb-4" style="max-width: 44ch;">
      {{ props.description }}
    </p>

    <div v-if="props.actionLabel" class="d-flex justify-content-center">
      <NuxtLink
        v-if="props.actionTo"
        :to="props.actionTo"
        class="ios-btn ios-btn-primary"
      >
        <span>{{ props.actionLabel }}</span>
        <i class="bi bi-arrow-right" aria-hidden="true" />
      </NuxtLink>

      <button
        v-else
        type="button"
        class="ios-btn ios-btn-tinted"
        @click="emit('action')"
      >
        <span>{{ props.actionLabel }}</span>
      </button>
    </div>
  </section>
</template>
