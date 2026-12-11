import * as THREE from 'three'

export type HandshapePreset =
  | 'neutral_relaxed'
  | 'open_five'
  | 'index_point'
  | 'two_waspada'
  | 'three_siaga'
  | 'thumbs_normal'
  | 'flat_calm'
  | 'alert_stop'

interface FingerCurlSpec {
  thumb: [number, number, number]
  index: [number, number, number]
  middle: [number, number, number]
  ring: [number, number, number]
  pinky: [number, number, number]
  splay: { index: number; middle: number; ring: number; pinky: number }
}

const HANDSHAPE_PRESETS: Record<HandshapePreset, FingerCurlSpec> = {
  neutral_relaxed: {
    thumb: [0.05, 0.05, 0.02],
    index: [0.06, 0.06, 0.04],
    middle: [0.08, 0.08, 0.04],
    ring: [0.1, 0.08, 0.04],
    pinky: [0.12, 0.08, 0.04],
    splay: { index: 0, middle: 0, ring: 0, pinky: 0 },
  },
  open_five: {
    thumb: [-0.28, -0.22, -0.15],
    index: [-0.32, -0.22, -0.14],
    middle: [-0.32, -0.14, -0.14],
    ring: [-0.36, -0.16, -0.12],
    pinky: [-0.46, -0.2, -0.06],
    splay: { index: 0.14, middle: 0.03, ring: -0.07, pinky: -0.16 },
  },
  flat_calm: {
    thumb: [-0.15, -0.1, -0.06],
    index: [-0.32, -0.22, -0.14],
    middle: [-0.32, -0.14, -0.14],
    ring: [-0.36, -0.16, -0.12],
    pinky: [-0.46, -0.2, -0.06],
    splay: { index: -0.02, middle: 0, ring: 0.02, pinky: 0.04 },
  },
  index_point: {
    thumb: [0.42, 0.35, 0.2],
    index: [-0.34, -0.22, -0.14],
    middle: [0.68, 0.78, 0.45],
    ring: [0.68, 0.78, 0.45],
    pinky: [0.62, 0.72, 0.42],
    splay: { index: 0.04, middle: 0, ring: 0, pinky: 0 },
  },
  two_waspada: {
    thumb: [0.42, 0.35, 0.2],
    index: [-0.34, -0.22, -0.14],
    middle: [-0.34, -0.14, -0.14],
    ring: [0.68, 0.78, 0.45],
    pinky: [0.62, 0.72, 0.42],
    splay: { index: 0.14, middle: -0.06, ring: 0, pinky: 0 },
  },
  three_siaga: {
    thumb: [0.42, 0.35, 0.2],
    index: [-0.34, -0.22, -0.14],
    middle: [-0.34, -0.14, -0.14],
    ring: [-0.36, -0.16, -0.12],
    pinky: [0.62, 0.72, 0.42],
    splay: { index: 0.14, middle: 0.02, ring: -0.1, pinky: 0 },
  },
  thumbs_normal: {
    thumb: [-0.35, -0.25, -0.18],
    index: [0.68, 0.78, 0.45],
    middle: [0.68, 0.78, 0.45],
    ring: [0.68, 0.78, 0.45],
    pinky: [0.62, 0.72, 0.42],
    splay: { index: 0, middle: 0, ring: 0, pinky: 0 },
  },
  alert_stop: {
    thumb: [-0.3, -0.24, -0.16],
    index: [-0.35, -0.24, -0.16],
    middle: [-0.35, -0.16, -0.15],
    ring: [-0.38, -0.18, -0.14],
    pinky: [-0.48, -0.22, -0.08],
    splay: { index: 0.18, middle: 0.04, ring: -0.08, pinky: -0.2 },
  },
}

/**
 * Projects sequential world-space axis-angle rotations through a bone's rest
 * world matrix so upper arms, forearms, wrists, and heads move identically in
 * world space regardless of Mixamo local bone roll.
 */
