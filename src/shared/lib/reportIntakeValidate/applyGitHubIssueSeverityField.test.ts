import { describe, expect, it, vi } from 'vitest'

import {
  applyPlanningSeverityField,
  buildIssueFieldValuesForSeverity,
  GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV,
  GITHUB_PLANNING_PROJECT_ID_DEFAULT,
  GITHUB_SEVERITY_PROJECT_OPTION_IDS,
  resolveGitHubSeverityFieldConfig,
  resolvePlanningProjectItemId
} from './applyGitHubIssueSeverityField'
import type { GitHubFetch } from './createFingerprintGitHubIssue'
import { GITHUB_GATE_DEFAULT_API_BASE_URL } from './reportIntakeGitHubTypes'

const CONFIG = {
  token: 'secret-token',
  owner: 'AK2083',
  repo: 'JudoSphere',
  apiBaseUrl: GITHUB_GATE_DEFAULT_API_BASE_URL,
  stage: 'production' as const
}

describe('applyGitHubIssueSeverityField', () => {
  it('resolves optional native field id and Planning defaults', () => {
    expect(resolveGitHubSeverityFieldConfig({}).issueFieldId).toBeNull()
    expect(
      resolveGitHubSeverityFieldConfig({
        [GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV]: '42'
      }).issueFieldId
    ).toBe(42)
    expect(buildIssueFieldValuesForSeverity('High', resolveGitHubSeverityFieldConfig({}))).toEqual(
      []
    )
    expect(
      buildIssueFieldValuesForSeverity(
        'High',
        resolveGitHubSeverityFieldConfig({ [GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV]: '99' })
      )
    ).toEqual([{ field_id: 99, value: 'High' }])
  })

  it('adds to Planning and sets Severity', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        query: string
        variables: Record<string, string>
      }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_item' } } }
          })
        }
      }
      expect(body.variables.optionId).toBe(GITHUB_SEVERITY_PROJECT_OPTION_IDS.Medium)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_item' } }
          }
        })
      }
    })

    await expect(
      applyPlanningSeverityField(
        CONFIG,
        'I_issue',
        'Medium',
        resolveGitHubSeverityFieldConfig({}),
        fetchImpl
      )
    ).resolves.toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('falls back to existing Planning membership when add returns no item', async () => {
    const fetchImpl = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ errors: [{ message: 'already exists' }] })
        }
      }
      if (body.query.includes('projectItems')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              node: {
                projectItems: {
                  nodes: [
                    { id: 'PVTI_other', project: { id: 'PVT_other' } },
                    {
                      id: 'PVTI_existing',
                      project: { id: GITHUB_PLANNING_PROJECT_ID_DEFAULT }
                    }
                  ]
                }
              }
            }
          })
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_existing' } }
          }
        })
      }
    })

    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        fetchImpl
      )
    ).resolves.toBe('PVTI_existing')

    await expect(
      applyPlanningSeverityField(
        CONFIG,
        'I_issue',
        'High',
        resolveGitHubSeverityFieldConfig({}),
        fetchImpl
      )
    ).resolves.toBe(true)
  })

  it('returns false when Planning item cannot be resolved or update fails', async () => {
    const network = vi.fn<GitHubFetch>(async () => {
      throw new Error('network')
    })
    await expect(
      applyPlanningSeverityField(
        CONFIG,
        'I_issue',
        'Low',
        resolveGitHubSeverityFieldConfig({}),
        network
      )
    ).resolves.toBe(false)

    const noMembership = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return { ok: true, status: 200, json: async () => ({ data: {} }) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { node: { projectItems: { nodes: [] } } }
        })
      }
    })
    await expect(
      applyPlanningSeverityField(
        CONFIG,
        'I_issue',
        'Low',
        resolveGitHubSeverityFieldConfig({}),
        noMembership
      )
    ).resolves.toBe(false)

    const updateErrors = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_x' } } }
          })
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ errors: [{ message: 'nope' }] })
      }
    })
    await expect(
      applyPlanningSeverityField(
        {
          ...CONFIG,
          apiBaseUrl: 'https://ghes.example.com/api/v3'
        },
        'I_issue',
        'Critical',
        resolveGitHubSeverityFieldConfig({}),
        updateErrors
      )
    ).resolves.toBe(false)
    expect(String(updateErrors.mock.calls[0]?.[0])).toContain('ghes.example.com')
  })

  it('covers GraphQL lookup and update edge responses', async () => {
    const nonObjectJson = vi.fn<GitHubFetch>(async () => ({
      ok: true,
      status: 200,
      json: async () => []
    }))
    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        nonObjectJson
      )
    ).resolves.toBeNull()

    const addItemWithoutId = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 123 } } }
          })
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: null })
      }
    })
    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        addItemWithoutId
      )
    ).resolves.toBeNull()

    const malformedLookup = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return { ok: true, status: 200, json: async () => ({ data: {} }) }
      }
      if (body.query.includes('projectItems')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              node: {
                projectItems: {
                  nodes: [null, { id: 7 }, { id: 'PVTI_skip', project: null }, 'x']
                }
              }
            }
          })
        }
      }
      return { ok: true, status: 200, json: async () => ({ data: 'x' }) }
    })
    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        malformedLookup
      )
    ).resolves.toBeNull()

    const nodeNotObject = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return { ok: true, status: 200, json: async () => ({ data: {} }) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { node: null } })
      }
    })
    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        nodeNotObject
      )
    ).resolves.toBeNull()

    const projectItemsNotObject = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return { ok: true, status: 200, json: async () => ({ data: {} }) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { node: { projectItems: null } } })
      }
    })
    await expect(
      resolvePlanningProjectItemId(
        CONFIG,
        'I_issue',
        resolveGitHubSeverityFieldConfig({}),
        projectItemsNotObject
      )
    ).resolves.toBeNull()

    const updateDataNotObject = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_x' } } }
          })
        }
      }
      return { ok: true, status: 200, json: async () => ({ data: null }) }
    })
    await expect(
      applyPlanningSeverityField(
        CONFIG,
        'I_issue',
        'Low',
        resolveGitHubSeverityFieldConfig({}),
        updateDataNotObject
      )
    ).resolves.toBe(false)
  })
})
