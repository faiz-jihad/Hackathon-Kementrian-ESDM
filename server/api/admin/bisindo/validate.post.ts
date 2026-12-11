import type {
  BisindoGestureEntry,
  BisindoValidationChecklist,
  BisindoValidationStatus,
  BisindoValidatorMetadata,
} from '../../../../shared/types/bisindo'
import { requireAdminAuth } from '../../../utils/adminAuth'
import { updateGestureValidation } from '../../../utils/bisindoMapper'

export default defineEventHandler(
  async (event): Promise<{ ok: boolean; entry: BisindoGestureEntry }> => {
    requireAdminAuth(event)

    const body = await readBody<{
      id?: string
      validation_status?: BisindoValidationStatus
      region?: string
      animation?: string | null
      reference_video?: string | null
      validator?: BisindoValidatorMetadata | null
      checklist?: Partial<BisindoValidationChecklist>
    }>(event)

    if (!body?.id || !body?.validation_status) {
      throw createError({
        statusCode: 400,
        statusMessage: 'ID gestur dan validation_status wajib diisi.',
      })
    }

    const result = updateGestureValidation({
      id: body.id.trim(),
      validation_status: body.validation_status,
      region: body.region,
      animation: body.animation,
      reference_video: body.reference_video,
      validator: body.validator,
      checklist: body.checklist,
    })

    if (!result.ok || !result.entry) {
      throw createError({
        statusCode: 422,
        statusMessage: result.error || 'Gagal memperbarui status validasi gestur.',
      })
    }

    return { ok: true, entry: result.entry }
  }
)
