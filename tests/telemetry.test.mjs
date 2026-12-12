import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getTelemetrySummary,
  recordTelemetryEvent,
  resetTelemetryForTesting
} from '../server/utils/telemetry.ts'

test('telemetry records anonymous counters and rejects invalid payloads', () => {
  resetTelemetryForTesting()

  assert.equal(recordTelemetryEvent(null), null)
  assert.equal(recordTelemetryEvent({ type: 'mode_select', mode: 'unknown' }), null)
  assert.equal(recordTelemetryEvent({ type: 'mode_select', mode: 'tuli', gps: -7.5 }), null)
  assert.equal(recordTelemetryEvent({ type: 'gps', lat: -7.5 }), null)
  assert.equal(
    recordTelemetryEvent({ type: 'ai_outcome', outcome: 'success' }, { allowServerEvents: false }),
    null
  )

  recordTelemetryEvent({ type: 'mode_select', mode: 'tuli' })
  recordTelemetryEvent({ type: 'mode_select', mode: 'netra' })
  recordTelemetryEvent({ type: 'connection_access', origin: 'online' })
  recordTelemetryEvent({ type: 'connection_access', origin: 'offline-cache' })
  recordTelemetryEvent({ type: 'connection_access', origin: 'offline-simulation' })
  recordTelemetryEvent({ type: 'ai_outcome', outcome: 'success' })
  recordTelemetryEvent({ type: 'ai_outcome', outcome: 'fallback' })
  recordTelemetryEvent({ type: 'ai_outcome', outcome: 'cacheHit' })

  const summary = getTelemetrySummary()
  assert.equal(summary.modeSelections.tuli, 1)
  assert.equal(summary.modeSelections.netra, 1)
  assert.equal(summary.connectionSources.online, 1)
  assert.equal(summary.connectionSources.offlineCache, 1)
  assert.equal(summary.connectionSources.offlineSimulation, 1)
  assert.equal(summary.aiOutcomes.success, 1)
  assert.equal(summary.aiOutcomes.fallback, 1)
  assert.equal(summary.aiOutcomes.cacheHit, 1)
})
