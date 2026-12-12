import { EMPTY_OPTIONAL_TEXT } from '../../shared/constants/merapi.ts'
import type {
  ActivityLevel,
  MerapiReportBundle,
  SimplifiedExplanation
} from '../../shared/types/merapi'

export const LEVEL_ICON: Record<ActivityLevel, string> = {
  1: 'bi-check-circle-fill',
  2: 'bi-exclamation-circle-fill',
  3: 'bi-exclamation-triangle-fill',
  4: 'bi-shield-fill-exclamation'
}

export function hasSimplifiedGuidancePoints(explanation: SimplifiedExplanation): boolean {
  return (
    explanation.guidance.source !== 'official-fallback' &&
    explanation.guidance.points.length > 0
  )
}

/** Derive shared CSS classes, icon, presentation flags, and recommendation lines for report views. */
export function useOfficialReportPresentation(getBundle: () => MerapiReportBundle) {
  const statusClass = computed(() => `merapi-level-${getBundle().official.activityLevel}`)
  const statusIcon = computed(() => LEVEL_ICON[getBundle().official.activityLevel])
  const hasReporter = computed(() => {
    const reporter = getBundle().official.reporter?.trim()
    return Boolean(reporter && reporter !== EMPTY_OPTIONAL_TEXT)
  })
  const hasHazardPotential = computed(() => {
    const hazard = getBundle().official.hazardPotential?.trim()
    return Boolean(hazard && hazard !== EMPTY_OPTIONAL_TEXT)
  })
  const hasSimplifiedGuidance = computed(() =>
    hasSimplifiedGuidancePoints(getBundle().explanation)
  )
  const recommendationLines = computed(() =>
    getBundle()
      .official.recommendations.split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  )

  return {
    statusClass,
    statusIcon,
    hasReporter,
    hasHazardPotential,
    hasSimplifiedGuidance,
    recommendationLines
  }
}