export function buildWorldProjectedBoneTrack(
  bone: THREE.Bone,
  rotations: Array<{ axis: THREE.Vector3; angle: number }>,
  duration: number
): THREE.QuaternionKeyframeTrack {
  bone.updateWorldMatrix(true, false)
  const q0 = bone.quaternion.clone()
  const qTarget = q0.clone()
  const invM3 = new THREE.Matrix3().setFromMatrix4(bone.matrixWorld).invert()

  for (const step of rotations) {
    const localAxis = step.axis.clone().normalize().applyMatrix3(invM3).normalize()
    qTarget.multiply(new THREE.Quaternion().setFromAxisAngle(localAxis, step.angle))
  }

  const qHold = q0.clone().slerp(qTarget, 0.96)
  const t1 = Math.min(duration * 0.18, 0.4)
  const t2 = Math.max(t1 + 0.4, duration * 0.9)

  return new THREE.QuaternionKeyframeTrack(
    `${bone.name}.quaternion`,
    [0, t1, t2, duration],
    [
      q0.x, q0.y, q0.z, q0.w,
      qTarget.x, qTarget.y, qTarget.z, qTarget.w,
      qHold.x, qHold.y, qHold.z, qHold.w,
      qTarget.x, qTarget.y, qTarget.z, qTarget.w,
    ]
  )
}

export interface FingerLocalAxes {
  curlAxes: Map<string, THREE.Vector3>
  spreadAxes: Map<string, THREE.Vector3>
}

/**
 * Computes coordinate-free, mirror-symmetric curl and abduction (spread) axes
 * for all 15 finger joints directly from the Hand -> Index1 / Pinky1 / Thumb2
 * skeleton triangle so it remains exact regardless of any arm/wrist rest pose.
 */
export function computeFingerLocalAxes(
  skeleton: THREE.Skeleton,
  side: 'Left' | 'Right'
): FingerLocalAxes {
  const curlAxes = new Map<string, THREE.Vector3>()
  const spreadAxes = new Map<string, THREE.Vector3>()
  const byName = new Map(skeleton.bones.map((b) => [b.name, b]))

  const hand = byName.get(`mixamorig${side}Hand`)
  const index1 = byName.get(`mixamorig${side}HandIndex1`)
  const pinky1 = byName.get(`mixamorig${side}HandPinky1`)
  const thumb1 = byName.get(`mixamorig${side}HandThumb1`)
  const thumb2 = byName.get(`mixamorig${side}HandThumb2`)
  if (!hand || !index1 || !pinky1) {
    return { curlAxes, spreadAxes }
  }

  hand.updateWorldMatrix(true, true)

  const pHand = new THREE.Vector3()
  const pIndex = new THREE.Vector3()
  const pPinky = new THREE.Vector3()
  hand.getWorldPosition(pHand)
  index1.getWorldPosition(pIndex)
  pinky1.getWorldPosition(pPinky)

  const fingerForward = pIndex
    .clone()
    .add(pPinky)
    .multiplyScalar(0.5)
    .sub(pHand)
    .normalize()
  const pinkyToIndex = pIndex.clone().sub(pPinky).normalize()

  // Actual palm normal pointing inward/front from palm face (mirror-symmetric)
  const palmNormalWorld = fingerForward.clone().cross(pinkyToIndex).normalize()
  if (side === 'Right') palmNormalWorld.negate()

  // Knuckle flexion axis: +angle flexes fingers toward palm, -angle extends straight
  const fingerCurlWorld =
    side === 'Left' ? pinkyToIndex.clone().negate() : pinkyToIndex.clone()

  // Spread axis: +angle spreads fingers outward from middle toward thumb/index on both hands
  const fingerSpreadWorld =
    side === 'Left' ? palmNormalWorld.clone() : palmNormalWorld.clone().negate()

  // Symmetrical thumb flexion axis: palmNormal already carries side sign (det = -1 mirror),
  // so thumbDir x palmNormal produces identical thumb opening/closing on both hands.
  let thumbCurlWorld = fingerCurlWorld.clone()
  if (thumb1 && thumb2) {
    const pT1 = new THREE.Vector3()
    const pT2 = new THREE.Vector3()
    thumb1.getWorldPosition(pT1)
    thumb2.getWorldPosition(pT2)
    const thumbDir = pT2.sub(pT1).normalize()
    thumbCurlWorld = thumbDir.clone().cross(palmNormalWorld).normalize()
  }

  const fingers: Array<{ key: string; worldCurl: THREE.Vector3 }> = [
    { key: 'Index', worldCurl: fingerCurlWorld },
    { key: 'Middle', worldCurl: fingerCurlWorld },
    { key: 'Ring', worldCurl: fingerCurlWorld },
    { key: 'Pinky', worldCurl: fingerCurlWorld },
    { key: 'Thumb', worldCurl: thumbCurlWorld },
  ]

  const invM3 = new THREE.Matrix3()
  for (const { key, worldCurl } of fingers) {
    for (const seg of [1, 2, 3]) {
      const boneName = `mixamorig${side}Hand${key}${seg}`
      const bone = byName.get(boneName)
      if (!bone) continue
      invM3.setFromMatrix4(bone.matrixWorld).invert()
      curlAxes.set(boneName, worldCurl.clone().applyMatrix3(invM3).normalize())
      if (seg === 1 && key !== 'Thumb') {
        spreadAxes.set(boneName, fingerSpreadWorld.clone().applyMatrix3(invM3).normalize())
      }
    }
  }

  return { curlAxes, spreadAxes }
}

