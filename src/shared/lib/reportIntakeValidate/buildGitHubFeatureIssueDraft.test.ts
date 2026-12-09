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
  it('builds a Feature title and description body with AC placeholders', () => {
    const draft = buildGitHubFeatureIssueDraft(PAYLOAD)
    expect(draft.title).toBe('Feature: Queue on LAN')
    expect(draft.body).toContain('## Description')
    expect(draft.body).toContain(PAYLOAD.description)
    expect(draft.body).toContain('## Acceptance Criteria')
    expect(draft.body).toContain('- [ ]')
    expect(draft.body).not.toContain('Importance:')
    expect(draft.body).not.toContain('## Problem')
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
    expect(draft.title.startsWith('Feature: ')).toBe(true)
    expect(draft.title.endsWith('…')).toBe(true)
    expect(draft.body).toContain('… _(truncated)_')
  })
})
