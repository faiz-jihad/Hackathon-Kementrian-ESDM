import type {
  BisindoGestureEntry,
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
      status?: 'rejected' | 'needs_revision'
      validator?: BisindoValidatorMetadata | null
      review_comments?: string
    }>(event)

    if (!body?.review_comments?.trim()) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Komentar ulasan (review_comments) wajib diisi.',
      })
    }

    const res = defaultBisindoDictionary.reject(id, {
      status: body.status || 'rejected',
      validator: body.validator,
      review_comments: body.review_comments,
    })

    if (!res.ok || !res.entry) {
      throw createError({
        statusCode: 422,
        statusMessage: res.error || 'Gagal menolak atau meminta revisi gestur.',
      })
    }

    return { ok: true, entry: res.entry }
  }
)
