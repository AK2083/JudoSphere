/**
 * Privacy-minimized update comment (mirrors buildGitHubIssueUpdateComment.ts).
 */

import { sanitizeLogText } from './sanitize.ts'
import type { ReportWireBugPayload } from './types.ts'

export const GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS = 300 as const

/** Builds a comment for an existing GitHub issue when the same fingerprint is seen again. */
export function buildGitHubIssueUpdateComment(
  payload: ReportWireBugPayload,
  occurrenceCount: number
): string {
  const notesRaw = sanitizeLogText(payload.user_notes?.trim() ?? '')
  const notesLine =
    notesRaw.length === 0
      ? '- Notes: _none_'
      : notesRaw.length <= GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS
        ? `- Notes: ${notesRaw}`
        : `- Notes: ${notesRaw.slice(0, GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS)}… _(truncated)_`

  return [
    '## Report intake sighting',
    '',
    `- Fingerprint: \`${payload.fingerprint}\``,
    `- Wire occurrence: ${payload.occurrence}`,
    `- Catalog occurrence_count: ${occurrenceCount}`,
    `- App version: \`${payload.app_version}\``,
    notesLine,
    '',
    '_Update from JudoSphere report-intake (server-side). No duplicate issue opened._'
  ].join('\n')
}
