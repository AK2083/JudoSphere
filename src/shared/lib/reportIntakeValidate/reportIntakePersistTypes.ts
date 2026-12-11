/**
 * Persist / fold types for report intake (Feature #136 / Task #151).
 */

/** Catalog status values aligned with host SQLite + schema check. */
export const REPORT_FINGERPRINT_STATUSES = ['new', 'known', 'in_progress'] as const

/** One catalog status string. */
export type ReportFingerprintStatus = (typeof REPORT_FINGERPRINT_STATUSES)[number]

/** Row shape written to `report_intake_events` for bug receipts (no server-generated columns). */
export type ReportIntakeEventInsert = {
  event_id: string
  intake_kind: 'bug'
  fingerprint: string
  occurrence: number
  contract_version: number
  log_excerpt: string
  app_version: string
  user_notes: string | null
}

/** Existing catalog fields needed to fold a new receipt. */
export type ReportFingerprintAggregateExisting = {
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

/** Row shape upserted into `report_fingerprint_aggregates`. */
export type ReportFingerprintAggregateUpsert = {
  fingerprint: string
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

/** Persist path completed without writing a second receipt. */
export type ReportIntakePersistOutcome = 'inserted' | 'idempotent_replay'

/** Successful persist / fold result (no secrets; host-cache fields included). */
export type ReportIntakePersistSuccess = {
  ok: true
  outcome: ReportIntakePersistOutcome
  event_id: string
  fingerprint: string
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

/** Stable persist error codes (never include service-role material). */
export const REPORT_INTAKE_PERSIST_ERROR_CODES = ['service_role_missing', 'persist_failed'] as const

/** One of {@link REPORT_INTAKE_PERSIST_ERROR_CODES}. */
export type ReportIntakePersistErrorCode = (typeof REPORT_INTAKE_PERSIST_ERROR_CODES)[number]

/** Failed persist result. */
export type ReportIntakePersistFailure = {
  ok: false
  error: ReportIntakePersistErrorCode
}

/** Discriminated persist result. */
export type ReportIntakePersistResult = ReportIntakePersistSuccess | ReportIntakePersistFailure
