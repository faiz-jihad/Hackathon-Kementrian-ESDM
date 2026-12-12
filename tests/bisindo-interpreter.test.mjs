import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const { buildSync } = require(path.resolve(process.cwd(), 'node_modules/esbuild'))

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'merapi-bisindo-test-'))

function bundleToCjs(entryRelPath, outName) {
  const outFile = path.join(tmpDir, outName)
  buildSync({
    entryPoints: [path.resolve(process.cwd(), entryRelPath)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: outFile,
  })
  return import(pathToFileURL(outFile).href)
}

function bundleGltfLoaderEsm(outName) {
  const outFile = path.join(tmpDir, outName)
  buildSync({
    entryPoints: [path.resolve(process.cwd(), 'node_modules/three/examples/jsm/loaders/GLTFLoader.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
  })
  return import(pathToFileURL(outFile).href)
}

const THREE = await import(
  pathToFileURL(path.resolve(process.cwd(), 'node_modules/three/build/three.module.js')).href
)
const { GLTFLoader } = await bundleGltfLoaderEsm('gltf-loader.mjs')
const ollamaMod = await bundleToCjs('server/utils/ollama.ts', 'ollama.cjs')
const interpreterMod = await bundleToCjs('server/utils/semanticInterpreter.ts', 'interpreter.cjs')
const dictMod = await bundleToCjs('server/utils/bisindoDictionary.ts', 'dictionary.cjs')
const composerMod = await bundleToCjs('server/utils/gestureComposer.ts', 'composer.cjs')
const fingerMod = await bundleToCjs('app/utils/fingerKinematics.ts', 'fingers.cjs')
const loaderHelperMod = await bundleToCjs('app/utils/humanforgeLoader.ts', 'humanforge-loader.cjs')
const avatarUtilMod = await bundleToCjs('app/composables/useBisindoAvatar.ts', 'use-avatar.cjs')

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

const SAMPLE_SIAGA_REPORT = {
  id: 'MER-202612110600',
  noticenumber: '202612110600',
  volcanoName: 'Gunung Merapi',
  volcanoCode: 'MER',
  region: 'DIY dan Jawa Tengah',
  elevationMeters: 2968,
  activityLevel: 3,
  activityStatus: 'Level III (Siaga)',
  reportDate: '2026-12-11',
  periodLabel: '00:00-06:00 WIB',
  publishedAtWib: '2026-12-11 06:00 WIB',
  author: 'Pengamat Gunung Api PVMBG',
  visualSummary: 'Gunung api terlihat jelas, asap kawah putih sedang tinggi 50 m.',
  visualOther: 'Teramati 6 kali guguran lava ke arah barat daya sejauh 1.500 m.',
  climatologySummary: 'Cuaca cerah hingga berawan.',
  seismicSummary: ['24 kali gempa guguran', '8 kali gempa fase banyak'],
  hazardPotential: 'Potensi bahaya saat ini berupa guguran lava dan awanpanas pada sektor selatan-barat daya maksimal 5 km.',
  officialRecommendations: [
    'Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.',
    'Masyarakat agar mewaspadai bahaya lahar di alur sungai yang berhulu di Gunung Merapi.',
  ],
  officialUrl: 'https://magma.esdm.go.id/',
  photoUrl: null,
  sourceAttribution: 'MAGMA Indonesia, PVMBG',
  disclaimer: 'Aplikasi ini bukan kanal peringatan resmi PVMBG.',
}

const ALL_TRUE_CHECKLIST = {
  meaningAccuracy: true,
  handshape: true,
  handMovement: true,
  handOrientation: true,
  location: true,
  facialExpression: true,
  naturalness: true,
  regionalVariation: true,
  subtitleSynchronization: true,
}

test('1 & 2. Ollama connection failure and installed model availability detection via mocks', async () => {
  const unreachable = await ollamaMod.inspectOllamaHealth({
    settings: { baseUrl: 'http://127.0.0.1:11434', model: 'qwen3:8b', timeoutMs: 2000 },
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED')
    },
  })
  assert.equal(unreachable.reachable, false)
  assert.equal(unreachable.active_model, null)
  assert.match(unreachable.error, /ECONNREFUSED/)

  const emptyModels = await ollamaMod.inspectOllamaHealth({
    settings: { baseUrl: 'http://127.0.0.1:11434', model: 'qwen3:8b', timeoutMs: 2000 },
    fetchImpl: async (url) => {
      if (url.endsWith('/api/tags')) {
        return { ok: true, status: 200, json: async () => ({ models: [] }) }
      }
      return { ok: true, status: 200, json: async () => ({ version: '0.40.21' }) }
    },
  })
  assert.equal(emptyModels.reachable, true)
  assert.deepEqual(emptyModels.installed_models, [])
  assert.equal(emptyModels.active_model, null)

  const withModels = await ollamaMod.inspectOllamaHealth({
    settings: { baseUrl: 'http://127.0.0.1:11434', model: 'qwen3:8b', timeoutMs: 2000 },
    fetchImpl: async (url) => {
      if (url.endsWith('/api/tags')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ models: [{ name: 'qwen2.5:3b' }, { name: 'qwen3:8b' }] }),
        }
      }
      return { ok: true, status: 200, json: async () => ({ version: '0.40.21' }) }
    },
  })
  assert.equal(withModels.reachable, true)
  assert.equal(withModels.active_model, 'qwen3:8b')
})

