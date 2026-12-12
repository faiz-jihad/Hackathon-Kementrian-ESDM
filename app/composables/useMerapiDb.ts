import type { OfficialMerapiReport, SimplifiedExplanation } from '../../shared/types/merapi'

const DB_NAME = 'inclusive-merapi-db'
const DB_VERSION = 1
const STORE_NAME = 'reports'
const LATEST_KEY = 'latest'
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000
const IDB_TIMEOUT_MS = 2000

export interface CachedReportRecord {
  id: string
  official: OfficialMerapiReport
  explanation: SimplifiedExplanation
  syncedAtIso: string
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!import.meta.client || typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia.'))
      return
    }
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        reject(new Error('Batas waktu membuka IndexedDB terlampaui.'))
      }
    }, IDB_TIMEOUT_MS)

    const finish = (fn: () => void) => {
      if (!settled) {
        settled = true
        window.clearTimeout(timer)
        fn()
      }
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => finish(() => resolve(request.result))
    request.onerror = () =>
      finish(() => reject(request.error ?? new Error('Gagal membuka IndexedDB.')))
    request.onblocked = () =>
      finish(() => reject(new Error('Akses IndexedDB diblokir oleh tab lain.')))
  })
}

export function isValidCachedRecord(record: unknown): record is CachedReportRecord {
  if (!record || typeof record !== 'object') {
    return false
  }
  const candidate = record as CachedReportRecord
  if (!candidate.official || !candidate.explanation) {
    return false
  }
  const { official, explanation } = candidate
  if (
    !official.reportId ||
    !official.volcanoName ||
    !official.activityStatusLabel ||
    !official.hazardPotential ||
    !official.recommendations ||
    !official.sourceLabel ||
    !official.reportTimeWib ||
    !official.reportPublishedAtIso ||
    typeof official.technicalNarration?.fullOfficialText !== 'string'
  ) {
    return false
  }
  if (explanation.reportId !== official.reportId) {
    return false
  }
  if (!Array.isArray(explanation.points) || explanation.points.length === 0) {
    return false
  }
  return true
}

export function isRecordStale(official: OfficialMerapiReport, nowMs = Date.now()): boolean {
  const parsed = Date.parse(official.reportPublishedAtIso)
  if (Number.isNaN(parsed)) {
    return true
  }
  return nowMs - parsed > STALE_THRESHOLD_MS
}

export async function saveReportPair(
  official: OfficialMerapiReport,
  explanation: SimplifiedExplanation,
  syncedAtIso: string
): Promise<boolean> {
  const record: CachedReportRecord = {
    id: LATEST_KEY,
    official,
    explanation,
    syncedAtIso
  }

  if (!isValidCachedRecord(record)) {
    return false
  }

  let db: IDBDatabase | null = null
  try {
    db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true
          reject(new Error('Batas waktu transaksi tulis IndexedDB terlampaui.'))
        }
      }, IDB_TIMEOUT_MS)

      const finish = (fn: () => void) => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          fn()
        }
      }

      const tx = db!.transaction(STORE_NAME, 'readwrite')
      tx.oncomplete = () => finish(resolve)
      tx.onerror = () =>
        finish(() => reject(tx.error ?? new Error('Gagal menyimpan cache IndexedDB.')))
      tx.onabort = () =>
        finish(() => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.')))
      tx.objectStore(STORE_NAME).put(record)
    })
    return true
  } catch {
    return false
  } finally {
    db?.close()
  }
}

export async function loadLatestReportPair(): Promise<{
  record: CachedReportRecord
  isStale: boolean
} | null> {
  let db: IDBDatabase | null = null
  try {
    db = await openDatabase()
    const raw = await new Promise<unknown>((resolve, reject) => {
      let settled = false
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true
          reject(new Error('Batas waktu baca IndexedDB terlampaui.'))
        }
      }, IDB_TIMEOUT_MS)

      const finish = (fn: () => void) => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          fn()
        }
      }

      const tx = db!.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(LATEST_KEY)
      req.onsuccess = () => finish(() => resolve(req.result ?? null))
      req.onerror = () =>
        finish(() => reject(req.error ?? new Error('Gagal membaca cache IndexedDB.')))
      tx.onerror = () =>
        finish(() => reject(tx.error ?? new Error('Gagal membaca transaksi IndexedDB.')))
      tx.onabort = () =>
        finish(() => reject(tx.error ?? new Error('Transaksi baca IndexedDB dibatalkan.')))
    })

    if (!isValidCachedRecord(raw)) {
      return null
    }

    return {
      record: raw,
      isStale: isRecordStale(raw.official)
    }
  } catch {
    return null
  } finally {
    db?.close()
  }
}
