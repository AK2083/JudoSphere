import { describe, expect, it, vi } from 'vitest'

import {
  applyFeatureRequestPlanningTodoStatus,
  GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT,
  GITHUB_PLANNING_STATUS_FIELD_ID_ENV,
  GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT,
  GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV,
  resolveFeatureRequestPlanningStatusConfig
} from './applyFeatureRequestPlanningStatus'
import {
  GITHUB_PLANNING_PROJECT_ID_DEFAULT,
  GITHUB_PLANNING_PROJECT_ID_ENV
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

describe('resolveFeatureRequestPlanningStatusConfig', () => {
  it('uses Planning defaults and env overrides', () => {
    expect(resolveFeatureRequestPlanningStatusConfig({})).toEqual({
      planningProjectId: GITHUB_PLANNING_PROJECT_ID_DEFAULT,
      planningStatusFieldId: GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT,
      planningTodoOptionId: GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT
    })

    expect(
      resolveFeatureRequestPlanningStatusConfig({
        [GITHUB_PLANNING_PROJECT_ID_ENV]: 'PVT_custom',
        [GITHUB_PLANNING_STATUS_FIELD_ID_ENV]: 'PVTSSF_status',
        [GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV]: 'todo-opt'
      })
    ).toEqual({
      planningProjectId: 'PVT_custom',
      planningStatusFieldId: 'PVTSSF_status',
      planningTodoOptionId: 'todo-opt'
    })
  })
})

describe('applyFeatureRequestPlanningTodoStatus', () => {
  it('adds the issue to Planning and sets Status Todo', async () => {
    const statusConfig = resolveFeatureRequestPlanningStatusConfig({})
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
            data: { addProjectV2ItemById: { item: { id: 'PVTI_feature' } } }
          })
        }
      }
      expect(body.variables.fieldId).toBe(GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT)
      expect(body.variables.optionId).toBe(GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT)
      expect(body.variables.projectId).toBe(GITHUB_PLANNING_PROJECT_ID_DEFAULT)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_feature' } } }
        })
      }
    })

    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_feature', statusConfig, fetchImpl)
    ).resolves.toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns false when membership or update fails', async () => {
    const statusConfig = resolveFeatureRequestPlanningStatusConfig({})

    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_x', statusConfig, async () => {
        throw new Error('network')
      })
    ).resolves.toBe(false)

    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_x', statusConfig, async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          data: { addProjectV2ItemById: { item: { id: 'PVTI_x' } } },
          errors: [{ message: 'denied' }]
        })
      }))
    ).resolves.toBe(false)

    const lookupOnly = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return { ok: true, status: 200, json: async () => ({ data: {} }) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            node: {
              projectItems: {
                nodes: [{ id: 'PVTI_match', project: { id: GITHUB_PLANNING_PROJECT_ID_DEFAULT } }]
              }
            }
          }
        })
      }
    })
    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_y', statusConfig, lookupOnly)
    ).resolves.toBe(false)
  })

  it('covers GHES graphql URL, update json null, and non-object data', async () => {
    const statusConfig = resolveFeatureRequestPlanningStatusConfig({})
    const ghesConfig = {
      ...CONFIG,
      apiBaseUrl: 'https://github.example.com/api/v3'
    }

    let step = 0
    const fetchGhes = vi.fn<GitHubFetch>(async (url, init) => {
      expect(String(url)).toBe('https://github.example.com/api/v3/graphql')
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_ghes' } } }
          })
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_ghes' } } }
        })
      }
    })
    await expect(
      applyFeatureRequestPlanningTodoStatus(ghesConfig, 'I_ghes', statusConfig, fetchGhes)
    ).resolves.toBe(true)

    const fetchUpdateThrows = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_throw' } } }
          })
        }
      }
      throw new Error('update failed')
    })
    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_throw', statusConfig, fetchUpdateThrows)
    ).resolves.toBe(false)

    const fetchBadData = vi.fn<GitHubFetch>(async (_url, init) => {
      step += 1
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_bad' } } }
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
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_bad', statusConfig, fetchBadData)
    ).resolves.toBe(false)
    expect(step).toBe(2)

    const fetchNonObjectJson = vi.fn<GitHubFetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string }
      if (body.query.includes('addProjectV2ItemById')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { addProjectV2ItemById: { item: { id: 'PVTI_arr' } } }
          })
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => []
      }
    })
    await expect(
      applyFeatureRequestPlanningTodoStatus(CONFIG, 'I_arr', statusConfig, fetchNonObjectJson)
    ).resolves.toBe(false)
  })
})
