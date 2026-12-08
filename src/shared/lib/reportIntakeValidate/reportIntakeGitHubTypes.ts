/**
 * Types and env names for the server-side GitHub issue gate (Feature #138 / Task #161).
 * Secrets stay on the Edge Function only — never ship these values in the desktop app.
 */

/** Edge/server env key for the GitHub bot/token (classic PAT, fine-grained PAT, or App token). */
export const GITHUB_GATE_TOKEN_ENV = 'GITHUB_TOKEN' as const

/** Edge/server env key for `owner/repo` of the issues target. */
export const GITHUB_GATE_REPOSITORY_ENV = 'GITHUB_REPOSITORY' as const

/** Optional Edge/server env key to override the GitHub API base URL (tests / GHES). */
export const GITHUB_GATE_API_BASE_URL_ENV = 'GITHUB_API_BASE_URL' as const

/** Default public GitHub REST API base. */
export const GITHUB_GATE_DEFAULT_API_BASE_URL = 'https://api.github.com' as const

/** GitHub REST API version header value. */
export const GITHUB_GATE_API_VERSION = '2022-11-28' as const

export /**
 *
 */
const GITHUB_GATE_CONFIG_ERROR_CODES = [
  'github_token_missing',
  'github_repository_missing',
  'github_repository_invalid'
] as const

/**
 *
 */
export type GitHubGateConfigErrorCode = (typeof GITHUB_GATE_CONFIG_ERROR_CODES)[number]

/** Resolved server-only GitHub gate credentials and target repo. */
export type GitHubGateConfig = {
  token: string
  owner: string
  repo: string
  apiBaseUrl: string
}

/**
 *
 */
export type GitHubGateConfigSuccess = {
  ok: true
  config: GitHubGateConfig
}

/**
 *
 */
export type GitHubGateConfigFailure = {
  ok: false
  error: GitHubGateConfigErrorCode
}

/**
 *
 */
export type GitHubGateConfigResult = GitHubGateConfigSuccess | GitHubGateConfigFailure

/**
 * Minimal env bag for resolving gate config (Deno.env or test doubles).
 * Values are read-only strings; missing keys are `undefined`.
 */
export type GitHubGateEnv = Readonly<Record<string, string | undefined>>
