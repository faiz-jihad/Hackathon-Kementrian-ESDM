import type {
  OfficialMerapiReport,
  ReportBundle,
  SavedReportRecord,
  AiExplanationPayload,
} from '../../shared/types/merapi'

const DB_NAME = 'inclusive_merapi_pwa_v1'
const DB_VERSION = 1
const LATEST_STORE = 'latest_cache'
const SAVED_STORE = 'saved_reports'
const LATEST_KEY = 'merapi_latest_bundle'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!import.meta.client || !('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia.'))
      return
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(LATEST_STORE)) {
        db.createObjectStore(LATEST_STORE)
      }
      if (!db.objectStoreNames.contains(SAVED_STORE)) {
        db.createObjectStore(SAVED_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Gagal membuka IndexedDB.'))
  })
}

export function useOfflineStorage() {
  async function saveLatestBundle(bundle: ReportBundle): Promise<void> {
    if (!bundle?.report?.id || bundle.dataMode === 'simulation') return
    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(LATEST_STORE, 'readwrite')
        tx.objectStore(LATEST_STORE).put(bundle, LATEST_KEY)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Never block UI if IndexedDB quota or private mode fails
    }
  }

  async function loadLatestBundle(): Promise<ReportBundle | null> {
    try {
      const db = await openDb()
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(LATEST_STORE, 'readonly')
        const req = tx.objectStore(LATEST_STORE).get(LATEST_KEY)
        req.onsuccess = () => resolve((req.result as ReportBundle) || null)
        req.onerror = () => reject(req.error)
      })
    } catch {
      return null
    }
  }

  async function saveReportRecord(
    report: OfficialMerapiReport,
    explanation: AiExplanationPayload | null
  ): Promise<SavedReportRecord> {
    const record: SavedReportRecord = {
      id: report.id,
      report,
      explanation,
      savedAt: new Date().toISOString(),
    }

    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SAVED_STORE, 'readwrite')
        tx.objectStore(SAVED_STORE).put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Ignore gracefully
    }
    return record
  }

  async function listSavedReports(): Promise<SavedReportRecord[]> {
    try {
      const db = await openDb()
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(SAVED_STORE, 'readonly')
        const req = tx.objectStore(SAVED_STORE).getAll()
        req.onsuccess = () => {
          const rows = (req.result as SavedReportRecord[]) || []
          rows.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
          resolve(rows)
        }
        req.onerror = () => reject(req.error)
      })
    } catch {
      return []
    }
  }

  async function getSavedReport(id: string): Promise<SavedReportRecord | null> {
    try {
      const db = await openDb()
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(SAVED_STORE, 'readonly')
        const req = tx.objectStore(SAVED_STORE).get(id)
        req.onsuccess = () => resolve((req.result as SavedReportRecord) || null)
        req.onerror = () => reject(req.error)
      })
    } catch {
      return null
    }
  }

  async function removeSavedReport(id: string): Promise<void> {
    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SAVED_STORE, 'readwrite')
        tx.objectStore(SAVED_STORE).delete(id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Ignore gracefully
    }
  }

  return {
    saveLatestBundle,
    loadLatestBundle,
    saveReportRecord,
    listSavedReports,
    getSavedReport,
    removeSavedReport,
  }
}

