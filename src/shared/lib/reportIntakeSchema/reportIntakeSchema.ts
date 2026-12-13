/**
 * Contract for the maintainer-owned Supabase report intake schema (Feature #135).
 * Keeps migration SQL reviewable from shared TypeScript without embedding secrets.
 */

/** Intake events table name (parsed wire payloads). */
export const REPORT_INTAKE_EVENT_TABLE = 'report_intake_events'

/** Fingerprint aggregate catalog table name. */
export const REPORT_FINGERPRINT_AGGREGATE_TABLE = 'report_fingerprint_aggregates'

/** Edge Function sliding-window rate limit state (service role only). */
export const REPORT_INTAKE_RATE_LIMIT_TABLE = 'report_intake_rate_limit_buckets'

/** Maintainer triage view: receipts + joined catalog fields (Feature #139 / Task #170). */
export const REPORT_INTAKE_RECEIPTS_READABLE_VIEW = 'report_intake_receipts_readable'

/** Maintainer triage view: catalog + last_received_at (Feature #139 / Task #170). */
export const REPORT_INTAKE_CATALOG_READABLE_VIEW = 'report_intake_catalog_readable'

/** Status values aligned with local SQLite `known_fingerprints.status`. */
export const REPORT_FINGERPRINT_STATUSES = ['new', 'known', 'in_progress'] as const

/** Fingerprint catalog status string union. */
export type ReportFingerprintStatus = (typeof REPORT_FINGERPRINT_STATUSES)[number]

/** Parsed event columns aligned with docs/report-upload-contract.md (plus intake metadata). */
export const REPORT_INTAKE_EVENT_COLUMNS = [
  'event_id',
  'fingerprint',
  'occurrence',
  'contract_version',
  'log_excerpt',
  'app_version',
  'user_notes',
  'received_at'
] as const

/** Aggregate columns required by Feature #135 acceptance criteria. */
export const REPORT_FINGERPRINT_AGGREGATE_COLUMNS = [
  'fingerprint',
  'occurrence_count',
  'first_seen',
  'status',
  'remote_ref',
  'updated_at'
] as const

/** Filename suffix for the versioned intake migration under `supabase/migrations/`. */
export const REPORT_INTAKE_MIGRATION_SUFFIX = '_report_intake_schema.sql'

/** One schema-contract validation finding. */
export type ReportIntakeSchemaIssue = {
  code: string
  detail: string
}

function hasCreateTable(sql: string, table: string): boolean {
  const pattern = new RegExp(`create\\s+table\\s+(?:public\\.)?${table}\\b`, 'i')
  return pattern.test(sql)
}

function hasCreateOrReplaceView(sql: string, view: string): boolean {
  const pattern = new RegExp(`create\\s+or\\s+replace\\s+view\\s+(?:public\\.)?${view}\\b`, 'i')
  return pattern.test(sql)
}

function hasColumn(sql: string, column: string): boolean {
  const pattern = new RegExp(`\\b${column}\\b`, 'i')
  return pattern.test(sql)
}

function hasRlsEnabled(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `alter\\s+table\\s+(?:public\\.)?${table}\\s+enable\\s+row\\s+level\\s+security`,
    'i'
  )
  return pattern.test(sql)
}

/**
 * Validates that migration SQL defines the privacy-minimized intake tables and required columns.
 * @param sql - Contents of a `*_report_intake_schema.sql` migration
 * @returns List of issues (empty when the schema contract is satisfied)
 */
export function validateReportIntakeMigrationSql(sql: string): ReportIntakeSchemaIssue[] {
  const issues: ReportIntakeSchemaIssue[] = []
  const trimmed = sql.trim()
  if (!trimmed) {
    issues.push({ code: 'empty_sql', detail: 'Migration SQL is empty' })
    return issues
  }

  if (!hasCreateTable(trimmed, REPORT_INTAKE_EVENT_TABLE)) {
    issues.push({
      code: 'missing_table',
      detail: `Expected create table for ${REPORT_INTAKE_EVENT_TABLE}`
    })
  }
  if (!hasCreateTable(trimmed, REPORT_FINGERPRINT_AGGREGATE_TABLE)) {
    issues.push({
      code: 'missing_table',
      detail: `Expected create table for ${REPORT_FINGERPRINT_AGGREGATE_TABLE}`
    })
  }

  for (const column of REPORT_INTAKE_EVENT_COLUMNS) {
    if (!hasColumn(trimmed, column)) {
      issues.push({
        code: 'missing_event_column',
        detail: `Expected column ${column} on ${REPORT_INTAKE_EVENT_TABLE}`
      })
    }
  }

  for (const column of REPORT_FINGERPRINT_AGGREGATE_COLUMNS) {
    if (!hasColumn(trimmed, column)) {
      issues.push({
        code: 'missing_aggregate_column',
        detail: `Expected column ${column} on ${REPORT_FINGERPRINT_AGGREGATE_TABLE}`
      })
    }
  }

  for (const status of REPORT_FINGERPRINT_STATUSES) {
    if (!trimmed.includes(`'${status}'`)) {
      issues.push({
        code: 'missing_status_value',
        detail: `Expected status check value '${status}'`
      })
    }
  }

  if (!hasRlsEnabled(trimmed, REPORT_INTAKE_EVENT_TABLE)) {
    issues.push({
      code: 'missing_rls',
      detail: `Expected RLS enabled on ${REPORT_INTAKE_EVENT_TABLE}`
    })
  }
  if (!hasRlsEnabled(trimmed, REPORT_FINGERPRINT_AGGREGATE_TABLE)) {
    issues.push({
      code: 'missing_rls',
      detail: `Expected RLS enabled on ${REPORT_FINGERPRINT_AGGREGATE_TABLE}`
    })
  }

  if (!hasCreateOrReplaceView(trimmed, REPORT_INTAKE_RECEIPTS_READABLE_VIEW)) {
    issues.push({
      code: 'missing_view',
      detail: `Expected create or replace view for ${REPORT_INTAKE_RECEIPTS_READABLE_VIEW}`
    })
  }
  if (!hasCreateOrReplaceView(trimmed, REPORT_INTAKE_CATALOG_READABLE_VIEW)) {
    issues.push({
      code: 'missing_view',
      detail: `Expected create or replace view for ${REPORT_INTAKE_CATALOG_READABLE_VIEW}`
    })
  }

  // Guard against common PII-heavy columns in DDL (ignore comments and grant/revoke role names).
  const ddlSurface = trimmed.replace(/--.*$/gm, '').replace(/^\s*(grant|revoke)\b[\s\S]*?;/gim, '')
  const forbidden = ['email', 'full_name', 'phone', 'password']
  for (const name of forbidden) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(ddlSurface)) {
      issues.push({
        code: 'forbidden_column',
        detail: `Unexpected identifier '${name}' — keep intake privacy-minimized`
      })
    }
  }

  return issues
}

/**
 * @param fileName - Migration file base name
 * @returns Whether the name matches the versioned intake migration convention
 */
export function isReportIntakeMigrationFileName(fileName: string): boolean {
  return fileName.endsWith(REPORT_INTAKE_MIGRATION_SUFFIX)
}
