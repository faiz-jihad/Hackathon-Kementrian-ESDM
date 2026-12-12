import type { AdminStatusSummary } from '../../../shared/types/merapi'
import { requireAdminAuth } from '../../utils/adminAuth'
import { getAdminStatusSummary } from '../../utils/magma'

export default defineEventHandler((event): AdminStatusSummary => {
  requireAdminAuth(event)
  return getAdminStatusSummary()
})
