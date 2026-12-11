import type {
  BisindoGestureEntry,
  BisindoNonManualMarkers,
  BisindoValidationChecklist,
  BisindoValidatorMetadata,
} from '../../../../../shared/types/bisindo'
import { requireAdminAuth } from '../../../../utils/adminAuth'
import { defaultBisindoDictionary } from '../../../../utils/bisindoDictionary'

export default defineEventHandler(
  async (event): Promise<{ ok: boolean; entry: BisindoGestureEntry }> => {
    requireAdminAuth(event)

    const id = String(getRouterParam(event, 'id') || '').trim()
    if (!id) {
      throw createError({ statusCode: 400, statusMessage: 'ID gestur wajib diisi.' })
    }

    const body = await readBody<{
      validator?: BisindoValidatorMetadata
      checklist?: Partial<BisindoValidationChecklist>
      animation?: string | null
      reference_video?: string | null
      regional_variant?: string
      gloss_sequence?: string[]
      non_manual_markers?: Partial<BisindoNonManualMarkers>
      review_comments?: string
    }>(event)

    if (!body?.validator || !body?.checklist) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Metadata validator dan checklist 9 kriteria wajib diisi.',
      })
    }

    const res = defaultBisindoDictionary.approve(id, {
      validator: body.validator,
      checklist: body.checklist,
      animation: body.animation,
      reference_video: body.reference_video,
      regional_variant: body.regional_variant,
      gloss_sequence: body.gloss_sequence,
      non_manual_markers: body.non_manual_markers,
      review_comments: body.review_comments,
    })

    if (!res.ok || !res.entry) {
      throw createError({
        statusCode: 422,
        statusMessage: res.error || 'Validasi approve ditolak.',
      })
    }

    return { ok: true, entry: res.entry }
  }
)
