import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  isReportIntakeMigrationFileName,
  REPORT_FINGERPRINT_AGGREGATE_COLUMNS,
  REPORT_FINGERPRINT_AGGREGATE_TABLE,
  REPORT_FINGERPRINT_STATUSES,
  REPORT_INTAKE_CATALOG_READABLE_VIEW,
  REPORT_INTAKE_EVENT_COLUMNS,
  REPORT_INTAKE_EVENT_TABLE,
  REPORT_INTAKE_MIGRATION_SUFFIX,
  REPORT_INTAKE_RECEIPTS_READABLE_VIEW,
  validateReportIntakeMigrationSql
} from './reportIntakeSchema'

function repoRoot(): string {
  return path.resolve(import.meta.dirname, '../../../..')
}

function loadReportIntakeMigrationSql(): string {
  const migrationsDir = path.join(repoRoot(), 'supabase', 'migrations')
  const match = readdirSync(migrationsDir).find((name) => isReportIntakeMigrationFileName(name))
  expect(
    match,
    `expected *${REPORT_INTAKE_MIGRATION_SUFFIX} under supabase/migrations`
  ).toBeTruthy()
  return readFileSync(path.join(migrationsDir, match as string), 'utf8')
}

describe('reportIntakeSchema', () => {
  it('exposes privacy-minimized table and column contracts', () => {
    expect(REPORT_INTAKE_EVENT_TABLE).toBe('report_intake_events')
    expect(REPORT_FINGERPRINT_AGGREGATE_TABLE).toBe('report_fingerprint_aggregates')
    expect(REPORT_INTAKE_RECEIPTS_READABLE_VIEW).toBe('report_intake_receipts_readable')
    expect(REPORT_INTAKE_CATALOG_READABLE_VIEW).toBe('report_intake_catalog_readable')
    expect(REPORT_INTAKE_EVENT_COLUMNS).toContain('event_id')
    expect(REPORT_INTAKE_EVENT_COLUMNS).toContain('log_excerpt')
    expect(REPORT_FINGERPRINT_AGGREGATE_COLUMNS).toEqual(
      expect.arrayContaining(['occurrence_count', 'first_seen', 'status'])
    )
    expect(REPORT_FINGERPRINT_STATUSES).toEqual(['new', 'known', 'in_progress'])
  })

  it('recognizes the versioned migration file name suffix', () => {
    expect(isReportIntakeMigrationFileName(`20260101120000${REPORT_INTAKE_MIGRATION_SUFFIX}`)).toBe(
      true
    )
    expect(isReportIntakeMigrationFileName('20260101120000_other.sql')).toBe(false)
  })

  it('accepts the tracked Supabase intake migration', () => {
    const sql = loadReportIntakeMigrationSql()
    expect(validateReportIntakeMigrationSql(sql)).toEqual([])
  })

  it('reports empty SQL', () => {
    expect(validateReportIntakeMigrationSql('   ')).toEqual([
      { code: 'empty_sql', detail: 'Migration SQL is empty' }
    ])
  })

  it('reports missing tables, columns, statuses, RLS, views, and forbidden identifiers', () => {
    const issues = validateReportIntakeMigrationSql(`
      create table public.unrelated (id int);
      email text
    `)
    const codes = issues.map((issue) => issue.code)
    expect(codes).toContain('missing_table')
    expect(codes).toContain('missing_event_column')
    expect(codes).toContain('missing_aggregate_column')
    expect(codes).toContain('missing_status_value')
    expect(codes).toContain('missing_rls')
    expect(codes).toContain('missing_view')
    expect(codes).toContain('forbidden_column')
  })
})
