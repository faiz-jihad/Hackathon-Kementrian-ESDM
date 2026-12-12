import type { ReportBundle } from '../../../shared/types/merapi'
import { SIMULATION_EXPLANATION } from '../../../app/data/simulationReport'
import { simplifyMerapiReport } from '../../utils/ai'
import { fetchMerapiReports } from '../../utils/magma'

export default defineEventHandler(async (event): Promise<ReportBundle> => {
  const query = getQuery(event)
  const forceRefresh = query.refresh === '1' || query.refresh === 'true'

  const { reports, dataMode, fetchedAt } = await fetchMerapiReports({ forceRefresh })
  const latest = reports[0]
  if (!latest) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Laporan Gunung Merapi belum tersedia saat ini.',
    })
  }

  const explanation =
    dataMode === 'simulation'
      ? SIMULATION_EXPLANATION
      : await simplifyMerapiReport(latest)

  return {
    report: latest,
    explanation,
    dataMode,
    fetchedAt,
  }
})
