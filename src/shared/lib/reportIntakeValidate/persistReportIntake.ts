/**
 * Pure persist/fold helpers for report intake (no I/O, no secrets).
 * Deno Edge Function performs the service-role writes.
 */

import {
  sanitizeLogTextForClient,
  sanitizeStructuredExtractForClient
} from '@shared/lib/logRedact/sanitizeLogTextForClient'

import type {
  ReportFingerprintAggregateExisting,
  ReportFingerprintAggregateUpsert,
  ReportIntakeEventInsert
} from './reportIntakePersistTypes'
import type { ReportWireBugPayload } from './reportWireTypes'

/**
 * Folds an incoming wire occurrence into the catalog count.
 * New fingerprints start from the incoming value; retries must not call this again.
 *
 * @param existingCount - Current catalog `occurrence_count`, or null when absent
 * @param incomingOccurrence - Wire `occurrence` from a newly accepted receipt
 * @returns Folded non-negative occurrence count
 */
export function foldOccurrenceCount(
  existingCount: number | null | undefined,
  incomingOccurrence: number
): number {
  const base = existingCount ?? 0
  return base + incomingOccurrence
}

/**
 * Maps a validated bug wire payload to an intake-events insert row.
 *
 * @param payload - Validated `kind=bug` upload-contract payload
 * @returns Insert row for `report_intake_events`
 */
export function buildReportIntakeEventInsert(
  payload: ReportWireBugPayload
): ReportIntakeEventInsert {
  return {
    event_id: payload.event_id,
    intake_kind: 'bug',
    fingerprint: payload.fingerprint,
    occurrence: payload.occurrence,
    contract_version: payload.contract_version,
    log_excerpt: sanitizeStructuredExtractForClient(payload.log_excerpt),
    app_version: payload.app_version,
    user_notes:
      payload.user_notes === undefined ? null : sanitizeLogTextForClient(payload.user_notes)
  }
}

/**
 * Builds the catalog upsert after a newly inserted receipt.
 *
 * @param payload - Validated `kind=bug` upload-contract payload
 * @param existing - Current catalog row, or null when the fingerprint is new
 * @returns Upsert row for `report_fingerprint_aggregates`
 */
export function buildFingerprintAggregateUpsert(
  payload: ReportWireBugPayload,
  existing: ReportFingerprintAggregateExisting | null
): ReportFingerprintAggregateUpsert {
  return {
    fingerprint: payload.fingerprint,
    occurrence_count: foldOccurrenceCount(existing?.occurrence_count, payload.occurrence),
    status: existing?.status ?? 'new',
    remote_ref: existing?.remote_ref ?? null
  }
}
