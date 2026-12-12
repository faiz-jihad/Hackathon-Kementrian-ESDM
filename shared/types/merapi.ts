export type AccessibilityMode = 'tuli' | 'netra' | 'standard'
export type FontScaleOption = 'normal' | 'large' | 'xlarge'
export type DataSourceMode = 'live' | 'cache' | 'simulation'

export interface AccessibilitySettings {
  mode: AccessibilityMode
  modeSelected: boolean
  fontScale: FontScaleOption
  highContrast: boolean
  textSpacing: boolean
  reduceMotion: boolean
  ttsEnabled: boolean
  ttsRate: 'normal' | 'slow'
  captionsEnabled: boolean
  bisindoPreferred: boolean
}

export interface BisindoSubtitleCue {
  startSeconds: number
  endSeconds: number
  text: string
}

export interface BisindoVideoAsset {
  videoUrl: string
  posterUrl?: string | null
  captionsVttUrl?: string | null
  interpreterName: string
  verifiedHumanInterpreter: boolean
  framingNote?: string
  backgroundNote?: string
  subtitles?: BisindoSubtitleCue[]
}

export interface OfficialMerapiReport {
  id: string
  noticenumber: string
  volcanoName: 'Gunung Merapi'
  volcanoCode: 'MER'
  region: string
  elevationMeters: number
  activityLevel: 1 | 2 | 3 | 4
  activityStatus: string
  reportDate: string
  periodLabel: string
  publishedAtWib: string
  author: string
  visualSummary: string
  visualOther: string
  climatologySummary: string
  seismicSummary: string[]
  hazardPotential: string
  officialRecommendations: string[]
  officialUrl: string
  photoUrl: string | null
  bisindoVideo?: BisindoVideoAsset | null
  sourceAttribution: 'MAGMA Indonesia, PVMBG'
  disclaimer: string
}

export interface AiExplanationPayload {
  reportId: string
  mode: 'ai' | 'fallback' | 'simulation'
  label: 'Penjelasan AI — Bukan Informasi Resmi' | 'Ringkasan Sederhana (Template Resmi)'
  disclaimer: string
  apaYangTerjadi: string
  apaArtinya: string
  apaYangPerluDipahami: string
  rekomendasiResmi: string
  points: string[]
  glossary: Array<{ term: string; meaning: string }>
  generatedAt: string
}

export interface ReportBundle {
  report: OfficialMerapiReport
  explanation: AiExplanationPayload | null
  dataMode: DataSourceMode
  fetchedAt: string
}

export interface SavedReportRecord {
  id: string
  report: OfficialMerapiReport
  explanation: AiExplanationPayload | null
  savedAt: string
}

export interface AdminStatusSummary {
  magmaConfigured: boolean
  tokenPresent: boolean
  tokenExpiresAt: string
  cacheHit: boolean
  lastSyncAt: string | null
  lastSyncStatus: 'ok' | 'fallback' | 'error' | 'idle'
  lastSyncMessage: string
  cachedReportCount: number
  aiProviderConfigured: boolean
  aiProviderLabel?: string
  aiLastStatus: 'validated' | 'fallback' | 'idle'
  recentLogs: Array<{
    timestamp: string
    event: string
    status: 'ok' | 'warn' | 'error'
    detail: string
  }>
}

export type VoiceAssistantState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error'

export interface VoiceAnswerPayload {
  question: string
  title: string
  answerText: string
  spokenText: string
  action?: 'answer' | 'read_full_report'
  officialStatus: string
  sourceLabel: string
  publishedAtWib: string
  dataFreshnessNote: string
  groundedMode: 'official_template' | 'ai_validated'
}
