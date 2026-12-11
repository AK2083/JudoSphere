import { describe, expect, it } from 'vitest'

import {
  decideGitHubFeatureIssueMapping,
  eventFieldsAfterGitHubFeatureIssueCreate
} from './attachGitHubFeatureIssueMapping'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

const PAYLOAD: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  description: 'Staff leave the host; need a read-only queue.'
}

describe('decideGitHubFeatureIssueMapping', () => {
  it('creates when unmapped and updates when remote_ref is present', () => {
    const create = decideGitHubFeatureIssueMapping(null, PAYLOAD)
    expect(create.action).toBe('create')
    if (create.action === 'create') {
      expect(create.draft.title).toBe(PAYLOAD.title)
      expect(create.draft.body).toContain(PAYLOAD.description)
      expect(create.draft.body).not.toContain('## User Story')
    }

    const update = decideGitHubFeatureIssueMapping('99', PAYLOAD)
    expect(update).toEqual({
      action: 'update',
      issueNumber: 99,
      remote_ref: '99',
      commentBody: expect.stringContaining('idempotent re-send')
    })
  })
})

describe('eventFieldsAfterGitHubFeatureIssueCreate', () => {
  it('maps positive issue numbers to remote_ref + known', () => {
    expect(eventFieldsAfterGitHubFeatureIssueCreate(42)).toEqual({
      remote_ref: '42',
      status: 'known'
    })
    expect(eventFieldsAfterGitHubFeatureIssueCreate(0)).toBeNull()
  })
})
