import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi'
import { SIMULATION_MERAPI_BUNDLE } from '../../shared/data/simulation'
import type {
  DataOrigin,
  MerapiReportApiResponse,
  MerapiReportBundle
} from '../../shared/types/merapi'
import {
  isRecordStale,
  isValidCachedRecord,
  loadLatestReportPair,
  saveReportPair,
  type CachedReportRecord
} from './useMerapiDb'

const MIN_REFRESH_INTERVAL_MS = 3000
const CLIENT_FETCH_TIMEOUT_MS = 12_000
const SERVER_REPORT_ID_PATTERN = /^MER-[0-9A-Za-z_-]{4,32}$/

function sendConnectionTelemetry(origin: DataOrigin): void {
  if (!import.meta.client || !navigator.onLine) {
    return
  }
  fetch('/api/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'connection_access', origin })
  }).catch(() => {})
}

export function useMerapiReport() {
  const bundle = useState<MerapiReportBundle>('ima-merapi-bundle', () => ({
    ...SIMULATION_MERAPI_BUNDLE
  }))
  const isLoading = useState<boolean>('ima-report-loading', () => false)
  const isRefreshing = useState<boolean>('ima-report-refreshing', () => false)
  const isInitialized = useState<boolean>('ima-report-initialized', () => false)
  const isOnline = useState<boolean>('ima-network-online', () => true)
  const liveAnnouncement = useState<string>('ima-live-announcement', () => '')
  const lastErrorNotice = useState<string | null>('ima-last-error-notice', () => null)
  const lastSyncAttemptMs = useState<number>('ima-last-sync-ms', () => 0)
  const listenersBound = useState<boolean>('ima-network-listeners-bound', () => false)

  let inFlightInitPromise: Promise<void> | null = null
  let announcementToken = 0

  function announce(message: string): void {
    const token = ++announcementToken
    liveAnnouncement.value = ''
    nextTick(() => {
      if (token === announcementToken) {
        liveAnnouncement.value = message
      }
    })
  }

  function bindNetworkListeners(): void {
    if (!import.meta.client || listenersBound.value) {
      return
    }
    listenersBound.value = true
    isOnline.value = navigator.onLine

    window.addEventListener('online', () => {
      isOnline.value = true
      lastErrorNotice.value = null
      announce('Koneksi internet kembali aktif. Anda dapat menekan tombol Perbarui Laporan.')
    })

    window.addEventListener('offline', () => {
      isOnline.value = false
      if (bundle.value.origin === 'online') {
        bundle.value = {
          ...bundle.value,
          origin: 'offline-cache',
          isStale: isRecordStale(bundle.value.official)
        }
      }
      announce('Koneksi internet terputus. Aplikasi beralih ke mode offline menggunakan data tersimpan.')
    })
  }

  async function syncFromServer(
    cachedRecord: CachedReportRecord | null,
    options: { force?: boolean; isManual?: boolean } = {}
  ): Promise<boolean> {
    const params = new URLSearchParams()
    const canReuseCachedAi = Boolean(
      cachedRecord &&
        SERVER_REPORT_ID_PATTERN.test(cachedRecord.official.reportId) &&
        cachedRecord.official.hazardPotential.trim() !== EMPTY_OPTIONAL_TEXT &&
        cachedRecord.explanation.source === 'ai' &&
        cachedRecord.explanation.guidance.source === 'ai'
    )
    if (canReuseCachedAi && cachedRecord) {
      params.set('cachedReportId', cachedRecord.official.reportId)
    }
    if (options.force) {
      params.set('force', '1')
    }

    const query = params.toString()
    const url = query ? `/api/merapi/report?${query}` : '/api/merapi/report'

    try {
      const response = await $fetch<MerapiReportApiResponse>(url, {
        timeout: CLIENT_FETCH_TIMEOUT_MS,
        retry: 0
      })
      const canUseUnchangedCache = Boolean(
        response.status === 'unchanged' &&
          canReuseCachedAi &&
          cachedRecord &&
          response.official?.reportId === cachedRecord.official.reportId &&
          response.official.hazardPotential === cachedRecord.official.hazardPotential &&
          response.official.recommendations === cachedRecord.official.recommendations
      )
      const nextExplanation =
        canUseUnchangedCache && cachedRecord
          ? cachedRecord.explanation
          : response.explanation

      if (!nextExplanation) {
        throw new Error('Respons server tidak menyertakan penjelasan.')
      }

      if (
        !isValidCachedRecord({
          id: 'latest',
          official: response.official,
          explanation: nextExplanation,
          syncedAtIso: response.syncedAtIso
        })
      ) {
        throw new Error('Struktur laporan dari server tidak valid.')
      }

      const nextBundle: MerapiReportBundle = {
        origin: 'online',
        official: response.official,
        explanation: nextExplanation,
        syncedAtIso: response.syncedAtIso,
        isStale: isRecordStale(response.official)
      }

      bundle.value = nextBundle
      lastErrorNotice.value = null
      await saveReportPair(response.official, nextExplanation, response.syncedAtIso)
      sendConnectionTelemetry('online')

      if (options.isManual) {
        announce(`Laporan terbaru Gunung Merapi berhasil dimuat (${response.official.reportTimeWib}).`)
      }
      return true
    } catch {
      const hasValidLiveReport =
        bundle.value.origin !== 'offline-simulation' &&
        bundle.value.official.reportId !== SIMULATION_MERAPI_BUNDLE.official.reportId

      if (hasValidLiveReport) {
        bundle.value = {
          ...bundle.value,
          origin: 'offline-cache',
          isStale: isRecordStale(bundle.value.official)
        }
        lastErrorNotice.value = 'Pembaruan gagal. Tetap menampilkan laporan terakhir yang dimuat.'
        sendConnectionTelemetry(navigator.onLine ? 'online' : 'offline-cache')
      } else if (cachedRecord) {
        bundle.value = {
          origin: 'offline-cache',
          official: cachedRecord.official,
          explanation: cachedRecord.explanation,
          syncedAtIso: cachedRecord.syncedAtIso,
          isStale: isRecordStale(cachedRecord.official)
        }
        lastErrorNotice.value = 'Laporan terbaru gagal dimuat. Menampilkan laporan tersimpan terakhir.'
        sendConnectionTelemetry('offline-cache')
      } else {
        bundle.value = { ...SIMULATION_MERAPI_BUNDLE }
        lastErrorNotice.value = 'Laporan terbaru gagal dimuat. Menampilkan contoh data simulasi.'
        sendConnectionTelemetry('offline-simulation')
      }

      if (options.isManual && lastErrorNotice.value) {
        announce(lastErrorNotice.value)
      }
      return false
    }
  }

  async function initReport(): Promise<void> {
    if (!import.meta.client) {
      return
    }
    bindNetworkListeners()
    if (isInitialized.value) {
      return
    }
    if (inFlightInitPromise) {
      return inFlightInitPromise
    }

    inFlightInitPromise = (async () => {
      isLoading.value = true
      try {
        const cached = await loadLatestReportPair()

        if (!navigator.onLine) {
          if (cached) {
            bundle.value = {
              origin: 'offline-cache',
              official: cached.record.official,
              explanation: cached.record.explanation,
              syncedAtIso: cached.record.syncedAtIso,
              isStale: cached.isStale
            }
            sendConnectionTelemetry('offline-cache')
          } else {
            bundle.value = { ...SIMULATION_MERAPI_BUNDLE }
            sendConnectionTelemetry('offline-simulation')
          }
          isInitialized.value = true
          return
        }

        if (cached) {
          bundle.value = {
            origin: 'offline-cache',
            official: cached.record.official,
            explanation: cached.record.explanation,
            syncedAtIso: cached.record.syncedAtIso,
            isStale: cached.isStale
          }
          // Unblock startup immediately using valid local cache, then sync fresh data in background.
          isInitialized.value = true
          isLoading.value = false
          isRefreshing.value = true
          lastSyncAttemptMs.value = Date.now()
          try {
            await syncFromServer(cached.record, { isManual: false })
          } finally {
            isRefreshing.value = false
          }
          return
        }

        lastSyncAttemptMs.value = Date.now()
        await syncFromServer(null, { isManual: false })
      } finally {
        isInitialized.value = true
        isLoading.value = false
        inFlightInitPromise = null
      }
    })()

    return inFlightInitPromise
  }

  async function refreshReport(): Promise<void> {
    if (!import.meta.client || isLoading.value || isRefreshing.value) {
      return
    }

    if (!navigator.onLine) {
      isOnline.value = false
      const msg = 'Perangkat sedang offline. Laporan terakhir tetap ditampilkan.'
      lastErrorNotice.value = msg
      announce(msg)
      return
    }

    const nowMs = Date.now()
    if (nowMs - lastSyncAttemptMs.value < MIN_REFRESH_INTERVAL_MS) {
      announce('Mohon tunggu beberapa detik sebelum memperbarui laporan kembali.')
      return
    }

    lastSyncAttemptMs.value = nowMs
    isRefreshing.value = true
    try {
      const cached = await loadLatestReportPair()
      await syncFromServer(cached?.record ?? null, { force: true, isManual: true })
    } finally {
      isRefreshing.value = false
    }
  }

  return {
    bundle,
    isLoading,
    isRefreshing,
    isInitialized,
    isOnline,
    liveAnnouncement,
    lastErrorNotice,
    initReport,
    refreshReport
  }
}
