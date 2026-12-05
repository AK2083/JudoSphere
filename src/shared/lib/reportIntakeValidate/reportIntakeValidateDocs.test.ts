import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  REPORT_INTAKE_FUNCTION_ENTRY_PATH,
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

function entryWith(importPath: string, note: string): string {
  return `import '${importPath}'\n// ${note}`
}

function fullErrorCodeSource(quote: '"' | "'" = "'"): string {
  return REPORT_WIRE_ERROR_CODES.map((code) => `${quote}${code}${quote}`).join('\n')
}

function okDenoBundle(overrides: Partial<{ types: string; validate: string; entry: string }> = {}) {
  return {
    types: fullErrorCodeSource(),
    validate: 'export function validateReportWireBody() {}',
    entry: entryWith('./validate.ts', 'does not write tables yet'),
    ...overrides
  }
}

describe('reportIntakeValidateDocs', () => {
  it('exposes Deno and shared wire paths', () => {
    expect(REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH).toBe('supabase/functions/report-intake/types.ts')
    expect(REPORT_INTAKE_VALIDATE_DENO_PATH).toBe('supabase/functions/report-intake/validate.ts')
    expect(REPORT_INTAKE_FUNCTION_ENTRY_PATH).toBe('supabase/functions/report-intake/index.ts')
    expect(REPORT_INTAKE_VALIDATE_SHARED_PATHS).toEqual([
      'src/shared/lib/reportIntakeValidate/jsonValue.ts',
      'src/shared/lib/reportIntakeValidate/reportWireTypes.ts',
      'src/shared/lib/reportIntakeValidate/validateReportWire.ts'
    ])
  })

  it('accepts the tracked Deno types, validate twin, and entry', () => {
    const typesSource = readRepo(REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH)
    expect(
      validateReportIntakeDenoSources({
        types: typesSource,
        validate: readRepo(REPORT_INTAKE_VALIDATE_DENO_PATH),
        entry: readRepo(REPORT_INTAKE_FUNCTION_ENTRY_PATH)
      })
    ).toEqual([])
    for (const code of REPORT_WIRE_ERROR_CODES) {
      expect(typesSource).toContain(`'${code}'`)
    }
  })

  it('accepts tracked shared wire modules without forbidden types', () => {
    const sources = REPORT_INTAKE_VALIDATE_SHARED_PATHS.map((relativePath) => ({
      path: relativePath,
      content: readRepo(relativePath)
    }))
    expect(validateReportIntakeSharedWireSources(sources)).toEqual([])
  })

  it('returns emptiness issues when Deno sources are blank', () => {
    expect(validateReportIntakeDenoSources({ types: '   ', validate: 'x', entry: 'x' })).toEqual([
      { code: 'empty_types', detail: 'Deno types.ts is empty' }
    ])
    expect(validateReportIntakeDenoSources({ types: 'x', validate: '   ', entry: 'x' })).toEqual([
      { code: 'empty_validate', detail: 'Deno validate.ts is empty' }
    ])
    expect(validateReportIntakeDenoSources({ types: 'x', validate: 'x', entry: '   ' })).toEqual([
      { code: 'empty_entry', detail: 'Deno index.ts is empty' }
    ])
  })

  it('aggregates missing codes, import, and no-write note', () => {
    const issues = validateReportIntakeDenoSources({
      types: "export const REPORT_WIRE_ERROR_CODES = ['method_not_allowed']",
      validate: 'export function validateReportWireBody() {}',
      entry: 'Deno.serve(() => new Response())'
    })
    expect(issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'missing_error_code',
        'missing_validate_import',
        'missing_no_write_note'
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

  it('accepts double-quoted error codes and validate.js imports', () => {
    expect(
      validateReportIntakeDenoSources(
        okDenoBundle({
          types: fullErrorCodeSource('"'),
          entry: entryWith('./validate.js', 'does not write tables yet')
        })
      )
    ).toEqual([])
  })

  it('accepts without-database-writes wording on the entry', () => {
    expect(
      validateReportIntakeDenoSources(
        okDenoBundle({
          entry: entryWith('./validate.ts', 'without database writes')
        })
      )
    ).toEqual([])
  })
})
