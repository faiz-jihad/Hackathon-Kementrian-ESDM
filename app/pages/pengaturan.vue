<script setup lang="ts">
import type { AccessibilityMode, FontScaleOption } from '../../shared/types/merapi'

useHead({
  title: 'Profil & Pengaturan Aksesibilitas — Inclusive Merapi Assistant',
})

const { settings, setMode, setFontScale, updateSetting } = useAccessibility()
</script>

<template>
  <AppShell back-to="/dashboard">
    <section class="ma-section">
      <h1 class="ma-h1">Profil &amp; Pengaturan Aksesibilitas</h1>
      <p class="ma-muted ma-measure mb-0">
        Ganti mode aksesibilitas, kelola laporan tersimpan, dan sesuaikan tampilan atau suara sesuai kebutuhan Anda.
      </p>
    </section>

    <section class="ma-section ma-card-cream" aria-labelledby="profil-shortcuts-heading">
      <h2 id="profil-shortcuts-heading" class="ma-h3 mb-2">Akses Cepat Akun &amp; Arsip Perangkat</h2>
      <div class="d-flex flex-wrap gap-2">
        <NuxtLink to="/tersimpan" class="ma-btn ma-btn-primary" data-netra-cue="Membuka laporan tersimpan">
          <i class="bi bi-bookmark-heart-fill" aria-hidden="true" />
          <span>Laporan Tersimpan (Offline)</span>
        </NuxtLink>
        <NuxtLink to="/tentang" class="ma-btn ma-btn-outline" data-netra-cue="Membuka sumber resmi dan informasi aplikasi">
          <i class="bi bi-info-circle" aria-hidden="true" />
          <span>Sumber Resmi &amp; Tentang</span>
        </NuxtLink>
      </div>
    </section>

    <section class="ma-section">
      <div class="ma-grid">
        <article class="ma-card ma-col-half" aria-labelledby="set-mode-heading">
          <h2 id="set-mode-heading" class="ma-h3 mb-2">1. Mode Aksesibilitas</h2>
          <div class="d-flex flex-wrap gap-2" role="group" aria-label="Pilih mode aksesibilitas">
            <button
              v-for="m in ([
                { id: 'tuli', label: 'Mode Tuli' },
                { id: 'netra', label: 'Mode Netra' },
                { id: 'standard', label: 'Mode Umum' },
              ] as Array<{ id: AccessibilityMode; label: string }>)"
              :key="m.id"
              type="button"
              class="ma-btn"
              :class="settings.mode === m.id ? 'ma-btn-primary' : 'ma-btn-outline'"
              :aria-pressed="settings.mode === m.id"
              @click="setMode(m.id)"
            >
              {{ m.label }}
            </button>
          </div>
        </article>

        <article class="ma-card ma-col-half" aria-labelledby="set-font-heading">
          <h2 id="set-font-heading" class="ma-h3 mb-2">2. Ukuran Huruf</h2>
          <div class="d-flex flex-wrap gap-2" role="group" aria-label="Pilih ukuran huruf">
            <button
              v-for="scale in ([
                { id: 'normal', label: 'Normal (16px)' },
                { id: 'large', label: 'Besar (19px)' },
                { id: 'xlarge', label: 'Sangat Besar (22px)' },
              ] as Array<{ id: FontScaleOption; label: string }>)"
              :key="scale.id"
              type="button"
              class="ma-btn"
              :class="settings.fontScale === scale.id ? 'ma-btn-primary' : 'ma-btn-outline'"
              :aria-pressed="settings.fontScale === scale.id"
              @click="setFontScale(scale.id)"
            >
              {{ scale.label }}
            </button>
          </div>
        </article>

        <article class="ma-card ma-col-half" aria-labelledby="set-visual-heading">
          <h2 id="set-visual-heading" class="ma-h3 mb-3">3. Kontras, Spasi Teks, &amp; Gerakan</h2>
          <div class="d-grid gap-2">
            <label class="ma-switch-row" for="opt-high-contrast">
              <span class="fw-semibold">Kontras Tinggi (Latar Gelap &amp; Fokus Kuning Terang)</span>
              <input
                id="opt-high-contrast"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.highContrast"
                @change="updateSetting('highContrast', !settings.highContrast, 'Pengaturan kontras tinggi diperbarui.')"
              />
            </label>

            <label class="ma-switch-row" for="opt-text-spacing">
              <span class="fw-semibold">Spasi Teks Lega (Memudahkan Membaca Paragraf)</span>
              <input
                id="opt-text-spacing"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.textSpacing"
                @change="updateSetting('textSpacing', !settings.textSpacing, 'Pengaturan spasi teks diperbarui.')"
              />
            </label>

            <label class="ma-switch-row" for="opt-reduce-motion">
              <span class="fw-semibold">Kurangi Animasi &amp; Transisi (Reduce Motion)</span>
              <input
                id="opt-reduce-motion"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.reduceMotion"
                @change="updateSetting('reduceMotion', !settings.reduceMotion, 'Pengaturan pengurangan animasi diperbarui.')"
              />
            </label>
          </div>
        </article>

        <article class="ma-card ma-col-half" aria-labelledby="set-audio-heading">
          <h2 id="set-audio-heading" class="ma-h3 mb-3">4. Text-to-Speech, Takarir, &amp; BISINDO</h2>
          <div class="d-grid gap-2">
            <label class="ma-switch-row" for="opt-tts">
              <span class="fw-semibold">Aktifkan Tombol Text-to-Speech (Manual)</span>
              <input
                id="opt-tts"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.ttsEnabled"
                @change="updateSetting('ttsEnabled', !settings.ttsEnabled, 'Pengaturan pemutar suara TTS diperbarui.')"
              />
            </label>

            <div class="py-2">
              <span class="d-block fw-semibold mb-2">Kecepatan Suara TTS:</span>
              <div class="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  class="ma-btn"
                  :class="settings.ttsRate === 'normal' ? 'ma-btn-primary' : 'ma-btn-outline'"
                  :aria-pressed="settings.ttsRate === 'normal'"
                  @click="updateSetting('ttsRate', 'normal', 'Kecepatan TTS diatur ke Normal.')"
                >
                  Normal (1.0x)
                </button>
                <button
                  type="button"
                  class="ma-btn"
                  :class="settings.ttsRate === 'slow' ? 'ma-btn-primary' : 'ma-btn-outline'"
                  :aria-pressed="settings.ttsRate === 'slow'"
                  @click="updateSetting('ttsRate', 'slow', 'Kecepatan TTS diatur ke Pelan.')"
                >
                  Pelan (0.8x)
                </button>
              </div>
            </div>

            <label class="ma-switch-row" for="opt-captions">
              <span class="fw-semibold">Selalu Tampilkan Transkrip &amp; Label Pendukung (Captions)</span>
              <input
                id="opt-captions"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.captionsEnabled"
                @change="updateSetting('captionsEnabled', !settings.captionsEnabled, 'Preferensi takarir dan transkrip diperbarui.')"
              />
            </label>

            <label class="ma-switch-row" for="opt-bisindo">
              <span class="fw-semibold">Prioritaskan Konten Bahasa Isyarat BISINDO (Saat Tersedia)</span>
              <input
                id="opt-bisindo"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="settings.bisindoPreferred"
                @change="updateSetting('bisindoPreferred', !settings.bisindoPreferred, 'Preferensi bahasa isyarat BISINDO diperbarui.')"
              />
            </label>
          </div>
        </article>

        <article class="ma-card-cream ma-col-full" aria-labelledby="set-kb-heading">
          <h2 id="set-kb-heading" class="ma-h3 mb-2">5. Panduan Navigasi Keyboard &amp; Screen Reader</h2>
          <ul class="mb-0 ps-3 ma-measure">
            <li class="mb-1"><kbd>Tab</kbd> / <kbd>Shift + Tab</kbd>: Berpindah antar tombol, tautan, dan kartu secara berurutan.</li>
            <li class="mb-1"><kbd>Enter</kbd> atau <kbd>Spasi</kbd>: Memilih mode aksesibilitas, membuka laporan, atau memutar TTS.</li>
            <li>Gunakan tautan <strong>Langsung ke Konten Utama</strong> pada awal halaman untuk melompati bilah navigasi.</li>
          </ul>
        </article>
      </div>
    </section>
  </AppShell>
</template>
