import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { REPORT_INTAKE_PERSIST_ERROR_CODES } from './reportIntakePersistTypes'
import { REPORT_INTAKE_RATE_LIMITED_ERROR } from './reportIntakeRateGateTypes'
import {
  REPORT_INTAKE_FUNCTION_ENTRY_PATH,
  REPORT_INTAKE_GITHUB_ATTACH_DENO_PATH,
  REPORT_INTAKE_GITHUB_CLIENT_DENO_PATH,
  REPORT_INTAKE_GITHUB_CREATE_DENO_PATH,
  REPORT_INTAKE_GITHUB_CREATE_RATE_GATE_DENO_PATH,
  REPORT_INTAKE_GITHUB_ISSUE_DRAFT_DENO_PATH,
  REPORT_INTAKE_GITHUB_SEVERITY_DENO_PATH,
  REPORT_INTAKE_GITHUB_UPDATE_COMMENT_DENO_PATH,
  REPORT_INTAKE_GITHUB_UPDATE_DENO_PATH,
  REPORT_INTAKE_PERSIST_DENO_PATH,
  REPORT_INTAKE_RATE_GATE_DENO_PATH,
  REPORT_INTAKE_REMOTE_REF_DENO_PATH,
  REPORT_INTAKE_SANITIZE_DENO_PATH,
  REPORT_INTAKE_VALIDATE_DENO_PATH,
  REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH,
  REPORT_INTAKE_VALIDATE_SHARED_PATHS,
  validateReportIntakeDenoSources,
  validateReportIntakeSharedWireSources
} from './reportIntakeValidateDocs'
import { REPORT_WIRE_ERROR_CODES } from './reportWireTypes'

function repoRoot(): string {
  return path.resolve(import.meta.dirname, '../../../..')
}

function readRepo(relativePath: string): string {
  return readFileSync(path.join(repoRoot(), relativePath), 'utf8')
}

function entryWith(note: string): string {
  return `import './validate.ts'\nimport './persist.ts'\nimport './rateGate.ts'\nimport './hostCache.ts'\nconsole.error(JSON.stringify({ scope: 'report-intake' }))\n// ${note}`
}

function fullErrorCodeSource(quote: '"' | "'" = "'"): string {
  const wire = REPORT_WIRE_ERROR_CODES.map((code) => `${quote}${code}${quote}`).join('\n')
  const persist = REPORT_INTAKE_PERSIST_ERROR_CODES.map((code) => `${quote}${code}${quote}`).join(
    '\n'
  )
  const rate = `${quote}${REPORT_INTAKE_RATE_LIMITED_ERROR}${quote}`
  return `${wire}\n${persist}\n${rate}\nstatus\nremote_ref\noccurrence_count`
}

function okDenoBundle(
  overrides: Partial<{ types: string; validate: string; persist: string; entry: string }> = {}
) {
  return {
    types: fullErrorCodeSource(),
    validate: 'export function validateReportWireBody() {}',
    persist:
      '// service-role writes\nreport_intake_events\nreport_fingerprint_aggregates\nexport async function persistReportIntake() {}',
    entry: entryWith('service-role persist'),
    ...overrides
  }
}

