import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { BisindoNonManualMarkers } from '../../shared/types/bisindo'
import type {
  ComposedFallbackItem,
  ComposedPlaybackClip,
} from '../../shared/types/interpreter'
import { createNeutralBisindoRig, type ProceduralBisindoRig } from '../utils/bisindoHumanRig'
import {
  buildFingerPresetTracks,
  buildWorldProjectedBoneTrack,
  type HandshapePreset,
} from '../utils/fingerKinematics'
import { loadHumanforgeAvatar, type HumanforgeAvatarInstance } from '../utils/humanforgeLoader'

export type AvatarPlaybackStatus =
  | 'loading'
  | 'ready_preview'
  | 'ready_validated'
  | 'ready_admin_calibration'
  | 'playing'
  | 'paused'
  | 'error'

interface LoadedClipEntry {
  clip: THREE.AnimationClip
  phrase: string
  conceptId: string
  subtitle: string
  nonManualMarkers?: BisindoNonManualMarkers
  duration: number
  order: number
  isValidated: boolean
}

function formatConceptSegmentLabel(conceptId: string): string {
  const upper = conceptId.toUpperCase()
  const map: Record<string, string> = {
    VOLCANO_STATUS: 'Status Gunung Merapi',
    ALERT_LEVEL_NORMAL: 'Status Resmi: Normal',
    ALERT_LEVEL_WASPADA: 'Status Resmi: Waspada',
    ALERT_LEVEL_SIAGA: 'Status Resmi: Siaga',
    ALERT_LEVEL_AWAS: 'Status Resmi: Awas',
    VOLCANIC_ACTIVITY: 'Pengamatan Aktivitas Terbaru',
    HAZARD_AREA_WARNING: 'Daerah Potensi Bahaya',
    OFFICIAL_RECOMMENDATION: 'Rekomendasi Resmi PVMBG',
    FOLLOW_OFFICER_GUIDANCE: 'Arahan Petugas Resmi',
    REPORT_UPDATED: 'Pembaruan Pemberitahuan',
  }
  return map[upper] || conceptId.replace(/_/g, ' ')
}

