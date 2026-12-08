/**
 * Builds the intake success payload for the host known-fingerprint cache (Task #152).
 */

import type { ReportIntakePersistSuccess } from './reportIntakePersistTypes'

/** Wire JSON returned to the hall host after successful intake. */
export type ReportIntakeHostCacheStatus = {
  ok: true
  outcome: ReportIntakePersistSuccess['outcome']
  event_id: string
  fingerprint: string
  occurrence_count: number
  status: ReportIntakePersistSuccess['status']
  remote_ref: string | null
}

/**
 * Maps a persist success into the host known-fingerprint cache response shape.
 *
 * @param success - Persist success including catalog status fields
 * @returns Host-cache-ready response body (no secrets)
 */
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
