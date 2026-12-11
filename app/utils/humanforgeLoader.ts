import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { BisindoNonManualMarkers } from '../../shared/types/bisindo'

export interface HumanforgeAvatarInstance {
  root: THREE.Group
  skeleton: THREE.Skeleton
  morphTargetMeshes: THREE.Mesh[]
  hasMorphTargets: boolean
  updateIdle: (elapsedTime: number) => void
  applyNonManualMarkers: (markers?: BisindoNonManualMarkers | null) => void
  resetPose: () => void
  dispose: () => void
}

interface ProxyConfig {
  url: string
  color: string
  roughness: number
  doubleSided?: boolean
}

const PROXY_PARTS: ProxyConfig[] = [
  {
    url: '/models/humanforge/suit.glb',
    color: '#557B55',
    roughness: 0.72,
    doubleSided: true,
  },
  {
    url: '/models/humanforge/hair.glb',
    color: '#25211F',
    roughness: 0.68,
    doubleSided: true,
  },
  {
    url: '/models/humanforge/brows.glb',
    color: '#25211F',
    roughness: 0.7,
  },
  {
    url: '/models/humanforge/eyes.glb',
    color: '#263238',
    roughness: 0.25,
  },
]

function convertQuantizedPositionToFloat32(geom: THREE.BufferGeometry) {
  const src = geom.getAttribute('position')
  if (!src) return
  const out = new Float32Array(src.count * 3)
  for (let i = 0; i < src.count; i += 1) {
    out[i * 3] = src.getX(i)
    out[i * 3 + 1] = src.getY(i)
    out[i * 3 + 2] = src.getZ(i)
  }
  geom.setAttribute('position', new THREE.BufferAttribute(out, 3))
}

/**
 * Helper to apply non-manual facial morph targets safely to any mesh that
 * genuinely exposes morphTargetDictionary & morphTargetInfluences.
 * Never assumes morph targets exist on assets that exported zero shapes.
 */
export function applyMorphTargetsSafely(
  meshes: THREE.Mesh[],
  markers?: BisindoNonManualMarkers | null
): number {
  let updatedCount = 0
  for (const mesh of meshes) {
    if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue
    mesh.morphTargetInfluences.fill(0)

    if (!markers) continue
    const explicit = markers.morphTargets || {}
    for (const [key, val] of Object.entries(explicit)) {
      const idx = mesh.morphTargetDictionary[key]
      if (typeof idx === 'number' && Number.isFinite(val)) {
        mesh.morphTargetInfluences[idx] = Math.max(0, Math.min(1, val))
        updatedCount += 1
      }
    }

    // Fallback semantic mapping if custom GLB uses standard facial morph naming
    const expr = (markers.facialExpression || '').toLowerCase()
    const semanticMap: Record<string, string[]> = {
      serius: ['browDownLeft', 'browDownRight', 'serious'],
      waspada: ['browDownLeft', 'browDownRight', 'eyeWideLeft'],
      tenang: ['mouthSmileLeft', 'mouthSmileRight', 'smile'],
      perhatian: ['browInnerUp', 'eyebrowRaise'],
    }
    for (const [token, candidates] of Object.entries(semanticMap)) {
      if (!expr.includes(token)) continue
      for (const morphName of candidates) {
        const idx = mesh.morphTargetDictionary[morphName]
        if (typeof idx === 'number' && mesh.morphTargetInfluences[idx] === 0) {
          mesh.morphTargetInfluences[idx] = 0.6
          updatedCount += 1
        }
      }
    }
  }
  return updatedCount
}

/**
 * Loads the CC0 MakeHuman/HumanForge humanoid body GLB with its 52-bone Mixamo
 * skeleton (including 30 finger joints) and binds CC0 attire/hair/face proxies.
 * Verifies morphTargetDictionary presence without assuming morph shapes exist.
 */
