import { requireAdminAuth } from '../../utils/adminAuth'
import { fetchMerapiReports, getAdminStatusSummary } from '../../utils/magma'

export default defineEventHandler(async (event) => {
  requireAdminAuth(event)

  const result = await fetchMerapiReports({ forceRefresh: true })
  return {
    syncedCount: result.reports.length,
    dataMode: result.dataMode,
    summary: getAdminStatusSummary(),
  }
})
