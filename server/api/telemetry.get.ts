import type { TelemetrySummary } from '../../shared/types/merapi'
import { getTelemetrySummary } from '../utils/telemetry'

export default defineEventHandler((): TelemetrySummary => {
  return getTelemetrySummary()
})
