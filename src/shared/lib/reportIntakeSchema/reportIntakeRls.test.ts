import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  describeAnonIntakeDenial,
  isReportIntakeRlsMigrationFileName,
  REPORT_INTAKE_RLS_MIGRATION_SUFFIX,
  validateReportIntakeRlsMigrationSql
} from './reportIntakeRls'
import {
  REPORT_FINGERPRINT_AGGREGATE_TABLE,
  REPORT_INTAKE_EVENT_TABLE,
  REPORT_INTAKE_MIGRATION_SUFFIX
} from './reportIntakeSchema'

function repoRoot(): string {
  return path.resolve(import.meta.dirname, '../../../..')
}

function loadReportIntakeMigrationSql(): string {
  const migrationsDir = path.join(repoRoot(), 'supabase', 'migrations')
  const match = readdirSync(migrationsDir).find((name) => isReportIntakeRlsMigrationFileName(name))
  expect(
    match,
    `expected *${REPORT_INTAKE_MIGRATION_SUFFIX} under supabase/migrations`
  ).toBeTruthy()
  return readFileSync(path.join(migrationsDir, match as string), 'utf8')
}

describe('reportIntakeRls', () => {
  it('uses the single pre-production intake migration file for RLS checks', () => {
    expect(REPORT_INTAKE_RLS_MIGRATION_SUFFIX).toBe(REPORT_INTAKE_MIGRATION_SUFFIX)
    expect(
      isReportIntakeRlsMigrationFileName(`20260101120000${REPORT_INTAKE_MIGRATION_SUFFIX}`)
    ).toBe(true)
    expect(isReportIntakeRlsMigrationFileName('20260101120000_report_intake_rls.sql')).toBe(false)
  })

  it('accepts RLS/grants embedded in the tracked intake migration', () => {
    const sql = loadReportIntakeMigrationSql()
    expect(validateReportIntakeRlsMigrationSql(sql)).toEqual([])
  })

  it('describes anon denial for direct Data API table access', () => {
    expect(describeAnonIntakeDenial()).toEqual({
      role: 'anon',
      operations: ['select', 'insert', 'update', 'delete'],
      expected: 'permission_denied_or_rls_deny',
      tables: [REPORT_INTAKE_EVENT_TABLE, REPORT_FINGERPRINT_AGGREGATE_TABLE]
    })
  })

  it('reports empty SQL', () => {
    expect(validateReportIntakeRlsMigrationSql('   ')).toEqual([
      { code: 'empty_sql', detail: 'RLS migration SQL is empty' }
    ])
  })

  it('reports missing revokes, grants, RLS, anon policies, views, and auth.uid requirements', () => {
    const issues = validateReportIntakeRlsMigrationSql(`
      create policy "anon can write" on public.report_intake_events
        for insert to anon with check (auth.uid() is not null);
    `)
    const codes = issues.map((issue) => issue.code)
    expect(codes).toContain('missing_rls')
    expect(codes).toContain('missing_force_rls')
    expect(codes).toContain('missing_revoke')
    expect(codes).toContain('missing_revoke_public')
    expect(codes).toContain('missing_service_role_grant')
    expect(codes).toContain('missing_security_invoker')
    expect(codes).toContain('missing_view_revoke')
    expect(codes).toContain('missing_view_revoke_public')
    expect(codes).toContain('missing_view_service_role_grant')
    expect(codes).toContain('anon_policy')
    expect(codes).toContain('organizer_auth_required')
    expect(codes).toContain('missing_write_front_door_note')
  })
})
