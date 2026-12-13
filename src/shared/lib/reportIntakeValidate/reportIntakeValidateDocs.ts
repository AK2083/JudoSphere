/**
 * Guards that the Deno Edge Function twins stay aligned with shared rules.
 */

import { REPORT_INTAKE_PERSIST_ERROR_CODES } from './reportIntakePersistTypes'
import { REPORT_INTAKE_RATE_LIMITED_ERROR } from './reportIntakeRateGateTypes'
import { REPORT_WIRE_ERROR_CODES } from './reportWireTypes'

/** Repo-relative path to the Deno types twin. */
export const REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH = 'supabase/functions/report-intake/types.ts'

/** Repo-relative path to the Deno validation twin. */
export const REPORT_INTAKE_VALIDATE_DENO_PATH = 'supabase/functions/report-intake/validate.ts'

/** Repo-relative path to the Deno persist twin. */
export const REPORT_INTAKE_PERSIST_DENO_PATH = 'supabase/functions/report-intake/persist.ts'

/** Repo-relative path to the Deno feature-request persist twin (Task #178). */
export const REPORT_INTAKE_FEATURE_PERSIST_DENO_PATH =
  'supabase/functions/report-intake/persistFeatureRequest.ts'

/** Repo-relative path to the Deno Feature issue create twin. */
export const REPORT_INTAKE_GITHUB_FEATURE_CREATE_DENO_PATH =
  'supabase/functions/report-intake/createFeatureIssue.ts'

/** Repo-relative path to the Deno Feature issue-draft twin. */
export const REPORT_INTAKE_GITHUB_FEATURE_DRAFT_DENO_PATH =
  'supabase/functions/report-intake/issueFeatureDraft.ts'

/** Repo-relative path to the Deno Feature attach-mapping twin. */
export const REPORT_INTAKE_GITHUB_FEATURE_ATTACH_DENO_PATH =
  'supabase/functions/report-intake/attachGitHubFeatureIssue.ts'

/** Repo-relative path to the Deno Feature Planning Status twin (Task #180). */
export const REPORT_INTAKE_GITHUB_FEATURE_PLANNING_STATUS_DENO_PATH =
  'supabase/functions/report-intake/applyFeatureRequestPlanningStatus.ts'

/** Repo-relative path to the Deno rate-gate twin. */
export const REPORT_INTAKE_RATE_GATE_DENO_PATH = 'supabase/functions/report-intake/rateGate.ts'

/** Repo-relative path to the Deno GitHub client twin (Task #161). */
export const REPORT_INTAKE_GITHUB_CLIENT_DENO_PATH =
  'supabase/functions/report-intake/githubClient.ts'

/** Repo-relative path to the Deno remote_ref twin. */
export const REPORT_INTAKE_REMOTE_REF_DENO_PATH = 'supabase/functions/report-intake/remoteRef.ts'

/** Repo-relative path to the Deno GitHub Issues create twin (Task #162). */
export const REPORT_INTAKE_GITHUB_CREATE_DENO_PATH =
  'supabase/functions/report-intake/createIssue.ts'

/** Repo-relative path to the Deno issue-draft twin. */
export const REPORT_INTAKE_GITHUB_ISSUE_DRAFT_DENO_PATH =
  'supabase/functions/report-intake/issueDraft.ts'

/** Repo-relative path to the Deno attach-mapping twin. */
export const REPORT_INTAKE_GITHUB_ATTACH_DENO_PATH =
  'supabase/functions/report-intake/attachGitHubIssue.ts'

/** Repo-relative path to the Deno GitHub Issues update twin (Task #163). */
export const REPORT_INTAKE_GITHUB_UPDATE_DENO_PATH =
  'supabase/functions/report-intake/updateIssue.ts'

/** Repo-relative path to the Deno update-comment twin. */
export const REPORT_INTAKE_GITHUB_UPDATE_COMMENT_DENO_PATH =
  'supabase/functions/report-intake/issueUpdateComment.ts'

/** Repo-relative path to the Deno issue-create burst gate (Task #164). */
export const REPORT_INTAKE_GITHUB_CREATE_RATE_GATE_DENO_PATH =
  'supabase/functions/report-intake/issueCreateRateGate.ts'

