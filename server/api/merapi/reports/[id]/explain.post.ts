import type { AiExplanationPayload } from '../../../../../shared/types/merapi'
import { simplifyMerapiReport } from '../../../../utils/ai'
import { getMerapiReportById } from '../../../../utils/magma'

export default defineEventHandler(async (event): Promise<AiExplanationPayload> => {
  const id = String(getRouterParam(event, 'id') || '').trim()
  if (!id || !/^[A-Za-z0-9_-]{3,40}$/.test(id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'ID laporan wajib disertakan dengan format yang valid.',
    })
  }

  const { report } = await getMerapiReportById(id)
  if (!report) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Laporan tidak ditemukan untuk diproses AI.',
    })
  }

  return await simplifyMerapiReport(report)
})

