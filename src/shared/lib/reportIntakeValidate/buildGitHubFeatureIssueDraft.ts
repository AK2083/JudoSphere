/**
 * Privacy-minimized blank-style GitHub Feature issue title/body for feature-request intake.
 * Title + description only — no Feature-template User Story / AC fill-in (Task #180).
 */

import { sanitizeLogTextForClient } from '@shared/lib/logRedact/sanitizeLogTextForClient'

import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

/** Max characters of the description included in the issue body. */
export const GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS = 2000 as const

/** Max characters of the title used in the GitHub issue title line. */
export const GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS = 80 as const

/** Privacy-minimized Feature issue draft (no Bug severity). */
export type GitHubFeatureIssueDraft = {
  title: string
  body: string
}

function truncate(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { text: value, truncated: false }
  }
  return { text: value.slice(0, maxChars), truncated: true }
}

/**
 * Builds a blank-style GitHub Feature issue draft from a validated feature-request payload.
 *
 * @param payload - Validated `kind=feature_request` upload-contract payload
 * @returns Title + markdown body with description and a minimal non-PII footer
 */
export function buildGitHubFeatureIssueDraft(
  payload: ReportWireFeatureRequestPayload
): GitHubFeatureIssueDraft {
  const titleCut = truncate(
    sanitizeLogTextForClient(payload.title.trim()),
    GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS
  )
  const title = titleCut.truncated ? `${titleCut.text}…` : titleCut.text

  const descriptionCut = truncate(
    sanitizeLogTextForClient(payload.description.trim()),
    GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS
  )
  const descriptionBlock = descriptionCut.truncated
    ? `${descriptionCut.text}… _(truncated)_`
    : descriptionCut.text

  const body = [
    descriptionBlock,
    '',
    '---',
    `App version: \`${payload.app_version}\` · Source: JudoSphere report-intake`
  ].join('\n')

  return { title, body }
}
