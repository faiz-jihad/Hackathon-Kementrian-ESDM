export type AccessibilityMode = 'tuli' | 'netra'

export type ActivityLevel = 1 | 2 | 3 | 4

export type DataOrigin = 'online' | 'offline-cache' | 'offline-simulation'

export type PointIcon = 'volcano' | 'activity' | 'wind' | 'shield' | 'info'

export interface TechnicalNarration {
  visual: string
  visualOther: string
  climatology: string
  seismicity: string[]
  fullOfficialText: string
}

export interface OfficialMerapiReport {
  reportId: string
  noticeNumber: string
  volcanoCode: string
  volcanoName: string
  activityLevel: ActivityLevel
  activityStatusLabel: string
  hazardPotential: string
  recommendations: string
  sourceLabel: string
  disclaimer: string
  reportDate: string
  reportTimeWib: string
  reportPublishedAtIso: string
  reporter: string
  officialShareUrl: string
  technicalNarration: TechnicalNarration
}

export interface SimplifiedPoint {
  icon: PointIcon
  label: string
  text: string
}

export type ExplanationSource = 'ai' | 'fallback-template' | 'simulation-template'

export type GuidanceSource = 'ai' | 'official-fallback' | 'simulation-template'

export interface SimplifiedGuidance {
  source: GuidanceSource
  notice: string | null
  points: SimplifiedPoint[]
}

export interface SimplifiedExplanation {
  reportId: string
  source: ExplanationSource
  fallbackReason: string | null
  notice: string | null
  guidance: SimplifiedGuidance
  points: SimplifiedPoint[]
  generatedAtIso: string
}

export interface MerapiReportBundle {
  origin: DataOrigin
  official: OfficialMerapiReport
  explanation: SimplifiedExplanation
  syncedAtIso: string
  isStale: boolean
}

export interface MerapiReportApiResponse {
  status: 'ok' | 'unchanged'
  official: OfficialMerapiReport
  explanation?: SimplifiedExplanation
  skipAi?: boolean
  syncedAtIso: string
}

export type WmsLayerKey = 'pmbgi:KRB_GA_2023_KSP' | 'pmbgi:ga_rek'

export interface WmsLayerOption {
  key: WmsLayerKey
  label: string
  description: string
}

export interface WmsMetaResponse {
  sourceLabel: string
  disclaimer: string
  zoom: number
  grid: {
    minX: number
    maxX: number
    minY: number
    maxY: number
    centerX: number
    centerY: number
    tileSize: number
  }
  layers: WmsLayerOption[]
  cacheTtlHours: number
  lastUpdatedIso: string | null
  lastUpdatedWib: string | null
  expiresAtIso: string | null
  isExpired: boolean
}

export type EdgeTtsVoiceId = 'id-ID-GadisNeural' | 'id-ID-ArdiNeural'

export interface MerapiTtsRequestPayload {
  text: string
  voice?: EdgeTtsVoiceId
  reportId?: string
}

export type TelemetryEventPayload =
  | { type: 'mode_select'; mode: AccessibilityMode }
  | { type: 'connection_access'; origin: DataOrigin }
  | { type: 'ai_outcome'; outcome: 'success' | 'fallback' | 'cacheHit' }

export interface TelemetrySummary {
  modeSelections: Record<AccessibilityMode, number>
  connectionSources: {
    online: number
    offlineCache: number
    offlineSimulation: number
  }
  aiOutcomes: {
    success: number
    fallback: number
    cacheHit: number
  }
  updatedAtIso: string
}
