import type { InterpreterStatusResponse } from '../../../shared/types/interpreter'
import { defaultBisindoDictionary } from '../../utils/bisindoDictionary'
import { getCachedSequenceCount } from '../../utils/gestureComposer'
import { getAdminStatusSummary } from '../../utils/magma'
import { inspectOllamaHealth } from '../../utils/ollama'

export default defineEventHandler(async (): Promise<InterpreterStatusResponse> => {
  const [ollama, magmaSummary] = await Promise.all([
    inspectOllamaHealth(),
    Promise.resolve(getAdminStatusSummary()),
  ])

  const entries = defaultBisindoDictionary.list()
  const approvedCount = entries.filter((e) => e.validation_status === 'approved').length
  const draftCount = entries.filter((e) => e.validation_status !== 'approved').length
  const regionalVariants = Array.from(
    new Set(entries.map((e) => e.regional_variant).filter(Boolean))
  )

  return {
    ollama: {
      ...ollama,
      // Never expose internal Ollama host/port to public browser responses
      base_url: 'server-private',
    },
    magma: {
      data_mode_ready: magmaSummary.magmaConfigured || magmaSummary.cachedReportCount > 0,
      last_sync_at: magmaSummary.lastSyncAt,
      last_sync_status: magmaSummary.lastSyncStatus,
      cached_report_count: magmaSummary.cachedReportCount,
    },
    dictionary: {
      total_entries: entries.length,
      approved_entries: approvedCount,
      draft_entries: draftCount,
      regional_variants: regionalVariants,
    },
    sequences_cached: getCachedSequenceCount(),
  }
})