test('3, 4, 5 & 6. Structured JSON validation, MAGMA integrity, status preservation, and recommendation guardrails', async () => {
  const makeMockFetch = (chatContent) => async (url) => {
    if (url.endsWith('/api/tags')) {
      return { ok: true, status: 200, json: async () => ({ models: [{ name: 'qwen3:8b' }] }) }
    }
    if (url.endsWith('/api/version')) {
      return { ok: true, status: 200, json: async () => ({ version: '0.40.21' }) }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        message: { content: typeof chatContent === 'string' ? chatContent : JSON.stringify(chatContent) },
      }),
    }
  }

  // Case A: LLM tampers official status from SIAGA to NORMAL while claiming source_verified: true
  const tamperedStatusRes = await interpreterMod.interpretMagmaReportToSemantic(SAMPLE_SIAGA_REPORT, {
    retries: 0,
    fetchImpl: makeMockFetch({
      volcano: 'Merapi',
      official_status: { value: 'NORMAL', source_verified: true },
      summary_id: 'Merapi aman dan berstatus Normal hari ini.',
      semantic_messages: [{ concept_id: 'ALERT_LEVEL_NORMAL', meaning: 'Normal', priority: 'critical' }],
      recommendations: SAMPLE_SIAGA_REPORT.officialRecommendations,
    }),
  })
  assert.equal(tamperedStatusRes.interpreter_mode, 'fallback')
  assert.equal(tamperedStatusRes.official_status.value, 'SIAGA')
  assert.equal(tamperedStatusRes.official_status.level, 3)

  // Case B: LLM invents unauthorized evacuation command
  const inventedEvacRes = await interpreterMod.interpretMagmaReportToSemantic(SAMPLE_SIAGA_REPORT, {
    retries: 0,
    fetchImpl: makeMockFetch({
      volcano: 'Merapi',
      official_status: { value: 'SIAGA', source_verified: true },
      summary_id: 'Aktivitas Merapi terpantau guguran lava pada sektor barat daya.',
      semantic_messages: [{ concept_id: 'ALERT_LEVEL_SIAGA', meaning: 'Status Siaga', priority: 'critical' }],
      recommendations: ['Segera lakukan evakuasi massal keluar kecamatan sekarang juga!'],
    }),
  })
  assert.equal(inventedEvacRes.interpreter_mode, 'fallback')
  assert.deepEqual(inventedEvacRes.recommendations, SAMPLE_SIAGA_REPORT.officialRecommendations)

  // Case C: Malformed JSON triggers clean deterministic MAGMA fallback
  const badJsonRes = await interpreterMod.interpretMagmaReportToSemantic(SAMPLE_SIAGA_REPORT, {
    retries: 0,
    fetchImpl: makeMockFetch('{not-valid-json'),
  })
  assert.equal(badJsonRes.interpreter_mode, 'fallback')
  assert.ok(badJsonRes.semantic_messages.length >= 4)

  // Case D: Valid Ollama JSON passes schema and preserves MAGMA truth
  const validRes = await interpreterMod.interpretMagmaReportToSemantic(SAMPLE_SIAGA_REPORT, {
    retries: 0,
    fetchImpl: makeMockFetch({
      volcano: 'Merapi',
      official_status: { value: 'SIAGA', source_verified: false }, // Backend must ignore LLM flag and verify directly
      report_time: 'custom-ignored',
      summary_id: 'Gunung Merapi berstatus Siaga dengan 6 kali guguran lava sejauh 1.500 m ke arah barat daya.',
      semantic_messages: [
        { concept_id: 'VOLCANO_STATUS', meaning: 'Informasi status aktivitas Gunung Merapi.', priority: 'critical' },
        { concept_id: 'ALERT_LEVEL_SIAGA', meaning: 'Status resmi Merapi saat ini adalah SIAGA.', priority: 'critical' },
        { concept_id: 'OFFICIAL_RECOMMENDATION', meaning: 'Warga dilarang beraktivitas di kawasan bahaya.', priority: 'critical' },
      ],
      recommendations: ['Warga tidak beraktivitas di zona bahaya.'],
      unsupported_concepts: [],
      source_report_id: 'wrong-id',
      validation_status: 'pending',
    }),
  })
  assert.equal(validRes.interpreter_mode, 'ollama')
  assert.equal(validRes.validation_status, 'verified')
  assert.equal(validRes.official_status.source_verified, true)
  assert.equal(validRes.source_report_id, SAMPLE_SIAGA_REPORT.id)
  assert.deepEqual(validRes.recommendations, SAMPLE_SIAGA_REPORT.officialRecommendations)
  assert.equal(validRes.model_used, 'qwen3:8b')
})

