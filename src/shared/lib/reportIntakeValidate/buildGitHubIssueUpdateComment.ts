/**
 * Privacy-minimized comment body for mapped fingerprint re-sightings (Feature #138 / Task #163).
 */

import { sanitizeLogTextForClient } from '@shared/lib/logRedact/sanitizeLogTextForClient'

import type { ReportWireBugPayload } from './reportWireTypes'

/** Max characters of optional notes included in an update comment. */
export const GITHUB_ISSUE_UPDATE_NOTES_MAX_CHARS = 300 as const

/**
 * Builds a comment for an existing GitHub issue when the same fingerprint is seen again.
 *
 * @param payload - Validated upload-contract payload
 * @param occurrenceCount - Folded catalog occurrence count after this intake
 * @returns Markdown comment body (no secrets, no raw unsanitized logs)
 */
export function buildGitHubIssueUpdateComment(
  payload: ReportWireBugPayload,
  occurrenceCount: number
): string {
  const notesRaw = sanitizeLogTextForClient(payload.user_notes?.trim() ?? '')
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
