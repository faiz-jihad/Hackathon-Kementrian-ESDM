import type { BisindoGesturesApiResponse } from '../../../shared/types/bisindo'
import { SIMULATION_EXPLANATION } from '../../../app/data/simulationReport'
import { simplifyMerapiReport } from '../../utils/ai'
import { getBisindoGestureLibrary, mapReportToBisindoSequence } from '../../utils/bisindoMapper'
import { fetchMerapiReports } from '../../utils/magma'

export default defineEventHandler(async (): Promise<BisindoGesturesApiResponse> => {
  const { reports, dataMode } = await fetchMerapiReports({ forceRefresh: false })
  const latest = reports[0]

  const library = getBisindoGestureLibrary()
  if (!latest) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Laporan Gunung Merapi belum tersedia untuk pemetaan BISINDO.',
    })
  }

  const explanation =
    dataMode === 'simulation'
      ? SIMULATION_EXPLANATION
      : await simplifyMerapiReport(latest)

  const mapping = mapReportToBisindoSequence(
    latest,
    explanation,
    library,
    '/models/humanforge/body.glb'
  )

  return {
    library,
    mapping,
  }
})

