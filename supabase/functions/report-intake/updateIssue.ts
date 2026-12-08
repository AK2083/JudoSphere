/**
 * GitHub Issues comment update for mapped fingerprints (Feature #138 / Task #163).
 * Mirrors `updateFingerprintGitHubIssue.ts`. Never creates a second issue.
 */

import type { GitHubGateConfig } from './types.ts'
import { buildGitHubApiHeaders, githubIssueUrl } from './githubClient.ts'

/** Stable error codes for GitHub Issues comment-update failures. */
export const GITHUB_ISSUE_UPDATE_ERROR_CODES = [
  'github_update_failed',
  'github_update_invalid_issue'
] as const

/** One of {@link GITHUB_ISSUE_UPDATE_ERROR_CODES}. */
export type GitHubIssueUpdateErrorCode = (typeof GITHUB_ISSUE_UPDATE_ERROR_CODES)[number]

/** Successful mapped-issue comment update. */
export type GitHubIssueUpdateSuccess = {
  ok: true
  issueNumber: number
}

/** Failed mapped-issue comment update (token never included). */
export type GitHubIssueUpdateFailure = {
  ok: false
  error: GitHubIssueUpdateErrorCode
  status?: number
}

/** Discriminated result of updating a mapped fingerprint GitHub issue. */
export type GitHubIssueUpdateResult = GitHubIssueUpdateSuccess | GitHubIssueUpdateFailure

/** POSTs a comment on an existing issue. Never creates a new issue. */
export async function updateFingerprintGitHubIssue(
  config: GitHubGateConfig,
  issueNumber: number,
  commentBody: string
): Promise<GitHubIssueUpdateResult> {
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return { ok: false, error: 'github_update_invalid_issue' }
  }

  let response: Response
  try {
    response = await fetch(`${githubIssueUrl(config, issueNumber)}/comments`, {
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
