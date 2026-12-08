/**
 * Pure sliding-window gate for GitHub **issue creation** only (Task #164).
 * Does not apply to comment updates on mapped fingerprints.
 */

import {
  GITHUB_ISSUE_CREATE_RATE_MAX,
  GITHUB_ISSUE_CREATE_RATE_WINDOW_MS,
  type GitHubIssueCreateRateGateDecision
} from './gitHubIssueCreateRateGateTypes'

/**
 * Evaluates whether another GitHub issue create is allowed in the sliding window.
 *
 * @param priorTimestamps - Prior successful create times (ms since epoch)
 * @param nowMs - Current time in ms
 * @param windowMs - Sliding window length
 * @param maxCreates - Max creates allowed inside the window
 * @returns Allow/deny decision plus the timestamp list to store next
 */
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
