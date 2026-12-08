/**
 * Types for the GitHub **issue creation** burst gate (Feature #138 / Task #164).
 * Separate from the upload fingerprint rate gate — updates to mapped issues are not gated here.
 */

/** Default window for issue-create burst limiting (1 minute). */
export const GITHUB_ISSUE_CREATE_RATE_WINDOW_MS = 60_000

/** Max new GitHub issues allowed inside the window (global create budget). */
export const GITHUB_ISSUE_CREATE_RATE_MAX = 5

/** Stable error code when issue creation is burst-limited. */
export const GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR = 'github_create_rate_limited' as const

/** Allow decision from the issue-create burst gate. */
export type GitHubIssueCreateRateGateAllow = {
  allow: true
  timestamps: number[]
}

/** Deny decision when the issue-create burst budget is exhausted. */
export type GitHubIssueCreateRateGateDeny = {
  allow: false
  error: typeof GITHUB_ISSUE_CREATE_RATE_LIMITED_ERROR
  retry_after_seconds: number
  timestamps: number[]
}

/** Discriminated allow/deny result for GitHub issue-create burst limiting. */
export type GitHubIssueCreateRateGateDecision =
  GitHubIssueCreateRateGateAllow | GitHubIssueCreateRateGateDeny
