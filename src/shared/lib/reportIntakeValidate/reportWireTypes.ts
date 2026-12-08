/**
 * Upload-contract wire types and validate outcomes for report intake.
 */

/** Minimum accepted `contract_version` (schema + upload contract). */
export const REPORT_WIRE_CONTRACT_VERSION_MIN = 1

/** SHA-256 hex digest length produced by the host fingerprint helper. */
export const REPORT_WIRE_FINGERPRINT_HEX_LENGTH = 64

/** Stable error codes returned by the Edge Function validate path. */
export const REPORT_WIRE_ERROR_CODES = [
  'method_not_allowed',
  'invalid_json',
  'invalid_body',
  'invalid_contract_version',
  'invalid_event_id',
  'invalid_fingerprint',
  'invalid_occurrence',
  'invalid_log_excerpt',
  'invalid_app_version',
  'invalid_user_notes',
  'invalid_report_kind'
] as const

/** One of {@link REPORT_WIRE_ERROR_CODES}. */
export type ReportWireErrorCode = (typeof REPORT_WIRE_ERROR_CODES)[number]

/** Optional intake classification for severity (crash | error | feedback). */
export type ReportWireReportKind = 'crash' | 'error' | 'feedback'

/** Normalized wire payload after successful validation. */
export type ReportWirePayload = {
  contract_version: number
  event_id: string
  fingerprint: string
  occurrence: number
  log_excerpt: string
  app_version: string
  user_notes?: string
  /** Optional; when omitted the GitHub gate infers from `log_excerpt`. */
  report_kind?: ReportWireReportKind
}

/** Required wire fields (everything except optional notes / report_kind). */
export type ReportWireRequiredField = keyof Omit<ReportWirePayload, 'user_notes' | 'report_kind'>

/** Failed validation result (HTTP 4xx, no side effects). */
export type ReportWireValidationFailure = {
  ok: false
  error: ReportWireErrorCode
  field?: string
}

/** Successful validation result. */
export type ReportWireValidationSuccess = {
  ok: true
  payload: ReportWirePayload
}

/** Discriminated result of validating a parsed JSON body. */
export type ReportWireValidationResult = ReportWireValidationSuccess | ReportWireValidationFailure

/** Successful optional-notes parse (blank / omitted → no value). */
export type ReportWireOptionalNotesSuccess = {
  ok: true
  value?: string
}

/** Result of parsing optional `user_notes`. */
export type ReportWireOptionalNotesResult =
  ReportWireOptionalNotesSuccess | ReportWireValidationFailure
