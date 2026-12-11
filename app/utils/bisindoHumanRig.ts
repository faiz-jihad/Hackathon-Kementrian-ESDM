import * as THREE from 'three'

export interface ProceduralBisindoRig {
  root: THREE.Group
  headPivot: THREE.Group
  chest: THREE.Mesh
  leftEyebrow: THREE.Mesh
  rightEyebrow: THREE.Mesh
  mouth: THREE.Mesh
  leftShoulder: THREE.Group
  rightShoulder: THREE.Group
  leftElbow: THREE.Group
  rightElbow: THREE.Group
  leftWrist: THREE.Group
  rightWrist: THREE.Group
  updateNeutralIdle: (elapsedTime: number) => void
  resetNeutralPose: () => void
  dispose: () => void
}

function createArticulatedHand(
  side: 'left' | 'right',
  skinMat: THREE.Material
): THREE.Group {
  const handGroup = new THREE.Group()
  const sign = side === 'left' ? -1 : 1

  // Palm
  const palmGeo = new THREE.BoxGeometry(0.086, 0.095, 0.028)
  const palm = new THREE.Mesh(palmGeo, skinMat)
  palm.position.set(0, 0.048, 0)
  handGroup.add(palm)

  // 4 fingers (index, middle, ring, pinky) clearly separated for handshape visibility
  const fingerSpecs = [
    { x: -0.03 * sign, len: 0.068, radius: 0.0085 },
    { x: -0.01 * sign, len: 0.075, radius: 0.0088 },
    { x: 0.011 * sign, len: 0.07, radius: 0.0084 },
    { x: 0.031 * sign, len: 0.056, radius: 0.0076 },
  ]

  for (const spec of fingerSpecs) {
    const fGeo = new THREE.CapsuleGeometry(spec.radius, spec.len, 6, 8)
    const finger = new THREE.Mesh(fGeo, skinMat)
    finger.position.set(spec.x, 0.095 + spec.len * 0.5, 0)
    handGroup.add(finger)
  }

  // Articulated thumb angled outward cleanly
  const thumbGeo = new THREE.CapsuleGeometry(0.0095, 0.048, 6, 8)
  const thumb = new THREE.Mesh(thumbGeo, skinMat)
  thumb.position.set(-0.048 * sign, 0.052, 0.01)
  thumb.rotation.z = 0.58 * sign
  handGroup.add(thumb)

  return handGroup
}

/**
 * Builds an open-source, culturally neutral waist-up humanoid avatar rig
 * with clear facial features, articulated arms/wrists, and both 5-finger hands.
 */
