/**
 * Paths and Storage deferral flags for report intake operator docs
 * (Feature #135 / Task #147; readability path Feature #139 / Task #170).
 */

/** Repo-relative path to the maintainer schema reference. */
export const REPORT_INTAKE_SCHEMA_DOC_PATH = 'docs/report-intake-schema.md'

/** Repo-relative path to the host↔Edge upload contract. */
export const REPORT_UPLOAD_CONTRACT_DOC_PATH = 'docs/report-upload-contract.md'

/**
 * Storage for large attachments is deferred until the wire contract needs it.
 * Rationale lives in `REPORT_INTAKE_SCHEMA_DOC_PATH`.
 */
export const REPORT_INTAKE_STORAGE_DEFERRED = true as const

/** Heading / phrases the schema doc must contain for Task #147 / #170 / #171 / #172 acceptance. */
export const REPORT_INTAKE_SCHEMA_DOC_REQUIRED_PHRASES = [
  'report_intake_events',
  'report_fingerprint_aggregates',
  'report_intake_receipts_readable',
  'report_intake_catalog_readable',
  'Maintainer readability path',
  'Failure & retry visibility',
  'scope: "report-intake"',
  'rate_limited',
  'Pending locally vs accepted in cloud',
  'accepted in cloud',
  'Operator access boundaries & stored data',
  'Operators remain responsible',
  'GDPR compliant',
  'do not need a Supabase dashboard or GitHub',
  'operator-side only',
  'service role',
  'Edge Function',
  'deferred',
  'Privacy minimization',
  'GITHUB_TOKEN',
  'GITHUB_REPOSITORY',
  'remote_ref',
  'Maintainer'
] as const

/** One schema-doc contract violation found by {@link validateReportIntakeSchemaDoc}. */
export type ReportIntakeDocsIssue = {
  code: string
  detail: string
}

/**
 * Validates that schema-doc markdown records tables, write model, privacy, and Storage deferral.
 * @param markdown - Contents of `docs/report-intake-schema.md`
 * @returns List of issues (empty when the docs contract is satisfied)
 */
export function validateReportIntakeSchemaDoc(markdown: string): ReportIntakeDocsIssue[] {
  const issues: ReportIntakeDocsIssue[] = []
  const trimmed = markdown.trim()
  if (!trimmed) {
    issues.push({ code: 'empty_doc', detail: 'Schema doc is empty' })
    return issues
  }

  for (const phrase of REPORT_INTAKE_SCHEMA_DOC_REQUIRED_PHRASES) {
    if (!trimmed.includes(phrase)) {
      issues.push({
        code: 'missing_phrase',
        detail: `Expected schema doc to mention '${phrase}'`
      })
    }
  }

  return issues
}
