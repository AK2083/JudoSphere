/**
 * Pure GitHub gate config resolution (no I/O). Edge twin reads Deno.env then calls these helpers.
 */

import {
  GITHUB_GATE_API_BASE_URL_ENV,
  GITHUB_GATE_API_VERSION,
  GITHUB_GATE_DEFAULT_API_BASE_URL,
  GITHUB_GATE_REPOSITORY_ENV,
  GITHUB_GATE_TOKEN_ENV,
  type GitHubGateConfig,
  type GitHubGateConfigResult,
  type GitHubGateEnv
} from './reportIntakeGitHubTypes'
import { isGitHubIssueCreateEnabled, resolveReportIntakeStage } from './reportIntakeStage'

const OWNER_REPO_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/

/**
 * Parses `owner/repo` into parts.
 *
 * @param repository - Raw `GITHUB_REPOSITORY` value
 * @returns Owner/repo pair, or `null` when the shape is invalid
 */
export function parseGitHubRepository(
  repository: string | null | undefined
): { owner: string; repo: string } | null {
  if (repository == null) {
    return null
  }
  const trimmed = repository.trim()
  if (trimmed.length === 0) {
    return null
  }
  const match = OWNER_REPO_RE.exec(trimmed)
  if (!match) {
    return null
  }
  return { owner: match[1], repo: match[2] }
}

/**
 * Resolves server-only GitHub gate config from an env bag.
 *
 * @param env - Key/value env (Edge `Deno.env` or tests)
 * @returns Config or a typed missing/invalid error — never logs the token
 */
export function resolveGitHubGateConfig(env: GitHubGateEnv): GitHubGateConfigResult {
  const stage = resolveReportIntakeStage(env)
  if (!isGitHubIssueCreateEnabled(stage)) {
    return { ok: false, error: 'github_disabled_for_stage' }
  }

  const token = env[GITHUB_GATE_TOKEN_ENV]?.trim() ?? ''
  if (token.length === 0) {
    return { ok: false, error: 'github_token_missing' }
  }

  const repositoryRaw = env[GITHUB_GATE_REPOSITORY_ENV]
  if (repositoryRaw == null || repositoryRaw.trim().length === 0) {
    return { ok: false, error: 'github_repository_missing' }
  }

  const parsed = parseGitHubRepository(repositoryRaw)
  if (!parsed) {
    return { ok: false, error: 'github_repository_invalid' }
  }

  const apiBaseOverride = env[GITHUB_GATE_API_BASE_URL_ENV]?.trim() ?? ''
  const apiBaseUrl =
    apiBaseOverride.length > 0
      ? apiBaseOverride.replace(/\/+$/, '')
      : GITHUB_GATE_DEFAULT_API_BASE_URL

  return {
    ok: true,
    config: {
      token,
      owner: parsed.owner,
      repo: parsed.repo,
      apiBaseUrl,
      stage
    }
  }
}

/**
 * Builds GitHub REST auth headers for the gate. Does not perform network I/O.
 *
 * @param config - Resolved gate config
 * @returns Header map suitable for `fetch`
 */
export function buildGitHubApiHeaders(config: GitHubGateConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${config.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': GITHUB_GATE_API_VERSION,
    'Content-Type': 'application/json'
  }
}

/**
 * Issues collection URL for the configured repo (create path lands in a later Task).
 *
 * @param config - Resolved gate config
 * @returns Absolute REST URL for the repo issues collection
 */
export function githubIssuesCollectionUrl(config: GitHubGateConfig): string {
  return `${config.apiBaseUrl}/repos/${config.owner}/${config.repo}/issues`
}

/**
 * Single-issue URL for updates (update path lands in a later Task).
 *
 * @param config - Resolved gate config
 * @param issueNumber - Positive GitHub issue number
 * @returns Absolute REST URL for one issue
 */
export function githubIssueUrl(config: GitHubGateConfig, issueNumber: number): string {
  return `${githubIssuesCollectionUrl(config)}/${issueNumber}`
}