export function createNeutralBisindoRig(): ProceduralBisindoRig {
  const root = new THREE.Group()

  const shirtMat = new THREE.MeshStandardMaterial({
    color: '#557B55',
    roughness: 0.65,
    metalness: 0.05,
  })
  const collarMat = new THREE.MeshStandardMaterial({
    color: '#F8F3E7',
    roughness: 0.7,
    metalness: 0.02,
  })
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#C98E6B',
    roughness: 0.55,
    metalness: 0.02,
  })
  const hairMat = new THREE.MeshStandardMaterial({
    color: '#232830',
    roughness: 0.75,
  })
  const featureMat = new THREE.MeshStandardMaterial({
    color: '#1F2937',
    roughness: 0.5,
  })
  const mouthMat = new THREE.MeshStandardMaterial({
    color: '#8D493A',
    roughness: 0.5,
  })

  // Waist-up torso (bottom around y = 0.90)
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.135, 0.24, 24), shirtMat)
  waist.position.set(0, 1.02, 0)
  root.add(waist)

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.145, 0.28, 24), shirtMat)
  chest.position.set(0, 1.26, 0)
  root.add(chest)

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 12, 24), collarMat)
  collar.rotation.x = Math.PI / 2
  collar.position.set(0, 1.405, 0.008)
  root.add(collar)

  // Neck & Head Pivot
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 18), skinMat)
  neck.position.set(0, 1.45, 0)
  root.add(neck)

  const headPivot = new THREE.Group()
  headPivot.position.set(0, 1.56, 0)
  root.add(headPivot)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 28, 24), skinMat)
  head.scale.set(0.95, 1.08, 0.98)
  headPivot.add(head)

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  )
  hairCap.position.set(0, 0.012, -0.01)
  hairCap.rotation.x = -0.22
  headPivot.add(hairCap)

  // Eyes, eyebrows & mouth for clear facial expressions
  const eyeGeo = new THREE.SphereGeometry(0.012, 12, 12)
  const leftEye = new THREE.Mesh(eyeGeo, featureMat)
  leftEye.position.set(-0.04, 0.02, 0.104)
  headPivot.add(leftEye)

  const rightEye = new THREE.Mesh(eyeGeo, featureMat)
  rightEye.position.set(0.04, 0.02, 0.104)
  headPivot.add(rightEye)

  const browGeo = new THREE.BoxGeometry(0.032, 0.007, 0.008)
  const leftEyebrow = new THREE.Mesh(browGeo, hairMat)
  leftEyebrow.position.set(-0.04, 0.044, 0.105)
  headPivot.add(leftEyebrow)

  const rightEyebrow = new THREE.Mesh(browGeo, hairMat)
  rightEyebrow.position.set(0.04, 0.044, 0.105)
  headPivot.add(rightEyebrow)

  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.028, 6, 8), mouthMat)
  mouth.rotation.z = Math.PI / 2
  mouth.position.set(0, -0.042, 0.105)
  headPivot.add(mouth)

  // Helper to build left/right articulated arm -> elbow -> forearm -> wrist -> hand
  function buildArm(side: 'left' | 'right') {
    const sign = side === 'left' ? -1 : 1

    const shoulderPivot = new THREE.Group()
    shoulderPivot.position.set(0.215 * sign, 1.375, 0)
    root.add(shoulderPivot)

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 16), shirtMat)
    shoulderPivot.add(shoulderCap)

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.042, 0.22, 8, 12),
      shirtMat
    )
    upperArm.position.set(0, -0.13, 0)
    shoulderPivot.add(upperArm)

    const elbowPivot = new THREE.Group()
    elbowPivot.position.set(0, -0.26, 0)
    shoulderPivot.add(elbowPivot)

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 0.2, 8, 12),
      shirtMat
    )
    forearm.position.set(0, -0.11, 0)
    elbowPivot.add(forearm)

    const wristPivot = new THREE.Group()
    wristPivot.position.set(0, -0.23, 0)
    elbowPivot.add(wristPivot)

    // Cuff trim
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.022, 16), collarMat)
    cuff.position.set(0, 0.01, 0)
    wristPivot.add(cuff)

    const hand = createArticulatedHand(side, skinMat)
    // Extend hand downward from wrist by default so neutral rotation brings palms comfortably forward/up
    hand.rotation.x = Math.PI
    wristPivot.add(hand)

    return { shoulderPivot, elbowPivot, wristPivot }
  }

  const leftArm = buildArm('left')
  const rightArm = buildArm('right')

  function resetNeutralPose() {
    headPivot.rotation.set(0, 0, 0)
    leftEyebrow.position.y = 0.044
    rightEyebrow.position.y = 0.044
    mouth.scale.set(1, 1, 1)

    // Relaxed neutral standing pose with both hands visibly resting in waist-to-chest frame
    leftArm.shoulderPivot.rotation.set(-0.22, 0, -0.18)
    leftArm.elbowPivot.rotation.set(-1.12, 0.24, 0.12)
    leftArm.wristPivot.rotation.set(0.18, -0.22, 0.08)

    rightArm.shoulderPivot.rotation.set(-0.22, 0, 0.18)
    rightArm.elbowPivot.rotation.set(-1.12, -0.24, -0.12)
    rightArm.wristPivot.rotation.set(0.18, 0.22, -0.08)
  }

  resetNeutralPose()

  function updateNeutralIdle(elapsedTime: number) {
    // Gentle subtle breathing only; never invent fake hand gestures
    const breath = Math.sin(elapsedTime * 1.4) * 0.008
    chest.scale.set(1 + breath * 0.5, 1, 1 + breath * 0.8)
    headPivot.rotation.y = Math.sin(elapsedTime * 0.5) * 0.025
  }

  function dispose() {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose())
        } else {
          obj.material.dispose()
        }
      }
    })
  }

  return {
    root,
    headPivot,
    chest,
    leftEyebrow,
    rightEyebrow,
    mouth,
    leftShoulder: leftArm.shoulderPivot,
    rightShoulder: rightArm.shoulderPivot,
    leftElbow: leftArm.elbowPivot,
    rightElbow: rightArm.elbowPivot,
    leftWrist: leftArm.wristPivot,
    rightWrist: rightArm.wristPivot,
    updateNeutralIdle,
    resetNeutralPose,
    dispose,
  }
}

