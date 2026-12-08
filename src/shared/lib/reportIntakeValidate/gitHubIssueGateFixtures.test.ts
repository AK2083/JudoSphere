import { describe, expect, it } from 'vitest'

import {
  GITHUB_ISSUE_GATE_DECISION_FIXTURES,
  gitHubIssueCreateRateGateEngages,
  runGitHubIssueGateDecisionFixtures
} from './gitHubIssueGateFixtures'

describe('gitHubIssueGateFixtures', () => {
  it('covers unmapped → create and mapped → update without duplicates', () => {
    expect(GITHUB_ISSUE_GATE_DECISION_FIXTURES.map((f) => f.id)).toEqual([
      'unmapped_create',
      'mapped_update'
    ])
    expect(runGitHubIssueGateDecisionFixtures()).toEqual([])
  })

  it('reports fixtures that disagree with the mapping decision', () => {
    expect(
      runGitHubIssueGateDecisionFixtures([
        {
          id: 'unmapped_create',
          expectedAction: 'update',
          remoteRef: null,
          occurrenceCount: 1
        }
      ])
    ).toEqual(['unmapped_create'])
  })

  it('reports mapped fixtures when the issue number does not match', () => {
    expect(
      runGitHubIssueGateDecisionFixtures([
        {
          id: 'mapped_update',
          expectedAction: 'update',
          remoteRef: '99',
          occurrenceCount: 4
        }
      ])
    ).toEqual(['mapped_update'])
  })

  it('covers create-rate gate engagement under flood', () => {
    expect(gitHubIssueCreateRateGateEngages()).toBe(true)
  })
})
