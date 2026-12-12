import type { InterpretReportResponse } from '../../../shared/types/interpreter'
import { composeFromInterpretation } from '../../utils/gestureComposer'
import {
  fetchMerapiReports,
  getMerapiReportById,
} from '../../utils/magma'
import {
  interpretMagmaReportToSemantic,
  normalizeReportToMagmaSnapshot,
} from '../../utils/semanticInterpreter'

export default defineEventHandler(async (event): Promise<InterpretReportResponse> => {
  const body = await readBody<{
    report_id?: string
    regional_variant?: string
    force_refresh?: boolean
  } | null>(event).catch(() => null)

  const requestedId = String(body?.report_id || '').trim()
  if (requestedId && !/^[A-Za-z0-9_-]{3,40}$/.test(requestedId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Format report_id tidak valid.',
    })
  }

  const regionalVariant =
    typeof body?.regional_variant === 'string' ? body.regional_variant.trim() : undefined
  if (regionalVariant && !/^[\p{L}\p{N}\s/_-]{2,80}$/u.test(regionalVariant)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Format regional_variant tidak valid.',
    })
  }

  let report = null
  let dataMode: 'live' | 'cache' | 'simulation' = 'simulation'
  let fetchedAt = new Date().toISOString()

  if (requestedId) {
    const byId = await getMerapiReportById(requestedId)
    report = byId.report
    dataMode = byId.dataMode
    fetchedAt = byId.fetchedAt
  } else {
    const bundle = await fetchMerapiReports({
      forceRefresh: Boolean(body?.force_refresh),
    })
    report = bundle.reports[0] || null
    dataMode = bundle.dataMode
    fetchedAt = bundle.fetchedAt
  }

  if (!report) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Laporan Gunung Merapi tidak ditemukan untuk diinterpretasi.',
    })
  }

  const normalized = normalizeReportToMagmaSnapshot(report)
  const interpretation = await interpretMagmaReportToSemantic(report)
  const sequence = composeFromInterpretation(interpretation, {
    regionalVariant,
    saveToCache: true,
  })

  return {
    magma_source: {
      data_mode: dataMode,
      fetched_at: fetchedAt,
      normalized,
      original_report: report,
    },
    interpretation,
    sequence,
  }
})
