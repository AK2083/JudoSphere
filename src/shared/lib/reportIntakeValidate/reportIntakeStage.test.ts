import { describe, expect, it } from 'vitest'

import {
  GITHUB_ISSUE_ENV_TEST_LABEL,
  githubIssueLabelsForStage,
  isGitHubIssueCreateEnabled,
  REPORT_INTAKE_STAGE_ENV,
  resolveReportIntakeStage
} from './reportIntakeStage'

describe('reportIntakeStage', () => {
  it('resolves known stages and defaults missing/invalid to develop', () => {
    expect(resolveReportIntakeStage({ [REPORT_INTAKE_STAGE_ENV]: 'develop' })).toBe('develop')
    expect(resolveReportIntakeStage({ [REPORT_INTAKE_STAGE_ENV]: 'TEST' })).toBe('test')
    expect(resolveReportIntakeStage({ [REPORT_INTAKE_STAGE_ENV]: ' production ' })).toBe(
      'production'
    )
    expect(resolveReportIntakeStage({})).toBe('develop')
    expect(resolveReportIntakeStage({ [REPORT_INTAKE_STAGE_ENV]: 'staging' })).toBe('develop')
    expect(resolveReportIntakeStage({ [REPORT_INTAKE_STAGE_ENV]: '' })).toBe('develop')
  })

  it('enables GitHub create only for test and production', () => {
    expect(isGitHubIssueCreateEnabled('develop')).toBe(false)
    expect(isGitHubIssueCreateEnabled('test')).toBe(true)
    expect(isGitHubIssueCreateEnabled('production')).toBe(true)
  })

  it('adds env:test label only on the test stage', () => {
    expect(githubIssueLabelsForStage('develop', ['user request'])).toEqual(['user request'])
    expect(githubIssueLabelsForStage('production', ['user request'])).toEqual(['user request'])
    expect(githubIssueLabelsForStage('test', ['user request'])).toEqual([
      'user request',
      GITHUB_ISSUE_ENV_TEST_LABEL
    ])
    expect(githubIssueLabelsForStage('test')).toEqual([GITHUB_ISSUE_ENV_TEST_LABEL])
  })
})