export function resolveConceptPosePreset(
  conceptId: string,
  meaning = ''
): {
  leftHandshape: HandshapePreset
  rightHandshape: HandshapePreset
  armIntensity: number
  palmForward: boolean
  headAngleX: number
  headAngleY: number
  markers: BisindoNonManualMarkers
} {
  const upper = conceptId.toUpperCase()
  const lowerMeaning = meaning.toLowerCase()

  if (upper.includes('ALERT_LEVEL_')) {
    if (upper.includes('AWAS') || lowerMeaning.includes('level iv') || lowerMeaning.includes('awas')) {
      return {
        leftHandshape: 'alert_stop',
        rightHandshape: 'alert_stop',
        armIntensity: 1.05,
        palmForward: true,
        headAngleX: 0.04,
        headAngleY: 0.14,
        markers: { facialExpression: 'serius_kritis', headMovement: 'tegas_lurus' },
      }
    }
    if (upper.includes('SIAGA') || lowerMeaning.includes('level iii') || lowerMeaning.includes('siaga')) {
      return {
        leftHandshape: 'flat_calm',
        rightHandshape: 'three_siaga',
        armIntensity: 1.0,
        palmForward: true,
        headAngleX: 0.08,
        headAngleY: -0.05,
        markers: { facialExpression: 'waspada_tegas', headMovement: 'condong_depan' },
      }
    }
    if (upper.includes('WASPADA') || lowerMeaning.includes('level ii') || lowerMeaning.includes('waspada')) {
      return {
        leftHandshape: 'flat_calm',
        rightHandshape: 'two_waspada',
        armIntensity: 0.98,
        palmForward: true,
        headAngleX: 0.06,
        headAngleY: -0.04,
        markers: { facialExpression: 'perhatian_terjaga', headMovement: 'tegak_fokus' },
      }
    }
    if (upper.includes('NORMAL') || lowerMeaning.includes('level i') || lowerMeaning.includes('normal')) {
      return {
        leftHandshape: 'flat_calm',
        rightHandshape: 'thumbs_normal',
        armIntensity: 0.9,
        palmForward: true,
        headAngleX: 0.08,
        headAngleY: 0.03,
        markers: { facialExpression: 'tenang_terbuka', headMovement: 'anggukan_pelan' },
      }
    }
  }

  if (upper.includes('HAZARD') || upper.includes('HINDARI')) {
    const highThreat =
      lowerMeaning.includes('awanpanas') ||
      lowerMeaning.includes('awan panas') ||
      lowerMeaning.includes('eksplosif') ||
      lowerMeaning.includes('5 km') ||
      lowerMeaning.includes('7 km')
    return {
      leftHandshape: highThreat ? 'alert_stop' : 'flat_calm',
      rightHandshape: 'alert_stop',
      armIntensity: highThreat ? 1.05 : 0.96,
      palmForward: true,
      headAngleX: 0.04,
      headAngleY: 0.14,
      markers: { facialExpression: 'larangan_tegas', headMovement: 'geleng_halus' },
    }
  }

  if (upper.includes('VOLCANIC_ACTIVITY')) {
    const countMatch = lowerMeaning.match(/\b(\d+)\s+kali\b/)
    const eventCount = countMatch ? Number(countMatch[1]) : 0
    if (
      (lowerMeaning.includes('nihil') || lowerMeaning.includes('tenang')) &&
      !lowerMeaning.includes('guguran') &&
      !lowerMeaning.includes('awan panas')
    ) {
      return {
        leftHandshape: 'flat_calm',
        rightHandshape: 'flat_calm',
        armIntensity: 0.88,
        palmForward: true,
        headAngleX: 0.05,
        headAngleY: 0.02,
        markers: { facialExpression: 'tenang_terbuka', headMovement: 'netral_tegak' },
      }
    }
    if (lowerMeaning.includes('awan panas') || lowerMeaning.includes('letusan') || eventCount >= 5) {
      return {
        leftHandshape: 'alert_stop',
        rightHandshape: 'open_five',
        armIntensity: 1.02,
        palmForward: true,
        headAngleX: 0.07,
        headAngleY: 0.04,
        markers: { facialExpression: 'informatif_serius', headMovement: 'netral_stabil' },
      }
    }
    const rightByCount: HandshapePreset =
      eventCount === 1
        ? 'index_point'
        : eventCount === 2
          ? 'two_waspada'
          : eventCount === 3
            ? 'three_siaga'
            : 'open_five'
    return {
      leftHandshape: 'flat_calm',
      rightHandshape: rightByCount,
      armIntensity: 0.96,
      palmForward: true,
      headAngleX: 0.06,
      headAngleY: 0.03,
      markers: { facialExpression: 'informatif_serius', headMovement: 'netral_stabil' },
    }
  }

  if (upper.includes('RECOMMENDATION') || upper.includes('OFFICER') || upper.includes('GUIDANCE')) {
    const isProhibition =
      lowerMeaning.includes('tidak melakukan') ||
      lowerMeaning.includes('dilarang') ||
      lowerMeaning.includes('hindari')
    return {
      leftHandshape: isProhibition ? 'alert_stop' : 'flat_calm',
      rightHandshape: 'index_point',
      armIntensity: 0.96,
      palmForward: true,
      headAngleX: 0.1,
      headAngleY: 0,
      markers: { facialExpression: 'meyakinkan_tenang', headMovement: 'anggukan_mantap' },
    }
  }

  return {
    leftHandshape: 'open_five',
    rightHandshape: 'open_five',
    armIntensity: 0.95,
    palmForward: true,
    headAngleX: 0.05,
    headAngleY: 0.04,
    markers: { facialExpression: 'fokus_informatif', headMovement: 'netral_tegak' },
  }
}

/**
 * Builds an anatomically verified waist-up signing-space clip (chest-height
 * separated wrists at x=+-0.18m + world-projected 30-finger handshapes) for
 * honest prototype simulation or admin handshape calibration.
 */
