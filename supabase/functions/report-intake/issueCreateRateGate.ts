/**
 * In-memory burst gate for GitHub **issue creation** only (Feature #138 / Task #164).
 * Comment updates on mapped issues are not counted. Mirrors shared evaluateGitHubIssueCreateRateGate.
 */

import type { GitHubIssueCreateRateGateDecision } from './types.ts'
import {
  GITHUB_ISSUE_CREATE_RATE_MAX,
  GITHUB_ISSUE_CREATE_RATE_WINDOW_MS
} from './types.ts'

let createHits: number[] = []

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
 * Applies the in-memory create burst gate (global across fingerprints).
 *
 * @param nowMs - Current time in ms
 * @returns Rate-gate decision for issue **creation**
 */
export function applyGitHubIssueCreateRateGate(
  nowMs: number = Date.now()
): GitHubIssueCreateRateGateDecision {
  const decision = evaluateGitHubIssueCreateRateGate(createHits, nowMs)
  createHits = decision.timestamps
  return decision
}

/** Test helper: clears in-memory create timestamps. */
export function resetGitHubIssueCreateRateGateForTests(): void {
  createHits = []
}
