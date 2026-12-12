import assert from 'node:assert/strict'
import test from 'node:test'
import { EMPTY_OPTIONAL_TEXT } from '../shared/constants/merapi.ts'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import {
  isValidCachedRecord,
  isValidCachedTtsAudioRecord
} from '../app/composables/useMerapiDb.ts'
import { hasSimplifiedGuidancePoints } from '../app/composables/useOfficialReportPresentation.ts'
import {
  buildMerapiSpeechChunks,
  buildMerapiSpeechText
} from '../app/utils/indonesianTts.ts'

test('buildMerapiSpeechText reads unified flow without repeating raw official guidance when simplified guidance is active', () => {
  const narration = buildMerapiSpeechText(SIMULATION_MERAPI_BUNDLE)

  const statusIdx = narration.indexOf('Status resmi saat ini:')
  const guidanceIdx = narration.indexOf('Bahaya dan langkah aman, ringkasan dari laporan resmi P V M B G.')
  const observationIdx = narration.indexOf('Kondisi gunung hari ini.')
  const sourceIdx = narration.indexOf('Sumber data:')

  assert.ok(statusIdx >= 0)
  assert.ok(guidanceIdx > statusIdx)
  assert.ok(observationIdx > guidanceIdx)
  assert.ok(sourceIdx > observationIdx)

  assert.equal(narration.includes('Potensi bahaya resmi:'), false)
  assert.equal(narration.includes('Rekomendasi resmi P V M B G.'), false)
  assert.equal(narration.includes('Penjelasan bahasa sederhana:'), false)
  assert.equal(narration.includes('..'), false)
})

test('buildMerapiSpeechChunks and buildMerapiSpeechText handle AI guidance, official fallback with/without hazardPotential, notice, and clean punctuation', () => {
  const aiBundle = {
    ...SIMULATION_MERAPI_BUNDLE,
    explanation: {
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      source: 'ai',
      guidance: {
        source: 'ai',
        notice: null,
        points: [
          {
            icon: 'shield',
            label: 'Patuhi jarak aman:',
            text: 'Jauhi sektor selatan sejauh 5 km'
          }
        ]
      },
      points: [
        {
          icon: 'volcano',
          label: 'Asap kawah.',
          text: 'Terlihat asap putih tipis'
        }
      ]
    }
  }
  const aiNarration = buildMerapiSpeechText(aiBundle)
  assert.ok(aiNarration.includes('Poin 1, Patuhi jarak aman. Jauhi sektor selatan sejauh 5 kilometer.'))
  assert.ok(aiNarration.includes('Poin 1, Asap kawah. Terlihat asap putih tipis.'))
  assert.equal(aiNarration.includes('..'), false)

  const fallbackBundle = {
    ...SIMULATION_MERAPI_BUNDLE,
    official: {
      ...SIMULATION_MERAPI_BUNDLE.official,
      hazardPotential: EMPTY_OPTIONAL_TEXT,
      recommendations: '1. Jauhi puncak\n2. Siapkan masker.'
    },
    explanation: {
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      source: 'fallback-template',
      notice: 'Ringkasan pengamatan terbaru belum tersedia.',
      guidance: {
        source: 'official-fallback',
        notice: 'Ringkasan bahasa sederhana belum tersedia.',
        points: []
      }
    }
  }

  const narration = buildMerapiSpeechText(fallbackBundle)
  const chunks = buildMerapiSpeechChunks(fallbackBundle)

  const statusIdx = narration.indexOf('Status resmi saat ini:')
  const recIdx = narration.indexOf('Rekomendasi resmi P V M B G.')
  const observationIdx = narration.indexOf('Kondisi gunung hari ini.')
  const noticeIdx = narration.indexOf('Ringkasan pengamatan terbaru belum tersedia.')
  const sourceIdx = narration.indexOf('Sumber data:')

  assert.ok(statusIdx >= 0)
  assert.ok(recIdx > statusIdx)
  assert.ok(observationIdx > recIdx)
  assert.ok(noticeIdx > observationIdx)
  assert.ok(sourceIdx > noticeIdx)
  assert.equal(narration.includes('Potensi bahaya resmi:'), false)
  assert.equal(narration.includes(EMPTY_OPTIONAL_TEXT), false)
  assert.ok(chunks.some((chunk) => chunk.includes('1. Jauhi puncak.')))
  assert.ok(chunks.some((chunk) => chunk.includes('2. Siapkan masker.')))
  assert.equal(narration.includes('\n'), false)
  assert.equal(narration.includes('..'), false)
  assert.equal(
    narration.includes('Bahaya dan langkah aman, ringkasan dari laporan resmi P V M B G.'),
    false
  )

  const fallbackWithHazard = buildMerapiSpeechText({
    ...fallbackBundle,
    official: {
      ...fallbackBundle.official,
      hazardPotential: 'Awan panas guguran radius 5 km.'
    }
  })
  assert.ok(fallbackWithHazard.includes('Potensi bahaya resmi: Awan panas guguran radius 5 kilometer.'))
})

