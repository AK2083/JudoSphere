import { describe, expect, it } from 'vitest'

import {
  buildGitHubIssueDraft,
  GITHUB_ISSUE_EXCERPT_MAX_CHARS,
  GITHUB_ISSUE_NOTES_MAX_CHARS
} from './buildGitHubIssueDraft'
import type { ReportWirePayload } from './reportWireTypes'

const PAYLOAD: ReportWirePayload = {
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '0.0.0',
  user_notes: 'mat 2'
}

describe('buildGitHubIssueDraft', () => {
  it('builds a privacy-minimized title and body from wire fields', () => {
    const draft = buildGitHubIssueDraft(PAYLOAD)
    expect(draft.title).toBe('[JudoSphere report] a3f1c8e29b4d…')
    expect(draft.body).toContain(PAYLOAD.fingerprint)
    expect(draft.body).toContain('Occurrence (wire): 2')
    expect(draft.body).toContain('`0.0.0`')
    expect(draft.body).toContain(PAYLOAD.event_id)
    expect(draft.body).toContain('mat 2')
    expect(draft.body).toContain('{"lines":["boom"]}')
    expect(draft.body).toContain('server-side')
    expect(draft.body).not.toMatch(/ghp_|github_pat_|service_role/i)
  })

  it('omits blank notes and truncates long notes/excerpts', () => {
    const withoutNotes = { ...PAYLOAD }
    delete withoutNotes.user_notes
    expect(buildGitHubIssueDraft(withoutNotes).body).toContain('_none_')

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
