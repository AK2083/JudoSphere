import { describe, expect, it } from 'vitest'

import {
  buildGitHubFeatureIssueDraft,
  GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS,
  GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS
} from './buildGitHubFeatureIssueDraft'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

const PAYLOAD: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  description: 'Staff leave the host; need a read-only queue.'
}

describe('buildGitHubFeatureIssueDraft', () => {
  it('builds a blank-style title and description body', () => {
    const draft = buildGitHubFeatureIssueDraft(PAYLOAD)
    expect(draft.title).toBe('Queue on LAN')
    expect(draft.body).toContain(PAYLOAD.description)
    expect(draft.body).toContain('App version: `0.0.0`')
    expect(draft.body).not.toContain('## User Story')
    expect(draft.body).not.toContain('## Acceptance Criteria')
    expect(draft.body).not.toContain('Importance:')
    expect(draft.body).not.toContain('service_role')
    expect(draft.body).not.toContain('ghp_')
  })

  it('truncates long titles and descriptions', () => {
    const longTitle = 'X'.repeat(GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS + 10)
    const longDescription = 'n'.repeat(GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS + 20)
    const draft = buildGitHubFeatureIssueDraft({
      ...PAYLOAD,
      title: longTitle,
      description: longDescription
    })
    expect(draft.title.endsWith('…')).toBe(true)
    expect(draft.title.startsWith('Feature:')).toBe(false)
    expect(draft.body).toContain('… _(truncated)_')
  })

  it('redacts likely PII in title and description', () => {
    const draft = buildGitHubFeatureIssueDraft({
      ...PAYLOAD,
      title: 'email=ada@club.test',
      description: 'call +49 170 1234567'
    })
    expect(draft.title).not.toContain('ada@club.test')
    expect(draft.body).not.toContain('170 1234567')
  })
})
