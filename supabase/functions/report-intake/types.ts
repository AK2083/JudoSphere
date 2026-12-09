/**
 * Domain types for report-intake (mirrors src/shared/lib/reportIntakeValidate type modules).
 */

export type JsonPrimitive = string | number | boolean | null
export type JsonObject = { readonly [key: string]: JsonValue }
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject

export const REPORT_WIRE_CONTRACT_VERSION_MIN = 1
export const REPORT_WIRE_CONTRACT_VERSION_CURRENT = 2
export const REPORT_WIRE_FINGERPRINT_HEX_LENGTH = 64

export const REPORT_WIRE_KINDS = ['bug', 'feature_request'] as const
export type ReportWireKind = (typeof REPORT_WIRE_KINDS)[number]

export const REPORT_WIRE_FEATURE_IMPORTANCE = ['nice_to_have', 'event_blocking'] as const
export type ReportWireFeatureImportance = (typeof REPORT_WIRE_FEATURE_IMPORTANCE)[number]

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
  'invalid_report_kind',
  'invalid_kind',
  'invalid_title',
  'invalid_problem',
  'invalid_desired_outcome',
  'invalid_use_case',
  'invalid_workaround',
  'invalid_importance'
] as const

export type ReportWireErrorCode = (typeof REPORT_WIRE_ERROR_CODES)[number]

export type ReportWireReportKind = 'crash' | 'error' | 'feedback'

export type ReportWireCommonFields = {
  contract_version: number
  event_id: string
  app_version: string
  user_notes?: string
}

export type ReportWireBugPayload = ReportWireCommonFields & {
  kind: 'bug'
  fingerprint: string
  occurrence: number
  log_excerpt: string
  report_kind?: ReportWireReportKind
}

export type ReportWireFeatureRequestPayload = ReportWireCommonFields & {
  kind: 'feature_request'
  title: string
  problem: string
  desired_outcome: string
  use_case: string
  workaround?: string
  importance?: ReportWireFeatureImportance
  fingerprint?: string
  occurrence?: number
  log_excerpt?: string
}

export type ReportWirePayload = ReportWireBugPayload | ReportWireFeatureRequestPayload

export type ReportWireRequiredField = 'contract_version' | 'event_id' | 'app_version'

export function isReportWireBugPayload(
  payload: ReportWirePayload
): payload is ReportWireBugPayload {
  return payload.kind === 'bug'
}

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
  intake_kind: 'bug'
  fingerprint: string
  occurrence: number
  contract_version: number
  log_excerpt: string
  app_version: string
  user_notes: string | null
}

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

export type GitHubFeatureIssueDraft = {
  title: string
  body: string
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

/** Stable error codes when resolving GitHub gate config from env. */
export const GITHUB_GATE_CONFIG_ERROR_CODES = [
  'github_token_missing',
  'github_repository_missing',
  'github_repository_invalid'
] as const

/** One of {@link GITHUB_GATE_CONFIG_ERROR_CODES}. */
export type GitHubGateConfigErrorCode = (typeof GITHUB_GATE_CONFIG_ERROR_CODES)[number]

/** Resolved server-only GitHub gate credentials and target repo. */
export type GitHubGateConfig = {
  token: string
  owner: string
  repo: string
  apiBaseUrl: string
}

/** Successful GitHub gate config resolution. */
export type GitHubGateConfigSuccess = {
  ok: true
  config: GitHubGateConfig
}

/** Failed GitHub gate config resolution (token never included). */
export type GitHubGateConfigFailure = {
  ok: false
  error: GitHubGateConfigErrorCode
}

/** Discriminated result of resolving GitHub gate config. */
export type GitHubGateConfigResult = GitHubGateConfigSuccess | GitHubGateConfigFailure

/** Minimal env bag for resolving gate config (Deno.env or test doubles). */
export type GitHubGateEnv = Readonly<{ [key: string]: string | undefined }>

/** Privacy-minimized GitHub issue draft produced for unmapped fingerprints. */
export type GitHubIssueDraft = {
  title: string
  body: string
  /** Resolved Bug severity for the GitHub Severity field (not body markdown). */
  severity: 'Low' | 'Medium' | 'High' | 'Critical'
}

/** Stable error codes for GitHub Issues create failures. */
export const GITHUB_ISSUE_CREATE_ERROR_CODES = [
  'github_create_failed',
  'github_create_invalid_response'
] as const

/** One of {@link GITHUB_ISSUE_CREATE_ERROR_CODES}. */
export type GitHubIssueCreateErrorCode = (typeof GITHUB_ISSUE_CREATE_ERROR_CODES)[number]

/** Default window for issue-create burst limiting (Task #164). */
export const GITHUB_ISSUE_CREATE_RATE_WINDOW_MS = 60_000

/** Max new GitHub issues allowed inside the window. */
export const GITHUB_ISSUE_CREATE_RATE_MAX = 5

/** Error code when the issue-create burst budget is exhausted. */
export const GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR = 'github_create_rate_limited' as const

/** Allow decision from the issue-create burst gate. */
export type GitHubIssueCreateRateGateAllow = {
  allow: true
  timestamps: number[]
}

/** Deny decision when the issue-create burst budget is exhausted. */
export type GitHubIssueCreateRateGateDeny = {
  allow: false
  error: typeof GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR
  retry_after_seconds: number
  timestamps: number[]
}

/** Discriminated allow/deny result for GitHub issue-create burst limiting. */
export type GitHubIssueCreateRateGateDecision =
  GitHubIssueCreateRateGateAllow | GitHubIssueCreateRateGateDeny
