/**
 * Types and env names for the server-side GitHub issue gate (Feature #138 / Task #161).
 * Secrets stay on the Edge Function only — never ship these values in the desktop app.
 */

/** Edge/server env key for the GitHub bot/token (classic PAT, fine-grained PAT, or App token). */
export const GITHUB_GATE_TOKEN_ENV = 'GITHUB_TOKEN' as const

/**
 * Edge/server env key for `owner/repo` of the issues target.
 * Same name on every stage — set a different value per Edge deployment
 * (e.g. `…/JudoSphere-test` on test, `…/JudoSphere` on production).
 */
export const GITHUB_GATE_REPOSITORY_ENV = 'GITHUB_REPOSITORY' as const

/** Optional Edge/server env key to override the GitHub API base URL (tests / GHES). */
export const GITHUB_GATE_API_BASE_URL_ENV = 'GITHUB_API_BASE_URL' as const

/** Default public GitHub REST API base. */
export const GITHUB_GATE_DEFAULT_API_BASE_URL = 'https://api.github.com' as const

/** GitHub REST API version header value. */
export const GITHUB_GATE_API_VERSION = '2022-11-28' as const

/** Stable error codes when resolving GitHub gate config from env. */
export const GITHUB_GATE_CONFIG_ERROR_CODES = [
  'github_token_missing',
  'github_repository_missing',
  'github_repository_invalid',
  'github_disabled_for_stage'
] as const

/** One of {@link GITHUB_GATE_CONFIG_ERROR_CODES}. */
export type GitHubGateConfigErrorCode = (typeof GITHUB_GATE_CONFIG_ERROR_CODES)[number]

/** Resolved server-only GitHub gate credentials and target repo. */
export type GitHubGateConfig = {
  token: string
  owner: string
  repo: string
  apiBaseUrl: string
  /** Intake stage that authorized this config (`test` or `production`). */
  stage: 'test' | 'production'
}

/** Successful GitHub gate config resolution. */
export type GitHubGateConfigSuccess = {
  ok: true
  config: GitHubGateConfig
}

/** Failed GitHub gate config resolution (token never included). */
export type GitHubGateConfigFailure = {
  ok: false
  error: GitHubGateConfigErrorCode
}

/** Discriminated result of resolving GitHub gate config. */
export type GitHubGateConfigResult = GitHubGateConfigSuccess | GitHubGateConfigFailure

/**
 * Minimal env bag for resolving gate config (Deno.env or test doubles).
 * Values are read-only strings; missing keys are `undefined`.
 */
export type GitHubGateEnv = Readonly<Record<string, string | undefined>>
