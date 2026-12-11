<script setup lang="ts">
defineProps<{
  variant: 'welcome' | 'understand' | 'offline'
}>()
</script>

<template>
  <div class="d-flex justify-content-center my-2" aria-hidden="true">
    <!-- Friendly Flat Mount Merapi + Accessibility Illustration -->
    <svg
      v-if="variant === 'welcome'"
      width="240"
      height="175"
      viewBox="0 0 240 175"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="120" cy="105" rx="98" ry="62" fill="#FBE09F" />
      <circle cx="182" cy="48" r="18" fill="#E8BD57" />
      <!-- Friendly cloud -->
      <rect x="44" y="34" width="54" height="22" rx="11" fill="#FFFEF8" />
      <circle cx="60" cy="34" r="11" fill="#FFFEF8" />
      <circle cx="78" cy="32" r="13" fill="#FFFEF8" />
      <!-- Mount Merapi gentle cone -->
      <path d="M44 144L104 54C110 45 124 45 130 54L196 144H44Z" fill="#59A889" />
      <path d="M98 64L104 54C110 45 124 45 130 54L138 66C128 72 110 72 98 64Z" fill="#FFF8E9" />
      <!-- Soft plume -->
      <circle cx="117" cy="36" r="9" fill="#FFFEF8" opacity="0.9" />
      <circle cx="126" cy="24" r="7" fill="#FFFEF8" opacity="0.75" />
      <!-- Accessibility inclusion badges around base -->
      <circle cx="56" cy="130" r="18" fill="#E97968" />
      <path d="M48 130C51 125 61 125 64 130C61 135 51 135 48 130Z" stroke="#FFFEF8" stroke-width="2.4" />
      <circle cx="56" cy="130" r="2.5" fill="#FFFEF8" />

      <circle cx="120" cy="136" r="20" fill="#AD7392" />
      <path d="M120 128C117 125 111 127 111 132C111 137 120 143 120 143C120 143 129 137 129 132C129 127 123 125 120 128Z" fill="#FFFEF8" />

      <circle cx="184" cy="130" r="18" fill="#2B6E54" />
      <path d="M177 127V133M181 124V136M185 126V134M189 128V132" stroke="#FFFEF8" stroke-width="2.4" stroke-linecap="round" />
    </svg>

    <!-- Friendly "Understand the Report" Illustration -->
    <svg
      v-else-if="variant === 'understand'"
      width="132"
      height="104"
      viewBox="0 0 132 104"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="8" y="10" width="116" height="84" rx="22" fill="#FFF8E9" />
      <rect x="24" y="22" width="54" height="62" rx="12" fill="#FFFEF8" stroke="#E7DEC8" stroke-width="2" />
      <rect x="33" y="34" width="36" height="6" rx="3" fill="#59A889" />
      <rect x="33" y="46" width="28" height="5" rx="2.5" fill="#E8BD57" />
      <rect x="33" y="56" width="32" height="5" rx="2.5" fill="#AD7392" opacity="0.7" />
      <circle cx="94" cy="54" r="20" fill="#E97968" />
      <path d="M87 54L92 59L102 49" stroke="#FFFEF8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    </svg>

    <!-- Friendly Offline Cloud Illustration -->
    <svg
      v-else
      width="200"
      height="140"
      viewBox="0 0 200 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="100" cy="76" rx="82" ry="52" fill="#FBE09F" />
      <rect x="44" y="54" width="112" height="44" rx="22" fill="#FFFEF8" stroke="#E7DEC8" stroke-width="2.5" />
      <circle cx="78" cy="52" r="22" fill="#FFFEF8" />
      <circle cx="114" cy="46" r="26" fill="#FFFEF8" />
      <path d="M86 68L114 92M114 68L86 92" stroke="#E97968" stroke-width="4" stroke-linecap="round" />
    </svg>
  </div>
</template>