/** Repo-relative path to the Deno severity heuristic twin. */
export const REPORT_INTAKE_GITHUB_SEVERITY_DENO_PATH =
  'supabase/functions/report-intake/issueSeverity.ts'

/** Repo-relative path to the Edge Function entrypoint. */
export const REPORT_INTAKE_FUNCTION_ENTRY_PATH = 'supabase/functions/report-intake/index.ts'

/** Repo-relative shared sources guarded against TypeScript type unknown. */
export const REPORT_INTAKE_VALIDATE_SHARED_PATHS = [
  'src/shared/lib/reportIntakeValidate/jsonValue.ts',
  'src/shared/lib/reportIntakeValidate/reportWireTypes.ts',
  'src/shared/lib/reportIntakeValidate/reportIntakePersistTypes.ts',
  'src/shared/lib/reportIntakeValidate/reportIntakeRateGateTypes.ts',
  'src/shared/lib/reportIntakeValidate/reportIntakeGitHubTypes.ts',
  'src/shared/lib/reportIntakeValidate/reportIntakeStage.ts',
  'src/shared/lib/reportIntakeValidate/persistReportIntake.ts',
  'src/shared/lib/reportIntakeValidate/persistFeatureRequestIntake.ts',
  'src/shared/lib/reportIntakeValidate/evaluateFingerprintRateGate.ts',
  'src/shared/lib/reportIntakeValidate/buildHostCacheStatus.ts',
  'src/shared/lib/reportIntakeValidate/fingerprintRemoteRef.ts',
  'src/shared/lib/reportIntakeValidate/resolveGitHubGateConfig.ts',
  'src/shared/lib/reportIntakeValidate/buildGitHubIssueDraft.ts',
  'src/shared/lib/reportIntakeValidate/buildGitHubFeatureIssueDraft.ts',
  'src/shared/lib/reportIntakeValidate/createFingerprintGitHubIssue.ts',
  'src/shared/lib/reportIntakeValidate/createFeatureGitHubIssue.ts',
  'src/shared/lib/reportIntakeValidate/attachGitHubIssueMapping.ts',
  'src/shared/lib/reportIntakeValidate/attachGitHubFeatureIssueMapping.ts',
  'src/shared/lib/reportIntakeValidate/buildGitHubIssueUpdateComment.ts',
  'src/shared/lib/reportIntakeValidate/buildGitHubFeatureIssueUpdateComment.ts',
  'src/shared/lib/reportIntakeValidate/updateFingerprintGitHubIssue.ts',
  'src/shared/lib/reportIntakeValidate/gitHubIssueCreateRateGateTypes.ts',
  'src/shared/lib/reportIntakeValidate/evaluateGitHubIssueCreateRateGate.ts',
  'src/shared/lib/reportIntakeValidate/gitHubIssueGateFixtures.ts',
  'src/shared/lib/reportIntakeValidate/gitHubIssueSeverity.ts',
  'src/shared/lib/reportIntakeValidate/applyGitHubIssueSeverityField.ts',
  'src/shared/lib/reportIntakeValidate/applyFeatureRequestPlanningStatus.ts',
  'src/shared/lib/reportIntakeValidate/reportIntakeApiFixtures.ts',
  'src/shared/lib/reportIntakeValidate/validateReportWire.ts',
  'src/shared/lib/reportIntakeValidate/serializeReportWire.ts'
] as const

/** Repo-relative path to the Deno redact twin. */
export const REPORT_INTAKE_SANITIZE_DENO_PATH = 'supabase/functions/report-intake/sanitize.ts'

/** One Deno-source alignment finding. */
export type ReportIntakeValidateDocsIssue = {
  code: string
  detail: string
}

/** Deno twin sources checked together. */
export type ReportIntakeDenoSourceBundle = {
  types: string
  validate: string
  persist: string
  entry: string
}

/** One shared module source with its repo-relative path label. */
export type ReportIntakeSharedWireSourceFile = {
  path: string
  content: string
}

const SERVICE_ROLE_WRITE_RE = /service[_\s-]?role/i

