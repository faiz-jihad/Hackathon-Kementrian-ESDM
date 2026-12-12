import fs from 'node:fs'
import path from 'node:path'
import type {
  BisindoGestureEntry,
  BisindoNonManualMarkers,
  BisindoValidationChecklist,
  BisindoValidationStatus,
  BisindoValidatorMetadata,
} from '../../shared/types/bisindo'
import initialLibraryJson from '../data/bisindo-gestures.json'

const VALID_STATUSES: BisindoValidationStatus[] = [
  'draft',
  'awaiting_review',
  'approved',
  'rejected',
  'needs_revision',
]

function validateAssetUrl(raw: string | null | undefined, kind: 'animation' | 'video'): string | null {
  const val = String(raw || '').trim()
  if (!val) return null
  if (val.length > 240 || val.includes('..') || /^javascript:|^data:|^vbscript:/i.test(val)) {
    throw new Error(`Path ${kind} tidak valid atau tidak aman.`)
  }
  if (!val.startsWith('/') && !/^https:\/\//i.test(val)) {
    throw new Error(`Path ${kind} harus berupa path lokal ('/...') atau URL HTTPS.`)
  }
  if (kind === 'animation' && !/\.(glb|gltf)(\?.*)?$/i.test(val)) {
    throw new Error('Path animasi wajib merujuk berkas .glb atau .gltf.')
  }
  return val
}

export const EMPTY_CHECKLIST: BisindoValidationChecklist = {
  meaningAccuracy: false,
  handshape: false,
  handMovement: false,
  handOrientation: false,
  location: false,
  facialExpression: false,
  naturalness: false,
  regionalVariation: false,
  subtitleSynchronization: false,
}

export const DEFAULT_NON_MANUAL_MARKERS: BisindoNonManualMarkers = {
  facialExpression: 'fokus_informatif',
  headMovement: 'netral_tegak',
  mouthPattern: 'opsional_alami',
  eyebrowState: 'netral',
}

export class BisindoDictionaryStore {
  private entries: BisindoGestureEntry[]
  private persistPath: string | null

  constructor(options?: {
    seedEntries?: BisindoGestureEntry[]
    persistPath?: string | null
  }) {
    this.persistPath = options?.persistPath ?? null
    if (this.persistPath && fs.existsSync(this.persistPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8'))
        if (Array.isArray(raw) && raw.length > 0) {
          this.entries = structuredClone(raw as BisindoGestureEntry[])
          return
        }
      } catch {
        // Fall through to clean starter seed if runtime cache is malformed
      }
    }

    this.entries = structuredClone(
      (options?.seedEntries || (initialLibraryJson as BisindoGestureEntry[]))
    )
  }

