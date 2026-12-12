import type { OfficialMerapiReport } from '../../../shared/types/merapi'
import { fetchMerapiReports } from '../../utils/magma'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export default defineEventHandler(async (event): Promise<{
  reports: OfficialMerapiReport[]
  dataMode: 'live' | 'cache' | 'simulation'
  fetchedAt: string
}> => {
  const query = getQuery(event)
  const forceRefresh = query.refresh === '1' || query.refresh === 'true'
  const startDate = typeof query.start_date === 'string' ? query.start_date.trim() : undefined
  const endDate = typeof query.end_date === 'string' ? query.end_date.trim() : undefined
  const rawSearch = typeof query.q === 'string' ? query.q.trim() : ''

  if (rawSearch.length > 100) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Kata kunci pencarian maksimal 100 karakter.',
    })
  }

  if ((startDate && !DATE_PATTERN.test(startDate)) || (endDate && !DATE_PATTERN.test(endDate))) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Format tanggal harus YYYY-MM-DD.',
    })
  }

  if (startDate && endDate && startDate > endDate) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.',
    })
  }

  const bundle = await fetchMerapiReports({
    forceRefresh,
    startDate,
    endDate,
  })

  const search = rawSearch.toLowerCase()
  if (!search) {
    return bundle
  }

  const filtered = bundle.reports.filter((r) => {
    const haystack = [
      r.activityStatus,
      r.reportDate,
      r.periodLabel,
      r.visualSummary,
      r.visualOther,
      r.hazardPotential,
      ...r.seismicSummary,
      ...r.officialRecommendations,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(search)
  })

  return {
    ...bundle,
    reports: filtered,
  }
})
