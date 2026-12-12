<script setup lang="ts">
const props = defineProps<{
  level: 1 | 2 | 3 | 4
  statusLabel: string
}>()

const badgeInfo = computed(() => {
  switch (props.level) {
    case 1:
      return {
        className: 'ios-status-1',
        icon: 'bi-circle-fill',
        shortText: 'Level I — Normal',
      }
    case 2:
      return {
        className: 'ios-status-2',
        icon: 'bi-exclamation-triangle-fill',
        shortText: 'Level II — Waspada',
      }
    case 4:
      return {
        className: 'ios-status-4',
        icon: 'bi-octagon-fill',
        shortText: 'Level IV — Awas',
      }
    case 3:
    default:
      return {
        className: 'ios-status-3',
        icon: 'bi-diamond-fill',
        shortText: 'Level III — Siaga',
      }
  }
})
</script>

<template>
  <span
    class="ios-status-pill"
    :class="badgeInfo.className"
    :aria-label="`Status resmi: ${statusLabel || badgeInfo.shortText}`"
  >
    <i class="bi" :class="badgeInfo.icon" aria-hidden="true" style="font-size: 0.72em;" />
    <span>{{ statusLabel || badgeInfo.shortText }}</span>
  </span>
</template>
