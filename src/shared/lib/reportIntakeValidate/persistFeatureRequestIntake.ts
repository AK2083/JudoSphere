/**
 * Pure helpers for feature-request intake persist (Feature #143 / Task #178).
 * No fingerprint catalog fold — mapping is per `event_id` on the receipt row.
 */

import type { ReportIntakePersistSuccess } from './reportIntakePersistTypes'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

/** Row shape written to `report_intake_events` for `kind=feature_request`. */
export type ReportFeatureRequestEventInsert = {
  event_id: string
  intake_kind: 'feature_request'
  fingerprint: string
  occurrence: number
  contract_version: number
  log_excerpt: string
  app_version: string
  user_notes: string | null
  title: string
  problem: string
  desired_outcome: string
  use_case: string
  workaround: string | null
  importance: string | null
  remote_ref: string | null
}

/**
 * Stable synthetic fingerprint for feature receipts (host-cache + NOT NULL column).
 * Hex-shaped so it never collides with the `fr_` prefix space; not used for bug fold.
 *
 * @param eventId - Upload-contract `event_id` (UUID)
 * @returns 64-char lowercase hex string derived from the event id
 */
export function featureRequestSyntheticFingerprint(eventId: string): string {
  const hex = eventId.replace(/-/g, '').toLowerCase()
  return `fe${hex}${'0'.repeat(64)}`.slice(0, 64)
}

/**
 * Maps a validated feature-request wire payload to an intake-events insert row.
 *
 * @param payload - Validated `kind=feature_request` upload-contract payload
 * @returns Insert row for `report_intake_events` (no aggregates upsert)
 */
export function buildFeatureRequestEventInsert(
  payload: ReportWireFeatureRequestPayload
): ReportFeatureRequestEventInsert {
  return {
    event_id: payload.event_id,
    intake_kind: 'feature_request',
    fingerprint: featureRequestSyntheticFingerprint(payload.event_id),
    occurrence: 1,
    contract_version: payload.contract_version,
    log_excerpt: '{}',
    app_version: payload.app_version,
    user_notes: payload.user_notes ?? null,
    title: payload.title,
    problem: payload.problem,
    desired_outcome: payload.desired_outcome,
    use_case: payload.use_case,
    workaround: payload.workaround ?? null,
    importance: payload.importance ?? null,
    remote_ref: null
  }
}

/**
 * Builds the host-cache success shape for a feature-request receipt.
 *
 * @param outcome - Insert vs idempotent replay
 * @param payload - Validated feature-request payload
 * @param remoteRef - Per-event GitHub issue number string when mapped
 * @returns Persist success fields (synthetic fingerprint; occurrence always 1)
 */
export function featureRequestHostCacheSuccess(
  outcome: ReportIntakePersistSuccess['outcome'],
  payload: ReportWireFeatureRequestPayload,
  remoteRef: string | null
): ReportIntakePersistSuccess {
  return {
    ok: true,
    outcome,
    event_id: payload.event_id,
    fingerprint: featureRequestSyntheticFingerprint(payload.event_id),
    occurrence_count: 1,
    status: remoteRef ? 'known' : 'new',
    remote_ref: remoteRef
  }
}
