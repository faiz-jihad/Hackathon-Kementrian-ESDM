import type { VoiceAnswerPayload } from '../../../shared/types/merapi'
import { SIMULATION_EXPLANATION } from '../../../app/data/simulationReport'
import { answerMerapiQuestionWithAi, simplifyMerapiReport } from '../../utils/ai'
import { fetchMerapiReports } from '../../utils/magma'

export default defineEventHandler(async (event): Promise<VoiceAnswerPayload> => {
  const body = await readBody<{ question?: unknown }>(event)
  const question = typeof body?.question === 'string' ? body.question.trim() : ''

  if (!question || question.length > 300) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Pertanyaan wajib diisi maksimal 300 karakter.',
    })
  }

  const { reports, dataMode, fetchedAt } = await fetchMerapiReports({ forceRefresh: false })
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

  return await answerMerapiQuestionWithAi(
    question,
    latest,
    explanation,
    dataMode,
    fetchedAt
  )
})
