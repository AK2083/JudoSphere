/**
 * Applies Planning Severity after Bug create (mirrors applyGitHubIssueSeverityField.ts).
 * Adds the issue to JudoSphere Planning (or reuses membership) and sets Severity.
 */

import type { GitHubGateConfig } from './types.ts'
import { buildGitHubApiHeaders } from './githubClient.ts'

/** Bug-template severity labels used on Planning. */
export type GitHubIssueSeverity = 'Low' | 'Medium' | 'High' | 'Critical'

/** Env key for optional native Issue Field numeric id (REST `issue_field_values`). */
export const GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV = 'GITHUB_ISSUE_SEVERITY_FIELD_ID' as const

/** Env key for Planning project node id (GraphQL). */
export const GITHUB_PLANNING_PROJECT_ID_ENV = 'GITHUB_PLANNING_PROJECT_ID' as const

/** Env key for Planning Severity field node id (GraphQL). */
export const GITHUB_SEVERITY_PROJECT_FIELD_ID_ENV = 'GITHUB_SEVERITY_PROJECT_FIELD_ID' as const

/** Default Planning project (JudoSphere Planning). */
export const GITHUB_PLANNING_PROJECT_ID_DEFAULT = 'PVT_kwHOADSgA84BrwGg' as const

/** Default Severity field on JudoSphere Planning. */
export const GITHUB_SEVERITY_PROJECT_FIELD_ID_DEFAULT =
  'PVTSSF_lAHOADSgA84BrwGgzhtI9j0' as const

/** Default single-select option ids for Planning Severity. */
export const GITHUB_SEVERITY_PROJECT_OPTION_IDS: Record<GitHubIssueSeverity, string> = {
  Low: '603ce9c2',
  Medium: '607b6f19',
  High: 'abea2ad9',
  Critical: '6d3f5b5c'
}

/** Planning / optional native Issue Field ids used when applying Bug severity. */
export type GitHubSeverityFieldConfig = {
  /** Optional native issue field numeric id for REST create/`issue_field_values`. */
  issueFieldId: number | null
  planningProjectId: string
  planningSeverityFieldId: string
  planningOptionIds: Readonly<Record<GitHubIssueSeverity, string>>
}

/**
 * Resolves severity field config from Deno.env (with JudoSphere Planning defaults).
 *
 * @returns Field ids for Planning Severity and optional native issue field
 */
export function resolveGitHubSeverityFieldConfigFromEnv(): GitHubSeverityFieldConfig {
  const rawFieldId = Deno.env.get(GITHUB_ISSUE_SEVERITY_FIELD_ID_ENV)?.trim() ?? ''
  const parsedId = rawFieldId.length > 0 ? Number(rawFieldId) : NaN
  const issueFieldId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null

  return {
    issueFieldId,
    planningProjectId:
      Deno.env.get(GITHUB_PLANNING_PROJECT_ID_ENV)?.trim() || GITHUB_PLANNING_PROJECT_ID_DEFAULT,
    planningSeverityFieldId:
      Deno.env.get(GITHUB_SEVERITY_PROJECT_FIELD_ID_ENV)?.trim() ||
      GITHUB_SEVERITY_PROJECT_FIELD_ID_DEFAULT,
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

function graphqlUrl(config: GitHubGateConfig): string {
  if (config.apiBaseUrl.includes('api.github.com')) {
    return 'https://api.github.com/graphql'
  }
  return `${config.apiBaseUrl.replace(/\/+$/, '')}/graphql`
}

type GraphqlJson = {
  data?: {
    addProjectV2ItemById?: { item?: { id?: string } }
    node?: {
      projectItems?: {
        nodes?: Array<{ id?: string; project?: { id?: string } }>
      }
    }
    updateProjectV2ItemFieldValue?: { projectV2Item?: { id?: string } }
  }
  errors?: unknown
}

async function graphqlRequest(
  config: GitHubGateConfig,
  query: string,
  variables: Record<string, string>
): Promise<GraphqlJson | null> {
  try {
    const response = await fetch(graphqlUrl(config), {
      method: 'POST',
      headers: {
        ...buildGitHubApiHeaders(config),
        Accept: 'application/vnd.github+json'
      },
      body: JSON.stringify({ query, variables })
    })
    return (await response.json()) as GraphqlJson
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
 * @returns Project item id or null
 */
export async function resolvePlanningProjectItemId(
  config: GitHubGateConfig,
  issueNodeId: string,
  fieldConfig: GitHubSeverityFieldConfig
): Promise<string | null> {
  const addJson = await graphqlRequest(
    config,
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
  const added = addJson?.data?.addProjectV2ItemById?.item?.id
  if (typeof added === 'string') {
    return added
  }

  const lookupJson = await graphqlRequest(
    config,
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
  const nodes = lookupJson?.data?.node?.projectItems?.nodes ?? []
  for (const entry of nodes) {
    if (entry?.project?.id === fieldConfig.planningProjectId && typeof entry.id === 'string') {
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
 * @returns True when the Planning field update reported success
 */
export async function applyPlanningSeverityField(
  config: GitHubGateConfig,
  issueNodeId: string,
  severity: GitHubIssueSeverity,
  fieldConfig: GitHubSeverityFieldConfig
): Promise<boolean> {
  const optionId = fieldConfig.planningOptionIds[severity]
  const itemId = await resolvePlanningProjectItemId(config, issueNodeId, fieldConfig)
  if (itemId == null) {
    return false
  }

  const updateJson = await graphqlRequest(
    config,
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
  return updateJson.data?.updateProjectV2ItemFieldValue?.projectV2Item?.id != null
}
