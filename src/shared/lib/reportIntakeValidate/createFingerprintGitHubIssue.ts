/**
 * Creates a GitHub issue for an unmapped fingerprint (Feature #138 / Task #162).
 * Pure aside from the injected `fetch` — token stays in the caller’s config object.
 */

import type { GitHubIssueDraft } from './buildGitHubIssueDraft'
import type { JsonObject, JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { buildGitHubApiHeaders, githubIssuesCollectionUrl } from './resolveGitHubGateConfig'

/** Default GitHub login assigned on intake-created Bug issues. */
export const GITHUB_ISSUE_DEFAULT_ASSIGNEE = 'AK2083' as const

/** Issue type name matching `.github/ISSUE_TEMPLATE/bug.yml` (`type: bug` → Bug). */
export const GITHUB_ISSUE_TYPE_BUG = 'Bug' as const

export /**
 *
 */
const GITHUB_ISSUE_CREATE_ERROR_CODES = [
  'github_create_failed',
  'github_create_invalid_response'
] as const

/**
 *
 */
export type GitHubIssueCreateErrorCode = (typeof GITHUB_ISSUE_CREATE_ERROR_CODES)[number]

/**
 *
 */
export type GitHubIssueCreateSuccess = {
  ok: true
  issueNumber: number
  htmlUrl: string | null
}

/**
 *
 */
export type GitHubIssueCreateFailure = {
  ok: false
  error: GitHubIssueCreateErrorCode
  status?: number
}

/**
 *
 */
export type GitHubIssueCreateResult = GitHubIssueCreateSuccess | GitHubIssueCreateFailure

/**
 *
 */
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
 * @param draft - Privacy-minimized title/body
 * @param fetchImpl - Injected fetch (defaults to global `fetch` when present)
 * @returns Created issue number, or a typed failure (never includes the token)
 */
export async function createFingerprintGitHubIssue(
  config: GitHubGateConfig,
  draft: GitHubIssueDraft,
  fetchImpl?: GitHubFetch
): Promise<GitHubIssueCreateResult> {
  const fetchFn = fetchImpl ?? (globalThis.fetch as GitHubFetch | undefined)
  if (!fetchFn) {
    return { ok: false, error: 'github_create_failed' }
  }

  let response: { ok: boolean; status: number; json: () => Promise<JsonValue> }
  try {
    response = await fetchFn(githubIssuesCollectionUrl(config), {
      method: 'POST',
      headers: buildGitHubApiHeaders(config),
      body: JSON.stringify({
        title: draft.title,
        body: draft.body,
        assignees: [GITHUB_ISSUE_DEFAULT_ASSIGNEE],
        type: GITHUB_ISSUE_TYPE_BUG
      })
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
  return { ok: true, issueNumber, htmlUrl }
}
