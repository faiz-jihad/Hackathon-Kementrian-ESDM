import type { WmsMetaResponse } from '../../../../shared/types/merapi'
import { getWmsMeta } from '../../../utils/wmsCache'

export default defineEventHandler((): WmsMetaResponse => {
  return getWmsMeta()
})
