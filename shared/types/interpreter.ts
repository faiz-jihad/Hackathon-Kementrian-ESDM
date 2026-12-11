import type { BisindoNonManualMarkers, BisindoValidationStatus } from './bisindo'
import type { DataSourceMode, OfficialMerapiReport } from './merapi'

export type SemanticMessagePriority = 'critical' | 'high' | 'normal' | 'low'

export interface SemanticMessageItem {
  concept_id: string
  meaning: string
  priority: SemanticMessagePriority
}

export interface SemanticInterpretationPayload {
  volcano: string
  official_status: {
    value: string
    level: 1 | 2 | 3 | 4
    activity_status_label: string
    source_verified: boolean
  }
  report_time: string | null
  summary_id: string
  semantic_messages: SemanticMessageItem[]
  recommendations: string[]
  unsupported_concepts: string[]
  source_report_id: string | null
  source_url: string
  source_attribution: string
  validation_status: 'verified' | 'fallback' | 'pending'
  interpreter_mode: 'ollama' | 'fallback'
  model_used: string | null
  guardrail_notes: string[]
  generated_at: string
}

export interface NormalizedMagmaSnapshot {
  volcano: string
  alert_level: 1 | 2 | 3 | 4
  alert_keyword: 'NORMAL' | 'WASPADA' | 'SIAGA' | 'AWAS'
  activity_status_label: string
  report_date: string
  report_time: string
  volcanic_activity: string
  observation_data: {
    visual: string
    visual_other: string
    climatology: string
    seismic: string[]
    hazard_potential: string
  }
  official_recommendations: string[]
  source_url: string
  source_report_id: string
  source_attribution: string
}

export interface ComposedPlaybackClip {
  order: number
  concept_id: string
  dictionary_entry_id: string
  phrase: string
  meaning: string
  regional_variant: string
  gloss_sequence: string[]
  non_manual_markers: BisindoNonManualMarkers
  animation: string
  reference_video: string
  subtitle: string
  durationSeconds: number
  startAtSeconds: number
  endAtSeconds: number
  transitionInSeconds: number
  neutralGapSeconds: number
  allow_phrase_level: boolean
  version: number
}

export interface ComposedFallbackItem {
  order: number
  concept_id: string
  meaning: string
  priority: SemanticMessagePriority
  validation_status: BisindoValidationStatus | 'missing'
  regional_variant: string
  reference_video: string | null
  reason: string
}

export interface ComposedBisindoSequence {
  sequence_id: string
  report_id: string
  source_report_id: string | null
  avatar_model_url: string
  regional_variant: string
  total_duration_seconds: number
  has_approved_playback: boolean
  is_fully_covered: boolean
  status_summary: string
  playback_queue: ComposedPlaybackClip[]
  fallback_concepts: ComposedFallbackItem[]
  conflict_warnings: string[]
  composed_at: string
}

export interface OllamaHealthStatus {
  reachable: boolean
  base_url: string
  configured_model: string
  active_model: string | null
  installed_models: string[]
  timeout_ms: number
  version: string | null
  error: string | null
}

export interface InterpreterStatusResponse {
  ollama: OllamaHealthStatus
  magma: {
    data_mode_ready: boolean
    last_sync_at: string | null
    last_sync_status: string
    cached_report_count: number
  }
  dictionary: {
    total_entries: number
    approved_entries: number
    draft_entries: number
    regional_variants: string[]
  }
  sequences_cached: number
}

export interface InterpretReportResponse {
  magma_source: {
    data_mode: DataSourceMode
    fetched_at: string
    normalized: NormalizedMagmaSnapshot
    original_report: OfficialMerapiReport
  }
  interpretation: SemanticInterpretationPayload
  sequence: ComposedBisindoSequence
}
