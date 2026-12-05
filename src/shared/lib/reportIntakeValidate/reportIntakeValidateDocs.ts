/**
 * Guards that the Deno Edge Function validate twin stays aligned with shared rules.
 */

import { REPORT_WIRE_ERROR_CODES } from './reportWireTypes'

/** Repo-relative path to the Deno types twin. */
export const REPORT_INTAKE_VALIDATE_DENO_TYPES_PATH = 'supabase/functions/report-intake/types.ts'

/** Repo-relative path to the Deno validation twin. */
export const REPORT_INTAKE_VALIDATE_DENO_PATH = 'supabase/functions/report-intake/validate.ts'

/** Repo-relative path to the Edge Function entrypoint. */
export const REPORT_INTAKE_FUNCTION_ENTRY_PATH = 'supabase/functions/report-intake/index.ts'

/** Repo-relative shared sources guarded against TypeScript type unknown. */
export const REPORT_INTAKE_VALIDATE_SHARED_PATHS = [
  'src/shared/lib/reportIntakeValidate/jsonValue.ts',
  'src/shared/lib/reportIntakeValidate/reportWireTypes.ts',
  'src/shared/lib/reportIntakeValidate/validateReportWire.ts'
] as const

/** One Deno-source alignment finding. */
export type ReportIntakeValidateDocsIssue = {
  code: string
  detail: string
}

/** Deno twin sources checked together. */
export type ReportIntakeDenoSourceBundle = {
  types: string
  validate: string
  entry: string
}

/** One shared module source with its repo-relative path label. */
export type ReportIntakeSharedWireSourceFile = {
  path: string
  content: string
}

const NO_WRITE_NOTE_RE = /no\s+database\s+writes|without\s+(?:db|database)\s+writes|does not write/i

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

function collectMissingNoWriteNoteIssues(entrySource: string): ReportIntakeValidateDocsIssue[] {
  if (NO_WRITE_NOTE_RE.test(entrySource)) {
    return []
  }
  return [
    {
      code: 'missing_no_write_note',
      detail: 'Entry should document that validation path does not write tables yet'
    }
  ]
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
 * Checks that Deno types/validate/entry sources stay aligned with shared rules.
 *
 * @param bundle - Contents of Deno `types.ts`, `validate.ts`, and `index.ts`
 * @returns List of issues (empty when Deno sources align with shared rules)
 */
export function validateReportIntakeDenoSources(
  bundle: ReportIntakeDenoSourceBundle
): ReportIntakeValidateDocsIssue[] {
  const types = bundle.types.trim()
  const validate = bundle.validate.trim()
  const entry = bundle.entry.trim()

  const emptyIssues = collectEmptyDenoSourceIssues({ types, validate, entry })
  if (emptyIssues.length > 0) {
    return emptyIssues
  }

  return [
    ...collectMissingErrorCodeIssues(types),
    ...collectMissingValidateImportIssues(entry),
    ...collectMissingNoWriteNoteIssues(entry),
    ...collectForbiddenUnknownTypeIssues(types, 'Deno types.ts'),
    ...collectForbiddenUnknownTypeIssues(validate, 'Deno validate.ts'),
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