/** Matches the TypeScript type name `unknown` (not substrings of other identifiers). */
const UNKNOWN_TYPE_RE = /(?<![A-Za-z0-9_$])unknown(?![A-Za-z0-9_$])/

function collectEmptyDenoSourceIssues(
  bundle: ReportIntakeDenoSourceBundle
): ReportIntakeValidateDocsIssue[] {
  const issues: ReportIntakeValidateDocsIssue[] = []
  if (!bundle.types.trim()) {
    issues.push({ code: 'empty_types', detail: 'Deno types.ts is empty' })
  }
  if (!bundle.validate.trim()) {
    issues.push({ code: 'empty_validate', detail: 'Deno validate.ts is empty' })
  }
  if (!bundle.persist.trim()) {
    issues.push({ code: 'empty_persist', detail: 'Deno persist.ts is empty' })
  }
  if (!bundle.entry.trim()) {
    issues.push({ code: 'empty_entry', detail: 'Deno index.ts is empty' })
  }
  return issues
}

function collectMissingErrorCodeIssues(typesSource: string): ReportIntakeValidateDocsIssue[] {
  const issues: ReportIntakeValidateDocsIssue[] = []
  for (const code of REPORT_WIRE_ERROR_CODES) {
    if (!typesSource.includes(`'${code}'`) && !typesSource.includes(`"${code}"`)) {
      issues.push({
        code: 'missing_error_code',
        detail: `Expected error code '${code}' in Deno types.ts`
      })
    }
  }
  for (const code of REPORT_INTAKE_PERSIST_ERROR_CODES) {
    if (!typesSource.includes(`'${code}'`) && !typesSource.includes(`"${code}"`)) {
      issues.push({
        code: 'missing_persist_error_code',
        detail: `Expected persist error code '${code}' in Deno types.ts`
      })
    }
  }
  if (
    !typesSource.includes(`'${REPORT_INTAKE_RATE_LIMITED_ERROR}'`) &&
    !typesSource.includes(`"${REPORT_INTAKE_RATE_LIMITED_ERROR}"`)
  ) {
    issues.push({
      code: 'missing_rate_limited_error',
      detail: `Expected rate-limit error '${REPORT_INTAKE_RATE_LIMITED_ERROR}' in Deno types.ts`
    })
  }
  for (const field of ['status', 'remote_ref', 'occurrence_count'] as const) {
    if (!typesSource.includes(field)) {
      issues.push({
        code: 'missing_host_cache_field',
        detail: `Expected host-cache field '${field}' in Deno types.ts`
      })
    }
  }
  return issues
}

function collectMissingValidateImportIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  if (entrySource.includes('./validate.ts') || entrySource.includes('./validate.js')) {
    return []
  }
  return [
    {
      code: 'missing_validate_import',
      detail: 'Edge Function entry must import ./validate.ts'
    }
  ]
}

function collectMissingPersistImportIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  if (entrySource.includes('./persist.ts') || entrySource.includes('./persist.js')) {
    return []
  }
  return [
    {
      code: 'missing_persist_import',
      detail: 'Edge Function entry must import ./persist.ts'
    }
  ]
}

function collectMissingRateGateImportIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  if (entrySource.includes('./rateGate.ts') || entrySource.includes('./rateGate.js')) {
    return []
  }
  return [
    {
      code: 'missing_rate_gate_import',
      detail: 'Edge Function entry must import ./rateGate.ts'
    }
  ]
}

function collectMissingHostCacheImportIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  if (entrySource.includes('./hostCache.ts') || entrySource.includes('./hostCache.js')) {
    return []
  }
  return [
    {
      code: 'missing_host_cache_import',
      detail: 'Edge Function entry must import ./hostCache.ts'
    }
  ]
}

