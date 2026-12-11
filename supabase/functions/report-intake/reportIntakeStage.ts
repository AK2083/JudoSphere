/**
 * Report-intake deployment stage (mirrors reportIntakeStage.ts).
 */

/** Edge/server env key for the intake stage. */
export const REPORT_INTAKE_STAGE_ENV = 'REPORT_INTAKE_STAGE' as const

/** Supported intake stages. */
export const REPORT_INTAKE_STAGES = ['develop', 'test', 'production'] as const

/** One of {@link REPORT_INTAKE_STAGES}. */
export type ReportIntakeStage = (typeof REPORT_INTAKE_STAGES)[number]

/** Label applied to GitHub issues created from the `test` stage. */
export const GITHUB_ISSUE_ENV_TEST_LABEL = 'env:test' as const

/** Resolves the intake stage; missing/invalid → develop. */
export function resolveReportIntakeStage(
  env: Readonly<Record<string, string | undefined>>
): ReportIntakeStage {
  const raw = env[REPORT_INTAKE_STAGE_ENV]?.trim().toLowerCase() ?? ''
  if (raw === 'develop' || raw === 'test' || raw === 'production') {
    return raw
  }
  return 'develop'
}

/** GitHub create/update allowed for test and production only. */
export function isGitHubIssueCreateEnabled(
  stage: ReportIntakeStage
): stage is 'test' | 'production' {
  return stage === 'test' || stage === 'production'
}

/** Adds `env:test` only on the test stage. */
export function githubIssueLabelsForStage(
  stage: ReportIntakeStage,
  baseLabels: readonly string[] = []
): string[] {
  if (stage === 'test') {
    return [...baseLabels, GITHUB_ISSUE_ENV_TEST_LABEL]
  }
  return [...baseLabels]
}