describe('reportIntakeValidateDocs', () => {
  it('exposes Deno and shared wire paths', () => {
    expect(REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH).toBe('supabase/functions/report-intake/types.ts')
    expect(REPORT_INTAKE_VALIDATE_DENO_PATH).toBe('supabase/functions/report-intake/validate.ts')
    expect(REPORT_INTAKE_PERSIST_DENO_PATH).toBe('supabase/functions/report-intake/persist.ts')
    expect(REPORT_INTAKE_RATE_GATE_DENO_PATH).toBe('supabase/functions/report-intake/rateGate.ts')
    expect(REPORT_INTAKE_GITHUB_CLIENT_DENO_PATH).toBe(
      'supabase/functions/report-intake/githubClient.ts'
    )
    expect(REPORT_INTAKE_REMOTE_REF_DENO_PATH).toBe('supabase/functions/report-intake/remoteRef.ts')
    expect(REPORT_INTAKE_GITHUB_CREATE_DENO_PATH).toBe(
      'supabase/functions/report-intake/createIssue.ts'
    )
    expect(REPORT_INTAKE_GITHUB_ISSUE_DRAFT_DENO_PATH).toBe(
      'supabase/functions/report-intake/issueDraft.ts'
    )
    expect(REPORT_INTAKE_GITHUB_ATTACH_DENO_PATH).toBe(
      'supabase/functions/report-intake/attachGitHubIssue.ts'
    )
    expect(REPORT_INTAKE_GITHUB_UPDATE_DENO_PATH).toBe(
      'supabase/functions/report-intake/updateIssue.ts'
    )
    expect(REPORT_INTAKE_GITHUB_UPDATE_COMMENT_DENO_PATH).toBe(
      'supabase/functions/report-intake/issueUpdateComment.ts'
    )
    expect(REPORT_INTAKE_GITHUB_CREATE_RATE_GATE_DENO_PATH).toBe(
      'supabase/functions/report-intake/issueCreateRateGate.ts'
    )
    expect(REPORT_INTAKE_GITHUB_SEVERITY_DENO_PATH).toBe(
      'supabase/functions/report-intake/issueSeverity.ts'
    )
    expect(REPORT_INTAKE_FUNCTION_ENTRY_PATH).toBe('supabase/functions/report-intake/index.ts')
    expect(REPORT_INTAKE_SANITIZE_DENO_PATH).toBe('supabase/functions/report-intake/sanitize.ts')
    expect(REPORT_INTAKE_VALIDATE_SHARED_PATHS).toEqual([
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
    ])
  })

  it('accepts the tracked Deno types, validate, persist, and entry', () => {
    const typesSource = readRepo(REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH)
    expect(
      validateReportIntakeDenoSources({
        types: typesSource,
        validate: readRepo(REPORT_INTAKE_VALIDATE_DENO_PATH),
        persist: readRepo(REPORT_INTAKE_PERSIST_DENO_PATH),
        entry: readRepo(REPORT_INTAKE_FUNCTION_ENTRY_PATH)
      })
    ).toEqual([])
    for (const code of REPORT_WIRE_ERROR_CODES) {
      expect(typesSource).toContain(`'${code}'`)
    }
    for (const code of REPORT_INTAKE_PERSIST_ERROR_CODES) {
      expect(typesSource).toContain(`'${code}'`)
    }
    expect(typesSource).toContain(`'${REPORT_INTAKE_RATE_LIMITED_ERROR}'`)
    expect(typesSource).toContain("'github_create_rate_limited'")
  })

  it('accepts tracked shared wire modules without forbidden types', () => {
    const sources = REPORT_INTAKE_VALIDATE_SHARED_PATHS.map((relativePath) => ({
      path: relativePath,
      content: readRepo(relativePath)
    }))
    expect(validateReportIntakeSharedWireSources(sources)).toEqual([])
  })

  it('returns emptiness issues when Deno sources are blank', () => {
    expect(
      validateReportIntakeDenoSources({
        types: '   ',
        validate: 'x',
        persist: 'x',
        entry: 'x'
      })
    ).toEqual([{ code: 'empty_types', detail: 'Deno types.ts is empty' }])
    expect(
      validateReportIntakeDenoSources({
        types: 'x',
        validate: '   ',
        persist: 'x',
        entry: 'x'
      })
    ).toEqual([{ code: 'empty_validate', detail: 'Deno validate.ts is empty' }])
    expect(
      validateReportIntakeDenoSources({
        types: 'x',
        validate: 'x',
        persist: '   ',
        entry: 'x'
      })
    ).toEqual([{ code: 'empty_persist', detail: 'Deno persist.ts is empty' }])
    expect(
      validateReportIntakeDenoSources({
        types: 'x',
        validate: 'x',
        persist: 'x',
        entry: '   '
      })
    ).toEqual([{ code: 'empty_entry', detail: 'Deno index.ts is empty' }])
  })

  it('aggregates missing codes, imports, service-role notes, and failure logs', () => {
    const issues = validateReportIntakeDenoSources({
      types: "export const REPORT_WIRE_ERROR_CODES = ['method_not_allowed']",
      validate: 'export function validateReportWireBody() {}',
      persist: 'export async function persistReportIntake() {}',
      entry: 'Deno.serve(() => new Response())'
    })
    expect(issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'missing_error_code',
        'missing_persist_error_code',
        'missing_rate_limited_error',
        'missing_host_cache_field',
        'missing_validate_import',
        'missing_persist_import',
        'missing_rate_gate_import',
        'missing_host_cache_import',
        'missing_service_role_persist',
        'missing_service_role_entry',
        'missing_events_table',
        'missing_aggregates_table',
        'missing_failure_console_error',
        'missing_failure_log_scope'
      ])
    )
  })

  it('rejects TypeScript type unknown in Deno sources', () => {
    const issues = validateReportIntakeDenoSources(
      okDenoBundle({
        types: `${fullErrorCodeSource()}\nexport type Bad = unknown`
      })
    )
    expect(issues).toEqual([
      {
        code: 'forbidden_unknown_type',
        detail: 'Deno types.ts must not use TypeScript type unknown — prefer JsonValue / JsonObject'
      }
    ])
  })

  it('rejects TypeScript type unknown in shared wire modules', () => {
    expect(validateReportIntakeSharedWireSources([])).toEqual([
      { code: 'empty_shared', detail: 'No shared wire sources were provided' }
    ])
    expect(validateReportIntakeSharedWireSources([{ path: 'shared.ts', content: '   ' }])).toEqual([
      { code: 'empty_shared', detail: 'Shared source is empty: shared.ts' }
    ])
    expect(
      validateReportIntakeSharedWireSources([{ path: 'shared.ts', content: 'type X = unknown' }])
    ).toEqual([
      {
        code: 'forbidden_unknown_type',
        detail: 'shared.ts must not use TypeScript type unknown — prefer JsonValue / JsonObject'
      }
    ])
  })

  it('accepts double-quoted error codes', () => {
    expect(
      validateReportIntakeDenoSources(
        okDenoBundle({
          types: fullErrorCodeSource('"')
        })
      )
    ).toEqual([])
  })
})