function collectMissingServiceRoleWriteIssues(
  persistSource: string,
  entrySource: string
): ReportIntakeValidateDocsIssue[] {
  const issues: ReportIntakeValidateDocsIssue[] = []
  if (!SERVICE_ROLE_WRITE_RE.test(persistSource)) {
    issues.push({
      code: 'missing_service_role_persist',
      detail: 'Deno persist.ts must document service-role writes'
    })
  }
  if (!SERVICE_ROLE_WRITE_RE.test(entrySource)) {
    issues.push({
      code: 'missing_service_role_entry',
      detail: 'Edge Function entry must document service-role persist'
    })
  }
  if (!persistSource.includes('report_intake_events')) {
    issues.push({
      code: 'missing_events_table',
      detail: 'Deno persist.ts must write report_intake_events'
    })
  }
  if (!persistSource.includes('report_fingerprint_aggregates')) {
    issues.push({
      code: 'missing_aggregates_table',
      detail: 'Deno persist.ts must upsert report_fingerprint_aggregates'
    })
  }
  return issues
}

/**
 * Ensures Edge entry logs structured failures for maintainer ops visibility (Task #171).
 * @param entrySource - Contents of `supabase/functions/report-intake/index.ts`
 * @returns Issues when failure `console.error` / `report-intake` scope markers are missing
 */
function collectMissingFailureLogIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  const issues: ReportIntakeValidateDocsIssue[] = []
  if (!entrySource.includes('console.error')) {
    issues.push({
      code: 'missing_failure_console_error',
      detail: 'Edge Function entry must console.error failed uploads / Function errors'
    })
  }
  if (!entrySource.includes('report-intake')) {
    issues.push({
      code: 'missing_failure_log_scope',
      detail: 'Edge Function failure logs must include scope report-intake'
    })
  }
  return issues
}

function collectForbiddenUnknownTypeIssues(
  source: string,
  label: string
): ReportIntakeValidateDocsIssue[] {
  if (!UNKNOWN_TYPE_RE.test(source)) {
    return []
  }
  return [
    {
      code: 'forbidden_unknown_type',
      detail: `${label} must not use TypeScript type unknown — prefer JsonValue / JsonObject`
    }
  ]
}

/**
 * Checks that Deno types/validate/persist/entry sources stay aligned with shared rules.
 *
 * @param bundle - Contents of Deno twins and entry
 * @returns List of issues (empty when Deno sources align with shared rules)
 */
export function validateReportIntakeDenoSources(
  bundle: ReportIntakeDenoSourceBundle
): ReportIntakeValidateDocsIssue[] {
  const types = bundle.types.trim()
  const validate = bundle.validate.trim()
  const persist = bundle.persist.trim()
  const entry = bundle.entry.trim()

  const emptyIssues = collectEmptyDenoSourceIssues({ types, validate, persist, entry })
  if (emptyIssues.length > 0) {
    return emptyIssues
  }

  return [
    ...collectMissingErrorCodeIssues(types),
    ...collectMissingValidateImportIssues(entry),
    ...collectMissingPersistImportIssues(entry),
    ...collectMissingRateGateImportIssues(entry),
    ...collectMissingHostCacheImportIssues(entry),
    ...collectMissingServiceRoleWriteIssues(persist, entry),
    ...collectMissingFailureLogIssues(entry),
    ...collectForbiddenUnknownTypeIssues(types, 'Deno types.ts'),
    ...collectForbiddenUnknownTypeIssues(validate, 'Deno validate.ts'),
    ...collectForbiddenUnknownTypeIssues(persist, 'Deno persist.ts'),
    ...collectForbiddenUnknownTypeIssues(entry, 'Deno index.ts')
  ]
}

/**
 * Checks shared wire modules for forbidden TypeScript `unknown` usage.
 *
 * @param sources - Path-labeled contents of shared validate modules
 * @returns List of issues (empty when every shared source is aligned)
 */
export function validateReportIntakeSharedWireSources(
  sources: ReadonlyArray<ReportIntakeSharedWireSourceFile>
): ReportIntakeValidateDocsIssue[] {
  if (sources.length === 0) {
    return [{ code: 'empty_shared', detail: 'No shared wire sources were provided' }]
  }

  const issues: ReportIntakeValidateDocsIssue[] = []
  for (const source of sources) {
    const trimmed = source.content.trim()
    if (!trimmed) {
      issues.push({
        code: 'empty_shared',
        detail: `Shared source is empty: ${source.path}`
      })
      continue
    }
    issues.push(...collectForbiddenUnknownTypeIssues(trimmed, source.path))
  }
  return issues
}
