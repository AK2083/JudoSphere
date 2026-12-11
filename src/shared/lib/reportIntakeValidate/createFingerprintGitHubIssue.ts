/**
 * Creates a GitHub issue for an unmapped fingerprint (Feature #138 / Task #162–#168).
 * Pure aside from the injected `fetch` — token stays in the caller’s config object.
 */

import {
  applyPlanningSeverityField,
  buildIssueFieldValuesForSeverity,
  type GitHubSeverityFieldConfig,
  resolveGitHubSeverityFieldConfig
} from './applyGitHubIssueSeverityField'
import type { GitHubIssueDraft } from './buildGitHubIssueDraft'
import type { JsonObject, JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { githubIssueLabelsForStage } from './reportIntakeStage'
import { buildGitHubApiHeaders, githubIssuesCollectionUrl } from './resolveGitHubGateConfig'

/** Default GitHub login assigned on intake-created Bug issues. */
export const GITHUB_ISSUE_DEFAULT_ASSIGNEE = 'AK2083' as const

/** Issue type name matching `.github/ISSUE_TEMPLATE/bug.yml` (`type: bug` → Bug). */
export const GITHUB_ISSUE_TYPE_BUG = 'Bug' as const

/** Stable error codes for GitHub Issues create failures. */
export const GITHUB_ISSUE_CREATE_ERROR_CODES = [
  'github_create_failed',
  'github_create_invalid_response'
] as const

/** One of {@link GITHUB_ISSUE_CREATE_ERROR_CODES}. */
export type GitHubIssueCreateErrorCode = (typeof GITHUB_ISSUE_CREATE_ERROR_CODES)[number]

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

/** Injected fetch shape for GitHub REST/GraphQL calls in tests and Deno. */
export type GitHubFetch = (
  input: string,
  init?: {
    method?: string
    headers?: Record<string, string>
    body?: string
  }
) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<JsonValue>
}>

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
 * POSTs a new issue to the configured repository.
 *
 * @param config - Server-only GitHub gate config
 * @param draft - Privacy-minimized title/body + severity
 * @param fetchImpl - Injected fetch (defaults to global `fetch` when present)
 * @param severityFieldConfig - Optional pre-resolved severity field config
 * @returns Created issue number, or a typed failure (never includes the token)
 */
export async function createFingerprintGitHubIssue(
  config: GitHubGateConfig,
  draft: GitHubIssueDraft,
  fetchImpl?: GitHubFetch,
  severityFieldConfig?: GitHubSeverityFieldConfig
): Promise<GitHubIssueCreateResult> {
  const fetchFn = fetchImpl ?? (globalThis.fetch as GitHubFetch | undefined)
  if (!fetchFn) {
    return { ok: false, error: 'github_create_failed' }
  }

  const fieldConfig = severityFieldConfig ?? resolveGitHubSeverityFieldConfig({})
  const issueFieldValues = buildIssueFieldValuesForSeverity(draft.severity, fieldConfig)

  const labels = githubIssueLabelsForStage(config.stage)
  const createBody: JsonObject = {
    title: draft.title,
    body: draft.body,
    assignees: [GITHUB_ISSUE_DEFAULT_ASSIGNEE],
    type: GITHUB_ISSUE_TYPE_BUG
  }
  if (labels.length > 0) {
    Object.assign(createBody, { labels })
  }
  if (issueFieldValues.length > 0) {
    Object.assign(createBody, { issue_field_values: issueFieldValues })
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
    try {
      await applyPlanningSeverityField(config, nodeId, draft.severity, fieldConfig, fetchFn)
    } catch {
      // Soft-skip: intake/create already succeeded.
    }
  }

  return { ok: true, issueNumber, htmlUrl }
}