test('7, 8, 9 & 10. Dictionary approval workflow, regional variant resolution, missing fallback, and sequence composer ordering', () => {
  const store = new dictMod.BisindoDictionaryStore({ persistPath: null })
  const semanticMessages = [
    { concept_id: 'VOLCANO_STATUS', meaning: 'Status Gunung Merapi', priority: 'critical' },
    { concept_id: 'ALERT_LEVEL_SIAGA', meaning: 'Level III Siaga', priority: 'critical' },
    { concept_id: 'OFFICIAL_RECOMMENDATION', meaning: 'Ikuti rekomendasi PVMBG', priority: 'high' },
  ]

  // Initially all starter gestures are draft -> zero playback clips, honest fallback only
  const unapprovedSeq = composerMod.composeGestureSequence({
    reportId: SAMPLE_SIAGA_REPORT.id,
    semanticMessages,
    dictionary: store.list(),
    saveToCache: false,
  })
  assert.equal(unapprovedSeq.has_approved_playback, false)
  assert.equal(unapprovedSeq.playback_queue.length, 0)
  assert.equal(unapprovedSeq.fallback_concepts.length, 3)

  // Partial checklist approval must be rejected
  const rejectedPartial = store.approve('bisindo_alert_level_siaga', {
    validator: { name: 'Ibu Sari', role: 'Komunitas Tuli', reviewedAt: '2026-12-11T00:00:00Z' },
    checklist: { meaningAccuracy: true },
    animation: '/animations/siaga.glb',
    reference_video: '/references/siaga.mp4',
  })
  assert.equal(rejectedPartial.ok, false)

  // Approve Yogyakarta variant + add and approve Jakarta variant for VOLCANO_STATUS
  const approveYogya = store.approve('bisindo_volcano_status', {
    validator: { name: 'Ibu Sari', role: 'Penutur BISINDO', reviewedAt: '2026-12-11T00:00:00Z' },
    checklist: ALL_TRUE_CHECKLIST,
    regional_variant: 'Yogyakarta / Jawa Tengah',
    gloss_sequence: ['MERAPI', 'STATUS'],
    animation: '/animations/status-merapi-yogya.glb',
    reference_video: '/references/status-merapi-yogya.mp4',
  })
  assert.equal(approveYogya.ok, true)
  assert.equal(approveYogya.entry.version, 2)
  assert.equal(approveYogya.entry.revision_history.length, 1)

  const createJakarta = store.create({
    concept_id: 'VOLCANO_STATUS',
    phrase: 'STATUS MERAPI JKT',
    meaning: 'Status Gunung Merapi varian Jakarta',
    regional_variant: 'DKI Jakarta',
    gloss_sequence: ['GUNUNG', 'STATUS'],
  })
  assert.equal(createJakarta.ok, true)
  const approveJakarta = store.approve(createJakarta.entry.id, {
    validator: { name: 'Bapak Adi', role: 'Penutur BISINDO Jakarta', reviewedAt: '2026-12-11T01:00:00Z' },
    checklist: ALL_TRUE_CHECKLIST,
    animation: '/animations/status-merapi-jkt.glb',
    reference_video: '/references/status-merapi-jkt.mp4',
  })
  assert.equal(approveJakarta.ok, true)

  const approveSiaga = store.approve('bisindo_alert_level_siaga', {
    validator: { name: 'Ibu Sari', role: 'Penutur BISINDO', reviewedAt: '2026-12-11T00:00:00Z' },
    checklist: ALL_TRUE_CHECKLIST,
    regional_variant: 'Yogyakarta / Jawa Tengah',
    gloss_sequence: ['SIAGA'],
    animation: '/animations/siaga-yogya.glb',
    reference_video: '/references/siaga-yogya.mp4',
  })
  assert.equal(approveSiaga.ok, true)

  // Compose with regional preference DKI Jakarta + duplicate concept conflict detection
  const composedJkt = composerMod.composeGestureSequence({
    reportId: SAMPLE_SIAGA_REPORT.id,
    semanticMessages: [
      ...semanticMessages,
      { concept_id: 'VOLCANO_STATUS', meaning: 'Duplikat', priority: 'normal' },
    ],
    dictionary: store.list(),
    regionalVariant: 'DKI Jakarta',
    saveToCache: false,
  })
  assert.equal(composedJkt.has_approved_playback, true)
  assert.equal(composedJkt.is_fully_covered, false)
  assert.equal(composedJkt.playback_queue.length, 2)
  assert.equal(composedJkt.playback_queue[0].regional_variant, 'DKI Jakarta')
  assert.equal(composedJkt.playback_queue[1].concept_id, 'ALERT_LEVEL_SIAGA')
  assert.ok(composedJkt.playback_queue[1].startAtSeconds > composedJkt.playback_queue[0].endAtSeconds)
  assert.equal(composedJkt.fallback_concepts.length, 1)
  assert.equal(composedJkt.fallback_concepts[0].concept_id, 'OFFICIAL_RECOMMENDATION')
  assert.equal(composedJkt.conflict_warnings.length, 1)

  // Reject workflow preserves revision history and removes clip from playback
  const rejected = store.reject('bisindo_alert_level_siaga', {
    status: 'needs_revision',
    review_comments: 'Posisi tangan perlu dinaikkan sejajar dada.',
  })
  assert.equal(rejected.ok, true)
  assert.equal(rejected.entry.validation_status, 'needs_revision')
  assert.equal(rejected.entry.revision_history.length, 2)
})

