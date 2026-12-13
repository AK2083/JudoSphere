/**
 * Contract for report intake RLS / grants (Feature #135 / Task #146).
 * Ensures anon cannot escalate via direct table access; service role remains the write path.
 * Pre-production: RLS lives in the same single intake migration as the tables (no stacked scripts).
 */

import {
  isReportIntakeMigrationFileName,
  REPORT_FINGERPRINT_AGGREGATE_TABLE,
  REPORT_INTAKE_CATALOG_READABLE_VIEW,
  REPORT_INTAKE_EVENT_TABLE,
  REPORT_INTAKE_MIGRATION_SUFFIX,
  REPORT_INTAKE_RATE_LIMIT_TABLE,
  REPORT_INTAKE_RECEIPTS_READABLE_VIEW,
  type ReportIntakeSchemaIssue
} from './reportIntakeSchema'

const INTAKE_TABLES = [
  REPORT_INTAKE_EVENT_TABLE,
  REPORT_FINGERPRINT_AGGREGATE_TABLE,
  REPORT_INTAKE_RATE_LIMIT_TABLE
] as const

const INTAKE_READABLE_VIEWS = [
  REPORT_INTAKE_RECEIPTS_READABLE_VIEW,
  REPORT_INTAKE_CATALOG_READABLE_VIEW
] as const

function hasRlsEnabled(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `alter\\s+table\\s+(?:public\\.)?${table}\\s+enable\\s+row\\s+level\\s+security`,
    'i'
  )
  return pattern.test(sql)
}

function hasForceRls(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `alter\\s+table\\s+(?:public\\.)?${table}\\s+force\\s+row\\s+level\\s+security`,
    'i'
  )
  return pattern.test(sql)
}

function hasRevokeFromClientRoles(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `revoke\\s+all\\s+on\\s+table\\s+(?:public\\.)?${table}\\s+from\\s+anon\\s*,\\s*authenticated`,
    'i'
  )
  return pattern.test(sql)
}

function hasRevokeFromPublic(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `revoke\\s+all\\s+on\\s+table\\s+(?:public\\.)?${table}\\s+from\\s+public`,
    'i'
  )
  return pattern.test(sql)
}

function hasServiceRoleGrant(sql: string, table: string): boolean {
  const pattern = new RegExp(
    `grant\\s+[\\w\\s,]+\\s+on\\s+table\\s+(?:public\\.)?${table}\\s+to\\s+service_role`,
    'i'
  )
  return pattern.test(sql)
}

function hasServiceRoleSelectOnView(sql: string, view: string): boolean {
  const pattern = new RegExp(
    `grant\\s+select\\s+on\\s+table\\s+(?:public\\.)?${view}\\s+to\\s+service_role`,
    'i'
  )
  return pattern.test(sql)
}

function hasSecurityInvokerView(sql: string, view: string): boolean {
  const pattern = new RegExp(
    `create\\s+or\\s+replace\\s+view\\s+(?:public\\.)?${view}[\\s\\S]*?security_invoker\\s*=\\s*true`,
    'i'
  )
  return pattern.test(sql)
}

function hasPermissiveAnonPolicy(sql: string): boolean {
  return /create\s+policy[\s\S]*?\bto\s+anon\b/i.test(sql)
}

