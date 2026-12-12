import { EDGE_TTS_VOICES } from '../../shared/constants/merapi.ts'
import type {
  EdgeTtsVoiceId,
  OfficialMerapiReport,
  PointIcon,
  SimplifiedExplanation,
  SimplifiedPoint
} from '../../shared/types/merapi'

const ALLOWED_POINT_ICONS = new Set<PointIcon>(['volcano', 'activity', 'wind', 'shield', 'info'])
const ALLOWED_EDGE_VOICES = new Set<EdgeTtsVoiceId>(EDGE_TTS_VOICES.map((voice) => voice.id))

const DB_NAME = 'inclusive-merapi-db'
const DB_VERSION = 2
const STORE_NAME = 'reports'
const AUDIO_STORE_NAME = 'tts_audio'
const LATEST_KEY = 'latest'
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000
const IDB_TIMEOUT_MS = 2000

export interface CachedReportRecord {
  id: string
  official: OfficialMerapiReport
  explanation: SimplifiedExplanation
  syncedAtIso: string
}

export interface CachedTtsAudioRecord {
  id: string
  reportId: string
  voice: EdgeTtsVoiceId
  textHash: string
  mimeType: string
  audioBuffer: ArrayBuffer
  cachedAtIso: string
}

function withIdbTimeout<T>(
  timeoutMessage: string,
  executor: (
    resolve: (value: T) => void,
    reject: (error: Error) => void,
    isSettled: () => boolean
  ) => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        reject(new Error(timeoutMessage))
      }
    }, IDB_TIMEOUT_MS)

    const finishResolve = (value: T) => {
      if (!settled) {
        settled = true
        window.clearTimeout(timer)
        resolve(value)
      }
    }

    const finishReject = (error: Error) => {
      if (!settled) {
        settled = true
        window.clearTimeout(timer)
        reject(error)
      }
    }

    try {
      executor(finishResolve, finishReject, () => settled)
    } catch (err) {
      finishReject(err instanceof Error ? err : new Error(timeoutMessage))
    }
  })
}

function openDatabase(): Promise<IDBDatabase> {
  if (!import.meta.client || typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB tidak tersedia.'))
  }

  return withIdbTimeout<IDBDatabase>('Batas waktu membuka IndexedDB terlampaui.', (resolve, reject, isSettled) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      if (isSettled()) {
        db.close()
        return
      }
      db.onversionchange = () => {
        db.close()
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'))
    request.onblocked = () => {
      // Allow short-lived transactions in another tab to close before timing out.
    }
  })
}

function isValidSimplifiedPoint(value: unknown): value is SimplifiedPoint {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const point = value as Record<string, unknown>
  return (
    typeof point.icon === 'string' &&
    ALLOWED_POINT_ICONS.has(point.icon as PointIcon) &&
    typeof point.label === 'string' &&
    point.label.trim().length > 0 &&
    typeof point.text === 'string' &&
    point.text.trim().length > 0
  )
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
    typeof official.recommendations !== 'string' ||
    !official.recommendations.trim() ||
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
  if (
    explanation.source !== 'ai' &&
    explanation.source !== 'fallback-template' &&
    explanation.source !== 'simulation-template'
  ) {
    return false
  }
  if (explanation.notice !== null && typeof explanation.notice !== 'string') {
    return false
  }
  const guidance = explanation.guidance
  if (!guidance || typeof guidance !== 'object') {
    return false
  }
  if (
    guidance.source !== 'ai' &&
    guidance.source !== 'official-fallback' &&
    guidance.source !== 'simulation-template'
  ) {
    return false
  }
  if (guidance.notice !== null && typeof guidance.notice !== 'string') {
    return false
  }
  if (!Array.isArray(guidance.points) || !guidance.points.every(isValidSimplifiedPoint)) {
    return false
  }
  if (guidance.source !== 'official-fallback' && guidance.points.length === 0) {
    return false
  }
  if (
    !Array.isArray(explanation.points) ||
    explanation.points.length === 0 ||
    !explanation.points.every(isValidSimplifiedPoint)
  ) {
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
    await withIdbTimeout<void>('Batas waktu transaksi tulis IndexedDB terlampaui.', (resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan cache IndexedDB.'))
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'))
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
    const raw = await withIdbTimeout<unknown>('Batas waktu baca IndexedDB terlampaui.', (resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(LATEST_KEY)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca cache IndexedDB.'))
      tx.onerror = () => reject(tx.error ?? new Error('Gagal membaca transaksi IndexedDB.'))
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi baca IndexedDB dibatalkan.'))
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

export function isValidCachedTtsAudioRecord(record: unknown): record is CachedTtsAudioRecord {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return false
  }
  const candidate = record as Partial<CachedTtsAudioRecord>
  return Boolean(
    typeof candidate.id === 'string' &&
      candidate.id.trim().length > 0 &&
      typeof candidate.reportId === 'string' &&
      candidate.reportId.trim().length > 0 &&
      typeof candidate.voice === 'string' &&
      ALLOWED_EDGE_VOICES.has(candidate.voice as EdgeTtsVoiceId) &&
      typeof candidate.textHash === 'string' &&
      candidate.textHash.trim().length > 0 &&
      candidate.mimeType === 'audio/mpeg' &&
      candidate.audioBuffer instanceof ArrayBuffer &&
      candidate.audioBuffer.byteLength > 0 &&
      typeof candidate.cachedAtIso === 'string' &&
      candidate.cachedAtIso.trim().length > 0
  )
}

export async function saveTtsAudioCache(
  entry: Omit<CachedTtsAudioRecord, 'id'>
): Promise<boolean> {
  const record: CachedTtsAudioRecord = {
    ...entry,
    id: `${LATEST_KEY}:${entry.voice}`
  }

  if (!isValidCachedTtsAudioRecord(record)) {
    return false
  }

  let db: IDBDatabase | null = null
  try {
    db = await openDatabase()
    await withIdbTimeout<void>('Batas waktu transaksi tulis audio IndexedDB terlampaui.', (resolve, reject) => {
      const tx = db!.transaction(AUDIO_STORE_NAME, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan cache audio IndexedDB.'))
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi audio IndexedDB dibatalkan.'))
      tx.objectStore(AUDIO_STORE_NAME).put(record)
    })
    return true
  } catch {
    return false
  } finally {
    db?.close()
  }
}

export async function loadTtsAudioCache(
  voice: EdgeTtsVoiceId,
  expectedReportId: string,
  expectedTextHash: string
): Promise<CachedTtsAudioRecord | null> {
  if (!expectedReportId || !expectedTextHash) {
    return null
  }

  let db: IDBDatabase | null = null
  try {
    db = await openDatabase()
    const raw = await withIdbTimeout<unknown>('Batas waktu baca audio IndexedDB terlampaui.', (resolve, reject) => {
      const tx = db!.transaction(AUDIO_STORE_NAME, 'readonly')
      const req = tx.objectStore(AUDIO_STORE_NAME).get(`${LATEST_KEY}:${voice}`)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca cache audio IndexedDB.'))
      tx.onerror = () => reject(tx.error ?? new Error('Gagal membaca transaksi audio IndexedDB.'))
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi baca audio IndexedDB dibatalkan.'))
    })

    if (!isValidCachedTtsAudioRecord(raw)) {
      return null
    }
    if (raw.reportId !== expectedReportId || raw.textHash !== expectedTextHash) {
      return null
    }
    return raw
  } catch {
    return null
  } finally {
    db?.close()
  }
}
