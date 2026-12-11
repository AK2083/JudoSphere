import { describe, expect, it, vi } from 'vitest'

import {
  GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV,
  resolveGitHubSeverityFieldConfig
} from './applyGitHubIssueSeverityField'
import { buildGitHubIssueDraft } from './buildGitHubIssueDraft'
import {
  createFingerprintGitHubIssue,
  GITHUB_ISSUE_DEFAULT_ASSIGNEE,
  GITHUB_ISSUE_TYPE_BUG,
  type GitHubFetch
} from './createFingerprintGitHubIssue'
import { GITHUB_GATE_DEFAULT_API_BASE_URL } from './reportIntakeGitHubTypes'
import { GITHUB_ISSUE_ENV_TEST_LABEL } from './reportIntakeStage'
import type { ReportWireBugPayload } from './reportWireTypes'

const PAYLOAD: ReportWireBugPayload = {
  kind: 'bug',
  contract_version: 1,
  event_id: '550e8400-e29b-41d4-a716-446655440000',
  fingerprint: 'a3f1c8e29b4d7a6e5f0c1d2e3b4a59687766554433221100ffeeddccbbaa9988',
  occurrence: 1,
  log_excerpt: '{}',
  app_version: '1.2.3'
}

const CONFIG = {
  token: 'secret-token',
  owner: 'AK2083',
  repo: 'JudoSphere',
  apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
  stage: 'production' as const
}

describe('createFingerprintGitHubIssue', () => {
  it('POSTs title/body and returns the created issue number', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (url, init) => {
      expect(url).toBe('https://api.github.com/repos/AK2083/JudoSphere/issues')
      expect(init?.method).toBe('POST')
      expect(init?.headers?.Authorization).toBe('Bearer secret-token')
      if (String(url).includes('/graphql')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              addProjectV2ItemById: { item: { id: 'PVTI_x' } },
              updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_x' } }
            }
          })
        }
      }
      const body = JSON.parse(String(init?.body)) as {
        title: string
        body: string
        assignees: string[]
        type: string
      }
      expect(body.title).toBe('Bug: user report a3f1c8e')
      expect(body.assignees).toEqual([GITHUB_ISSUE_DEFAULT_ASSIGNEE])
      expect(body.type).toBe(GITHUB_ISSUE_TYPE_BUG)
      expect(body.body).toContain(PAYLOAD.fingerprint)
      expect(body.body).not.toContain('## Severity')
      return {
        ok: true,
        status: 201,
        json: async () => ({
          number: 42,
          node_id: 'I_kwDO_test',
          html_url: 'https://github.com/AK2083/JudoSphere/issues/42'
        })
      }
    })

    const result = await createFingerprintGitHubIssue(
      CONFIG,
      buildGitHubIssueDraft(PAYLOAD),
      fetchImpl
    )
    expect(result).toEqual({
      ok: true,
      issueNumber: 42,
      htmlUrl: 'https://github.com/AK2083/JudoSphere/issues/42'
    })
    expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain('/repos/AK2083/JudoSphere/issues')
  })

  it('adds env:test label when the gate stage is test', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { labels?: string[] }
      expect(body.labels).toEqual([GITHUB_ISSUE_ENV_TEST_LABEL])
      return {
        ok: true,
        status: 201,
        json: async () => ({ number: 7, html_url: null })
      }
    })
    await expect(
      createFingerprintGitHubIssue(
        { ...CONFIG, stage: 'test' },
        buildGitHubIssueDraft(PAYLOAD),
        fetchImpl
      )
    ).resolves.toEqual({ ok: true, issueNumber: 7, htmlUrl: null })
  })

  it('maps HTTP and parse failures to typed errors without leaking the token', async () => {
    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => {
        throw new Error('network')
      })
    ).resolves.toEqual({ ok: false, error: 'github_create_failed' })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: false,
        status: 403,
        json: async () => ({ message: 'nope' })
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_failed', status: 403 })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => {
          throw new Error('bad json')
        }
      }))
    ).resolves.toEqual({
      ok: false,
      error: 'github_create_invalid_response',
      status: 201
    })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => null
      }))
    ).resolves.toEqual({
      ok: false,
      error: 'github_create_invalid_response',
      status: 201
    })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => []
      }))
    ).resolves.toEqual({
      ok: false,
      error: 'github_create_invalid_response',
      status: 201
    })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({})
      }))
    ).resolves.toEqual({
      ok: false,
      error: 'github_create_invalid_response',
      status: 201
    })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({ number: 0 })
      }))
    ).resolves.toEqual({
      ok: false,
      error: 'github_create_invalid_response',
      status: 201
    })

    await expect(
      createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({ number: 7 })
      }))
    ).resolves.toEqual({ ok: true, issueNumber: 7, htmlUrl: null })
  })

  it('includes native issue_field_values when a severity field id is configured', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (url, _init) => {
      if (String(url).includes('/graphql')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              addProjectV2ItemById: { item: { id: 'PVTI_x' } },
              updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_x' } }
            }
          })
        }
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({ number: 9, node_id: 'I_x', html_url: null })
      }
    })

    const result = await createFingerprintGitHubIssue(
      CONFIG,
      buildGitHubIssueDraft(PAYLOAD),
      fetchImpl,
      resolveGitHubSeverityFieldConfig({ [GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV]: '55' })
    )
    expect(result).toMatchObject({ ok: true, issueNumber: 9 })
    const createBody = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as {
      issue_field_values?: Array<{ field_id: number; value: string }>
    }
    expect(createBody.issue_field_values).toEqual([{ field_id: 55, value: 'Low' }])
  })

  it('fails closed when no fetch implementation is available', async () => {
    const previous = globalThis.fetch
    // @ts-expect-error intentional delete for coverage
    delete globalThis.fetch
    try {
      await expect(
        createFingerprintGitHubIssue(CONFIG, buildGitHubIssueDraft(PAYLOAD))
      ).resolves.toEqual({ ok: false, error: 'github_create_failed' })
    } finally {
      globalThis.fetch = previous
    }
  })
})
