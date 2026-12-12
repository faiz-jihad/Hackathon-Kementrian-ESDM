<script setup lang="ts">
import type { AccessibilityMode } from '../../shared/types/merapi'

const props = defineProps<{
  mode?: AccessibilityMode | null
  message?: string
}>()

const modeLabel = computed(() => {
  if (props.mode === 'tuli') {
    return 'Mode Tuli aktif'
  }
  if (props.mode === 'netra') {
    return 'Mode Netra aktif'
  }
  return null
})

const statusText = computed(() =>
  props.message?.trim() || 'Menyiapkan informasi Gunung Merapi...'
)
</script>

<template>
  <div class="startup-screen min-vh-100 d-flex flex-column justify-content-between py-4 px-3">
    <main
      id="main-content"
      class="container app-shell my-auto d-flex justify-content-center"
      tabindex="-1"
    >
      <section
        class="card startup-card border-2 shadow-sm rounded-4 w-100 text-center p-4 p-md-5"
        aria-labelledby="startup-heading"
      >
        <div class="startup-emblem mx-auto mb-3" aria-hidden="true">
          <svg
            width="44"
            height="44"
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M24 9L40 37H8L24 9Z"
              fill="#FFFFFF"
            />
            <path
              d="M24 9L29.5 18.5H18.5L24 9Z"
              fill="#F59E0B"
            />
            <path
              d="M17 7C19 5 21.4 4 24 4C26.6 4 29 5 31 7"
              stroke="#F59E0B"
              stroke-width="2.5"
              stroke-linecap="round"
            />
          </svg>
        </div>

        <h1 id="startup-heading" class="h3 fw-bold mb-2 text-dark">
          Inclusive Merapi Assistant
        </h1>

        <p v-if="modeLabel" class="mb-3">
          <span class="badge text-bg-dark fs-6 px-3 py-2">
            {{ modeLabel }}
          </span>
        </p>

        <div
          class="d-flex flex-column align-items-center gap-3 my-2"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <div class="spinner-border text-primary" aria-hidden="true" />
          <p class="mb-0 fw-semibold text-dark">
            {{ statusText }}
          </p>
        </div>
      </section>
    </main>

    <footer class="container app-shell text-center small text-secondary pt-3">
      <p class="mb-1 fw-semibold text-dark">
        Sumber informasi: MAGMA Indonesia, PVMBG
      </p>
      <p class="mb-0">
        Aplikasi ini bukan kanal peringatan resmi PVMBG.
      </p>
    </footer>
  </div>
</template>
