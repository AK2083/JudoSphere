/**
 * Soft-adds a feature-request GitHub issue to JudoSphere Planning with Status Todo.
 * Leaves Priority / Size / Persona / Severity and other fields unset (Task #180).
 */

import {
  GITHUB_PLANNING_PROJECT_ID_DEFAULT,
  GITHUB_PLANNING_PROJECT_ID_ENV,
  type GitHubSeverityFieldConfig,
  resolvePlanningProjectItemId
} from './applyGitHubIssueSeverityField'
import type { GitHubFetch } from './createFingerprintGitHubIssue'
import type { JsonObject, JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { buildGitHubApiHeaders } from './resolveGitHubGateConfig'

/** Env key for Planning Status field node id (GraphQL). */
export const GITHUB_PLANNING_STATUS_FIELD_ID_ENV = 'GITHUB_PLANNING_STATUS_FIELD_ID' as const

/** Env key for Planning Status Todo option id. */
export const GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV =
  'GITHUB_PLANNING_STATUS_TODO_OPTION_ID' as const

/** Default Status field on JudoSphere Planning. */
export const GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT = 'PVTSSF_lAHOADSgA84BrwGgzhqBTZI' as const

/**
 * Default Todo option id on Planning Status.
 * Planning has no separate “Backlog” column — Todo is the waiting / backlog column.
 */
export const GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT = 'f75ad846' as const

/** Planning ids used when parking a feature-request issue on Todo. */
export type GitHubFeatureRequestPlanningStatusConfig = {
  planningProjectId: string
  planningStatusFieldId: string
  planningTodoOptionId: string
}

/**
 * Resolves Planning Status config from env (with JudoSphere Planning defaults).
 *
 * @param env - Edge env bag
 * @returns Project / Status field / Todo option ids
 */
export function resolveFeatureRequestPlanningStatusConfig(
  env: Readonly<Record<string, string | undefined>>
): GitHubFeatureRequestPlanningStatusConfig {
  return {
    planningProjectId:
      env[GITHUB_PLANNING_PROJECT_ID_ENV]?.trim() || GITHUB_PLANNING_PROJECT_ID_DEFAULT,
    planningStatusFieldId:
      env[GITHUB_PLANNING_STATUS_FIELD_ID_ENV]?.trim() || GITHUB_PLANNING_STATUS_FIELD_ID_DEFAULT,
    planningTodoOptionId:
      env[GITHUB_PLANNING_STATUS_TODO_OPTION_ID_ENV]?.trim() ||
      GITHUB_PLANNING_STATUS_TODO_OPTION_ID_DEFAULT
  }
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

function graphqlUrl(config: GitHubGateConfig): string {
  if (config.apiBaseUrl.includes('api.github.com')) {
    return 'https://api.github.com/graphql'
  }
  return `${config.apiBaseUrl.replace(/\/+$/, '')}/graphql`
}

async function graphqlRequest(
  config: GitHubGateConfig,
  fetchImpl: GitHubFetch,
  query: string,
  variables: Record<string, string>
): Promise<JsonObject | null> {
  const headers = {
    ...buildGitHubApiHeaders(config),
    Accept: 'application/vnd.github+json'
  }
  try {
    const response = await fetchImpl(graphqlUrl(config), {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables })
    })
    const json = await response.json()
    return isJsonObject(json) ? json : null
  } catch {
    return null
  }
}

function toSeverityFieldConfig(
  statusConfig: GitHubFeatureRequestPlanningStatusConfig
): GitHubSeverityFieldConfig {
  return {
    issueFieldId: null,
    planningProjectId: statusConfig.planningProjectId,
    planningSeverityFieldId: '',
    planningOptionIds: { Low: '', Medium: '', High: '', Critical: '' }
  }
}

/**
 * Soft-applies Planning membership + Status Todo after feature-request issue create.
 *
 * @param config - GitHub gate config
 * @param issueNodeId - Created issue GraphQL node id
 * @param statusConfig - Planning Status ids
 * @param fetchImpl - Injected fetch
 * @returns True when the Status field update reported success
 */
export async function applyFeatureRequestPlanningTodoStatus(
  config: GitHubGateConfig,
  issueNodeId: string,
  statusConfig: GitHubFeatureRequestPlanningStatusConfig,
  fetchImpl: GitHubFetch
): Promise<boolean> {
  const itemId = await resolvePlanningProjectItemId(
    config,
    issueNodeId,
    toSeverityFieldConfig(statusConfig),
    fetchImpl
  )
  if (itemId == null) {
    return false
  }

  const updateJson = await graphqlRequest(
    config,
    fetchImpl,
    `mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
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
    {
      projectId: statusConfig.planningProjectId,
      itemId,
      fieldId: statusConfig.planningStatusFieldId,
      optionId: statusConfig.planningTodoOptionId
    }
  )

  if (updateJson == null || updateJson.errors != null) {
    return false
  }
  const data = updateJson.data
  if (!isJsonObject(data)) {
    return false
  }
  const update = data.updateProjectV2ItemFieldValue
  if (!isJsonObject(update)) {
    return false
  }
  const projectV2Item = update.projectV2Item
  return isJsonObject(projectV2Item) && typeof projectV2Item.id === 'string'
}
