import { describe, expect, it } from 'vitest'

import {
  buildGitHubIssueUpdateComment,
  GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS
} from './buildGitHubIssueUpdateComment'
import type { ReportWireBugPayload } from './reportWireTypes'

const PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 2,
  log_excerpt: '{"lines":["boom"]}',
  app_version: '1.0.0',
  user_notes: 'mat 2'
}

describe('buildGitHubIssueUpdateComment', () => {
  it('includes folded count and privacy-minimized fields', () => {
    const body = buildGitHubIssueUpdateComment(PAYLOAD, 8)
    expect(body).toContain(PAYLOAD.fingerprint)
    expect(body).toContain('Wire occurrence: 2')
    expect(body).toContain('Catalog occurrence_count: 8')
    expect(body).toContain('`1.0.0`')
    expect(body).not.toContain(PAYLOAD.event_id)
    expect(body).toContain('mat 2')
    expect(body).toContain('No duplicate issue opened')
    expect(body).not.toContain('{"lines":["boom"]}')
  })

  it('redacts likely PII in notes', () => {
    const body = buildGitHubIssueUpdateComment(
      { ...PAYLOAD, user_notes: 'contact ada@club.test' },
      3
    )
    expect(body).not.toContain('ada@club.test')
  })

  it('handles missing and long notes', () => {
    const withoutNotes = { ...PAYLOAD }
    delete withoutNotes.user_notes
    expect(buildGitHubIssueUpdateComment(withoutNotes, 1)).toContain('_none_')

    const long = 'n'.repeat(GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS + 20)
    const body = buildGitHubIssueUpdateComment({ ...PAYLOAD, user_notes: long }, 2)
    expect(body).toContain('_(truncated)_')
    expect(body).not.toContain(long)
  })
})
