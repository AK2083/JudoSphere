import { describe, expect, it } from 'vitest'

import {
  catalogFieldsAfterGitHubIssueCreate,
  decideGitHubIssueMapping
} from './attachGitHubIssueMapping'
import type { ReportWireBugPayload } from './reportWireTypes'

const PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 1,
  log_excerpt: '{}',
  app_version: '0.0.0'
}

describe('attachGitHubIssueMapping', () => {
  it('updates when remote_ref is already mapped (no second create)', () => {
    const decision = decideGitHubIssueMapping('135', PAYLOAD, 6)
    expect(decision).toEqual({
      action: 'update',
      issueNumber: 135,
      remote_ref: '135',
      commentBody: expect.stringContaining('Catalog occurrence_count: 6')
    })
    if (decision.action === 'update') {
      expect(decision.commentBody).toContain(PAYLOAD.fingerprint)
      expect(decision.commentBody).toContain('No duplicate issue opened')
    }

    const hashed = decideGitHubIssueMapping('#42', PAYLOAD, 3)
    expect(hashed.action).toBe('update')
    if (hashed.action === 'update') {
      expect(hashed.issueNumber).toBe(42)
      expect(hashed.remote_ref).toBe('42')
    }
  })

  it('builds a create draft when unmapped', () => {
    const decision = decideGitHubIssueMapping(null, PAYLOAD, 1)
    expect(decision.action).toBe('create')
    if (decision.action === 'create') {
      expect(decision.draft.title).toContain('Bug: user report')
      expect(decision.draft.body).toContain(PAYLOAD.fingerprint)
    }
    expect(decideGitHubIssueMapping('', PAYLOAD, 1).action).toBe('create')
  })

  it('maps a created issue number onto known + remote_ref', () => {
    expect(catalogFieldsAfterGitHubIssueCreate(99)).toEqual({
      remote_ref: '99',
      status: 'known'
    })
    expect(catalogFieldsAfterGitHubIssueCreate(0)).toBeNull()
  })
})
