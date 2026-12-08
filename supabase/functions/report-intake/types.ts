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

/** Edge/server env key for the GitHub bot/token (Feature #138 / Task #161). */
export const GITHUB_GATE_TOKEN_ENV = 'GITHUB_TOKEN' as const

/** Edge/server env key for `owner/repo` of the issues target. */
export const GITHUB_GATE_REPOSITORY_ENV = 'GITHUB_REPOSITORY' as const

/** Optional Edge/server env key to override the GitHub API base URL. */
export const GITHUB_GATE_API_BASE_URL_ENV = 'GITHUB_API_BASE_URL' as const

/** Default public GitHub REST API base. */
export const GITHUB_GATE_DEFAULT_API_BASE_URL = 'https://api.github.com' as const

/** GitHub REST API version header value. */
export const GITHUB_GATE_API_VERSION = '2022-11-28' as const

export const GITHUB_GATE_CONFIG_ERROR_CODES = [
  'github_token_missing',
  'github_repository_missing',
  'github_repository_invalid'
] as const

export type GitHubGateConfigErrorCode = (typeof GITHUB_GATE_CONFIG_ERROR_CODES)[number]

export type GitHubGateConfig = {
  token: string
  owner: string
  repo: string
  apiBaseUrl: string
}

export type GitHubGateConfigSuccess = {
  ok: true
  config: GitHubGateConfig
}

export type GitHubGateConfigFailure = {
  ok: false
  error: GitHubGateConfigErrorCode
}

export type GitHubGateConfigResult = GitHubGateConfigSuccess | GitHubGateConfigFailure

export type GitHubGateEnv = Readonly<{ [key: string]: string | undefined }>

export type GitHubIssueDraft = {
  title: string
  body: string
}

export const GITHUB_ISSUE_CREATE_ERROR_CODES = [
  'github_create_failed',
  'github_create_invalid_response'
] as const

export type GitHubIssueCreateErrorCode = (typeof GITHUB_ISSUE_CREATE_ERROR_CODES)[number]

/** Default window for issue-create burst limiting (Task #164). */
export const GITHUB_ISSUE_CREATE_RATE_WINDOW_MS = 60_000

/** Max new GitHub issues allowed inside the window. */
export const GITHUB_ISSUE_CREATE_RATE_MAX = 5

export const GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR = 'github_create_rate_limited' as const

export type GitHubIssueCreateRateGateAllow = {
  allow: true
  timestamps: number[]
}

export type GitHubIssueCreateRateGateDeny = {
  allow: false
  error: typeof GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR
  retry_after_seconds: number
  timestamps: number[]
}

export type GitHubIssueCreateRateGateDecision =
  GitHubIssueCreateRateGateAllow | GitHubIssueCreateRateGateDeny
