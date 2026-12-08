/**
 * Applies resolved severity to the Planning board Severity field after Bug create (Task #168).
 * Ensures the issue is on JudoSphere Planning, then sets Severity (soft-skip on failure).
 * Optional REST `issue_field_values` when `GITHUB_ISSUE_SEVERITY_FIELD_ID` is configured.
 */

import type { GitHubFetch } from './createFingerprintGitHubIssue'
import type { GitHubIssueSeverity } from './gitHubIssueSeverity'
import type { JsonObject, JsonValue } from './jsonValue'
import type { GitHubGateConfig } from './reportIntakeGitHubTypes'
import { buildGitHubApiHeaders } from './resolveGitHubGateConfig'

/** Env key for optional native Issue Field numeric id (REST `issue_field_values`). */
export const GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV = 'GITHUB_ISSUE_SEVERITY_FIELD_ID' as const

/** Env key for Planning project node id (GraphQL). */
export const GITHUB_PLANNING_PROJECT_ID_ENV = 'GITHUB_PLANNING_PROJECT_ID' as const

/** Env key for Planning Severity field node id (GraphQL). */
export const GITHUB_SEVERITY_PROJECT_FIELD_ID_ENV = 'GITHUB_SEVERITY_PROJECT_FIELD_ID' as const

/** Default Planning project (JudoSphere Planning). */
export const GITHUB_PLANNING_PROJECT_ID_DEFAULT = 'PVT_kwHOADSgA84BrwGg' as const

/** Default Severity field on JudoSphere Planning. */
export const GITHUB_SEVERITY_PROJECT_FIELD_ID_DEFAULT = 'PVTSSF_lAHOADSgA84BrwGgzhtI9j0' as const

/** Default single-select option ids for Planning Severity. */
export const GITHUB_SEVERITY_PROJECT_OPTION_IDS = {
  Low: '603ce9c2',
  Medium: '607b6f19',
  High: 'abea2ad9',
  Critical: '6d3f5b5c'
} as const satisfies Record<GitHubIssueSeverity, string>

/** Planning / optional native Issue Field ids used when applying Bug severity. */
export type GitHubSeverityFieldConfig = {
  /** Optional native issue field numeric id for REST create/`issue_field_values`. */
  issueFieldId: number | null
  planningProjectId: string
  planningSeverityFieldId: string
  planningOptionIds: Readonly<Record<GitHubIssueSeverity, string>>
}

/**
 * Resolves severity field config from env (with JudoSphere Planning defaults).
 *
 * @param env - Edge env bag
 * @returns Field ids for Planning Severity and optional native issue field
 */
export function resolveGitHubSeverityFieldConfig(
  env: Readonly<Record<string, string | undefined>>
): GitHubSeverityFieldConfig {
  const rawFieldId = env[GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV]?.trim() ?? ''
  const parsedId = rawFieldId.length > 0 ? Number(rawFieldId) : NaN
  const issueFieldId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null

  return {
    issueFieldId,
    planningProjectId:
      env[GITHUB_PLANNING_PROJECT_ID_ENV]?.trim() || GITHUB_PLANNING_PROJECT_ID_DEFAULT,
    planningSeverityFieldId:
      env[GITHUB_SEVERITY_PROJECT_FIELD_ID_ENV]?.trim() || GITHUB_SEVERITY_PROJECT_FIELD_ID_DEFAULT,
    planningOptionIds: GITHUB_SEVERITY_PROJECT_OPTION_IDS
  }
}

/**
 * Builds REST `issue_field_values` entries for create when a native field id is configured.
 *
 * @param severity - Resolved severity label
 * @param fieldConfig - Resolved field config
 * @returns Zero or one `{ field_id, value }` entries for Issues create
 */
export function buildIssueFieldValuesForSeverity(
  severity: GitHubIssueSeverity,
  fieldConfig: GitHubSeverityFieldConfig
): Array<{ field_id: number; value: string }> {
  if (fieldConfig.issueFieldId == null) {
    return []
  }
  return [{ field_id: fieldConfig.issueFieldId, value: severity }]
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

/**
 * Resolves the Planning project item id for an issue (add, or find existing membership).
 *
 * @param config - GitHub gate config
 * @param issueNodeId - Issue node id
 * @param fieldConfig - Planning project id
 * @param fetchImpl - Injected fetch
 * @returns Project item id or null
 */
export async function resolvePlanningProjectItemId(
  config: GitHubGateConfig,
  issueNodeId: string,
  fieldConfig: GitHubSeverityFieldConfig,
  fetchImpl: GitHubFetch
): Promise<string | null> {
  const addJson = await graphqlRequest(
    config,
    fetchImpl,
    `mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
        item { id }
      }
    }`,
    {
      projectId: fieldConfig.planningProjectId,
      contentId: issueNodeId
    }
  )

  if (addJson != null) {
    const data = addJson.data
    if (isJsonObject(data)) {
      const add = data.addProjectV2ItemById
      if (isJsonObject(add)) {
        const item = add.item
        if (isJsonObject(item) && typeof item.id === 'string') {
          return item.id
        }
      }
    }
  }

  const lookupJson = await graphqlRequest(
    config,
    fetchImpl,
    `query($issueId: ID!) {
      node(id: $issueId) {
        ... on Issue {
          projectItems(first: 30) {
            nodes {
              id
              project { id }
            }
          }
        }
      }
    }`,
    { issueId: issueNodeId }
  )

  if (lookupJson == null) {
    return null
  }
  const data = lookupJson.data
  if (!isJsonObject(data)) {
    return null
  }
  const node = data.node
  if (!isJsonObject(node)) {
    return null
  }
  const projectItems = node.projectItems
  if (!isJsonObject(projectItems) || !Array.isArray(projectItems.nodes)) {
    return null
  }

  for (const entry of projectItems.nodes) {
    if (!isJsonObject(entry) || typeof entry.id !== 'string') {
      continue
    }
    const project = entry.project
    if (isJsonObject(project) && project.id === fieldConfig.planningProjectId) {
      return entry.id
    }
  }
  return null
}

/**
 * Soft-applies Planning project Severity after issue create (never fails intake).
 *
 * @param config - GitHub gate config
 * @param issueNodeId - Created issue GraphQL node id
 * @param severity - Resolved severity
 * @param fieldConfig - Project/field ids
 * @param fetchImpl - Injected fetch
 * @returns True when the Planning field update reported success
 */
export async function applyPlanningSeverityField(
  config: GitHubGateConfig,
  issueNodeId: string,
  severity: GitHubIssueSeverity,
  fieldConfig: GitHubSeverityFieldConfig,
  fetchImpl: GitHubFetch
): Promise<boolean> {
  const optionId = fieldConfig.planningOptionIds[severity]
  const itemId = await resolvePlanningProjectItemId(config, issueNodeId, fieldConfig, fetchImpl)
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
      projectId: fieldConfig.planningProjectId,
      itemId,
      fieldId: fieldConfig.planningSeverityFieldId,
      optionId
    }
  )

  if (updateJson == null || updateJson.errors != null) {
    return false
  }
  const data = updateJson.data
  if (!isJsonObject(data)) {
    return false
  }
  return data.updateProjectV2ItemFieldValue != null
}
