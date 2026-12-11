import type {
  AiExplanationPayload,
  OfficialMerapiReport,
  ReportBundle,
  SavedReportRecord,
} from '../../shared/types/merapi'
import { SIMULATION_EXPLANATION, SIMULATION_MERAPI_REPORT } from '../data/simulationReport'

export function useMerapiData() {
  const latestBundle = useState<ReportBundle | null>('merapi-latest-bundle', () => null)
  const reportList = useState<OfficialMerapiReport[]>('merapi-report-list', () => [])
  const savedReports = useState<SavedReportRecord[]>('merapi-saved-reports', () => [])
  const isOnline = useState<boolean>('merapi-is-online', () => true)
  const loading = useState<boolean>('merapi-loading', () => false)
  const errorMessage = useState<string | null>('merapi-error', () => null)

  const storage = useOfflineStorage()
  const { announce } = useAccessibility()

  function syncNetworkStatus() {
    if (!import.meta.client) return
    isOnline.value = navigator.onLine
  }

  async function loadLatest(forceRefresh = false, silent = false): Promise<ReportBundle> {
    syncNetworkStatus()
    if (!silent) {
      loading.value = true
    }
    errorMessage.value = null

    if (isOnline.value) {
      try {
        const bundle = await $fetch<ReportBundle>('/api/merapi/latest', {
          query: forceRefresh ? { refresh: '1' } : undefined,
        })
        if (bundle.dataMode !== 'simulation') {
          const prevReport = latestBundle.value?.report
          const isChanged =
            !prevReport ||
            prevReport.id !== bundle.report.id ||
            prevReport.publishedAtWib !== bundle.report.publishedAtWib ||
            prevReport.activityLevel !== bundle.report.activityLevel ||
            prevReport.visualOther !== bundle.report.visualOther

          if (isChanged || !latestBundle.value) {
            latestBundle.value = bundle
            await storage.saveLatestBundle(bundle)
            if (prevReport && isChanged) {
              announce('Data laporan terbaru Gunung Merapi tersedia dan tampilan telah disesuaikan.')
            }
          } else {
            latestBundle.value = { ...latestBundle.value, fetchedAt: bundle.fetchedAt, dataMode: bundle.dataMode }
          }

          loading.value = false
          if (forceRefresh && !isChanged) {
            announce('Laporan Gunung Merapi sudah merupakan data terbaru.')
          }
          return bundle
        }
        // If server returned simulation due to upstream failure, prefer valid local cache first
        const existingLocal = await storage.loadLatestBundle()
        if (existingLocal) {
          const cachedBundle: ReportBundle = {
            ...existingLocal,
            dataMode: 'cache',
          }
          latestBundle.value = cachedBundle
          loading.value = false
          return cachedBundle
        }
        latestBundle.value = bundle
        loading.value = false
        return bundle
      } catch {
        // Fall through to IndexedDB cache
      }
    }

    const cached = await storage.loadLatestBundle()
    if (cached) {
      const offlineBundle: ReportBundle = {
        ...cached,
        dataMode: 'cache',
      }
      latestBundle.value = offlineBundle
      loading.value = false
      return offlineBundle
    }

    const simBundle: ReportBundle = {
      report: SIMULATION_MERAPI_REPORT,
      explanation: SIMULATION_EXPLANATION,
      dataMode: 'simulation',
      fetchedAt: new Date().toISOString(),
    }
    latestBundle.value = simBundle
    loading.value = false
    return simBundle
  }

  async function loadReportList(filters?: {
    q?: string
    startDate?: string
    endDate?: string
    refresh?: boolean
  }) {
    syncNetworkStatus()
    loading.value = true
    errorMessage.value = null

    try {
      if (!isOnline.value) {
        throw new Error('Offline')
      }
      const res = await $fetch<{
        reports: OfficialMerapiReport[]
        dataMode: 'live' | 'cache' | 'simulation'
        fetchedAt: string
      }>('/api/merapi/reports', {
        query: {
          q: filters?.q || undefined,
          start_date: filters?.startDate || undefined,
          end_date: filters?.endDate || undefined,
          refresh: filters?.refresh ? '1' : undefined,
        },
      })
      reportList.value = res.reports
      loading.value = false
      return res
    } catch {
      const saved = await storage.listSavedReports()
      const cached = await storage.loadLatestBundle()
      const combined: OfficialMerapiReport[] = []
      if (cached) combined.push(cached.report)
      for (const item of saved) {
        if (!combined.some((r) => r.id === item.report.id)) {
          combined.push(item.report)
        }
      }
      if (combined.length === 0) {
        combined.push(SIMULATION_MERAPI_REPORT)
      }

      const q = (filters?.q || '').toLowerCase().trim()
      reportList.value = q
        ? combined.filter((r) =>
            [r.activityStatus, r.reportDate, r.visualSummary, r.hazardPotential]
              .join(' ')
              .toLowerCase()
              .includes(q)
          )
        : combined

      if (!isOnline.value) {
        errorMessage.value = 'Perangkat sedang offline. Menampilkan laporan tersimpan.'
      }
      loading.value = false
      return {
        reports: reportList.value,
        dataMode: cached || saved.length > 0 ? ('cache' as const) : ('simulation' as const),
        fetchedAt: cached?.fetchedAt || new Date().toISOString(),
      }
    }
  }

  async function loadReportById(id: string): Promise<ReportBundle> {
    syncNetworkStatus()
    loading.value = true
    errorMessage.value = null

    if (isOnline.value) {
      try {
        const bundle = await $fetch<ReportBundle>(`/api/merapi/reports/${encodeURIComponent(id)}`)
        loading.value = false
        return bundle
      } catch {
        // Fallback to local saved/cached records
      }
    }

    const saved = await storage.getSavedReport(id)
    if (saved) {
      loading.value = false
      return {
        report: saved.report,
        explanation: saved.explanation,
        dataMode: 'cache',
        fetchedAt: saved.savedAt,
      }
    }

    const cached = await storage.loadLatestBundle()
    if (cached && (cached.report.id === id || cached.report.noticenumber === id)) {
      loading.value = false
      return { ...cached, dataMode: 'cache' }
    }

    loading.value = false
    return {
      report: SIMULATION_MERAPI_REPORT,
      explanation: SIMULATION_EXPLANATION,
      dataMode: 'simulation',
      fetchedAt: new Date().toISOString(),
    }
  }

  async function explainReport(report: OfficialMerapiReport): Promise<AiExplanationPayload> {
    try {
      const res = await $fetch<AiExplanationPayload>(
        `/api/merapi/reports/${encodeURIComponent(report.id)}/explain`,
        { method: 'POST' }
      )
      announce('Penjelasan bahasa sederhana berhasil disiapkan.')
      return res
    } catch {
      const saved = await storage.getSavedReport(report.id)
      if (saved?.explanation) {
        return saved.explanation
      }
      return SIMULATION_EXPLANATION
    }
  }

  async function refreshSavedList() {
    savedReports.value = await storage.listSavedReports()
  }

  async function saveForOffline(
    report: OfficialMerapiReport,
    explanation: AiExplanationPayload | null
  ) {
    await storage.saveReportRecord(report, explanation)
    await refreshSavedList()
    announce('Laporan berhasil disimpan ke perangkat untuk akses offline.')
  }

  async function deleteSaved(id: string) {
    await storage.removeSavedReport(id)
    await refreshSavedList()
    announce('Laporan tersimpan dihapus dari perangkat.')
  }

  return {
    latestBundle,
    reportList,
    savedReports,
    isOnline,
    loading,
    errorMessage,
    syncNetworkStatus,
    loadLatest,
    loadReportList,
    loadReportById,
    explainReport,
    refreshSavedList,
    saveForOffline,
    deleteSaved,
  }
}

