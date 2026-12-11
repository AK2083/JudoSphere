/**
 * GitHub Feature issue create for feature-request intake (mirrors createFeatureGitHubIssue.ts).
 */

import {
  applyFeatureRequestPlanningTodoStatus,
  resolveFeatureRequestPlanningStatusConfigFromEnv
} from './applyFeatureRequestPlanningStatus.ts'
import { githubIssueLabelsForStage } from './reportIntakeStage.ts'
import type {
  GitHubFeatureIssueDraft,
  GitHubGateConfig,
  GitHubIssueCreateErrorCode
} from './types.ts'
import { buildGitHubApiHeaders, githubIssuesCollectionUrl } from './githubClient.ts'

/** Default GitHub login assigned on intake-created Feature issues. */
export const GITHUB_ISSUE_DEFAULT_ASSIGNEE = 'AK2083' as const

/** Issue type name matching the Feature issue type. */
export const GITHUB_ISSUE_TYPE_FEATURE = 'Feature' as const

/** Triage label for in-app user feature requests. */
export const GITHUB_FEATURE_REQUEST_LABEL = 'user request' as const

export type { GitHubIssueCreateErrorCode }

export type GitHubIssueCreateSuccess = {
  ok: true
  issueNumber: number
  htmlUrl: string | null
}

export type GitHubIssueCreateFailure = {
  ok: false
  error: GitHubIssueCreateErrorCode
  status?: number
}

export type GitHubIssueCreateResult = GitHubIssueCreateSuccess | GitHubIssueCreateFailure

function readPositiveIssueNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return null
  }
  return value
}

/** POSTs a new Feature-typed issue with user-request label and Planning Todo. */
export async function createFeatureGitHubIssue(
  config: GitHubGateConfig,
  draft: GitHubFeatureIssueDraft
): Promise<GitHubIssueCreateResult> {
  const createBody: Record<string, unknown> = {
    title: draft.title,
    body: draft.body,
    assignees: [GITHUB_ISSUE_DEFAULT_ASSIGNEE],
    labels: githubIssueLabelsForStage(config.stage, [GITHUB_FEATURE_REQUEST_LABEL]),
    type: GITHUB_ISSUE_TYPE_FEATURE
  }

  let response: Response
  try {
    response = await fetch(githubIssuesCollectionUrl(config), {
      method: 'POST',
      headers: buildGitHubApiHeaders(config),
      body: JSON.stringify(createBody)
    })
  } catch {
    return { ok: false, error: 'github_create_failed' }
  }

  if (!response.ok) {
    return { ok: false, error: 'github_create_failed', status: response.status }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  const record = payload as { number?: unknown; html_url?: unknown; node_id?: unknown }
  const issueNumber = readPositiveIssueNumber(record.number)
  if (issueNumber == null) {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  const htmlUrl = typeof record.html_url === 'string' ? record.html_url : null
  if (typeof record.node_id === 'string') {
    try {
      await applyFeatureRequestPlanningTodoStatus(
        config,
        record.node_id,
        resolveFeatureRequestPlanningStatusConfigFromEnv()
      )
    } catch {
      // Soft-skip: intake/create already succeeded.
    }
  }

  return { ok: true, issueNumber, htmlUrl }
}
