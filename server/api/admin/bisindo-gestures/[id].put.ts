import type {
  BisindoGestureEntry,
  BisindoNonManualMarkers,
  BisindoValidationChecklist,
  BisindoValidationStatus,
  BisindoValidatorMetadata,
} from '../../../../shared/types/bisindo'
import { requireAdminAuth } from '../../../utils/adminAuth'
import { defaultBisindoDictionary } from '../../../utils/bisindoDictionary'

export default defineEventHandler(
  async (event): Promise<{ ok: boolean; entry: BisindoGestureEntry }> => {
    requireAdminAuth(event)

    const id = String(getRouterParam(event, 'id') || '').trim()
    if (!id) {
      throw createError({ statusCode: 400, statusMessage: 'ID gestur wajib diisi.' })
    }

    const body = await readBody<{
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
    }>(event)

    const res = defaultBisindoDictionary.update(id, body || {})
    if (!res.ok || !res.entry) {
      throw createError({
        statusCode: 422,
        statusMessage: res.error || 'Gagal memperbarui entri kamus BISINDO.',
      })
    }

    return { ok: true, entry: res.entry }
  }
)
