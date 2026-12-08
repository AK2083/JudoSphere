import { describe, expect, it } from 'vitest'

import {
  catalogFieldsAfterGitHubIssueCreate,
  decideGitHubIssueMapping
} from './attachGitHubIssueMapping'
import type { ReportWirePayload } from './reportWireTypes'

const PAYLOAD: ReportWirePayload = {
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 1,
  log_excerpt: '{}',
  app_version: '0.0.0'
}

describe('attachGitHubIssueMapping', () => {
  it('skips create when remote_ref is already mapped', () => {
    expect(decideGitHubIssueMapping('135', PAYLOAD)).toEqual({
      action: 'skip_mapped',
      remote_ref: '135'
    })
    expect(decideGitHubIssueMapping('#42', PAYLOAD)).toEqual({
      action: 'skip_mapped',
      remote_ref: '42'
    })
  })

  it('builds a create draft when unmapped', () => {
    const decision = decideGitHubIssueMapping(null, PAYLOAD)
    expect(decision.action).toBe('create')
    if (decision.action === 'create') {
      expect(decision.draft.title).toContain('[JudoSphere report]')
      expect(decision.draft.body).toContain(PAYLOAD.fingerprint)
    }
    expect(decideGitHubIssueMapping('', PAYLOAD).action).toBe('create')
  })

  it('maps a created issue number onto known + remote_ref', () => {
    expect(catalogFieldsAfterGitHubIssueCreate(99)).toEqual({
      remote_ref: '99',
      status: 'known'
    })
    expect(catalogFieldsAfterGitHubIssueCreate(0)).toBeNull()
  })
})