export function buildAnatomicalPoseClip(
  skeleton: THREE.Skeleton,
  options: {
    label: string
    leftHandshape: HandshapePreset
    rightHandshape: HandshapePreset
    armIntensity?: number
    palmForward?: boolean
    headAngleX?: number
    headAngleY?: number
    duration?: number
  }
): THREE.AnimationClip | null {
  const byName = new Map(skeleton.bones.map((b) => [b.name, b]))
  const leftArm = byName.get('mixamorigLeftArm')
  const leftForeArm = byName.get('mixamorigLeftForeArm')
  const leftHand = byName.get('mixamorigLeftHand')
  const rightArm = byName.get('mixamorigRightArm')
  const rightForeArm = byName.get('mixamorigRightForeArm')
  const rightHand = byName.get('mixamorigRightHand')
  const head = byName.get('mixamorigHead')

  if (!leftArm || !leftForeArm || !rightArm || !rightForeArm || !head) {
    return null
  }

  const dur = Math.max(1.8, options.duration || 2.5)
  const s = options.armIntensity ?? 1.0
  const tracks: THREE.KeyframeTrack[] = []

  // Verified chest-height front-facing signing space compensating for REST_STANDING posture
  tracks.push(
    buildWorldProjectedBoneTrack(
      leftArm,
      [
        { axis: new THREE.Vector3(0, 0, 1), angle: 0.18 },
        { axis: new THREE.Vector3(-1, 0, 0), angle: 0.22 * s },
      ],
      dur
    )
  )
  tracks.push(
    buildWorldProjectedBoneTrack(
      rightArm,
      [
        { axis: new THREE.Vector3(0, 0, -1), angle: 0.18 },
        { axis: new THREE.Vector3(-1, 0, 0), angle: 0.22 * s },
      ],
      dur
    )
  )

  tracks.push(
    buildWorldProjectedBoneTrack(
      leftForeArm,
      [
        { axis: new THREE.Vector3(-1, 0, 0), angle: 0.85 * s },
        { axis: new THREE.Vector3(0, -1, 0), angle: 0.3 },
      ],
      dur
    )
  )
  tracks.push(
    buildWorldProjectedBoneTrack(
      rightForeArm,
      [
        { axis: new THREE.Vector3(-1, 0, 0), angle: 0.85 * s },
        { axis: new THREE.Vector3(0, 1, 0), angle: 0.3 },
      ],
      dur
    )
  )

  if (leftHand && rightHand) {
    const palmAngle = options.palmForward ? 1.45 : 0.65
    tracks.push(
      buildWorldProjectedBoneTrack(
        leftHand,
        [{ axis: new THREE.Vector3(0, 1, 0), angle: palmAngle }],
        dur
      )
    )
    tracks.push(
      buildWorldProjectedBoneTrack(
        rightHand,
        [{ axis: new THREE.Vector3(0, -1, 0), angle: palmAngle }],
        dur
      )
    )
  }

  tracks.push(
    buildWorldProjectedBoneTrack(
      head,
      [
        { axis: new THREE.Vector3(1, 0, 0), angle: options.headAngleX ?? 0.05 },
        { axis: new THREE.Vector3(0, 1, 0), angle: options.headAngleY ?? 0.0 },
      ],
      dur
    )
  )

  tracks.push(
    ...buildFingerPresetTracks(skeleton, 'Left', options.leftHandshape, dur)
  )
  tracks.push(
    ...buildFingerPresetTracks(skeleton, 'Right', options.rightHandshape, dur)
  )

  return new THREE.AnimationClip(`Pose_${options.label}`, dur, tracks)
}

export function buildAdminCalibrationClip(
  skeleton: THREE.Skeleton,
  handshape: HandshapePreset,
  label: string,
  duration = 2.6
): THREE.AnimationClip | null {
  return buildAnatomicalPoseClip(skeleton, {
    label: `Calibration_${label}`,
    leftHandshape: handshape,
    rightHandshape: handshape,
    palmForward: handshape === 'alert_stop' || handshape === 'open_five',
    duration,
  })
}

export function computeResponsiveStageSize(containerWidth: number) {
  const width = Math.max(280, Math.round(containerWidth || 390))
  const height = Math.max(158, Math.round((width * 9) / 16))
  return { width, height }
}

