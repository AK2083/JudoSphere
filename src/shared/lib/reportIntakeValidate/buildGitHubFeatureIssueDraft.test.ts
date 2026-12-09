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
  problem: 'Staff leave the host',
  desired_outcome: 'Read-only queue',
  use_case: 'Weigh-in morning',
  workaround: 'Paper',
  importance: 'nice_to_have',
  user_notes: 'desk note'
}

describe('buildGitHubFeatureIssueDraft', () => {
  it('builds a Feature title and template-aligned body without Bug severity language', () => {
    const draft = buildGitHubFeatureIssueDraft(PAYLOAD)
    expect(draft.title).toBe('Feature: Queue on LAN')
    expect(draft.body).toContain('## User Story')
    expect(draft.body).toContain('## Acceptance Criteria')
    expect(draft.body).toContain(PAYLOAD.problem)
    expect(draft.body).toContain('nice_to_have')
    expect(draft.body).not.toContain('Fingerprint:')
    expect(draft.body).not.toContain('## Severity')
    expect(draft.body).not.toContain('service_role')
    expect(draft.body).not.toContain('ghp_')
  })

  it('truncates long titles and handles missing optional fields', () => {
    const longTitle = 'X'.repeat(GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS + 10)
    const draft = buildGitHubFeatureIssueDraft({
      ...PAYLOAD,
      title: longTitle,
      workaround: undefined,
      user_notes: undefined,
      importance: undefined
    })
    expect(draft.title.startsWith('Feature: ')).toBe(true)
    expect(draft.title.endsWith('…')).toBe(true)
    expect(draft.body).toContain('_None provided._')
    expect(draft.body).toContain('_No additional organizer notes._')
    expect(draft.body).toContain('unspecified')
  })

  it('truncates long notes and workaround text', () => {
    const long = 'n'.repeat(GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS + 20)
    const draft = buildGitHubFeatureIssueDraft({
      ...PAYLOAD,
      user_notes: long,
      workaround: long
    })
    expect(draft.body).toContain('… _(truncated)_')
  })
})
