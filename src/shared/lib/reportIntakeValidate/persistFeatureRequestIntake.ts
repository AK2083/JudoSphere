/**
 * Pure helpers for feature-request intake persist.
 * No fingerprint catalog fold — mapping is per `event_id` on the receipt row.
 */

import { sanitizeLogTextForClient } from '@shared/lib/logRedact/sanitizeLogTextForClient'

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
  description: string
  remote_ref: string | null
}

/**
 * Stable synthetic fingerprint for feature receipts (host-cache + NOT NULL column).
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
    user_notes:
      payload.user_notes === undefined ? null : sanitizeLogTextForClient(payload.user_notes),
    title: sanitizeLogTextForClient(payload.title),
    description: sanitizeLogTextForClient(payload.description),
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