export function useBisindoAvatar() {
  const status = ref<AvatarPlaybackStatus>('loading')
  const errorText = ref('')
  const playbackSpeed = ref<0.75 | 1 | 1.25>(1)
  const elapsedSeconds = ref(0)
  const totalDurationSeconds = ref(0)
  const currentClipIndex = ref(0)
  const activePhrase = ref('')
  const activeSubtitle = ref('')
  const activeExpressionLabel = ref('')
  const usingGltfAvatar = ref(false)
  const hasMorphTargets = ref(false)
  const allClipsValidated = ref(false)

  let renderer: THREE.WebGLRenderer | null = null
  let scene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let clock: THREE.Clock | null = null
  let animFrameId: number | null = null
  let resizeObserver: ResizeObserver | null = null

  let humanforgeAvatar: HumanforgeAvatarInstance | null = null
  let proceduralRig: ProceduralBisindoRig | null = null
  let mixer: THREE.AnimationMixer | null = null
  let loadedClips: LoadedClipEntry[] = []
  let activeAction: THREE.AnimationAction | null = null
  let inCalibrationMode = false

  const progressPercent = computed(() => {
    if (totalDurationSeconds.value <= 0) return 0
    return Math.min(
      100,
      Math.round((elapsedSeconds.value / totalDurationSeconds.value) * 100)
    )
  })

  const readyState = computed<AvatarPlaybackStatus>(() => {
    if (inCalibrationMode) return 'ready_admin_calibration'
    return allClipsValidated.value ? 'ready_validated' : 'ready_preview'
  })

  function cleanupScene() {
    if (animFrameId !== null && import.meta.client) {
      cancelAnimationFrame(animFrameId)
      animFrameId = null
    }
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }
    if (mixer) {
      mixer.stopAllAction()
      mixer = null
    }
    activeAction = null
    if (humanforgeAvatar) {
      humanforgeAvatar.dispose()
      humanforgeAvatar = null
    }
    if (proceduralRig) {
      proceduralRig.dispose()
      proceduralRig = null
    }
    if (renderer) {
      renderer.dispose()
      renderer = null
    }
    scene = null
    camera = null
    clock = null
  }

  function updateCanvasSize(container: HTMLElement) {
    if (!renderer || !camera) return
    const { width, height } = computeResponsiveStageSize(container.clientWidth || 390)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  function playClipAtIndex(index: number) {
    if (!mixer || loadedClips.length === 0) return
    if (index >= loadedClips.length) {
      status.value = readyState.value
      elapsedSeconds.value = totalDurationSeconds.value
      activePhrase.value = ''
      activeSubtitle.value = ''
      activeExpressionLabel.value = ''
      humanforgeAvatar?.applyNonManualMarkers(null)
      return
    }

    const item = loadedClips[index]
    if (!item) return

    currentClipIndex.value = index
    activePhrase.value = `${item.phrase} (${index + 1}/${loadedClips.length})`
    activeSubtitle.value = item.subtitle
    activeExpressionLabel.value = item.nonManualMarkers?.facialExpression || ''

    humanforgeAvatar?.applyNonManualMarkers(item.nonManualMarkers)

    const nextAction = mixer.clipAction(item.clip)
    nextAction.reset()
    nextAction.setLoop(THREE.LoopOnce, 1)
    nextAction.clampWhenFinished = true
    nextAction.timeScale = playbackSpeed.value

    if (activeAction && activeAction !== nextAction && activeAction.getMixer() === mixer) {
      activeAction.crossFadeTo(nextAction, 0.25, true)
    }

    nextAction.play()
    activeAction = nextAction
  }

  async function initStage(
    canvasEl: HTMLCanvasElement,
    containerEl: HTMLElement,
    options: {
      avatarModelUrl: string | null
      playbackQueue: ComposedPlaybackClip[]
      fallbackConcepts?: ComposedFallbackItem[]
      highContrast?: boolean
      calibrationPreset?: HandshapePreset | null
    }
  ) {
    if (!import.meta.client) return
    cleanupScene()
    status.value = 'loading'
    errorText.value = ''
    elapsedSeconds.value = 0
    totalDurationSeconds.value = 0
    currentClipIndex.value = 0
    activePhrase.value = ''
    activeSubtitle.value = ''
    activeExpressionLabel.value = ''
    loadedClips = []
    inCalibrationMode = Boolean(options.calibrationPreset)

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: false,
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.outputColorSpace = THREE.SRGBColorSpace

      scene = new THREE.Scene()
      scene.background = new THREE.Color(options.highContrast ? '#111827' : '#EFE7D3')

      // Waist-up front-facing framing keeping head, chest, both hands, and 10 fingers unobstructed
      camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 30)
      camera.position.set(0, 1.32, 1.85)
      camera.lookAt(0, 1.29, 0.05)

      const ambient = new THREE.AmbientLight('#FFFFFF', 0.9)
      scene.add(ambient)

      const keyLight = new THREE.DirectionalLight('#FFFDF8', 1.2)
      keyLight.position.set(1.4, 2.3, 2.2)
      scene.add(keyLight)

      const fillLight = new THREE.DirectionalLight('#E8F1E8', 0.6)
      fillLight.position.set(-1.5, 1.5, 1.6)
      scene.add(fillLight)

      updateCanvasSize(containerEl)
      resizeObserver = new ResizeObserver(() => {
        updateCanvasSize(containerEl)
      })
      resizeObserver.observe(containerEl)

      const bodyUrl = options.avatarModelUrl || '/models/humanforge/body.glb'
      try {
        humanforgeAvatar = await loadHumanforgeAvatar(bodyUrl)
        scene.add(humanforgeAvatar.root)
        usingGltfAvatar.value = true
        hasMorphTargets.value = humanforgeAvatar.hasMorphTargets

        mixer = new THREE.AnimationMixer(humanforgeAvatar.root)
        mixer.addEventListener('finished', () => {
          if (status.value === 'playing') {
            playClipAtIndex(currentClipIndex.value + 1)
          }
        })

        // 1. Load human-approved GLB clips when available
        const loader = new GLTFLoader()
        let validatedCount = 0
        for (const qItem of options.playbackQueue) {
          if (!qItem.animation) continue
          try {
            const clipGltf = await loader.loadAsync(qItem.animation)
            const clip = clipGltf.animations?.[0]
            if (clip) {
              loadedClips.push({
                clip,
                phrase: qItem.phrase,
                conceptId: qItem.concept_id,
                subtitle: qItem.subtitle,
                nonManualMarkers: qItem.non_manual_markers,
                duration: clip.duration || qItem.durationSeconds,
                order: qItem.order,
                isValidated: true,
              })
              totalDurationSeconds.value += clip.duration || qItem.durationSeconds
              validatedCount += 1
            }
          } catch {
            // Fall through to honest prototype segment below if GLB unreachable
          }
        }

        // 2. For concepts without approved GLB assets, drive anatomical prototype simulation
        // with strictly separated label ("Pratinjau Prototipe (Belum Validasi BISINDO)")
        if (options.calibrationPreset) {
          const calClip = buildAdminCalibrationClip(
            humanforgeAvatar.skeleton,
            options.calibrationPreset,
            options.calibrationPreset,
            2.6
          )
          if (calClip) {
            loadedClips.push({
              clip: calClip,
              phrase: `KALIBRASI RIG (${options.calibrationPreset.toUpperCase()})`,
              conceptId: 'ADMIN_RIG_CALIBRATION',
              subtitle:
                'Kalibrasi teknis 30 sendi jari di panel Admin — bukan terjemahan BISINDO tervalidasi.',
              nonManualMarkers: {
                facialExpression: 'kalibrasi_netral',
                headMovement: 'netral_tegak',
              },
              duration: calClip.duration,
              order: 1,
              isValidated: false,
            })
            totalDurationSeconds.value = calClip.duration
          }
        } else if (options.fallbackConcepts?.length) {
          const baseOrder = loadedClips.length
          for (const fb of options.fallbackConcepts) {
            const pose = resolveConceptPosePreset(fb.concept_id, fb.meaning)
            const previewClip = buildAnatomicalPoseClip(humanforgeAvatar.skeleton, {
              label: `${fb.concept_id}_${fb.order}`,
              leftHandshape: pose.leftHandshape,
              rightHandshape: pose.rightHandshape,
              armIntensity: pose.armIntensity,
              palmForward: pose.palmForward,
              headAngleX: pose.headAngleX,
              headAngleY: pose.headAngleY,
              duration: 2.5,
            })
            if (previewClip) {
              loadedClips.push({
                clip: previewClip,
                phrase: formatConceptSegmentLabel(fb.concept_id),
                conceptId: fb.concept_id,
                subtitle: fb.meaning,
                nonManualMarkers: pose.markers,
                duration: previewClip.duration,
                order: baseOrder + fb.order,
                isValidated: false,
              })
              totalDurationSeconds.value += previewClip.duration
            }
          }
          loadedClips.sort((a, b) => a.order - b.order)
        }

        allClipsValidated.value =
          !inCalibrationMode &&
          loadedClips.length > 0 &&
          validatedCount === loadedClips.length
        status.value = readyState.value
      } catch {
        proceduralRig = createNeutralBisindoRig()
        scene.add(proceduralRig.root)
        usingGltfAvatar.value = false
        hasMorphTargets.value = false
        allClipsValidated.value = false
        status.value = 'ready_preview'
      }

      clock = new THREE.Clock()
      const renderLoop = () => {
        animFrameId = requestAnimationFrame(renderLoop)
        if (!renderer || !scene || !camera || !clock) return

        const delta = clock.getDelta()
        if (mixer && status.value === 'playing') {
          mixer.update(delta)
          elapsedSeconds.value = Math.min(
            totalDurationSeconds.value,
            elapsedSeconds.value + delta * playbackSpeed.value
          )
        } else if (humanforgeAvatar) {
          humanforgeAvatar.updateIdle(clock.elapsedTime)
        } else if (proceduralRig) {
          proceduralRig.updateNeutralIdle(clock.elapsedTime)
        }

        renderer.render(scene, camera)
      }
      renderLoop()
    } catch {
      cleanupScene()
      status.value = 'error'
      errorText.value =
        'Tampilan 3D tidak dapat dimuat di peramban ini. Silakan baca ringkasan teks sederhana di bawah.'
    }
  }

  function updateBackgroundContrast(highContrast: boolean) {
    if (scene) {
      scene.background = new THREE.Color(highContrast ? '#111827' : '#EFE7D3')
    }
  }

  function play() {
    if (loadedClips.length === 0 || !mixer) return
    if (status.value === 'paused' && activeAction) {
      activeAction.paused = false
      status.value = 'playing'
      return
    }
    elapsedSeconds.value = 0
    status.value = 'playing'
    playClipAtIndex(0)
  }

  function pause() {
    if (status.value !== 'playing' || !activeAction) return
    activeAction.paused = true
    status.value = 'paused'
  }

  function togglePlayPause() {
    if (status.value === 'playing') {
      pause()
    } else {
      play()
    }
  }

  function replay() {
    if (loadedClips.length === 0 || !mixer) return
    mixer.stopAllAction()
    activeAction = null
    elapsedSeconds.value = 0
    status.value = 'playing'
    playClipAtIndex(0)
  }

  function resetPose() {
    if (mixer) {
      mixer.stopAllAction()
      activeAction = null
    }
    elapsedSeconds.value = 0
    currentClipIndex.value = 0
    activePhrase.value = ''
    activeSubtitle.value = ''
    activeExpressionLabel.value = ''
    if (humanforgeAvatar) {
      humanforgeAvatar.resetPose()
    } else if (proceduralRig) {
      proceduralRig.resetNeutralPose()
    }
    status.value = readyState.value
  }

  function setSpeed(nextSpeed: 0.75 | 1 | 1.25) {
    playbackSpeed.value = nextSpeed
    if (activeAction) {
      activeAction.timeScale = nextSpeed
    }
  }

  onBeforeUnmount(() => {
    cleanupScene()
  })

  return {
    status,
    errorText,
    playbackSpeed,
    elapsedSeconds,
    totalDurationSeconds,
    progressPercent,
    activePhrase,
    activeSubtitle,
    activeExpressionLabel,
    usingGltfAvatar,
    hasMorphTargets,
    allClipsValidated,
    initStage,
    updateBackgroundContrast,
    play,
    pause,
    togglePlayPause,
    replay,
    resetPose,
    setSpeed,
  }
}
