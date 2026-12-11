import { describe, expect, it, vi } from 'vitest'

import { GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT } from './applyFeatureRequestPlanningStatus'
import { buildGitHubFeatureIssueDraft } from './buildGitHubFeatureIssueDraft'
import {
  createFeatureGitHubIssue,
  GITHUB_FEATURE_REQUEST_LABEL,
  GITHUB_ISSUE_DEFAULT_ASSIGNEE,
  GITHUB_ISSUE_TYPE_FEATURE,
  type GitHubFetch
} from './createFeatureGitHubIssue'
import { GITHUB_GATE_DEFAULT_API_BASE_URL } from './reportIntakeGitHubTypes'
import { GITHUB_ISSUE_ENV_TEST_LABEL } from './reportIntakeStage'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

const PAYLOAD: ReportWireFeatureRequestPayload = {
  kind: 'feature_request',
  contract_version: 2,
  event_id: '550e8400-e29b-41d4-a716-446655440001',
  app_version: '0.0.0',
  title: 'Queue on LAN',
  description: 'Staff leave the host; need a read-only queue.'
}

const CONFIG = {
  token: 'secret-token',
  owner: 'AK2083',
  repo: 'JudoSphere',
  apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
  stage: 'production' as const
}

describe('createFeatureGitHubIssue', () => {
  it('POSTs a Feature issue with user-request label and soft-applies Planning Todo', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (url, init) => {
      if (String(url).includes('/graphql')) {
        const body = JSON.parse(String(init?.body)) as {
          query: string
          variables: Record<string, string>
        }
        if (body.query.includes('addProjectV2ItemById')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data: { addProjectV2ItemById: { item: { id: 'PVTI_feature' } } }
            })
          }
        }
        expect(body.variables.optionId).toBe(GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_feature' } } }
          })
        }
      }

      const body = JSON.parse(String(init?.body)) as {
        title: string
        body: string
        assignees: string[]
        labels: string[]
        type: string
        issue_field_values?: string[]
      }
      expect(body.type).toBe(GITHUB_ISSUE_TYPE_FEATURE)
      expect(body.assignees).toEqual([GITHUB_ISSUE_DEFAULT_ASSIGNEE])
      expect(body.labels).toEqual([GITHUB_FEATURE_REQUEST_LABEL])
      expect(body.title).toBe('Queue on LAN')
      expect(body.labels).not.toContain(GITHUB_ISSUE_ENV_TEST_LABEL)
      expect(body.issue_field_values).toBeUndefined()
      expect(body.body).toContain(PAYLOAD.description)
      expect(body.body).not.toContain('## User Story')
      expect(body.body).not.toContain('service_role')
      return {
        ok: true,
        status: 201,
        json: async () => ({
          number: 178,
          html_url: 'https://github.com/AK2083/JudoSphere/issues/178',
          node_id: 'I_feature'
        })
      }
    })

    const result = await createFeatureGitHubIssue(
      CONFIG,
      buildGitHubFeatureIssueDraft(PAYLOAD),
      fetchImpl
    )
    expect(result).toEqual({
      ok: true,
      issueNumber: 178,
      htmlUrl: 'https://github.com/AK2083/JudoSphere/issues/178'
    })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('adds env:test label when the gate stage is test', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { labels: string[] }
      expect(body.labels).toEqual([GITHUB_FEATURE_REQUEST_LABEL, GITHUB_ISSUE_ENV_TEST_LABEL])
      return {
        ok: true,
        status: 201,
        json: async () => ({ number: 42, html_url: null })
      }
    })
    await expect(
      createFeatureGitHubIssue(
        { ...CONFIG, stage: 'test' },
        buildGitHubFeatureIssueDraft(PAYLOAD),
        fetchImpl
      )
    ).resolves.toEqual({ ok: true, issueNumber: 42, htmlUrl: null })
  })

  it('returns typed failures for transport and invalid responses', async () => {
    const previousFetch = globalThis.fetch
    // @ts-expect-error intentional missing fetch for branch coverage
    delete globalThis.fetch
    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD))
    ).resolves.toEqual({ ok: false, error: 'github_create_failed' })
    globalThis.fetch = previousFetch

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => {
        throw new Error('network')
      })
    ).resolves.toEqual({ ok: false, error: 'github_create_failed' })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: false,
        status: 500,
        json: async () => ({})
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_failed', status: 500 })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => {
          throw new Error('bad json')
        }
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_invalid_response', status: 201 })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => null
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_invalid_response', status: 201 })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({ number: 'nope' })
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_invalid_response', status: 201 })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({})
      }))
    ).resolves.toEqual({ ok: false, error: 'github_create_invalid_response', status: 201 })

    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), async () => ({
        ok: true,
        status: 201,
        json: async () => ({ number: 7 })
      }))
    ).resolves.toEqual({ ok: true, issueNumber: 7, htmlUrl: null })

    const softSkip = vi.fn<GitHubFetch>(async (url) => {
      if (String(url).includes('/graphql')) {
        throw new Error('planning boom')
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({ number: 9, node_id: 'I_soft', html_url: null })
      }
    })
    await expect(
      createFeatureGitHubIssue(CONFIG, buildGitHubFeatureIssueDraft(PAYLOAD), softSkip)
    ).resolves.toEqual({ ok: true, issueNumber: 9, htmlUrl: null })
  })
})
