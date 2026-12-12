import type { BisindoGestureEntry, BisindoValidationStatus } from '../../../shared/types/bisindo'
import { defaultBisindoDictionary } from '../../utils/bisindoDictionary'

export default defineEventHandler((event): {
  total: number
  approved_count: number
  entries: BisindoGestureEntry[]
} => {
  const query = getQuery(event)
  const conceptId = typeof query.concept_id === 'string' ? query.concept_id : undefined
  const regionalVariant =
    typeof query.regional_variant === 'string' ? query.regional_variant : undefined
  const status =
    typeof query.status === 'string'
      ? (query.status as BisindoValidationStatus)
      : undefined

  const all = defaultBisindoDictionary.list()
  const filtered = defaultBisindoDictionary.list({
    concept_id: conceptId,
    regional_variant: regionalVariant,
    status,
  })

  return {
    total: filtered.length,
    approved_count: all.filter((e) => e.validation_status === 'approved').length,
    entries: filtered,
  }
})
