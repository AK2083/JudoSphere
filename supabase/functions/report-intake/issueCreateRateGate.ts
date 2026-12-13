/**
 * Burst gate for GitHub **issue creation** only (Feature #138 / Task #164).
 * Comment updates on mapped issues are not counted. Persists in `report_intake_rate_limit_buckets`.
 * Mirrors shared evaluateGitHubIssueCreateRateGate.
 */

import {
  GITHUB_ISSUE_CREATE_RATE_BUCKET_KEY,
  loadRateLimitTimestamps,
  saveRateLimitTimestamps
} from './rateLimitStore.ts'
import type { GitHubIssueCreateRateGateDecision } from './types.ts'
import { GITHUB_ISSUE_CREATE_RATE_MAX, GITHUB_ISSUE_CREATE_RATE_WINDOW_MS } from './types.ts'

/** Pure sliding-window evaluation (shared twin). */
export function evaluateGitHubIssueCreateRateGate(
  priorTimestamps: readonly number[],
  nowMs: number,
  windowMs: number = GITHUB_ISSUE_CREATE_RATE_WINDOW_MS,
  maxCreates: number = GITHUB_ISSUE_CREATE_RATE_MAX
): GitHubIssueCreateRateGateDecision {
  const windowStart = nowMs - windowMs
  const inWindow = priorTimestamps.filter((ts) => ts > windowStart)

  if (inWindow.length >= maxCreates) {
    const oldest = Math.min(...inWindow)
    const retryAfterMs = Math.max(0, oldest + windowMs - nowMs)
    return {
      allow: false,
      error: 'github_create_rate_limited',
      retry_after_seconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      timestamps: inWindow
    }
  }

  return {
    allow: true,
    timestamps: [...inWindow, nowMs]
  }
}

/**
 * Applies the create burst gate (global across fingerprints; DB-backed).
 *
 * @param nowMs - Current time in ms
 * @returns Rate-gate decision for issue **creation**
 */
export async function applyGitHubIssueCreateRateGate(
  nowMs: number = Date.now()
): Promise<GitHubIssueCreateRateGateDecision> {
  const prior = await loadRateLimitTimestamps(GITHUB_ISSUE_CREATE_RATE_BUCKET_KEY)
  const decision = evaluateGitHubIssueCreateRateGate(prior, nowMs)
  await saveRateLimitTimestamps(GITHUB_ISSUE_CREATE_RATE_BUCKET_KEY, decision.timestamps)
  return decision
}
