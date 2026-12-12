import assert from 'node:assert/strict'
import test from 'node:test'
import { EMPTY_OPTIONAL_TEXT } from '../shared/constants/merapi.ts'
import { SIMULATION_MERAPI_BUNDLE } from '../shared/data/simulation.ts'
import {
  buildMerapiSpeechChunks,
  buildMerapiSpeechText,
  computeTtsTextHash,
  getIndonesianVoices,
  isIndonesianVoice,
  normalizeIndonesianSpeechText,
  pickPreferredIndonesianVoice,
  splitIndonesianSpeechChunks
} from '../app/utils/indonesianTts.ts'

test('normalizeIndonesianSpeechText expands Roman numerals, units, time ranges, directions, and acronyms', () => {
  const input =
    'Gunung Merapi Level III (Siaga). Potensi bahaya di sektor selatan–barat daya sejauh 5–7 km, suhu 18–24°C, kelembapan 80%, ketinggian 2968 mdpl, amplitudo 3–28 mm, lama gempa 25–110 detik, 12 Desember 2026, 00:00–06:00 WIB dari MAGMA Indonesia, PVMBG. Waspadai awan panas guguran (APG) dan APG lanjutan di KRB.'

  const output = normalizeIndonesianSpeechText(input)

  assert.ok(output.includes('Level 3, Siaga.'))
  assert.ok(output.includes('selatan hingga barat daya'))
  assert.ok(output.includes('5 sampai 7 kilometer'))
  assert.ok(output.includes('18 sampai 24 derajat Celsius'))
  assert.ok(output.includes('80 persen'))
  assert.ok(output.includes('2968 meter di atas permukaan laut'))
  assert.ok(output.includes('3 sampai 28 milimeter'))
  assert.ok(output.includes('25 sampai 110 detik'))
  assert.ok(output.includes('pukul 00:00 sampai 06:00 Waktu Indonesia Barat'))
  assert.ok(output.includes('Magma Indonesia, P V M B G'))
  assert.ok(output.includes('Waspadai awan panas guguran dan awan panas guguran lanjutan di Kawasan Rawan Bencana.'))
  assert.equal(output.includes('Level III'), false)
  assert.equal(output.includes('..'), false)
})

test('normalizeIndonesianSpeechText preserves ISO dates, Indonesian reduplication, and avoids duplicate pukul', () => {
  const input =
    'Tanggal 2026-12-12 pukul 06:00 WIB dan 12 Desember 2026 (WIB). Aktivitas terjadi terus-menerus pada Level IV (Awas) hingga Level I (Normal) oleh BPPTKG dan ESDM.'

  const output = normalizeIndonesianSpeechText(input)

  assert.ok(output.includes('2026-12-12'))
  assert.ok(output.includes('pukul 06:00 Waktu Indonesia Barat'))
  assert.equal(output.includes('pukul pukul'), false)
  assert.ok(output.includes('12 Desember 2026, Waktu Indonesia Barat'))
  assert.ok(output.includes('terus-menerus'))
  assert.ok(output.includes('Level 4, Awas'))
  assert.ok(output.includes('Level 1, Normal'))
  assert.ok(output.includes('B P P T K G dan E S D M'))
})

test('normalizeIndonesianSpeechText handles em-dashes, spaced en-dashes, parentheses, and empty input cleanly', () => {
  assert.equal(normalizeIndonesianSpeechText('   \n\t  '), '')

  const prose =
    '(Simulasi) Guguran lava — yang berasal dari kubah barat daya — mencapai 1,5 km. Status Siaga – warga waspada. Arah barat daya (Kali Bebeng) sebanyak 4 kali. Rekomendasi: (1) Jauhi puncak.'
  const normalized = normalizeIndonesianSpeechText(prose)

  assert.equal(normalized.startsWith(','), false)
  assert.equal(normalized.includes('hingga'), false)
  assert.equal(normalized.includes(':,'), false)
  assert.ok(normalized.includes('Simulasi, Guguran lava, yang berasal dari kubah barat daya, mencapai 1,5 kilometer.'))
  assert.ok(normalized.includes('Status Siaga, warga waspada.'))
  assert.ok(normalized.includes('Arah barat daya, Kali Bebeng, sebanyak 4 kali.'))
  assert.ok(normalized.includes('Rekomendasi: 1, Jauhi puncak.'))
})

