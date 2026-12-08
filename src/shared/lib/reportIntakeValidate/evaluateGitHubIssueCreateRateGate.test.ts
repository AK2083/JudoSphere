import { describe, expect, it } from 'vitest'

import { evaluateGitHubIssueCreateRateGate } from './evaluateGitHubIssueCreateRateGate'
import {
  GITHUB_ISSUE_CREATE_RATE_MAX,
  GITHUB_ISSUE_CREATE_RATE_WINDOW_MS
} from './gitHubIssueCreateRateGateTypes'

describe('evaluateGitHubIssueCreateRateGate', () => {
  it('allows creates under the burst budget and records the timestamp', () => {
    const now = 10_000
    const decision = evaluateGitHubIssueCreateRateGate([], now)
    expect(decision).toEqual({ allow: true, timestamps: [now] })
  })

  it('prunes timestamps outside the window before counting', () => {
    const now = 100_000
    const stale = now - GITHUB_ISSUE_CREATE_RATE_WINDOW_MS - 1
    const recent = now - 1_000
    const decision = evaluateGitHubIssueCreateRateGate([stale, recent], now)
    expect(decision.allow).toBe(true)
    if (decision.allow) {
      expect(decision.timestamps).toEqual([recent, now])
    }
  })

  it('denies when the create budget is exhausted and reports retry_after', () => {
    const now = 50_000
    const filled = Array.from({ length: GITHUB_ISSUE_CREATE_RATE_MAX }, (_, i) => now - 500 * i)
    const decision = evaluateGitHubIssueCreateRateGate(filled, now)
    expect(decision.allow).toBe(false)
    if (!decision.allow) {
      expect(decision.error).toBe('github_create_rate_limited')
      expect(decision.retry_after_seconds).toBeGreaterThanOrEqual(1)
      expect(decision.timestamps).toHaveLength(GITHUB_ISSUE_CREATE_RATE_MAX)
    }
  })

  it('honors custom window and max create limits', () => {
    const now = 5_000
    const decision = evaluateGitHubIssueCreateRateGate([4_500, 4_800], now, 1_000, 2)
    expect(decision.allow).toBe(false)
    if (!decision.allow) {
      expect(decision.retry_after_seconds).toBe(1)
    }
  })
})
