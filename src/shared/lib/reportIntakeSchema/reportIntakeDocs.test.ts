import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  REPORT_INTAKE_SCHEMA_DOC_PATH,
  REPORT_INTAKE_SCHEMA_DOC_REQUIRED_PHRASES,
  REPORT_INTAKE_STORAGE_DEFERRED,
  REPORT_UPLOAD_CONTRACT_DOC_PATH,
  validateReportIntakeSchemaDoc
} from './reportIntakeDocs'

function repoRoot(): string {
  return path.resolve(import.meta.dirname, '../../../..')
}

describe('reportIntakeDocs', () => {
  it('exposes deferred Storage and doc paths', () => {
    expect(REPORT_INTAKE_STORAGE_DEFERRED).toBe(true)
    expect(REPORT_INTAKE_SCHEMA_DOC_PATH).toBe('docs/report-intake-schema.md')
    expect(REPORT_UPLOAD_CONTRACT_DOC_PATH).toBe('docs/report-upload-contract.md')
    expect(REPORT_INTAKE_SCHEMA_DOC_REQUIRED_PHRASES.length).toBeGreaterThan(0)
  })

  it('accepts the tracked schema operator doc', () => {
    const markdown = readFileSync(path.join(repoRoot(), REPORT_INTAKE_SCHEMA_DOC_PATH), 'utf8')
    expect(validateReportIntakeSchemaDoc(markdown)).toEqual([])
  })

  it('reports empty docs and missing phrases', () => {
    expect(validateReportIntakeSchemaDoc('   ')).toEqual([
      { code: 'empty_doc', detail: 'Schema doc is empty' }
    ])

    const issues = validateReportIntakeSchemaDoc('only tables without required wording')
    expect(issues.map((issue) => issue.code)).toContain('missing_phrase')
  })
})
