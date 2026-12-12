import type { AccessibilityMode } from '../../shared/types/merapi'

const MODE_STORAGE_KEY = 'ima_accessibility_mode_v1'

function isValidMode(value: string | null): value is AccessibilityMode {
  return value === 'tuli' || value === 'netra'
}

function sendModeTelemetry(mode: AccessibilityMode): void {
  if (!import.meta.client || !navigator.onLine) {
    return
  }
  fetch('/api/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'mode_select', mode })
  }).catch(() => {})
}

export function useAccessibilityMode() {
  const mode = useState<AccessibilityMode | null>('ima-accessibility-mode', () => null)
  const isHydrated = useState<boolean>('ima-mode-hydrated', () => false)
  const storageBlocked = useState<boolean>('ima-storage-blocked', () => false)

  function hydrateMode(): void {
    if (!import.meta.client || isHydrated.value) {
      return
    }
    try {
      const saved = window.localStorage.getItem(MODE_STORAGE_KEY)
      if (isValidMode(saved)) {
        mode.value = saved
      }
    } catch {
      storageBlocked.value = true
    } finally {
      isHydrated.value = true
    }
  }

  function selectMode(nextMode: AccessibilityMode): void {
    mode.value = nextMode
    if (import.meta.client) {
      try {
        window.localStorage.setItem(MODE_STORAGE_KEY, nextMode)
        storageBlocked.value = false
      } catch {
        storageBlocked.value = true
      }
      sendModeTelemetry(nextMode)
    }
  }

  function toggleMode(): AccessibilityMode {
    const nextMode: AccessibilityMode = mode.value === 'netra' ? 'tuli' : 'netra'
    selectMode(nextMode)
    return nextMode
  }

  return {
    mode,
    isHydrated,
    storageBlocked,
    hydrateMode,
    selectMode,
    toggleMode
  }
}
