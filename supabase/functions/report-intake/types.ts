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