test('splitIndonesianSpeechChunks keeps numbered list items attached and respects maxLength bounds', () => {
  const numbered = '1. Jauhi radius bahaya sejauh 5 kilometer. 2. Gunakan masker saat hujan abu.'
  const numberedChunks = splitIndonesianSpeechChunks(numbered, 60)

  assert.equal(numberedChunks.length, 2)
  assert.equal(numberedChunks[0], '1. Jauhi radius bahaya sejauh 5 kilometer.')
  assert.equal(numberedChunks[1], '2. Gunakan masker saat hujan abu.')

  const longSentence =
    'Masyarakat di sekitar alur sungai berhulu puncak agar selalu waspada terhadap potensi lahar hujan, guguran lava pijar, serta sebaran abu vulkanik tipis ke arah barat daya.'
  const longChunks = splitIndonesianSpeechChunks(longSentence, 80)

  assert.ok(longChunks.length >= 2)
  assert.ok(longChunks.every((chunk) => chunk.length <= 80))

  assert.deepEqual(splitIndonesianSpeechChunks('   '), [])

  const commalessSentence =
    'Masyarakat yang bermukim di lereng selatan gunung berapi aktif diharapkan selalu memantau pembaruan informasi resmi kebencanaan setiap pagi dan sore hari'
  const wordSplitChunks = splitIndonesianSpeechChunks(commalessSentence, 50)
  assert.ok(wordSplitChunks.length >= 3)
  assert.ok(wordSplitChunks.every((chunk) => chunk.length <= 50))
})

test('buildMerapiSpeechChunks creates bounded Indonesian chunks for simulation and official-fallback bundles', () => {
  const simChunks = buildMerapiSpeechChunks(SIMULATION_MERAPI_BUNDLE, 180)
  assert.ok(simChunks.length >= 5)
  assert.ok(simChunks.every((chunk) => chunk.length > 0 && chunk.length <= 180))
  assert.ok(simChunks[0].includes('Gunung Merapi. Status resmi saat ini: Level 3, Siaga.'))
  assert.ok(simChunks.some((chunk) => chunk.includes('5 sampai 7 kilometer')))
  assert.ok(simChunks.some((chunk) => chunk.includes('Magma Indonesia, P V M B G')))
  assert.equal(simChunks.some((chunk) => chunk.includes('Potensi bahaya resmi:')), false)

  const fallbackBundle = {
    ...SIMULATION_MERAPI_BUNDLE,
    official: {
      ...SIMULATION_MERAPI_BUNDLE.official,
      hazardPotential: EMPTY_OPTIONAL_TEXT,
      recommendations: '1. Jauhi zona 3 km.\n2. Pantau info BPPTKG.'
    },
    explanation: {
      ...SIMULATION_MERAPI_BUNDLE.explanation,
      source: 'fallback-template',
      notice: 'Ringkasan pengamatan terbaru belum tersedia.',
      guidance: {
        source: 'official-fallback',
        notice: 'Fallback notice',
        points: []
      }
    }
  }

  const fallbackChunks = buildMerapiSpeechChunks(fallbackBundle, 180)
  assert.ok(fallbackChunks.some((chunk) => chunk.includes('Rekomendasi resmi P V M B G.')))
  assert.ok(fallbackChunks.some((chunk) => chunk.includes('1. Jauhi zona 3 kilometer.')))
  assert.ok(fallbackChunks.some((chunk) => chunk.includes('2. Pantau info B P P T K G.')))
  assert.ok(fallbackChunks.some((chunk) => chunk.includes('Ringkasan pengamatan terbaru belum tersedia.')))
  assert.equal(fallbackChunks.some((chunk) => chunk.includes(EMPTY_OPTIONAL_TEXT)), false)

  const fallbackWithHazardChunks = buildMerapiSpeechChunks(
    {
      ...fallbackBundle,
      official: {
        ...fallbackBundle.official,
        hazardPotential: 'Lontaran material vulkanik radius 3 km dari puncak.'
      }
    },
    180
  )
  assert.ok(
    fallbackWithHazardChunks.some((chunk) =>
      chunk.includes('Potensi bahaya resmi: Lontaran material vulkanik radius 3 kilometer dari puncak.')
    )
  )
})