test('hasSimplifiedGuidancePoints reflects guidance source and non-empty points', () => {
  assert.equal(hasSimplifiedGuidancePoints(SIMULATION_MERAPI_BUNDLE.explanation), true)
  assert.equal(
    hasSimplifiedGuidancePoints({
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      guidance: { source: 'official-fallback', notice: null, points: [] }
    }),
    false
  )
  assert.equal(
    hasSimplifiedGuidancePoints({
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      guidance: { source: 'ai', notice: null, points: [] }
    }),
    false
  )
})

test('isValidCachedRecord validates guidance schema, item shapes, and rejects legacy or malformed records', () => {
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

  assert.equal(
    isValidCachedRecord({
      ...validAiRecord,
      explanation: {
        ...validAiRecord.explanation,
        guidance: { source: 'ai', notice: null, points: [null] }
      }
    }),
    false
  )

  assert.equal(
    isValidCachedRecord({
      ...validAiRecord,
      explanation: {
        ...validAiRecord.explanation,
        points: [{ icon: 'invalid-icon', label: 'A', text: 'B' }]
      }
    }),
    false
  )

  assert.equal(
    isValidCachedRecord({
      ...validAiRecord,
      explanation: {
        ...validAiRecord.explanation,
        source: 'unknown-source'
      }
    }),
    false
  )

  assert.equal(
    isValidCachedRecord({
      ...validAiRecord,
      explanation: {
        ...validAiRecord.explanation,
        reportId: 'MER-OTHER-1234'
      }
    }),
    false
  )
})

test('isValidCachedTtsAudioRecord validates neural voice, mimeType, non-empty ArrayBuffer, and required metadata', () => {
  const validAudio = {
    id: 'latest:id-ID-ArdiNeural',
    reportId: 'MER-SIM-202612120600',
    voice: 'id-ID-ArdiNeural',
    textHash: '1a2b3c4d',
    mimeType: 'audio/mpeg',
    audioBuffer: new Uint8Array([1, 2, 3]).buffer,
    cachedAtIso: '2026-12-12T06:00:00+07:00'
  }
  assert.equal(isValidCachedTtsAudioRecord(validAudio), true)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, voice: 'id-ID-GadisNeural' }), true)

  assert.equal(isValidCachedTtsAudioRecord(null), false)
  assert.equal(isValidCachedTtsAudioRecord([]), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, id: '   ' }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, reportId: '' }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, cachedAtIso: ' ' }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, voice: 'en-US-AriaNeural' }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, mimeType: 'audio/wav' }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, audioBuffer: new ArrayBuffer(0) }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, audioBuffer: [1, 2, 3] }), false)
  assert.equal(isValidCachedTtsAudioRecord({ ...validAudio, textHash: '' }), false)
})
