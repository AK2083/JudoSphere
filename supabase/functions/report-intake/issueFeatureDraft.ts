/**
 * Privacy-minimized blank-style GitHub Feature issue draft (mirrors buildGitHubFeatureIssueDraft.ts).
 */

import { sanitizeLogText } from './sanitize.ts'
import type { GitHubFeatureIssueDraft, ReportWireFeatureRequestPayload } from './types.ts'

/** Max characters of the description included in the issue body. */
export const GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS = 2000 as const

/** Max characters of the title used in the GitHub issue title line. */
export const GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS = 80 as const

export type { GitHubFeatureIssueDraft }

function truncate(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { text: value, truncated: false }
  }
  return { text: value.slice(0, maxChars), truncated: true }
}

/** Builds a blank-style GitHub Feature issue draft from a validated feature-request payload. */
export function buildGitHubFeatureIssueDraft(
  payload: ReportWireFeatureRequestPayload
): GitHubFeatureIssueDraft {
  const titleCut = truncate(
    sanitizeLogText(payload.title.trim()),
    GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS
  )
  const title = titleCut.truncated ? `${titleCut.text}…` : titleCut.text

  const descriptionCut = truncate(
    sanitizeLogText(payload.description.trim()),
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
