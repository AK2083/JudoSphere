/// <reference path="./deno.d.ts" />
/**
 * Server-side GitHub client for the issue gate (Feature #138 / Task #161–#162).
 * Reads `GITHUB_TOKEN` + `GITHUB_REPOSITORY` from the Edge runtime only.
 * Issue create: `./createIssue.ts`. Mapped updates (comment): `./updateIssue.ts`.
 * Mirrors `src/shared/lib/reportIntakeValidate/resolveGitHubGateConfig.ts`.
 */

import {
  isGitHubIssueCreateEnabled,
  resolveReportIntakeStage,
  REPORT_INTAKE_STAGE_ENV
} from './reportIntakeStage.ts'
import type { GitHubGateConfig, GitHubGateConfigResult, GitHubGateEnv } from './types.ts'
import {
  GITHUB_GATE_API_BASE_URL_ENV,
  GITHUB_GATE_API_VERSION,
  GITHUB_GATE_DEFAULT_API_BASE_URL,
  GITHUB_GATE_REPOSITORY_ENV,
  GITHUB_GATE_TOKEN_ENV
} from './types.ts'

const OWNER_REPO_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/

/** Parses `owner/repo` into parts (shared twin: parseGitHubRepository). */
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

/** Resolves gate config from an env bag (shared twin: resolveGitHubGateConfig). */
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

/** Builds GitHub REST auth headers (shared twin: buildGitHubApiHeaders). */
export function buildGitHubApiHeaders(config: GitHubGateConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${config.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': GITHUB_GATE_API_VERSION,
    'Content-Type': 'application/json'
  }
}

/** Issues collection URL (create path is a later Task). */
export function githubIssuesCollectionUrl(config: GitHubGateConfig): string {
  return `${config.apiBaseUrl}/repos/${config.owner}/${config.repo}/issues`
}

/** Single-issue URL (update path is a later Task). */
export function githubIssueUrl(config: GitHubGateConfig, issueNumber: number): string {
  return `${githubIssuesCollectionUrl(config)}/${issueNumber}`
}

/**
 * Reads GitHub gate config from `Deno.env` (token never returned to the host).
 *
 * @returns Config result — callers must not log `config.token`
 */
export function readGitHubGateConfigFromEnv(): GitHubGateConfigResult {
  const env: GitHubGateEnv = {
    [GITHUB_GATE_TOKEN_ENV]: Deno.env.get(GITHUB_GATE_TOKEN_ENV),
    [GITHUB_GATE_REPOSITORY_ENV]: Deno.env.get(GITHUB_GATE_REPOSITORY_ENV),
    [GITHUB_GATE_API_BASE_URL_ENV]: Deno.env.get(GITHUB_GATE_API_BASE_URL_ENV),
    [REPORT_INTAKE_STAGE_ENV]: Deno.env.get(REPORT_INTAKE_STAGE_ENV)
  }
  return resolveGitHubGateConfig(env)
}
