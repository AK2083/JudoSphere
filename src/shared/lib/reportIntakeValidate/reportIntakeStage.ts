/**
 * Report-intake deployment stage (aligns Edge GitHub create with Supabase stages).
 * Secrets stay on the Edge Function — never ship stage switches in the desktop app.
 */

/** Edge/server env key for the intake stage. */
export const REPORT_INTAKE_STAGE_ENV = 'REPORT_INTAKE_STAGE' as const

/** Supported intake stages (same names as operator Supabase environments). */
export const REPORT_INTAKE_STAGES = ['develop', 'test', 'production'] as const

/** One of {@link REPORT_INTAKE_STAGES}. */
export type ReportIntakeStage = (typeof REPORT_INTAKE_STAGES)[number]

/** Label applied to GitHub issues created from the `test` stage. */
export const GITHUB_ISSUE_ENV_TEST_LABEL = 'env:test' as const

/**
 * Resolves the intake stage from env.
 * Missing or invalid values default to **`develop`** (no GitHub issue create).
 *
 * @param env - Edge env bag or test double
 * @returns Canonical stage name
 */
export function resolveReportIntakeStage(
  env: Readonly<Record<string, string | undefined>>
): ReportIntakeStage {
  const raw = env[REPORT_INTAKE_STAGE_ENV]?.trim().toLowerCase() ?? ''
  if (raw === 'develop' || raw === 'test' || raw === 'production') {
    return raw
  }
  return 'develop'
}

/**
 * Whether the GitHub issue gate may create/update issues for this stage.
 *
 * @param stage - Resolved intake stage
 * @returns `false` for develop (soft-skip); `true` for test and production
 */
export function isGitHubIssueCreateEnabled(
  stage: ReportIntakeStage
): stage is 'test' | 'production' {
  return stage === 'test' || stage === 'production'
}

/**
 * Builds issue labels for a create, adding `env:test` only on the test stage.
 *
 * @param stage - Resolved intake stage
 * @param baseLabels - Labels always applied (may be empty)
 * @returns Label list for the GitHub Issues create body
 */
export function githubIssueLabelsForStage(
  stage: ReportIntakeStage,
  baseLabels: readonly string[] = []
): string[] {
  if (stage === 'test') {
    return [...baseLabels, GITHUB_ISSUE_ENV_TEST_LABEL]
  }
  return [...baseLabels]
}
