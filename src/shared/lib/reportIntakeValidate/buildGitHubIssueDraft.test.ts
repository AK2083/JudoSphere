import { describe, expect, it } from 'vitest'

import {
  buildGitHubIssueDraft,
  GITHUB_ISSUE_EXCERPT_MAX_CHARS,
  GITHUB_ISSUE_NOTES_MAX_CHARS
} from './buildGitHubIssueDraft'
import type { ReportWireBugPayload } from './reportWireTypes'

const PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '0.0.0',
  user_notes: 'mat 2'
}

describe('buildGitHubIssueDraft', () => {
  it('builds a Bug-template title/body without embedding event_id or Severity section', () => {
    const draft = buildGitHubIssueDraft(PAYLOAD)
    expect(draft.title).toBe('Bug: user report a3f1c8e')
    expect(draft.severity).toBe('Medium')
    expect(draft.body).toContain('## User Story')
    expect(draft.body).toContain('## Actual Behavior')
    expect(draft.body).toContain('## Reproduction Steps')
    expect(draft.body).toContain('## Environment')
    expect(draft.body).not.toContain('## Severity')
    expect(draft.body).toContain('## Screenshots / Logs')
    expect(draft.body).toContain('## Additional Information')
    expect(draft.body).toContain(PAYLOAD.fingerprint)
    expect(draft.body).toContain('Occurrence (wire): 2')
    expect(draft.body).toContain('`0.0.0`')
    expect(draft.body).toContain('mat 2')
    expect(draft.body).toContain('{"lines":["boom"]}')
    expect(draft.body).toContain('Report kind: `error`')
    expect(draft.body).toContain('Severity is set on the GitHub Severity field')
    expect(draft.body).toContain('report-intake')
    expect(draft.body).not.toContain(PAYLOAD.event_id)
    expect(draft.body).not.toMatch(/ghp_|github_pat_|service_role/i)
  })

  it('redacts organizer notes and labeled secrets in excerpts before GitHub body', () => {
    const draft = buildGitHubIssueDraft({
      ...PAYLOAD,
      user_notes: 'reach ada@club.test if needed',
      log_excerpt: '{"token":"abc","lines":["boom"]}'
    })
    expect(draft.body).not.toContain('ada@club.test')
    expect(draft.body).not.toContain('"abc"')
    expect(draft.body).toContain('[REDACTED]')
  })

  it('sets High severity for explicit crash report_kind', () => {
    const draft = buildGitHubIssueDraft({ ...PAYLOAD, report_kind: 'crash' })
    expect(draft.severity).toBe('High')
    expect(draft.body).toContain('Report kind: `crash`')
  })

  it('omits blank notes and truncates long notes/excerpts', () => {
    const withoutNotes = { ...PAYLOAD }
    delete withoutNotes.user_notes
    expect(buildGitHubIssueDraft(withoutNotes).body).toContain('_No organizer notes provided')

    const longNotes = 'n'.repeat(GITHUB_ISSUE_NOTES_MAX_CHARS + 10)
    const longExcerpt = 'e'.repeat(GITHUB_ISSUE_EXCERPT_MAX_CHARS + 5)
    const draft = buildGitHubIssueDraft({
      ...PAYLOAD,
      user_notes: `  ${longNotes}  `,
      log_excerpt: longExcerpt
    })
    expect(draft.body).toContain('_(truncated)_')
    expect(draft.body).toContain('_(sanitized host excerpt truncated)_')
    expect(draft.body).not.toContain(longNotes)
    expect(draft.body).not.toContain(longExcerpt)
  })
})
