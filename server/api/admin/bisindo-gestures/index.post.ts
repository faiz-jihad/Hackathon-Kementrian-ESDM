import type {
  BisindoGestureEntry,
  BisindoNonManualMarkers,
} from '../../../../shared/types/bisindo'
import { requireAdminAuth } from '../../../utils/adminAuth'
import { defaultBisindoDictionary } from '../../../utils/bisindoDictionary'

export default defineEventHandler(
  async (event): Promise<{ ok: boolean; entry: BisindoGestureEntry }> => {
    requireAdminAuth(event)

    const body = await readBody<{
      id?: string
      concept_id?: string
      phrase?: string
      meaning?: string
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
    }>(event)

    if (!body?.concept_id || !body?.phrase || !body?.meaning) {
      throw createError({
        statusCode: 400,
        statusMessage: 'concept_id, phrase, dan meaning wajib diisi.',
      })
    }

    const res = defaultBisindoDictionary.create({
      id: body.id,
      concept_id: body.concept_id,
      phrase: body.phrase,
      meaning: body.meaning,
      regional_variant: body.regional_variant,
      gloss_sequence: body.gloss_sequence,
      non_manual_markers: body.non_manual_markers,
      reference_video: body.reference_video,
      animation: body.animation,
      durationSeconds: body.durationSeconds,
      subtitle: body.subtitle,
      license: body.license,
      attribution: body.attribution,
      allow_phrase_level: body.allow_phrase_level,
      review_comments: body.review_comments,
    })

    if (!res.ok || !res.entry) {
      throw createError({
        statusCode: 422,
        statusMessage: res.error || 'Gagal membuat entri kamus BISINDO.',
      })
    }

    return { ok: true, entry: res.entry }
  }
)
