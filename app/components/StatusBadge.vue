<script setup lang="ts">
const props = defineProps<{
  level: 1 | 2 | 3 | 4
  statusLabel: string
}>()

const badgeInfo = computed(() => {
  switch (props.level) {
    case 1:
      return {
        className: 'ma-status-1',
        icon: 'bi-check-circle-fill',
        shortText: 'Level I — Normal',
      }
    case 2:
      return {
        className: 'ma-status-2',
        icon: 'bi-exclamation-triangle-fill',
        shortText: 'Level II — Waspada',
      }
    case 4:
      return {
        className: 'ma-status-4',
        icon: 'bi-octagon-fill',
        shortText: 'Level IV — Awas',
      }
    case 3:
    default:
      return {
        className: 'ma-status-3',
        icon: 'bi-diamond-fill',
        shortText: 'Level III — Siaga',
      }
  }
})
</script>

<template>
  <span
    class="ma-badge"
    :class="badgeInfo.className"
    :aria-label="`Status resmi: ${statusLabel || badgeInfo.shortText}`"
  >
    <i class="bi" :class="badgeInfo.icon" aria-hidden="true" />
    <span>{{ statusLabel || badgeInfo.shortText }}</span>
  </span>
</template>
