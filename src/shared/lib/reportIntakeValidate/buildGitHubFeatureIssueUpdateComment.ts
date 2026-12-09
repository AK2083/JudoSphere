/**
 * Comment body for idempotent feature-request re-sends (Task #178).
 * Does not fold fingerprint occurrence counts — features map by `event_id` only.
 */

import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

/** Max characters of optional notes in the update comment. */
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
 * @returns Markdown comment body (no secrets, no organizer identity beyond typed text)
 */
export function buildGitHubFeatureIssueUpdateComment(
  payload: ReportWireFeatureRequestPayload
): string {
  const notesRaw = payload.user_notes?.trim() ?? ''
  const notesLine =
    notesRaw.length === 0
      ? '- Notes: _none_'
      : (() => {
          const cut = truncate(notesRaw, GITHUB_FEATURE_ISSUE_UPDATE_NOTES_MAX_CHARS)
          const text = cut.truncated ? `${cut.text}… _(truncated)_` : cut.text
          return `- Notes: ${text}`
        })()

  return [
    '### Feature-request intake (idempotent re-send)',
    '',
    `- Title: ${payload.title.trim()}`,
    `- App version: \`${payload.app_version}\``,
    notesLine,
    '',
    '_Same `event_id` — no second Feature issue opened. Crash fingerprint catalog was not updated._'
  ].join('\n')
}
