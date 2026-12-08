import { describe, expect, it } from 'vitest'

import {
  inferReportKindFromLogExcerpt,
  parseOptionalReportKind,
  resolveGitHubIssueSeverity,
  severityForReportKind
} from './gitHubIssueSeverity'

describe('gitHubIssueSeverity', () => {
  it('maps report kinds to Bug-template severities', () => {
    expect(severityForReportKind('crash')).toBe('High')
    expect(severityForReportKind('error')).toBe('Medium')
    expect(severityForReportKind('feedback')).toBe('Low')
  })

  it('infers crash / error / feedback from log excerpts', () => {
    expect(inferReportKindFromLogExcerpt('{}')).toBe('feedback')
    expect(inferReportKindFromLogExcerpt('')).toBe('feedback')
    expect(inferReportKindFromLogExcerpt('UnhandledRejection at mat')).toBe('crash')
    expect(inferReportKindFromLogExcerpt('{"level":"error","msg":"boom"}')).toBe('error')
    expect(inferReportKindFromLogExcerpt('TypeError: cannot read')).toBe('error')
    expect(inferReportKindFromLogExcerpt('{"lines":["score updated"]}')).toBe('error')
  })

  it('prefers explicit report_kind over excerpt inference', () => {
    expect(resolveGitHubIssueSeverity('feedback', 'fatal panic abort')).toEqual({
      kind: 'feedback',
      severity: 'Low'
    })
    expect(resolveGitHubIssueSeverity(undefined, 'fatal error on start')).toEqual({
      kind: 'crash',
      severity: 'High'
    })
  })

  it('parses optional report_kind wire values', () => {
    expect(parseOptionalReportKind(undefined)).toBeUndefined()
    expect(parseOptionalReportKind(null)).toBeUndefined()
    expect(parseOptionalReportKind('')).toBeUndefined()
    expect(parseOptionalReportKind('  CRASH ')).toBe('crash')
    expect(parseOptionalReportKind('nope')).toBeNull()
  })
})
