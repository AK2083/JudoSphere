/**
 * Host known-fingerprint cache response builder (mirrors shared buildHostCacheStatus).
 */

import type { ReportIntakeHostCacheStatus, ReportIntakePersistSuccess } from './types.ts'

/** Builds the intake success payload for the host known-fingerprint cache. */
export function buildHostCacheStatus(
  success: ReportIntakePersistSuccess
): ReportIntakeHostCacheStatus {
  return {
    ok: true,
    outcome: success.outcome,
    event_id: success.event_id,
    fingerprint: success.fingerprint,
    occurrence_count: success.occurrence_count,
    status: success.status,
    remote_ref: success.remote_ref
  }
}
