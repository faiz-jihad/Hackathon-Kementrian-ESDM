import type { TelemetryEventPayload, TelemetrySummary } from '../../shared/types/merapi'

function createInitialSummary(): TelemetrySummary {
  return {
    modeSelections: {
      tuli: 0,
      netra: 0
    },
    connectionSources: {
      online: 0,
      offlineCache: 0,
      offlineSimulation: 0
    },
    aiOutcomes: {
      success: 0,
      fallback: 0,
      cacheHit: 0
    },
    updatedAtIso: new Date().toISOString()
  }
}

let summary: TelemetrySummary = createInitialSummary()

export function resetTelemetryForTesting(): void {
  summary = createInitialSummary()
}

export function isValidTelemetryEvent(payload: unknown): payload is TelemetryEventPayload {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false
  }
  const obj = payload as Record<string, unknown>

  if (obj.type === 'mode_select') {
    return obj.mode === 'tuli' || obj.mode === 'netra'
  }
  if (obj.type === 'connection_access') {
    return (
      obj.origin === 'online' ||
      obj.origin === 'offline-cache' ||
      obj.origin === 'offline-simulation'
    )
  }
  if (obj.type === 'ai_outcome') {
    return obj.outcome === 'success' || obj.outcome === 'fallback' || obj.outcome === 'cacheHit'
  }

  return false
}

export function recordTelemetryEvent(payload: unknown): TelemetrySummary | null {
  if (!isValidTelemetryEvent(payload)) {
    return null
  }

  if (payload.type === 'mode_select') {
    summary.modeSelections[payload.mode] += 1
  } else if (payload.type === 'connection_access') {
    if (payload.origin === 'online') {
      summary.connectionSources.online += 1
    } else if (payload.origin === 'offline-cache') {
      summary.connectionSources.offlineCache += 1
    } else {
      summary.connectionSources.offlineSimulation += 1
    }
  } else if (payload.type === 'ai_outcome') {
    summary.aiOutcomes[payload.outcome] += 1
  }

  summary.updatedAtIso = new Date().toISOString()
  return getTelemetrySummary()
}

export function getTelemetrySummary(): TelemetrySummary {
  return {
    modeSelections: { ...summary.modeSelections },
    connectionSources: { ...summary.connectionSources },
    aiOutcomes: { ...summary.aiOutcomes },
    updatedAtIso: summary.updatedAtIso
  }
}
