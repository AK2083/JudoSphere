import { describe, expect, it } from 'vitest'

import {
  GITHUB_GATE_API_BASE_URL_ENV,
  GITHUB_GATE_API_VERSION,
  GITHUB_GATE_DEFAULT_API_BASE_URL,
  GITHUB_GATE_REPOSITORY_ENV,
  GITHUB_GATE_TOKEN_ENV
} from './reportIntakeGitHubTypes'
import { REPORT_INTAKE_STAGE_ENV } from './reportIntakeStage'
import {
  buildGitHubApiHeaders,
  githubIssuesCollectionUrl,
  githubIssueUrl,
  parseGitHubRepository,
  resolveGitHubGateConfig
} from './resolveGitHubGateConfig'

describe('resolveGitHubGateConfig', () => {
  it('parses owner/repo repository strings', () => {
    expect(parseGitHubRepository('AK2083/JudoSphere')).toEqual({
      owner: 'AK2083',
      repo: 'JudoSphere'
    })
    expect(parseGitHubRepository('  org/name-with_dot.x  ')).toEqual({
      owner: 'org',
      repo: 'name-with_dot.x'
    })
    expect(parseGitHubRepository(null)).toBeNull()
    expect(parseGitHubRepository(undefined)).toBeNull()
    expect(parseGitHubRepository('')).toBeNull()
    expect(parseGitHubRepository('   ')).toBeNull()
    expect(parseGitHubRepository('only-owner')).toBeNull()
    expect(parseGitHubRepository('a/b/c')).toBeNull()
    expect(parseGitHubRepository('bad repo/name')).toBeNull()
  })

  it('resolves config from token + repository + production stage', () => {
    const result = resolveGitHubGateConfig({
      [REPORT_INTAKE_STAGE_ENV]: 'production',
      [GITHUB_GATE_TOKEN_ENV]: ' ghp_test_token ',
      [GITHUB_GATE_REPOSITORY_ENV]: 'AK2083/JudoSphere'
    })
    expect(result).toEqual({
      ok: true,
      config: {
        token: 'ghp_test_token',
        owner: 'AK2083',
        repo: 'JudoSphere',
        apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
        stage: 'production'
      }
    })
  })

  it('uses the same GITHUB_REPOSITORY key on test (value differs per deployment)', () => {
    const result = resolveGitHubGateConfig({
      [REPORT_INTAKE_STAGE_ENV]: 'test',
      [GITHUB_GATE_TOKEN_ENV]: 'token',
      [GITHUB_GATE_REPOSITORY_ENV]: 'AK2083/JudoSphere-test',
      [GITHUB_GATE_API_BASE_URL_ENV]: 'https://ghes.example/api/v3///'
    })
    expect(result).toEqual({
      ok: true,
      config: {
        token: 'token',
        owner: 'AK2083',
        repo: 'JudoSphere-test',
        apiBaseUrl: 'https://ghes.example/api/v3',
        stage: 'test'
      }
    })
  })

  it('soft-disables GitHub on develop even when token is set', () => {
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'develop',
        [GITHUB_GATE_TOKEN_ENV]: 'token',
        [GITHUB_GATE_REPOSITORY_ENV]: 'AK2083/JudoSphere'
      })
    ).toEqual({ ok: false, error: 'github_disabled_for_stage' })
    expect(resolveGitHubGateConfig({})).toEqual({
      ok: false,
      error: 'github_disabled_for_stage'
    })
  })

  it('returns typed errors for missing or invalid env', () => {
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'production'
      })
    ).toEqual({ ok: false, error: 'github_token_missing' })
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'production',
        [GITHUB_GATE_TOKEN_ENV]: '   '
      })
    ).toEqual({ ok: false, error: 'github_token_missing' })
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'production',
        [GITHUB_GATE_TOKEN_ENV]: 'token'
      })
    ).toEqual({ ok: false, error: 'github_repository_missing' })
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'production',
        [GITHUB_GATE_TOKEN_ENV]: 'token',
        [GITHUB_GATE_REPOSITORY_ENV]: '   '
      })
    ).toEqual({ ok: false, error: 'github_repository_missing' })
    expect(
      resolveGitHubGateConfig({
        [REPORT_INTAKE_STAGE_ENV]: 'production',
        [GITHUB_GATE_TOKEN_ENV]: 'token',
        [GITHUB_GATE_REPOSITORY_ENV]: 'not-a-repo'
      })
    ).toEqual({ ok: false, error: 'github_repository_invalid' })
  })

  it('builds auth headers and issue URLs without performing I/O', () => {
    const config = {
      token: 'secret',
      owner: 'AK2083',
      repo: 'JudoSphere',
      apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
      stage: 'production' as const
    }
    expect(buildGitHubApiHeaders(config)).toEqual({
      Authorization: 'Bearer secret',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': GITHUB_GATE_API_VERSION,
      'Content-Type': 'application/json'
    })
    expect(githubIssuesCollectionUrl(config)).toBe(
      'https://api.github.com/repos/AK2083/JudoSphere/issues'
    )
    expect(githubIssueUrl(config, 161)).toBe(
      'https://api.github.com/repos/AK2083/JudoSphere/issues/161'
    )
  })
})
