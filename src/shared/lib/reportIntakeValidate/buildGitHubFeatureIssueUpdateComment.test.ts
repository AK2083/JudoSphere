import { describe, expect, it } from 'vitest'

import {
  buildGitHubFeatureIssueUpdateComment,
  GITHUB_FEATURE_ISSUE_UPDATE_NOTES_MAX_CHARS
} from './buildGitHubFeatureIssueUpdateComment'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

const PAYLOAD: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  description: 'Staff leave the host'
}

describe('buildGitHubFeatureIssueUpdateComment', () => {
  it('mentions idempotent re-send with title and description', () => {
    const body = buildGitHubFeatureIssueUpdateComment(PAYLOAD)
    expect(body).toContain('idempotent re-send')
    expect(body).toContain('Queue on LAN')
    expect(body).toContain('Staff leave the host')
    expect(body).toContain('fingerprint catalog was not updated')
    expect(body).not.toContain('occurrence')
  })

  it('truncates long descriptions', () => {
    const long = 'n'.repeat(GITHUB_FEATURE_ISSUE_UPDATE_NOTES_MAX_CHARS + 20)
    expect(buildGitHubFeatureIssueUpdateComment({ ...PAYLOAD, description: long })).toContain(
      '_(truncated)_'
    )
  })
})
