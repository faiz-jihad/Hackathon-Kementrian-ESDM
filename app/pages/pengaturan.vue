<script setup lang="ts">
import type { AccessibilityMode, FontScaleOption } from '../../shared/types/merapi'

useHead({
  title: 'Profil & Pengaturan — Inclusive Merapi Assistant',
})

const { settings, setMode, setFontScale, updateSetting } = useAccessibility()
</script>

<template>
  <AppShell back-to="/dashboard">
    <div class="ios-stream-narrow">
      <section class="ios-section ios-hero">
        <h1 class="ios-large-title mb-1">Profil &amp; Pengaturan</h1>
        <p class="ios-subhead mb-0">
          Kelola mode aksesibilitas, ukuran teks, kontras, suara, dan arsip perangkat.
        </p>
      </section>

      <!-- Apple Settings Group: Archive & About -->
      <section class="ios-section" aria-labelledby="profil-shortcuts-heading">
        <h2 id="profil-shortcuts-heading" class="ios-section-label">Arsip &amp; Informasi</h2>
        <div class="ios-group">
          <NuxtLink to="/tersimpan" class="ios-row" data-netra-cue="Membuka laporan tersimpan">
            <div class="d-flex align-items-center gap-3">
              <span class="ios-squircle" style="background: var(--ios-green-tint); color: var(--ios-green);" aria-hidden="true">
                <i class="bi bi-bookmark-fill" />
              </span>
              <span class="ios-headline">Laporan Tersimpan (Offline)</span>
            </div>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>

          <NuxtLink to="/tentang" class="ios-row" data-netra-cue="Membuka sumber resmi dan informasi aplikasi">
            <div class="d-flex align-items-center gap-3">
              <span class="ios-squircle" style="background: var(--ios-indigo-bg); color: var(--ios-indigo);" aria-hidden="true">
                <i class="bi bi-info-circle-fill" />
              </span>
              <span class="ios-headline">Sumber Resmi &amp; Tentang</span>
            </div>
            <i class="bi bi-chevron-right" style="color: var(--ios-label-secondary);" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>

      <!-- Apple Settings Group: Mode Picker -->
      <section class="ios-section" aria-labelledby="set-mode-heading">
        <h2 id="set-mode-heading" class="ios-section-label">Mode Aksesibilitas</h2>
        <div class="ios-group-padded">
          <div class="ios-segmented w-100" role="group" aria-label="Pilih mode aksesibilitas">
            <button
              v-for="m in ([
                { id: 'tuli', label: 'Mode Tuli' },
                { id: 'netra', label: 'Mode Netra' },
                { id: 'standard', label: 'Mode Umum' },
              ] as Array<{ id: AccessibilityMode; label: string }>)"
              :key="m.id"
              type="button"
              class="ios-segmented-item"
              :class="{ 'is-active': settings.mode === m.id }"
              :aria-pressed="settings.mode === m.id"
              @click="setMode(m.id)"
            >
              {{ m.label }}
            </button>
          </div>
        </div>
      </section>

      <!-- Apple Settings Group: Typography Scale -->
      <section class="ios-section" aria-labelledby="set-font-heading">
        <h2 id="set-font-heading" class="ios-section-label">Ukuran Huruf</h2>
        <div class="ios-group-padded">
          <div class="ios-segmented w-100" role="group" aria-label="Pilih ukuran huruf">
            <button
              v-for="scale in ([
                { id: 'normal', label: 'Normal (16px)' },
                { id: 'large', label: 'Besar (19px)' },
                { id: 'xlarge', label: 'Ekstra (22px)' },
              ] as Array<{ id: FontScaleOption; label: string }>)"
              :key="scale.id"
              type="button"
              class="ios-segmented-item"
              :class="{ 'is-active': settings.fontScale === scale.id }"
              :aria-pressed="settings.fontScale === scale.id"
              @click="setFontScale(scale.id)"
            >
              {{ scale.label }}
            </button>
          </div>
        </div>
      </section>

      <!-- Apple Settings Group: Visual & Motion Switches -->
      <section class="ios-section" aria-labelledby="set-visual-heading">
        <h2 id="set-visual-heading" class="ios-section-label">Tampilan &amp; Gerakan</h2>
        <div class="ios-group">
          <label class="ios-row" for="opt-high-contrast" style="cursor: pointer;">
            <span class="ios-headline">Kontras Tinggi (Gelap &amp; Fokus Kuning)</span>
            <input
              id="opt-high-contrast"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.highContrast"
              @change="updateSetting('highContrast', !settings.highContrast, 'Pengaturan kontras tinggi diperbarui.')"
            />
          </label>

          <label class="ios-row" for="opt-text-spacing" style="cursor: pointer;">
            <span class="ios-headline">Spasi Teks Lega</span>
            <input
              id="opt-text-spacing"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.textSpacing"
              @change="updateSetting('textSpacing', !settings.textSpacing, 'Pengaturan spasi teks diperbarui.')"
            />
          </label>

          <label class="ios-row" for="opt-reduce-motion" style="cursor: pointer;">
            <span class="ios-headline">Kurangi Animasi &amp; Transisi</span>
            <input
              id="opt-reduce-motion"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.reduceMotion"
              @change="updateSetting('reduceMotion', !settings.reduceMotion, 'Pengaturan pengurangan animasi diperbarui.')"
            />
          </label>
        </div>
      </section>

      <!-- Apple Settings Group: Audio, Captions & BISINDO -->
      <section class="ios-section" aria-labelledby="set-audio-heading">
        <h2 id="set-audio-heading" class="ios-section-label">Suara, Takarir &amp; BISINDO</h2>
        <div class="ios-group">
          <label class="ios-row" for="opt-tts" style="cursor: pointer;">
            <span class="ios-headline">Pemutar Suara Text-to-Speech (Manual)</span>
            <input
              id="opt-tts"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.ttsEnabled"
              @change="updateSetting('ttsEnabled', !settings.ttsEnabled, 'Pengaturan pemutar suara TTS diperbarui.')"
            />
          </label>

          <div class="ios-row" style="flex-wrap: wrap;">
            <span class="ios-headline">Kecepatan Suara</span>
            <div class="ios-segmented" role="group" aria-label="Kecepatan suara TTS">
              <button
                type="button"
                class="ios-segmented-item"
                :class="{ 'is-active': settings.ttsRate === 'normal' }"
                :aria-pressed="settings.ttsRate === 'normal'"
                @click="updateSetting('ttsRate', 'normal', 'Kecepatan TTS diatur ke Normal.')"
              >
                1.0x
              </button>
              <button
                type="button"
                class="ios-segmented-item"
                :class="{ 'is-active': settings.ttsRate === 'slow' }"
                :aria-pressed="settings.ttsRate === 'slow'"
                @click="updateSetting('ttsRate', 'slow', 'Kecepatan TTS diatur ke Pelan.')"
              >
                0.8x
              </button>
            </div>
          </div>

          <label class="ios-row" for="opt-captions" style="cursor: pointer;">
            <span class="ios-headline">Tampilkan Takarir Bahasa Indonesia</span>
            <input
              id="opt-captions"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.captionsEnabled"
              @change="updateSetting('captionsEnabled', !settings.captionsEnabled, 'Preferensi takarir diperbarui.')"
            />
          </label>

          <label class="ios-row" for="opt-bisindo" style="cursor: pointer;">
            <span class="ios-headline">Prioritaskan Konten BISINDO</span>
            <input
              id="opt-bisindo"
              class="ios-switch"
              type="checkbox"
              role="switch"
              :checked="settings.bisindoPreferred"
              @change="updateSetting('bisindoPreferred', !settings.bisindoPreferred, 'Preferensi BISINDO diperbarui.')"
            />
          </label>
        </div>
      </section>

      <!-- Apple Settings Group: Keyboard Guide -->
      <section class="ios-section" aria-labelledby="set-kb-heading">
        <h2 id="set-kb-heading" class="ios-section-label">Navigasi Keyboard &amp; Screen Reader</h2>
        <div class="ios-group-padded">
          <ul class="mb-0 ps-3 ios-subhead" style="color: var(--ios-label);">
            <li class="mb-1"><kbd>Tab</kbd> / <kbd>Shift + Tab</kbd>: Berpindah antar kontrol secara berurutan.</li>
            <li class="mb-1"><kbd>Enter</kbd> atau <kbd>Spasi</kbd>: Memilih mode, membuka laporan, atau memutar suara.</li>
            <li>Gunakan tautan <strong>Langsung ke Konten Utama</strong> pada awal halaman untuk melompati navigasi.</li>
          </ul>
        </div>
      </section>
    </div>
  </AppShell>
</template>