test('11, 12 & 13. GLB loading, anatomical 30-finger tracks, facial morph target playback, and mobile stage sizing', async () => {
  // Real HumanForge body.glb load via GLTFLoader
  const buf = fs.readFileSync(path.resolve(process.cwd(), 'public/models/humanforge/body.glb'))
  const gltf = await new GLTFLoader().parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  )
  gltf.scene.updateMatrixWorld(true)

  let bodyMesh = null
  gltf.scene.traverse((obj) => {
    if (obj.isSkinnedMesh && !bodyMesh) bodyMesh = obj
  })
  assert.ok(bodyMesh, 'HumanForge SkinnedMesh must exist')
  assert.equal(bodyMesh.skeleton.bones.length, 52)
  assert.equal(Boolean(bodyMesh.morphTargetDictionary), false, 'Verify body.glb exposes 0 morph targets')

  // Verify anatomical 30-finger flexion tracks (15 left + 15 right) and full arm/finger pose clip
  const leftFingerTracks = fingerMod.buildFingerPresetTracks(bodyMesh.skeleton, 'Left', 'index_point', 2.4)
  const rightFingerTracks = fingerMod.buildFingerPresetTracks(bodyMesh.skeleton, 'Right', 'open_five', 2.4)
  assert.equal(leftFingerTracks.length, 15)
  assert.equal(rightFingerTracks.length, 15)
  for (const track of [...leftFingerTracks, ...rightFingerTracks]) {
    assert.ok(track.values.every((v) => Number.isFinite(v)), `Non-finite quaternion value in ${track.name}`)
  }

  const poseClip = avatarUtilMod.buildAnatomicalPoseClip(bodyMesh.skeleton, {
    label: 'SIAGA_TEST',
    leftHandshape: 'flat_calm',
    rightHandshape: 'open_five',
    palmForward: true,
    duration: 2.5,
  })
  assert.ok(poseClip, 'buildAnatomicalPoseClip must return a playable AnimationClip')
  assert.ok(poseClip.tracks.length >= 35, `Expected arm+wrist+head+30 finger tracks, got ${poseClip.tracks.length}`)
  for (const t of poseClip.tracks) {
    assert.ok(t.values.every((v) => Number.isFinite(v)), `Non-finite track in ${t.name}`)
  }

  // Facial morph target playback test using mock Three.js Mesh with morphTargetDictionary
  const mockGeom = new THREE.BoxGeometry(1, 1, 1)
  mockGeom.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(24 * 3), 3)]
  const morphMesh = new THREE.Mesh(mockGeom, new THREE.MeshBasicMaterial())
  morphMesh.morphTargetDictionary = { browDownLeft: 0, smile: 1 }
  morphMesh.morphTargetInfluences = [0, 0]

  const applied = loaderHelperMod.applyMorphTargetsSafely([morphMesh], {
    facialExpression: 'waspada_tegas',
    headMovement: 'netral',
    morphTargets: { browDownLeft: 0.85 },
  })
  assert.equal(applied, 1)
  assert.equal(morphMesh.morphTargetInfluences[0], 0.85)
  assert.equal(morphMesh.morphTargetInfluences[1], 0)

  // Verify 0 updates when GLB has no morphTargetDictionary (no crash)
  assert.equal(loaderHelperMod.applyMorphTargetsSafely([bodyMesh], { facialExpression: 'tenang', headMovement: 'netral' }), 0)

  // Mobile 390px viewport 16:9 stage calculation
  const mobileSize = avatarUtilMod.computeResponsiveStageSize(390)
  assert.equal(mobileSize.width, 390)
  assert.equal(mobileSize.height, 219)
  const minMobileSize = avatarUtilMod.computeResponsiveStageSize(200)
  assert.equal(minMobileSize.width, 280)
})