test('Indonesian voice detection and ranking adapt to locale variants, online quality, and offline fallback', () => {
  const voices = [
    { voiceURI: 'en-us', name: 'English US', lang: 'en-US', localService: true, default: true },
    {
      voiceURI: 'ms-gadis-online',
      name: 'Microsoft Gadis Online (Natural) - Indonesian (Indonesia)',
      lang: 'id-ID',
      localService: false
    },
    {
      voiceURI: 'id-local-legacy',
      name: 'Damayanti',
      lang: 'id_ID',
      localService: true
    },
    {
      voiceURI: 'in-id-android',
      name: 'Android Indonesia',
      lang: 'in-ID',
      localService: true
    },
    {
      voiceURI: 'ind-voice',
      name: 'eSpeak Bahasa',
      lang: 'ind',
      localService: true
    }
  ]

  assert.equal(isIndonesianVoice(voices[0]), false)
  assert.equal(isIndonesianVoice(voices[1]), true)
  assert.equal(isIndonesianVoice(voices[2]), true)
  assert.equal(isIndonesianVoice(voices[3]), true)
  assert.equal(isIndonesianVoice(voices[4]), true)

  const onlineRanked = getIndonesianVoices(voices, true)
  assert.equal(onlineRanked.length, 4)
  assert.equal(onlineRanked[0].voiceURI, 'ms-gadis-online')

  const offlineRanked = getIndonesianVoices(voices, false)
  assert.equal(offlineRanked[offlineRanked.length - 1].voiceURI, 'ms-gadis-online')
  assert.equal(offlineRanked[0].localService, true)

  const offlinePreferredOnline = pickPreferredIndonesianVoice(voices, {
    isOnline: false,
    preferredVoiceURI: 'ms-gadis-online'
  })
  assert.equal(offlinePreferredOnline.fellBackToLocal, true)
  assert.equal(offlinePreferredOnline.voice?.localService, true)

  const onlinePreferredLocal = pickPreferredIndonesianVoice(voices, {
    isOnline: true,
    preferredVoiceURI: 'id-local-legacy'
  })
  assert.equal(onlinePreferredLocal.fellBackToLocal, false)
  assert.equal(onlinePreferredLocal.voice?.voiceURI, 'id-local-legacy')

  const noIndonesian = pickPreferredIndonesianVoice([voices[0]], { isOnline: true })
  assert.equal(noIndonesian.voice, null)
  assert.equal(noIndonesian.indonesianVoices.length, 0)

  const nameHintVoice = {
    voiceURI: 'custom-indo',
    name: 'Suara Bahasa Indonesia Alternatif',
    lang: 'und',
    localService: false
  }
  assert.equal(isIndonesianVoice(nameHintVoice), true)

  const offlineOnlyOnlineVoice = pickPreferredIndonesianVoice([voices[1]], {
    isOnline: false,
    preferredVoiceURI: 'ms-gadis-online'
  })
  assert.equal(offlineOnlyOnlineVoice.fellBackToLocal, false)
  assert.equal(offlineOnlyOnlineVoice.voice?.voiceURI, 'ms-gadis-online')
})

test('buildMerapiSpeechText and computeTtsTextHash produce deterministic normalized text and hashes', () => {
  const speechText = buildMerapiSpeechText(SIMULATION_MERAPI_BUNDLE)
  assert.ok(speechText.includes('Gunung Merapi. Status resmi saat ini: Level 3, Siaga.'))
  assert.ok(speechText.includes('5 sampai 7 kilometer'))

  const hashA = computeTtsTextHash(speechText)
  const hashB = computeTtsTextHash(speechText)
  const hashChanged = computeTtsTextHash(`${speechText} perubahan`)

  assert.equal(hashA, hashB)
  assert.equal(hashA.length, 8)
  assert.notEqual(hashA, hashChanged)
})
