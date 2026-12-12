import assert from 'node:assert/strict'
import test from 'node:test'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import { isValidCachedRecord } from '../app/composables/useMerapiDb.ts'
import { buildMerapiNarrationText } from '../app/composables/useMerapiTts.ts'

test('buildMerapiNarrationText reads unified flow without repeating raw official guidance when simplified guidance is active', () => {
  const narration = buildMerapiNarrationText(SIMULATION_MERAPI_BUNDLE)

  const statusIdx = narration.indexOf('Status resmi saat ini:')
  const guidanceIdx = narration.indexOf('Bahaya dan langkah aman, ringkasan dari laporan resmi PVMBG:')
  const observationIdx = narration.indexOf('Kondisi gunung hari ini:')
  const sourceIdx = narration.indexOf('Sumber data:')

  assert.ok(statusIdx >= 0)
  assert.ok(guidanceIdx > statusIdx)
  assert.ok(observationIdx > guidanceIdx)
  assert.ok(sourceIdx > observationIdx)

  assert.equal(narration.includes('Potensi bahaya resmi:'), false)
  assert.equal(narration.includes('Rekomendasi resmi PVMBG:'), false)
  assert.equal(narration.includes('Penjelasan bahasa sederhana:'), false)
})

test('buildMerapiNarrationText falls back to verbatim official hazard and recommendations when guidance uses official-fallback', () => {
  const fallbackBundle = {
    ...SIMULATION_MERAPI_BUNDLE,
    explanation: {
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      source: 'fallback-template',
      guidance: {
        source: 'official-fallback',
        notice: 'Ringkasan bahasa sederhana belum tersedia.',
        points: []
      }
    }
  }

  const narration = buildMerapiNarrationText(fallbackBundle)

  const statusIdx = narration.indexOf('Status resmi saat ini:')
  const hazardIdx = narration.indexOf('Potensi bahaya resmi:')
  const recIdx = narration.indexOf('Rekomendasi resmi PVMBG:')
  const observationIdx = narration.indexOf('Kondisi gunung hari ini:')
  const sourceIdx = narration.indexOf('Sumber data:')

  assert.ok(statusIdx >= 0)
  assert.ok(hazardIdx > statusIdx)
  assert.ok(recIdx > hazardIdx)
  assert.ok(observationIdx > recIdx)
  assert.ok(sourceIdx > observationIdx)
  assert.equal(
    narration.includes('Bahaya dan langkah aman, ringkasan dari laporan resmi PVMBG:'),
    false
  )
})

test('isValidCachedRecord validates guidance schema and rejects legacy or incomplete records', () => {
  const validAiRecord = {
    id: 'latest',
    official: SIMULATION_MERAPI_BUNDLE.official,
    explanation: {
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      source: 'ai',
      guidance: {
        source: 'ai',
        notice: null,
        points: SIMULATION_MERAPI_BUNDLE.explanation.guidance.points
      }
    },
    syncedAtIso: SIMULATION_MERAPI_BUNDLE.syncedAtIso
  }
  assert.equal(isValidCachedRecord(validAiRecord), true)

  const validFallbackGuidanceRecord = {
    ...validAiRecord,
    explanation: {
      ...validAiRecord.explanation,
      guidance: {
        source: 'official-fallback',
        notice: 'Fallback notice',
        points: []
      }
    }
  }
  assert.equal(isValidCachedRecord(validFallbackGuidanceRecord), true)

  const legacyExplanationWithoutGuidance = { ...validAiRecord.explanation }
  delete legacyExplanationWithoutGuidance.guidance
  assert.equal(
    isValidCachedRecord({
      ...validAiRecord,
      explanation: legacyExplanationWithoutGuidance
    }),
    false
  )

  const emptyAiGuidanceRecord = {
    ...validAiRecord,
    explanation: {
      ...validAiRecord.explanation,
      guidance: {
        source: 'ai',
        notice: null,
        points: []
      }
    }
  }
  assert.equal(isValidCachedRecord(emptyAiGuidanceRecord), false)
})