  private persistIfConfigured() {
    if (!this.persistPath) return
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true })
      fs.writeFileSync(this.persistPath, JSON.stringify(this.entries, null, 2), 'utf8')
    } catch {
      // Non-fatal in read-only runtimes
    }
  }

  list(filter?: {
    concept_id?: string
    regional_variant?: string
    status?: BisindoValidationStatus
  }): BisindoGestureEntry[] {
    let items = structuredClone(this.entries)
    if (filter?.concept_id) {
      const c = filter.concept_id.trim().toUpperCase()
      items = items.filter((e) => e.concept_id.toUpperCase() === c)
    }
    if (filter?.regional_variant) {
      const rv = filter.regional_variant.trim().toLowerCase()
      items = items.filter(
        (e) =>
          e.regional_variant.toLowerCase().includes(rv) ||
          e.region.toLowerCase().includes(rv)
      )
    }
    if (filter?.status) {
      items = items.filter((e) => e.validation_status === filter.status)
    }
    return items
  }

  findById(id: string): BisindoGestureEntry | null {
    const found = this.entries.find((e) => e.id === id)
    return found ? structuredClone(found) : null
  }

  create(input: {
    id?: string
    concept_id: string
    phrase: string
    meaning: string
    regional_variant?: string
    gloss_sequence?: string[]
    non_manual_markers?: Partial<BisindoNonManualMarkers>
    reference_video?: string | null
    animation?: string | null
    durationSeconds?: number
    subtitle?: string
    license?: string
    attribution?: string
    allow_phrase_level?: boolean
    review_comments?: string
  }): { ok: boolean; error?: string; entry?: BisindoGestureEntry } {
    const conceptId = input.concept_id.trim().toUpperCase()
    const phrase = input.phrase.trim().toUpperCase()
    const meaning = input.meaning.trim()

    if (!conceptId || !/^[A-Z0-9_]{3,64}$/.test(conceptId)) {
      return { ok: false, error: 'concept_id wajib berformat HURUF_KAPITAL_ANGKA (3-64 karakter).' }
    }
    if (!phrase || !meaning) {
      return { ok: false, error: 'phrase dan meaning bahasa Indonesia wajib diisi.' }
    }

    const regionalVariant = (input.regional_variant || 'pending_validation').trim()
    const slugVariant = regionalVariant
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
    const candidateId =
      input.id?.trim() ||
      `bisindo_${conceptId.toLowerCase()}_${slugVariant || 'draft'}`

    if (this.entries.some((e) => e.id === candidateId)) {
      return { ok: false, error: `ID entri "${candidateId}" sudah ada di kamus.` }
    }

    let safeAnimation: string | null = null
    let safeRefVideo: string | null = null
    try {
      safeAnimation = validateAssetUrl(input.animation, 'animation')
      safeRefVideo = validateAssetUrl(input.reference_video, 'video')
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Path aset tidak valid.',
      }
    }

    const glossSequence = Array.isArray(input.gloss_sequence)
      ? input.gloss_sequence.map((g) => g.trim()).filter(Boolean)
      : []

    const now = new Date().toISOString()
    const nextOrder =
      this.entries.reduce((max, item) => Math.max(max, item.orderHint || 0), 0) + 1

    const entry: BisindoGestureEntry = {
      id: candidateId,
      concept_id: conceptId,
      phrase,
      meaning,
      language: 'BISINDO',
      region: regionalVariant,
      regional_variant: regionalVariant,
      gloss_sequence: glossSequence,
      non_manual_markers: {
        ...DEFAULT_NON_MANUAL_MARKERS,
        ...(input.non_manual_markers || {}),
      },
      animation: safeAnimation,
      durationSeconds:
        Number.isFinite(input.durationSeconds) && (input.durationSeconds || 0) >= 0.8
          ? Number(input.durationSeconds)
          : 2.5,
      orderHint: nextOrder,
      subtitle: input.subtitle?.trim() || meaning,
      validation_status: 'draft',
      validator: null,
      review_comments:
        input.review_comments?.trim() || 'Entri baru berstatus draft, belum divalidasi penutur BISINDO.',
      checklist: { ...EMPTY_CHECKLIST },
      reference_video: safeRefVideo,
      license: input.license?.trim() || 'CC-BY-4.0 / PVMBG Open Access',
      attribution: input.attribution?.trim() || 'Kontributor Komunitas Tuli / Admin',
      version: 1,
      allow_phrase_level: input.allow_phrase_level ?? true,
      revision_history: [
        {
          version: 1,
          timestamp: now,
          action: 'created',
          actor: 'Admin',
          status_after: 'draft',
          comment: input.review_comments?.trim() || 'Entri kamus BISINDO dibuat (draft).',
        },
      ],
    }

    this.entries.push(entry)
    this.persistIfConfigured()
    return { ok: true, entry: structuredClone(entry) }
  }

  update(
    id: string,
    input: {
      concept_id?: string
      phrase?: string
      meaning?: string
      region?: string
      regional_variant?: string
      gloss_sequence?: string[]
      non_manual_markers?: Partial<BisindoNonManualMarkers>
      animation?: string | null
      reference_video?: string | null
      durationSeconds?: number
      subtitle?: string
      review_comments?: string
      license?: string
      attribution?: string
      allow_phrase_level?: boolean
      checklist?: Partial<BisindoValidationChecklist>
      validation_status?: BisindoValidationStatus
      validator?: BisindoValidatorMetadata | null
      actor?: string
    }
  ): { ok: boolean; error?: string; entry?: BisindoGestureEntry } {
    const entry = this.entries.find((g) => g.id === id)
    if (!entry) {
      return { ok: false, error: 'ID gestur tidak ditemukan di kamus.' }
    }

    const nextChecklist: BisindoValidationChecklist = {
      ...entry.checklist,
      ...(input.checklist || {}),
    }

    const nextStatus = input.validation_status ?? entry.validation_status
    if (!VALID_STATUSES.includes(nextStatus)) {
      return { ok: false, error: 'Status validasi tidak dikenali.' }
    }

    let nextAnimation: string | null = entry.animation
    let nextRefVideo: string | null = entry.reference_video
    try {
      if (input.animation !== undefined) {
        nextAnimation = validateAssetUrl(input.animation, 'animation')
      }
      if (input.reference_video !== undefined) {
        nextRefVideo = validateAssetUrl(input.reference_video, 'video')
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Path aset tidak valid.',
      }
    }
    const nextValidator =
      input.validator !== undefined ? input.validator : entry.validator
    const nextGloss =
      input.gloss_sequence !== undefined
        ? input.gloss_sequence.map((g) => g.trim()).filter(Boolean)
        : entry.gloss_sequence

    if (nextStatus === 'approved') {
      const allChecked = Object.values(nextChecklist).every((v) => v === true)
      if (!allChecked) {
        return {
          ok: false,
          error:
            'Tidak dapat menyetujui (approved): seluruh 9 kriteria evaluasi penutur BISINDO & komunitas Tuli wajib terpenuhi.',
        }
      }
      if (!nextValidator?.name?.trim() || !nextValidator?.role?.trim()) {
        return {
          ok: false,
          error: 'Identitas dan peran validator BISINDO wajib diisi sebelum status approved.',
        }
      }
      if (!nextAnimation || !nextRefVideo) {
        return {
          ok: false,
          error:
            'Path animasi (.glb) dan video referensi penutur asli BISINDO wajib tersedia sebelum status approved.',
        }
      }
    }

    if (input.concept_id?.trim()) {
      entry.concept_id = input.concept_id.trim().toUpperCase()
    }
    if (input.phrase?.trim()) {
      entry.phrase = input.phrase.trim().toUpperCase()
    }
    if (input.meaning?.trim()) {
      entry.meaning = input.meaning.trim()
    }
    const nextVariant = (input.regional_variant ?? input.region)?.trim()
    if (nextVariant) {
      entry.regional_variant = nextVariant
      entry.region = nextVariant
    }
    if (input.non_manual_markers) {
      entry.non_manual_markers = {
        ...entry.non_manual_markers,
        ...input.non_manual_markers,
      }
    }
    if (
      typeof input.durationSeconds === 'number' &&
      Number.isFinite(input.durationSeconds) &&
      input.durationSeconds >= 0.8
    ) {
      entry.durationSeconds = input.durationSeconds
    }
    if (input.subtitle?.trim()) {
      entry.subtitle = input.subtitle.trim()
    }
    if (input.license?.trim()) {
      entry.license = input.license.trim()
    }
    if (input.attribution?.trim()) {
      entry.attribution = input.attribution.trim()
    }
    if (typeof input.allow_phrase_level === 'boolean') {
      entry.allow_phrase_level = input.allow_phrase_level
    }
    if (input.review_comments !== undefined) {
      entry.review_comments = input.review_comments.trim()
    }

    entry.gloss_sequence = nextGloss
    entry.animation = nextAnimation
    entry.reference_video = nextRefVideo
    entry.validator = nextValidator
    entry.checklist = nextChecklist
    entry.validation_status = nextStatus
    entry.version = (entry.version || 1) + 1

    const actionType =
      nextStatus === 'approved'
        ? 'approved'
        : nextStatus === 'rejected'
          ? 'rejected'
          : 'updated'

    entry.revision_history = [
      ...(entry.revision_history || []),
      {
        version: entry.version,
        timestamp: new Date().toISOString(),
        action: actionType,
        actor: input.actor || nextValidator?.name || 'Admin',
        status_after: nextStatus,
        comment:
          input.review_comments?.trim() ||
          `Pembaruan metadata/status menjadi ${nextStatus} (v${entry.version}).`,
      },
    ].slice(-25)

    this.persistIfConfigured()
    return { ok: true, entry: structuredClone(entry) }
  }

  approve(
    id: string,
    input: {
      validator: BisindoValidatorMetadata
      checklist: Partial<BisindoValidationChecklist>
      animation?: string | null
      reference_video?: string | null
      regional_variant?: string
      gloss_sequence?: string[]
      non_manual_markers?: Partial<BisindoNonManualMarkers>
      review_comments?: string
    }
  ) {
    return this.update(id, {
      ...input,
      validation_status: 'approved',
      actor: input.validator?.name || 'Validator BISINDO',
      review_comments:
        input.review_comments?.trim() || 'Disetujui oleh penutur / komunitas BISINDO.',
    })
  }

  reject(
    id: string,
    input: {
      status?: 'rejected' | 'needs_revision'
      validator?: BisindoValidatorMetadata | null
      review_comments: string
    }
  ) {
    if (!input.review_comments?.trim()) {
      return {
        ok: false,
        error: 'Komentar ulasan (review_comments) wajib diisi saat menolak atau meminta revisi.',
      }
    }
    return this.update(id, {
      validation_status: input.status || 'rejected',
      validator: input.validator,
      review_comments: input.review_comments.trim(),
      actor: input.validator?.name || 'Reviewer Admin',
    })
  }
}

export function isGestureApprovedAndPlayable(entry: BisindoGestureEntry): boolean {
  return Boolean(
    entry.validation_status === 'approved' &&
      entry.validator &&
      entry.validator.name.trim().length > 0 &&
      typeof entry.animation === 'string' &&
      entry.animation.trim().length > 0 &&
      typeof entry.reference_video === 'string' &&
      entry.reference_video.trim().length > 0 &&
      Object.values(entry.checklist || {}).every((v) => v === true)
  )
}

// Default runtime store persisted under .data outside git source when running server
const runtimePersistFile =
  process.env.VITEST || process.env.NODE_TEST_CONTEXT
    ? null
    : path.resolve(process.cwd(), '.data/bisindo-dictionary.json')

export const defaultBisindoDictionary = new BisindoDictionaryStore({
  persistPath: runtimePersistFile,
})
