/**
 * Updates a mapped fingerprint’s GitHub issue via comment (Feature #138 / Task #163).
 * Does not create a second issue.
 */

import type { GitHubFetch } from './createFingerprintGitHubIssue'
import type { JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { buildGitHubApiHeaders, githubIssueUrl } from './resolveGitHubGateConfig'

export /**
 *
 */
const GITHUB_ISSUE_UPDATE_ERROR_CODES = [
  'github_update_failed',
  'github_update_invalid_issue'
] as const

/**
 *
 */
export type GitHubIssueUpdateErrorCode = (typeof GITHUB_ISSUE_UPDATE_ERROR_CODES)[number]

/**
 *
 */
export type GitHubIssueUpdateSuccess = {
  ok: true
  issueNumber: number
}

/**
 *
 */
export type GitHubIssueUpdateFailure = {
  ok: false
  error: GitHubIssueUpdateErrorCode
  status?: number
}

/**
 *
 */
export type GitHubIssueUpdateResult = GitHubIssueUpdateSuccess | GitHubIssueUpdateFailure

/**
 * POSTs a comment on an existing issue. Never creates a new issue.
 *
 * @param config - Server-only GitHub gate config
 * @param issueNumber - Positive mapped issue number
 * @param commentBody - Privacy-minimized markdown comment
 * @param fetchImpl - Injected fetch (defaults to global `fetch` when present)
 * @returns Success with the same issue number, or a typed failure
 */
export async function updateFingerprintGitHubIssue(
  config: GitHubGateConfig,
  issueNumber: number,
  commentBody: string,
  fetchImpl?: GitHubFetch
): Promise<GitHubIssueUpdateResult> {
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return { ok: false, error: 'github_update_invalid_issue' }
  }

  const fetchFn = fetchImpl ?? (globalThis.fetch as GitHubFetch | undefined)
  if (!fetchFn) {
    return { ok: false, error: 'github_update_failed' }
  }

  let response: { ok: boolean; status: number; json: () => Promise<JsonValue> }
  try {
    response = await fetchFn(`${githubIssueUrl(config, issueNumber)}/comments`, {
      method: 'POST',
      headers: buildGitHubApiHeaders(config),
      body: JSON.stringify({ body: commentBody })
    })
  } catch {
    return { ok: false, error: 'github_update_failed' }
  }

  if (!response.ok) {
    return { ok: false, error: 'github_update_failed', status: response.status }
  }

  return { ok: true, issueNumber }
}
