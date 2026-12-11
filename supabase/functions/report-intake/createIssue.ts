/**
 * GitHub Issues create for unknown fingerprints (Feature #138 / Task #162–#168).
 * Mirrors `createFingerprintGitHubIssue.ts`. Token never returned to the host.
 */

import {
  applyPlanningSeverityField,
  buildIssueFieldValuesForSeverity,
  resolveGitHubSeverityFieldConfigFromEnv
} from './applySeverityField.ts'
import { githubIssueLabelsForStage } from './reportIntakeStage.ts'
import type { GitHubGateConfig, GitHubIssueCreateErrorCode, GitHubIssueDraft } from './types.ts'
import { buildGitHubApiHeaders, githubIssuesCollectionUrl } from './githubClient.ts'

/** Default GitHub login assigned on intake-created Bug issues. */
export const GITHUB_ISSUE_DEFAULT_ASSIGNEE = 'AK2083' as const

/** Issue type name matching the Bug issue template. */
export const GITHUB_ISSUE_TYPE_BUG = 'Bug' as const

/** Re-export of create error codes from shared domain types. */
export type { GitHubIssueCreateErrorCode }

/** Successful GitHub Issues create outcome. */
export type GitHubIssueCreateSuccess = {
  ok: true
  issueNumber: number
  htmlUrl: string | null
}

/** Failed GitHub Issues create outcome (token never included). */
export type GitHubIssueCreateFailure = {
  ok: false
  error: GitHubIssueCreateErrorCode
  status?: number
}

/** Discriminated result of creating a fingerprint GitHub issue. */
export type GitHubIssueCreateResult = GitHubIssueCreateSuccess | GitHubIssueCreateFailure

function readPositiveIssueNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return null
  }
  return value
}

/** POSTs a new issue to the configured repository. */
export async function createFingerprintGitHubIssue(
  config: GitHubGateConfig,
  draft: GitHubIssueDraft
): Promise<GitHubIssueCreateResult> {
  const fieldConfig = resolveGitHubSeverityFieldConfigFromEnv()
  const issueFieldValues = buildIssueFieldValuesForSeverity(draft.severity, fieldConfig)
  const labels = githubIssueLabelsForStage(config.stage)
  const createBody: Record<string, unknown> = {
    title: draft.title,
    body: draft.body,
    assignees: [GITHUB_ISSUE_DEFAULT_ASSIGNEE],
    type: GITHUB_ISSUE_TYPE_BUG
  }
  if (labels.length > 0) {
    createBody.labels = labels
  }
  if (issueFieldValues.length > 0) {
    createBody.issue_field_values = issueFieldValues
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
      await applyPlanningSeverityField(config, record.node_id, draft.severity, fieldConfig)
    } catch {
      // Soft-skip
    }
  }

  return { ok: true, issueNumber, htmlUrl }
}
