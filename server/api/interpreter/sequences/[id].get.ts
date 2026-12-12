import type { ComposedBisindoSequence } from '../../../../shared/types/interpreter'
import {
  composeFromInterpretation,
  getCachedComposedSequence,
} from '../../../utils/gestureComposer'
import { fetchMerapiReports, getMerapiReportById } from '../../../utils/magma'
import { interpretMagmaReportToSemantic } from '../../../utils/semanticInterpreter'

export default defineEventHandler(async (event): Promise<ComposedBisindoSequence> => {
  const rawId = String(getRouterParam(event, 'id') || '').trim()
  if (!rawId || !/^[A-Za-z0-9_-]{3,64}$/.test(rawId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'ID sequence atau laporan tidak valid.',
    })
  }

  const cached = getCachedComposedSequence(rawId)
  if (cached) {
    return cached
  }

  const cleanReportId = rawId.replace(/^seq_/, '')
  let report = null
  if (cleanReportId === 'latest') {
    const bundle = await fetchMerapiReports()
    report = bundle.reports[0] || null
  } else {
    const byId = await getMerapiReportById(cleanReportId)
    report = byId.report
  }

  if (!report) {
    throw createError({
      statusCode: 404,
      statusMessage: `Sequence BISINDO untuk ID "${rawId}" tidak ditemukan.`,
    })
  }

  const interpretation = await interpretMagmaReportToSemantic(report)
  return composeFromInterpretation(interpretation, { saveToCache: true })
})
