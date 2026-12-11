import type { ReportBundle } from '../../../../shared/types/merapi'
import { SIMULATION_EXPLANATION } from '../../../../app/data/simulationReport'
import { simplifyMerapiReport } from '../../../utils/ai'
import { getMerapiReportById } from '../../../utils/magma'

export default defineEventHandler(async (event): Promise<ReportBundle> => {
  const id = String(getRouterParam(event, 'id') || '').trim()
  if (!id || !/^[A-Za-z0-9_-]{3,40}$/.test(id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'ID laporan tidak valid.',
    })
  }

  const { report, dataMode, fetchedAt } = await getMerapiReportById(id)
  if (!report) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Laporan Gunung Merapi tidak ditemukan.',
    })
  }

  const explanation =
    dataMode === 'simulation'
      ? SIMULATION_EXPLANATION
      : await simplifyMerapiReport(report)

  return {
    report,
    explanation,
    dataMode,
    fetchedAt,
  }
})