export async function loadHumanforgeAvatar(
  bodyUrl = '/models/humanforge/body.glb'
): Promise<HumanforgeAvatarInstance> {
  const loader = new GLTFLoader()
  const bodyGltf = await loader.loadAsync(bodyUrl)
  bodyGltf.scene.updateMatrixWorld(true)

  let bodyMesh: THREE.SkinnedMesh | null = null
  bodyGltf.scene.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && !bodyMesh) {
      bodyMesh = obj
    }
  })

  if (!bodyMesh) {
    throw new Error('SkinnedMesh body tidak ditemukan di berkas avatar.')
  }

  const skinnedBody: THREE.SkinnedMesh = bodyMesh
  const basePos = skinnedBody.geometry.getAttribute('position')
  if (!basePos) {
    throw new Error('Atribut posisi mesh body tidak valid.')
  }

  // Convert body vertices into unified real-meter bind coordinates matching proxy GLBs
  const meterPositions = new Float32Array(basePos.count * 3)
  const tmp = new THREE.Vector3()
  for (let i = 0; i < basePos.count; i += 1) {
    skinnedBody.getVertexPosition(i, tmp)
    meterPositions[i * 3] = tmp.x
    meterPositions[i * 3 + 1] = tmp.y
    meterPositions[i * 3 + 2] = tmp.z
  }
  skinnedBody.geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(meterPositions, 3)
  )
  skinnedBody.geometry.computeVertexNormals()
  skinnedBody.geometry.computeBoundingBox()
  skinnedBody.geometry.computeBoundingSphere()
  skinnedBody.frustumCulled = false
  skinnedBody.material = new THREE.MeshStandardMaterial({
    color: '#C98E6B',
    roughness: 0.58,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  })
  skinnedBody.skeleton.calculateInverses()
  skinnedBody.bind(skinnedBody.skeleton, new THREE.Matrix4())

  // Bring MakeHuman wide A-pose into a calm, natural interpreter ready standing posture
  const byBoneName = new Map(skinnedBody.skeleton.bones.map((b) => [b.name, b]))
  const rotateBoneWorld = (boneName: string, axis: THREE.Vector3, angleRad: number) => {
    const bone = byBoneName.get(boneName)
    if (!bone) return
    bone.updateWorldMatrix(true, false)
    const invM3 = new THREE.Matrix3().setFromMatrix4(bone.matrixWorld).invert()
    const localAxis = axis.clone().normalize().applyMatrix3(invM3).normalize()
    bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(localAxis, angleRad))
    bodyGltf.scene.updateMatrixWorld(true)
  }
  // Relax shoulders down toward sides & slightly bring forearms forward in front of waist
  rotateBoneWorld('mixamorigLeftArm', new THREE.Vector3(0, 0, -1), 0.34)
  rotateBoneWorld('mixamorigRightArm', new THREE.Vector3(0, 0, 1), 0.34)
  rotateBoneWorld('mixamorigLeftArm', new THREE.Vector3(-1, 0, 0), 0.14)
  rotateBoneWorld('mixamorigRightArm', new THREE.Vector3(-1, 0, 0), 0.14)
  rotateBoneWorld('mixamorigLeftForeArm', new THREE.Vector3(-1, 0, 0), 0.26)
  rotateBoneWorld('mixamorigRightForeArm', new THREE.Vector3(-1, 0, 0), 0.26)

  // Store relaxed neutral ready rotations so Reset Pose restores calm standing posture
  const restQuaternions = skinnedBody.skeleton.bones.map((bone) =>
    bone.quaternion.clone()
  )

  const spineBone =
    skinnedBody.skeleton.bones.find((b) => /Spine1$/i.test(b.name)) || null
  const headBone =
    skinnedBody.skeleton.bones.find((b) => /Head$/i.test(b.name)) || null

  const spineRestX = spineBone ? spineBone.rotation.x : 0
  const headRestX = headBone ? headBone.rotation.x : 0
  const headRestY = headBone ? headBone.rotation.y : 0

  const morphTargetMeshes: THREE.Mesh[] = []
  if (skinnedBody.morphTargetDictionary && skinnedBody.morphTargetInfluences) {
    morphTargetMeshes.push(skinnedBody)
  }

  // Load and bind CC0 outfit, hair, eyebrows, and eyes onto the same Mixamo skeleton
  const loadedProxies = await Promise.all(
    PROXY_PARTS.map(async (part) => {
      try {
        const gltf = await loader.loadAsync(part.url)
        gltf.scene.updateMatrixWorld(true)
        let mesh: THREE.Mesh | null = null
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !mesh) mesh = obj
        })
        if (!mesh) return null
        return { part, mesh }
      } catch {
        return null
      }
    })
  )

  for (const item of loadedProxies) {
    if (!item) continue
    const rawMesh: THREE.Mesh = item.mesh
    const geom = rawMesh.geometry.clone()
    convertQuantizedPositionToFloat32(geom)
    geom.applyMatrix4(rawMesh.matrixWorld)

    const joints = geom.getAttribute('_joints')
    const weights = geom.getAttribute('_weights')
    if (joints && weights) {
      geom.setAttribute('skinIndex', joints)
      geom.setAttribute('skinWeight', weights)
    }
    geom.deleteAttribute('_joints')
    geom.deleteAttribute('_weights')
    geom.deleteAttribute('_refs')
    geom.deleteAttribute('_refw')
    geom.deleteAttribute('_offs')
    geom.computeVertexNormals()

    // Offset cloth mesh outward slightly along vertex normals to eliminate skin z-fighting/clipping
    if (item.part.url.includes('suit.glb')) {
      const posAttr = geom.getAttribute('position')
      const normAttr = geom.getAttribute('normal')
      if (posAttr && normAttr) {
        for (let i = 0; i < posAttr.count; i += 1) {
          posAttr.setXYZ(
            i,
            posAttr.getX(i) + normAttr.getX(i) * 0.006,
            posAttr.getY(i) + normAttr.getY(i) * 0.006,
            posAttr.getZ(i) + normAttr.getZ(i) * 0.006
          )
        }
        posAttr.needsUpdate = true
      }
    }

    geom.computeBoundingBox()
    geom.computeBoundingSphere()

    const mat = new THREE.MeshStandardMaterial({
      color: item.part.color,
      roughness: item.part.roughness,
      metalness: 0.04,
      side: item.part.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    })

    const proxySkinned = new THREE.SkinnedMesh(geom, mat)
    proxySkinned.frustumCulled = false
    proxySkinned.bind(skinnedBody.skeleton, new THREE.Matrix4())
    if (proxySkinned.morphTargetDictionary && proxySkinned.morphTargetInfluences) {
      morphTargetMeshes.push(proxySkinned)
    }
    bodyGltf.scene.add(proxySkinned)
  }

  function applyNonManualMarkers(markers?: BisindoNonManualMarkers | null) {
    applyMorphTargetsSafely(morphTargetMeshes, markers)

    // Safe head-posture synchronization when facial morph targets are absent (as in HumanForge GLB)
    if (headBone) {
      const move = (markers?.headMovement || '').toLowerCase()
      if (move.includes('angguk')) {
        headBone.rotation.x = headRestX + 0.09
        headBone.rotation.y = headRestY
      } else if (move.includes('geleng')) {
        headBone.rotation.x = headRestX
        headBone.rotation.y = headRestY + 0.1
      } else if (move.includes('condong')) {
        headBone.rotation.x = headRestX + 0.07
        headBone.rotation.y = headRestY
      } else {
        headBone.rotation.x = headRestX
        headBone.rotation.y = headRestY
      }
    }
  }

  function resetPose() {
    skinnedBody.skeleton.bones.forEach((bone, idx) => {
      const q = restQuaternions[idx]
      if (q) bone.quaternion.copy(q)
    })
    applyMorphTargetsSafely(morphTargetMeshes, null)
  }

  function updateIdle(elapsedTime: number) {
    // Calm natural breathing & gentle presence (never fake signing gestures)
    if (spineBone) {
      spineBone.rotation.x = spineRestX + Math.sin(elapsedTime * 1.3) * 0.012
    }
    if (headBone) {
      headBone.rotation.y = headRestY + Math.sin(elapsedTime * 0.45) * 0.02
    }
  }

  function dispose() {
    bodyGltf.scene.traverse((obj) => {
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
    root: bodyGltf.scene,
    skeleton: skinnedBody.skeleton,
    morphTargetMeshes,
    hasMorphTargets: morphTargetMeshes.length > 0,
    updateIdle,
    applyNonManualMarkers,
    resetPose,
    dispose,
  }
}