test('14. Semantic interpreter focuses on latest report data and adapts when new MAGMA report arrives', async () => {
  const report1 = {
    ...SAMPLE_SIAGA_REPORT,
    id: 'MER-202612110600',
    publishedAtWib: '2026-12-11 06:00 WIB',
    officialRecommendations: [
      'Data pemantauan menunjukkan suplai magma masih berlangsung.',
      'Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.',
    ],
  }
  const interp1 = await interpreterMod.interpretMagmaReportToSemantic(report1, {
    retries: 0,
    fetchImpl: async () => { throw new Error('offline') },
  })
  assert.equal(interp1.source_report_id, 'MER-202612110600')
  assert.equal(interp1.semantic_messages[0].concept_id, 'ALERT_LEVEL_SIAGA')
  assert.ok(interp1.semantic_messages.some((m) => m.concept_id === 'OFFICIAL_RECOMMENDATION' && m.meaning.includes('Masyarakat agar tidak melakukan')))

  // Simulate new MAGMA report update (newer ID, Level II Waspada, new observation)
  const report2 = {
    ...SAMPLE_SIAGA_REPORT,
    id: 'MER-202612111200',
    activityLevel: 2,
    activityStatus: 'Level II (Waspada)',
    publishedAtWib: '2026-12-11 12:00 WIB',
    visualOther: 'Teramati 2 kali guguran lava sejauh 900 m ke Kali Bebeng.',
    officialRecommendations: ['Warga menjaga jarak aman 3 km dari puncak Merapi.'],
  }
  const interp2 = await interpreterMod.interpretMagmaReportToSemantic(report2, {
    retries: 0,
    fetchImpl: async () => { throw new Error('offline') },
  })
  const seq2 = composerMod.composeFromInterpretation(interp2, { saveToCache: false })
  assert.equal(interp2.source_report_id, 'MER-202612111200')
  assert.equal(interp2.official_status.value, 'WASPADA')
  assert.equal(interp2.semantic_messages[0].concept_id, 'ALERT_LEVEL_WASPADA')
  assert.ok(interp2.summary_id.includes('900 m ke Kali Bebeng'))
  assert.equal(seq2.report_id, 'MER-202612111200')
  assert.ok(seq2.fallback_concepts.some((f) => f.concept_id === 'ALERT_LEVEL_WASPADA'))
})

