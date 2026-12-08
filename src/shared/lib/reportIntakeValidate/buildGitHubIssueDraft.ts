/**
 * Privacy-minimized GitHub issue title/body for unmapped fingerprints (Feature #138 / Task #162).
 * Uses upload-contract fields only — no organizer identity, no unsanitized raw logs.
 */

import type { ReportWirePayload } from './reportWireTypes'

/** Max characters of optional notes included in the issue body. */
export const GITHUB_ISSUE_NOTES_MAX_CHARS = 500 as const

/** Max characters of the already-sanitized log excerpt included in the issue body. */
export const GITHUB_ISSUE_EXCERPT_MAX_CHARS = 800 as const

/** Short fingerprint prefix used in the issue title. */
export const GITHUB_ISSUE_TITLE_FINGERPRINT_PREFIX_LEN = 12 as const

/**
 *
 */
export type GitHubIssueDraft = {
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
 * Builds a GitHub issue draft from a validated intake payload.
 *
 * @param payload - Validated upload-contract payload
 * @returns Title and markdown body suitable for GitHub Issues create
 */
export function buildGitHubIssueDraft(payload: ReportWirePayload): GitHubIssueDraft {
  const prefix = payload.fingerprint.slice(0, GITHUB_ISSUE_TITLE_FINGERPRINT_PREFIX_LEN)
  const title = `[JudoSphere report] ${prefix}…`

  const notesRaw = payload.user_notes?.trim() ?? ''
  const notes =
    notesRaw.length === 0
      ? '_none_'
      : (() => {
          const cut = truncate(notesRaw, GITHUB_ISSUE_NOTES_MAX_CHARS)
          return cut.truncated ? `${cut.text}… _(truncated)_` : cut.text
        })()

  const excerptCut = truncate(payload.log_excerpt, GITHUB_ISSUE_EXCERPT_MAX_CHARS)
  const excerptBlock = excerptCut.truncated
    ? `${excerptCut.text}…\n\n_(sanitized host excerpt truncated)_`
    : excerptCut.text

  const body = [
    '## Intake fingerprint',
    '',
    `- Fingerprint: \`${payload.fingerprint}\``,
    `- Occurrence (wire): ${payload.occurrence}`,
    `- App version: \`${payload.app_version}\``,
    `- Contract version: ${payload.contract_version}`,
    `- Event id: \`${payload.event_id}\``,
    '',
    '## Organizer notes',
    '',
    notes,
    '',
    '## Sanitized log excerpt',
    '',
    '```',
    excerptBlock,
    '```',
    '',
    '_Opened by the JudoSphere report-intake GitHub gate (server-side). No GitHub token on the hall host._'
  ].join('\n')

  return { title, body }
}
