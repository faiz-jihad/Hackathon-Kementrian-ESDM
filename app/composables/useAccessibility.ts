import type {
  AccessibilityMode,
  AccessibilitySettings,
  FontScaleOption,
} from '../../shared/types/merapi'

const STORAGE_KEY = 'merapi_a11y_settings_v1'

const DEFAULT_SETTINGS: AccessibilitySettings = {
  mode: 'standard',
  modeSelected: false,
  fontScale: 'normal',
  highContrast: false,
  textSpacing: false,
  reduceMotion: false,
  ttsEnabled: true,
  ttsRate: 'normal',
  captionsEnabled: true,
  bisindoPreferred: false,
}

function applySettingsToDocument(settings: AccessibilitySettings) {
  if (!import.meta.client) return
  const root = document.documentElement
  root.setAttribute('data-a11y-mode', settings.mode)
  root.setAttribute('data-font-scale', settings.fontScale)
  root.setAttribute('data-high-contrast', String(settings.highContrast))
  root.setAttribute('data-text-spacing', String(settings.textSpacing))
  root.setAttribute('data-reduce-motion', String(settings.reduceMotion))
}

export function useAccessibility() {
  const settings = useState<AccessibilitySettings>('a11y-settings', () => ({
    ...DEFAULT_SETTINGS,
  }))
  const initialized = useState<boolean>('a11y-initialized', () => false)
  const announcement = useState<string>('a11y-announcement', () => '')

  function announce(message: string) {
    announcement.value = ''
    if (import.meta.client) {
      requestAnimationFrame(() => {
        announcement.value = message
      })
    } else {
      announcement.value = message
    }
  }

  function persist(next: AccessibilitySettings) {
    applySettingsToDocument(next)
    if (!import.meta.client) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Fallback safely to in-memory useState when private browsing blocks storage
    }
  }

  function initAccessibility() {
    if (!import.meta.client || initialized.value) return
    initialized.value = true
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AccessibilitySettings>
        settings.value = { ...DEFAULT_SETTINGS, ...parsed }
      }
    } catch {
      // Keep in-memory defaults
    }
    applySettingsToDocument(settings.value)
  }

  function setMode(mode: AccessibilityMode, markSelected = true) {
    if (import.meta.client && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    const next: AccessibilitySettings = {
      ...settings.value,
      mode,
      modeSelected: markSelected ? true : settings.value.modeSelected,
    }
    settings.value = next
    persist(next)

    const label =
      mode === 'tuli' ? 'Mode Tuli' : mode === 'netra' ? 'Mode Netra' : 'Mode Umum'
    announce(`Mode aksesibilitas diubah menjadi ${label}.`)
  }

  function setFontScale(fontScale: FontScaleOption) {
    const next = { ...settings.value, fontScale }
    settings.value = next
    persist(next)
    announce(`Ukuran huruf diubah ke ${fontScale}.`)
  }

  function updateSetting<K extends keyof AccessibilitySettings>(
    key: K,
    value: AccessibilitySettings[K],
    message?: string
  ) {
    const next = { ...settings.value, [key]: value }
    settings.value = next
    persist(next)
    if (message) {
      announce(message)
    }
  }

  return {
    settings,
    announcement,
    initAccessibility,
    setMode,
    setFontScale,
    updateSetting,
    announce,
  }
}

