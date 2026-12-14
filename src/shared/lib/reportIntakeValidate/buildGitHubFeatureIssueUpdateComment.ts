/**
 * Comment body for idempotent feature-request re-sends.
 */

import { sanitizeLogTextForClient } from '@shared/lib/logRedact/sanitizeLogTextForClient'

import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

/** Max characters of the description in the update comment. */
export const GITHUB_FEATURE_ISSUE_UPDATE_NOTES_MAX_CHARS = 400 as const

function truncate(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { text: value, truncated: false }
  }
  return { text: value.slice(0, maxChars), truncated: true }
}

/**
 * Builds a privacy-minimized comment for a mapped Feature issue on idempotent replay.
 *
 * @param payload - Validated feature-request payload being re-sent
 * @returns Markdown comment body
 */
export function buildGitHubFeatureIssueUpdateComment(
  payload: ReportWireFeatureRequestPayload
): string {
  const descriptionCut = truncate(
    sanitizeLogTextForClient(payload.description.trim()),
    GITHUB_FEATURE_ISSUE_UPDATE_NOTES_MAX_CHARS
  )
  const descriptionLine = descriptionCut.truncated
    ? `${descriptionCut.text}… _(truncated)_`
    : descriptionCut.text

  return [
    '### Feature-request intake (idempotent re-send)',
    '',
    `- Title: ${sanitizeLogTextForClient(payload.title.trim())}`,
    `- Description: ${descriptionLine}`,
    `- App version: \`${payload.app_version}\``,
    '',
    '_Same `event_id` — no second Feature issue opened. Crash fingerprint catalog was not updated._'
  ].join('\n')
}
