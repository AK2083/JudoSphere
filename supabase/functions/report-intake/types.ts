/**
 * Domain types for report-intake (mirrors src/shared/lib/reportIntakeValidate type modules).
 */

export type JsonPrimitive = string | number | boolean | null
export type JsonObject = { readonly [key: string]: JsonValue }
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject

export const REPORT_WIRE_CONTRACT_VERSION_MIN = 1
export const REPORT_WIRE_FINGERPRINT_HEX_LENGTH = 64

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
  'invalid_user_notes'
] as const

export type ReportWireErrorCode = (typeof REPORT_WIRE_ERROR_CODES)[number]

export type ReportWirePayload = {
  contract_version: number
  event_id: string
  fingerprint: string
  occurrence: number
  log_excerpt: string
  app_version: string
  user_notes?: string
}

export type ReportWireRequiredField = keyof Omit<ReportWirePayload, 'user_notes'>

export type ReportWireValidationFailure = {
  ok: false
  error: string
  field?: string
}

export type ReportWireValidationSuccess = {
  ok: true
  payload: ReportWirePayload
}

export type ReportWireValidationResult = ReportWireValidationSuccess | ReportWireValidationFailure

export type ReportWireOptionalNotesSuccess = {
  ok: true
  value?: string
}

export type ReportWireOptionalNotesResult =
  ReportWireOptionalNotesSuccess | ReportWireValidationFailure

export const REPORT_FINGERPRINT_STATUSES = ['new', 'known', 'in_progress'] as const
export type ReportFingerprintStatus = (typeof REPORT_FINGERPRINT_STATUSES)[number]

export type ReportIntakeEventInsert = {
  event_id: string
  fingerprint: string
  occurrence: number
  contract_version: number
  log_excerpt: string
  app_version: string
  user_notes: string | null
}

export type ReportFingerprintAggregateExisting = {
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

export type ReportFingerprintAggregateUpsert = {
  fingerprint: string
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

export type ReportIntakePersistOutcome = 'inserted' | 'idempotent_replay'

export type ReportIntakePersistSuccess = {
  ok: true
  outcome: ReportIntakePersistOutcome
  event_id: string
  fingerprint: string
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}

export const REPORT_INTAKE_PERSIST_ERROR_CODES = ['service_role_missing', 'persist_failed'] as const

export type ReportIntakePersistErrorCode = (typeof REPORT_INTAKE_PERSIST_ERROR_CODES)[number]

export type ReportIntakePersistFailure = {
  ok: false
  error: ReportIntakePersistErrorCode
}

export type ReportIntakePersistResult = ReportIntakePersistSuccess | ReportIntakePersistFailure

export const REPORT_INTAKE_RATE_WINDOW_MS = 60_000
export const REPORT_INTAKE_RATE_MAX_REQUESTS = 20
export const REPORT_INTAKE_RATE_LIMITED_ERROR = 'rate_limited' as const

export type ReportIntakeRateGateAllow = {
  allow: true
  timestamps: number[]
}

export type ReportIntakeRateGateDeny = {
  allow: false
  error: typeof REPORT_INTAKE_RATE_LIMITED_ERROR
  retry_after_seconds: number
  timestamps: number[]
}

export type ReportIntakeRateGateDecision = ReportIntakeRateGateAllow | ReportIntakeRateGateDeny

export type ReportIntakeHostCacheStatus = {
  ok: true
  outcome: ReportIntakePersistOutcome
  event_id: string
  fingerprint: string
  occurrence_count: number
  status: ReportFingerprintStatus
  remote_ref: string | null
}
