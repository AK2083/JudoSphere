/**
 * Soft-adds a feature-request issue to Planning with Status Todo
 * (mirrors applyFeatureRequestPlanningStatus.ts).
 */

import type { GitHubGateConfig } from './types.ts'
import { buildGitHubApiHeaders } from './githubClient.ts'
import {
  GITHUB_PLANNING_PROJECT_ID_DEFAULT,
  GITHUB_PLANNING_PROJECT_ID_ENV,
  resolvePlanningProjectItemId
} from './applySeverityField.ts'

/** Env key for Planning Status field node id (GraphQL). */
export const GITHUB_PLANNING_STATUS_FIELD_ID_ENV = 'GITHUB_PLANNING_STATUS_FIELD_ID' as const

/** Env key for Planning Status Todo option id. */
export const GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV =
  'GITHUB_PLANNING_STATUS_TODO_OPTION_ID' as const

/** Default Status field on JudoSphere Planning. */
export const GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT = 'PVTSSF_lAHOADSgA84BrwGgzhqBTZI' as const

/** Default Todo option id on Planning Status (board backlog column). */
export const GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT = 'f75ad846' as const

/** Planning ids used when parking a feature-request issue on Todo. */
export type GitHubFeatureRequestPlanningStatusConfig = {
  planningProjectId: string
  planningStatusFieldId: string
  planningTodoOptionId: string
}

/** Resolves Planning Status config from Deno.env. */
export function resolveFeatureRequestPlanningStatusConfigFromEnv(): GitHubFeatureRequestPlanningStatusConfig {
  return {
    planningProjectId:
      Deno.env.get(GITHUB_PLANNING_PROJECT_ID_ENV)?.trim() || GITHUB_PLANNING_PROJECT_ID_DEFAULT,
    planningStatusFieldId:
      Deno.env.get(GITHUB_PLANNING_STATUS_FIELD_ID_ENV)?.trim() ||
      GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT,
    planningTodoOptionId:
      Deno.env.get(GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV)?.trim() ||
      GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT
  }
}

function graphqlUrl(config: GitHubGateConfig): string {
  if (config.apiBaseUrl.includes('api.github.com')) {
    return 'https://api.github.com/graphql'
  }
  return `${config.apiBaseUrl.replace(/\/+$/, '')}/graphql`
}

type GraphqlJson = {
  data?: {
    updateProjectV2ItemFieldValue?: { projectV2Item?: { id?: string } }
  }
  errors?: unknown
}

/** Soft-applies Planning membership + Status Todo after feature-request issue create. */
export async function applyFeatureRequestPlanningTodoStatus(
  config: GitHubGateConfig,
  issueNodeId: string,
  statusConfig: GitHubFeatureRequestPlanningStatusConfig = resolveFeatureRequestPlanningStatusConfigFromEnv()
): Promise<boolean> {
  const itemId = await resolvePlanningProjectItemId(config, issueNodeId, {
    issueFieldId: null,
    planningProjectId: statusConfig.planningProjectId,
    planningSeverityFieldId: '',
    planningOptionIds: { Low: '', Medium: '', High: '', Critical: '' }
  })
  if (itemId == null) {
    return false
  }

  let updateJson: GraphqlJson | null = null
  try {
    const response = await fetch(graphqlUrl(config), {
      method: 'POST',
      headers: {
        ...buildGitHubApiHeaders(config),
        Accept: 'application/vnd.github+json'
      },
      body: JSON.stringify({
        query: `mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
          updateProjectV2ItemFieldValue(
            input: {
              projectId: $projectId
              itemId: $itemId
              fieldId: $fieldId
              value: { singleSelectOptionId: $optionId }
            }
          ) {
            projectV2Item { id }
          }
        }`,
        variables: {
          projectId: statusConfig.planningProjectId,
          itemId,
          fieldId: statusConfig.planningStatusFieldId,
          optionId: statusConfig.planningTodoOptionId
        }
      })
    })
    updateJson = (await response.json()) as GraphqlJson
  } catch {
    return false
  }

  if (updateJson == null || updateJson.errors != null) {
    return false
  }
  return updateJson.data?.updateProjectV2ItemFieldValue?.projectV2Item?.id != null
}
