export type BisindoValidationStatus =
  | 'draft'
  | 'awaiting_review'
  | 'approved'
  | 'rejected'
  | 'needs_revision'

export interface BisindoValidationChecklist {
  meaningAccuracy: boolean
  handshape: boolean
  handMovement: boolean
  handOrientation: boolean
  location: boolean
  facialExpression: boolean
  naturalness: boolean
  regionalVariation: boolean
  subtitleSynchronization: boolean
}

export interface BisindoValidatorMetadata {
  name: string
  role: string
  reviewedAt: string
  notes?: string
}

export interface BisindoNonManualMarkers {
  facialExpression: string
  headMovement: string
  mouthPattern?: string
  eyebrowState?: string
  morphTargets?: Record<string, number>
}

export interface BisindoRevisionEntry {
  version: number
  timestamp: string
  action: 'created' | 'updated' | 'approved' | 'rejected' | 'status_changed'
  actor: string
  status_after: BisindoValidationStatus
  comment: string
}

export interface BisindoGestureEntry {
  id: string
  concept_id: string
  phrase: string
  meaning: string
  language: 'BISINDO'
  region: string
  regional_variant: string
  gloss_sequence: string[]
  non_manual_markers: BisindoNonManualMarkers
  animation: string | null
  durationSeconds: number
  orderHint: number
  subtitle: string
  validation_status: BisindoValidationStatus
  validator: BisindoValidatorMetadata | null
  review_comments: string
  checklist: BisindoValidationChecklist
  reference_video: string | null
  license: string
  attribution: string
  version: number
  allow_phrase_level: boolean
  revision_history: BisindoRevisionEntry[]
}

export interface BisindoApprovedClip {
  id: string
  concept_id?: string
  phrase: string
  animation: string
  durationSeconds: number
  order: number
  subtitle: string
  non_manual_markers?: BisindoNonManualMarkers
  regional_variant?: string
}

export interface BisindoUnavailablePhrase {
  concept_id?: string
  phrase: string
  subtitle: string
  validation_status: BisindoValidationStatus
  reason: string
  reference_video?: string | null
}

export interface BisindoSequenceSegment {
  id: string
  concept_id?: string
  phrase: string
  animation: string | null
  durationSeconds: number
  order: number
  subtitle: string
  validation_status: BisindoValidationStatus
  isValidated: boolean
  non_manual_markers?: BisindoNonManualMarkers
  regional_variant?: string
}

export interface BisindoSequenceMapping {
  reportId: string
  avatarModelUrl: string | null
  approvedClips: BisindoApprovedClip[]
  sequenceSegments: BisindoSequenceSegment[]
  unavailablePhrases: BisindoUnavailablePhrase[]
  hasValidatedSequence: boolean
  statusSummaryText: string
}

export interface BisindoGesturesApiResponse {
  library: BisindoGestureEntry[]
  mapping: BisindoSequenceMapping
}