/**
 * Generates smooth QuaternionKeyframeTracks for all 15 finger joints on one hand
 * combining exact palm-aligned curl/extension + subtle MCP spread for clear silhouettes.
 */
export function buildFingerPresetTracks(
  skeleton: THREE.Skeleton,
  side: 'Left' | 'Right',
  preset: HandshapePreset,
  duration: number
): THREE.QuaternionKeyframeTrack[] {
  const tracks: THREE.QuaternionKeyframeTrack[] = []
  const byName = new Map(skeleton.bones.map((b) => [b.name, b]))
  const { curlAxes, spreadAxes } = computeFingerLocalAxes(skeleton, side)
  const spec = HANDSHAPE_PRESETS[preset]

  const fingerGroups: Array<{
    finger: 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky'
    angles: [number, number, number]
    spread: number
  }> = [
    { finger: 'Thumb', angles: spec.thumb, spread: 0 },
    { finger: 'Index', angles: spec.index, spread: spec.splay.index },
    { finger: 'Middle', angles: spec.middle, spread: spec.splay.middle },
    { finger: 'Ring', angles: spec.ring, spread: spec.splay.ring },
    { finger: 'Pinky', angles: spec.pinky, spread: spec.splay.pinky },
  ]

  const t1 = Math.min(duration * 0.18, 0.4)
  const t2 = Math.max(t1 + 0.4, duration * 0.9)

  for (const group of fingerGroups) {
    for (let segIdx = 0; segIdx < 3; segIdx += 1) {
      const boneName = `mixamorig${side}Hand${group.finger}${segIdx + 1}`
      const bone = byName.get(boneName)
      const curlAxis = curlAxes.get(boneName)
      if (!bone || !curlAxis) continue

      const angle = group.angles[segIdx] ?? 0
      const spreadAxis = segIdx === 0 ? spreadAxes.get(boneName) : undefined
      const q0 = bone.quaternion.clone()

      const qMid = q0.clone()
      if (spreadAxis && Math.abs(group.spread) > 0.001) {
        qMid.multiply(new THREE.Quaternion().setFromAxisAngle(spreadAxis, group.spread))
      }
      qMid.multiply(new THREE.Quaternion().setFromAxisAngle(curlAxis, angle))

      const qHold = q0.clone().slerp(qMid, 0.96)

      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${boneName}.quaternion`,
          [0, t1, t2, duration],
          [
            q0.x, q0.y, q0.z, q0.w,
            qMid.x, qMid.y, qMid.z, qMid.w,
            qHold.x, qHold.y, qHold.z, qHold.w,
            qMid.x, qMid.y, qMid.z, qMid.w,
          ]
        )
      )
    }
  }

  return tracks
}
