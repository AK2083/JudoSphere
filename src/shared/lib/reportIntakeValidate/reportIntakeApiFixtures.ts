/**
 * Documented API fixtures for report-intake validate / fold / reject paths (Task #153).
 * Used by Vitest; Deno Edge twins stay aligned via reportIntakeValidateDocs boundary checks.
 */

import type { JsonValue } from './jsonValue'
import type { ReportFingerprintAggregateExisting } from './reportIntakePersistTypes'
import type { ReportWireBugPayload } from './reportWireTypes'

/** Stable sample event id (UUID) for fixtures. */
export const REPORT_INTAKE_FIXTURE_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000'

/** Stable sample SHA-256 fingerprint for fixtures. */
export const REPORT_INTAKE_FIXTURE_FINGERPRINT =
  'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988'

/** Happy-path bug wire body matching the published upload contract. */
export const REPORT_INTAKE_VALID_WIRE_BODY: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: REPORT_INTAKE_FIXTURE_EVENT_ID,
  fingerprint: REPORT_INTAKE_FIXTURE_FINGERPRINT,
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '0.0.0',
  user_notes: 'mat 2'
}

/** One reject fixture: method, body shape, or field bounds. */
export type ReportIntakeRejectFixture = {
  id: string
  /** HTTP method under test (default POST when omitted). */
  method?: string
  /** Parsed JSON body; omitted for method-only cases. */
  body?: JsonValue
  /** Expected wire / intake error code. */
  error: string
  /** Expected field when the failure is field-scoped. */
  field?: string
}

/** Reject-path catalog covering contract regressions called out in Task #153. */
export const REPORT_INTAKE_REJECT_FIXTURES: readonly ReportIntakeRejectFixture[] = [
  {
    id: 'wrong_method_get',
    method: 'GET',
    error: 'method_not_allowed'
  },
  {
    id: 'wrong_method_put',
    method: 'PUT',
    error: 'method_not_allowed'
  },
  {
    id: 'non_object_body',
    body: null,
    error: 'invalid_body'
  },
  {
    id: 'array_body',
    body: [],
    error: 'invalid_body'
  },
  {
    id: 'missing_event_id',
    body: {
      contract_version: 1,
      fingerprint: REPORT_INTAKE_FIXTURE_FINGERPRINT,
      occurrence: 1,
      log_excerpt: '{}',
      app_version: '0.0.0'
    },
    error: 'invalid_event_id',
    field: 'event_id'
  },
  {
    id: 'invalid_contract_version',
    body: { ...REPORT_INTAKE_VALID_WIRE_BODY, contract_version: 0 },
    error: 'invalid_contract_version',
    field: 'contract_version'
  },
  {
    id: 'invalid_fingerprint',
    body: { ...REPORT_INTAKE_VALID_WIRE_BODY, fingerprint: 'short' },
    error: 'invalid_fingerprint',
    field: 'fingerprint'
  },
  {
    id: 'invalid_occurrence',
    body: { ...REPORT_INTAKE_VALID_WIRE_BODY, occurrence: 0 },
    error: 'invalid_occurrence',
    field: 'occurrence'
  },
  {
    id: 'invalid_app_version',
    body: { ...REPORT_INTAKE_VALID_WIRE_BODY, app_version: '  ' },
    error: 'invalid_app_version',
    field: 'app_version'
  },
  {
    id: 'invalid_user_notes',
    body: {
      contract_version: 1,
      event_id: REPORT_INTAKE_FIXTURE_EVENT_ID,
      fingerprint: REPORT_INTAKE_FIXTURE_FINGERPRINT,
      occurrence: 2,
      log_excerpt: '{"lines":["boom"]}',
      app_version: '0.0.0',
      user_notes: 12
    },
    error: 'invalid_user_notes',
    field: 'user_notes'
  }
]

/** Existing catalog row used to assert fold / idempotent retry math. */
export const REPORT_INTAKE_EXISTING_AGGREGATE: ReportFingerprintAggregateExisting = {
  occurrence_count: 4,
  status: 'known',
  remote_ref: '135'
}

/**
 * Markers the Deno Edge entry must keep for reject + observability paths.
 * `invalid_json` is handled before validate (JSON.parse failure).
 */
export const REPORT_INTAKE_ENTRY_BOUNDARY_MARKERS = [
  'invalid_json',
  'validateReportWireMethod',
  'applyFingerprintRateGate',
  'Retry-After',
  'console.error',
  'SUPABASE_SERVICE_ROLE_KEY',
  'buildHostCacheStatus'
] as const

/** Markers on the Deno rate-gate twin (error code is not inlined in index.ts). */
export const REPORT_INTAKE_RATE_GATE_BOUNDARY_MARKERS = [
  'rate_limited',
  'retry_after_seconds'
] as const

/**
 * Markers the Deno persist twin must keep for service-role + idempotent fold.
 */
export const REPORT_INTAKE_PERSIST_BOUNDARY_MARKERS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'service_role_missing',
  'event_id',
  '23505',
  'idempotent_replay',
  'report_intake_events',
  'report_fingerprint_aggregates'
] as const

/**
 * Markers the Deno GitHub client twin must keep (server-only env + headers).
 */
export const REPORT_INTAKE_GITHUB_CLIENT_BOUNDARY_MARKERS = [
  'GITHUB_TOKEN',
  'GITHUB_REPOSITORY',
  'readGitHubGateConfigFromEnv',
  'buildGitHubApiHeaders'
] as const

/**
 * Markers the Deno remote_ref twin must keep for fingerprint → issue mapping.
 */
export const REPORT_INTAKE_REMOTE_REF_BOUNDARY_MARKERS = [
  'normalizeFingerprintRemoteRef',
  'fingerprintRemoteRefFromIssueNumber',
  'parseFingerprintRemoteRefIssueNumber',
  'hasFingerprintRemoteRef'
] as const

/**
 * Markers for GitHub create/update/gate wiring in persist (Tasks #162–#164).
 */
export const REPORT_INTAKE_GITHUB_CREATE_BOUNDARY_MARKERS = [
  'createFingerprintGitHubIssue',
  'updateFingerprintGitHubIssue',
  'decideGitHubIssueMapping',
  'syncGitHubIssueMapping',
  'applyGitHubIssueCreateRateGate',
  'readGitHubGateConfigFromEnv'
] as const
