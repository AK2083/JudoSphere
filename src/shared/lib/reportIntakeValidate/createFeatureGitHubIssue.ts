/**
 * Creates a GitHub Feature issue for an unmapped feature-request (Task #178 / #180).
 * Uses issue type `Feature`, label `user request`, assignee AK2083, Planning Status Todo.
 */

import {
  applyFeatureRequestPlanningTodoStatus,
  type GitHubFeatureRequestPlanningStatusConfig,
  resolveFeatureRequestPlanningStatusConfig
} from './applyFeatureRequestPlanningStatus'
import type { GitHubFeatureIssueDraft } from './buildGitHubFeatureIssueDraft'
import {
  GITHUB_ISSUE_CREATE_ERROR_CODES,
  GITHUB_ISSUE_DEFAULT_ASSIGNEE,
  type GitHubFetch,
  type GitHubIssueCreateErrorCode,
  type GitHubIssueCreateResult
} from './createFingerprintGitHubIssue'
import type { JsonObject, JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { githubIssueLabelsForStage } from './reportIntakeStage'
import { buildGitHubApiHeaders, githubIssuesCollectionUrl } from './resolveGitHubGateConfig'

export { GITHUB_ISSUE_CREATE_ERROR_CODES, GITHUB_ISSUE_DEFAULT_ASSIGNEE }
export type { GitHubFetch, GitHubIssueCreateErrorCode, GitHubIssueCreateResult }

/** Issue type name matching GitHub issue type Feature. */
export const GITHUB_ISSUE_TYPE_FEATURE = 'Feature' as const

/** Triage label for in-app user feature requests (clusters wishes without text dedupe). */
export const GITHUB_FEATURE_REQUEST_LABEL = 'user request' as const

function isJsonObject(value: JsonValue): value is JsonObject {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

function readPositiveIssueNumber(value: JsonValue): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return null
  }
  return value
}

/**
 * POSTs a new Feature-typed issue to the configured repository.
 *
 * @param config - Server-only GitHub gate config
 * @param draft - Privacy-minimized title/body (blank-style)
 * @param fetchImpl - Injected fetch (defaults to global `fetch` when present)
 * @param statusConfig - Optional Planning Status ids (defaults from empty env)
 * @returns Created issue number, or a typed failure (never includes the token)
 */
export async function createFeatureGitHubIssue(
  config: GitHubGateConfig,
  draft: GitHubFeatureIssueDraft,
  fetchImpl?: GitHubFetch,
  statusConfig?: GitHubFeatureRequestPlanningStatusConfig
): Promise<GitHubIssueCreateResult> {
  const fetchFn = fetchImpl ?? (globalThis.fetch as GitHubFetch | undefined)
  if (!fetchFn) {
    return { ok: false, error: 'github_create_failed' }
  }

  const createBody: JsonObject = {
    title: draft.title,
    body: draft.body,
    assignees: [GITHUB_ISSUE_DEFAULT_ASSIGNEE],
    labels: githubIssueLabelsForStage(config.stage, [GITHUB_FEATURE_REQUEST_LABEL]),
    type: GITHUB_ISSUE_TYPE_FEATURE
  }

  let response: { ok: boolean; status: number; json: () => Promise<JsonValue> }
  try {
    response = await fetchFn(githubIssuesCollectionUrl(config), {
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

  let payload: JsonValue
  try {
    payload = await response.json()
  } catch {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  if (!isJsonObject(payload)) {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  const issueNumber = readPositiveIssueNumber(payload.number ?? null)
  if (issueNumber == null) {
    return { ok: false, error: 'github_create_invalid_response', status: response.status }
  }

  const htmlUrl = typeof payload.html_url === 'string' ? payload.html_url : null
  const nodeId = typeof payload.node_id === 'string' ? payload.node_id : null
  if (nodeId != null) {
    const resolvedStatus = statusConfig ?? resolveFeatureRequestPlanningStatusConfig({})
    try {
      await applyFeatureRequestPlanningTodoStatus(config, nodeId, resolvedStatus, fetchFn)
    } catch {
      // Soft-skip: intake/create already succeeded.
    }
  }

  return { ok: true, issueNumber, htmlUrl }
}
