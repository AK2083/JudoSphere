/**
 * Pure fold helpers (mirrors src/shared/lib/reportIntakeValidate/persistReportIntake.ts).
 */

import { sanitizeLogText, sanitizeStructuredExtract } from './sanitize.ts'
import type {
  ReportFingerprintAggregateExisting,
  ReportFingerprintAggregateUpsert,
  ReportIntakeEventInsert,
  ReportWireBugPayload
} from './types.ts'

/** Folds an incoming wire occurrence into the catalog count. */
export function foldOccurrenceCount(
  existingCount: number | null | undefined,
  incomingOccurrence: number
): number {
  const base = existingCount ?? 0
  return base + incomingOccurrence
}

/** Maps a validated wire payload to an intake-events insert row. */
export function buildReportIntakeEventInsert(
  payload: ReportWireBugPayload
): ReportIntakeEventInsert {
  return {
    event_id: payload.event_id,
    intake_kind: 'bug',
    fingerprint: payload.fingerprint,
    occurrence: payload.occurrence,
    contract_version: payload.contract_version,
    log_excerpt: sanitizeStructuredExtract(payload.log_excerpt),
    app_version: payload.app_version,
    user_notes: payload.user_notes === undefined ? null : sanitizeLogText(payload.user_notes)
  }
}

/** Builds the catalog upsert after a newly inserted receipt. */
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