function requiresOrganizerAuth(sql: string): boolean {
  // Ignore SQL line comments so docs mentioning auth.uid do not false-positive.
  const withoutLineComments = sql.replace(/--.*$/gm, '')
  return /\bauth\.uid\s*\(/i.test(withoutLineComments)
}

/**
 * @param fileName - Migration file base name
 * @returns Whether the name is the single pre-production intake migration (schema + RLS)
 */
export function isReportIntakeRlsMigrationFileName(fileName: string): boolean {
  return isReportIntakeMigrationFileName(fileName)
}

/**
 * Validates that intake migration SQL locks anon/authenticated out while keeping service_role writable.
 * @param sql - Contents of the single `*_report_intake_schema.sql` migration (schema + RLS)
 * @returns List of issues (empty when the RLS contract is satisfied)
 */
export function validateReportIntakeRlsMigrationSql(sql: string): ReportIntakeSchemaIssue[] {
  const issues: ReportIntakeSchemaIssue[] = []
  const trimmed = sql.trim()
  if (!trimmed) {
    issues.push({ code: 'empty_sql', detail: 'RLS migration SQL is empty' })
    return issues
  }

  for (const table of INTAKE_TABLES) {
    if (!hasRlsEnabled(trimmed, table)) {
      issues.push({
        code: 'missing_rls',
        detail: `Expected RLS enabled on ${table}`
      })
    }
    if (!hasForceRls(trimmed, table)) {
      issues.push({
        code: 'missing_force_rls',
        detail: `Expected FORCE ROW LEVEL SECURITY on ${table}`
      })
    }
    if (!hasRevokeFromClientRoles(trimmed, table)) {
      issues.push({
        code: 'missing_revoke',
        detail: `Expected revoke all on ${table} from anon, authenticated`
      })
    }
    if (!hasRevokeFromPublic(trimmed, table)) {
      issues.push({
        code: 'missing_revoke_public',
        detail: `Expected revoke all on ${table} from public`
      })
    }
    if (!hasServiceRoleGrant(trimmed, table)) {
      issues.push({
        code: 'missing_service_role_grant',
        detail: `Expected grant on ${table} to service_role`
      })
    }
  }

  for (const view of INTAKE_READABLE_VIEWS) {
    if (!hasSecurityInvokerView(trimmed, view)) {
      issues.push({
        code: 'missing_security_invoker',
        detail: `Expected security_invoker = true on ${view}`
      })
    }
    if (!hasRevokeFromClientRoles(trimmed, view)) {
      issues.push({
        code: 'missing_view_revoke',
        detail: `Expected revoke all on ${view} from anon, authenticated`
      })
    }
    if (!hasRevokeFromPublic(trimmed, view)) {
      issues.push({
        code: 'missing_view_revoke_public',
        detail: `Expected revoke all on ${view} from public`
      })
    }
    if (!hasServiceRoleSelectOnView(trimmed, view)) {
      issues.push({
        code: 'missing_view_service_role_grant',
        detail: `Expected grant select on ${view} to service_role`
      })
    }
  }

  if (hasPermissiveAnonPolicy(trimmed)) {
    issues.push({
      code: 'anon_policy',
      detail: 'Must not create policies that grant the anon role direct table access'
    })
  }

  if (requiresOrganizerAuth(trimmed)) {
    issues.push({
      code: 'organizer_auth_required',
      detail: 'Must not require auth.uid() — organizer Supabase Auth is out of scope for intake'
    })
  }

  if (!/edge\s+function/i.test(trimmed)) {
    issues.push({
      code: 'missing_write_front_door_note',
      detail:
        'Expected migration comments to document Edge Function + service role write front door'
    })
  }

  return issues
}

/**
 * Describes the expected Data API outcome for anon callers (for docs / live probes).
 * @returns Fixed denial contract for direct table access with the anon role
 */
export function describeAnonIntakeDenial(): {
  role: 'anon'
  operations: readonly ['select', 'insert', 'update', 'delete']
  expected: 'permission_denied_or_rls_deny'
  tables: readonly [typeof REPORT_INTAKE_EVENT_TABLE, typeof REPORT_FINGERPRINT_AGGREGATE_TABLE]
} {
  return {
    role: 'anon',
    operations: ['select', 'insert', 'update', 'delete'],
    expected: 'permission_denied_or_rls_deny',
    tables: [REPORT_INTAKE_EVENT_TABLE, REPORT_FINGERPRINT_AGGREGATE_TABLE]
  }
}

/** Re-export for callers that still look up the intake migration suffix. */
export { REPORT_INTAKE_MIGRATION_SUFFIX as REPORT_INTAKE_RLS_MIGRATION_SUFFIX }