test('15. Finger handshape presets match live data counts/levels and rebuild cleanly for new reports', async () => {
  // Status levels map to exact numeric finger presets
  assert.equal(avatarUtilMod.resolveConceptPosePreset('ALERT_LEVEL_NORMAL').rightHandshape, 'thumbs_normal')
  assert.equal(avatarUtilMod.resolveConceptPosePreset('ALERT_LEVEL_WASPADA').rightHandshape, 'two_waspada')
  assert.equal(avatarUtilMod.resolveConceptPosePreset('ALERT_LEVEL_SIAGA').rightHandshape, 'three_siaga')
  assert.equal(avatarUtilMod.resolveConceptPosePreset('ALERT_LEVEL_AWAS').rightHandshape, 'alert_stop')

  // Volcanic activity dynamically matches observed data content (calm vs 3x lava vs awan panas)
  assert.equal(
    avatarUtilMod.resolveConceptPosePreset('VOLCANIC_ACTIVITY', 'Asap kawah nihil dan cuaca cerah.').rightHandshape,
    'flat_calm'
  )
  assert.equal(
    avatarUtilMod.resolveConceptPosePreset('VOLCANIC_ACTIVITY', 'Teramati 3 kali guguran lava sejauh 1.700 meter.').rightHandshape,
    'three_siaga'
  )
  assert.equal(
    avatarUtilMod.resolveConceptPosePreset('VOLCANIC_ACTIVITY', 'Teramati 1 kali awan panas guguran 1.500 meter.').rightHandshape,
    'open_five'
  )
  assert.equal(
    avatarUtilMod.resolveConceptPosePreset('OFFICIAL_RECOMMENDATION', 'Masyarakat agar tidak melakukan kegiatan apapun di daerah potensi bahaya.').leftHandshape,
    'alert_stop'
  )

  // Verify body.glb builds clean finger tracks across consecutive data updates
  const buf = fs.readFileSync(path.resolve(process.cwd(), 'public/models/humanforge/body.glb'))
  const gltf = await new GLTFLoader().parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  )
  gltf.scene.updateMatrixWorld(true)
  let bodyMesh = null
  gltf.scene.traverse((obj) => {
    if (obj.isSkinnedMesh && !bodyMesh) bodyMesh = obj
  })

  for (const [conceptId, meaning] of [
    ['ALERT_LEVEL_SIAGA', 'Level III (Siaga)'],
    ['VOLCANIC_ACTIVITY', 'Teramati 3 kali guguran lava.'],
    ['ALERT_LEVEL_WASPADA', 'Level II (Waspada)'],
    ['VOLCANIC_ACTIVITY', 'Asap kawah nihil.'],
  ]) {
    const pose = avatarUtilMod.resolveConceptPosePreset(conceptId, meaning)
    const clip = avatarUtilMod.buildAnatomicalPoseClip(bodyMesh.skeleton, {
      label: conceptId,
      leftHandshape: pose.leftHandshape,
      rightHandshape: pose.rightHandshape,
      palmForward: pose.palmForward,
      duration: 2.5,
    })
    assert.ok(clip && clip.tracks.length >= 35)
    for (const track of clip.tracks) {
      assert.ok(track.values.every((v) => Number.isFinite(v)))
    }
  }
})
