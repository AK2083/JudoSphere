/**
 * Privacy-minimized GitHub issue title/body for unmapped fingerprints (Feature #138).
 * Markdown mirrors `.github/ISSUE_TEMPLATE/bug.yml` section labels.
 * Uses upload-contract fields only — no organizer identity, no unsanitized raw logs.
 * `event_id` stays in the intake DB for idempotency and is not mirrored into the issue.
 */

import {
  sanitizeLogTextForClient,
  sanitizeStructuredExtractForClient
} from '@shared/lib/logRedact/sanitizeLogTextForClient'

import { type GitHubIssueSeverity, resolveGitHubIssueSeverity } from './gitHubIssueSeverity'
import type { ReportWireBugPayload } from './reportWireTypes'

/** Max characters of optional notes included in Actual Behavior. */
export const GITHUB_ISSUE_NOTES_MAX_CHARS = 500 as const

/** Max characters of the already-sanitized log excerpt included under Screenshots / Logs. */
export const GITHUB_ISSUE_EXCERPT_MAX_CHARS = 800 as const

/** Short fingerprint prefix in the title (git-short-hash style). */
export const GITHUB_ISSUE_TITLE_FINGERPRINT_PREFIX_LEN = 7 as const

/** Privacy-minimized GitHub issue draft produced for unmapped fingerprints. */
export type GitHubIssueDraft = {
  title: string
  body: string
  /** Resolved Bug severity for the GitHub Severity field (not body markdown). */
  severity: GitHubIssueSeverity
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
 * @returns Title, markdown body, and Planning Severity for the Bug issue
 */
export function buildGitHubIssueDraft(payload: ReportWireBugPayload): GitHubIssueDraft {
  const prefix = payload.fingerprint.slice(0, GITHUB_ISSUE_TITLE_FINGERPRINT_PREFIX_LEN)
  const title = `Bug: user report ${prefix}`

  const notesRaw = sanitizeLogTextForClient(payload.user_notes?.trim() ?? '')
  const actualBehavior =
    notesRaw.length === 0
      ? '_No organizer notes provided. See Screenshots / Logs for the sanitized host excerpt._'
      : (() => {
          const cut = truncate(notesRaw, GITHUB_ISSUE_NOTES_MAX_CHARS)
          return cut.truncated ? `${cut.text}… _(truncated)_` : cut.text
        })()

  const excerptCut = truncate(
    sanitizeStructuredExtractForClient(payload.log_excerpt),
    GITHUB_ISSUE_EXCERPT_MAX_CHARS
  )
  const excerptBlock = excerptCut.truncated
    ? `${excerptCut.text}…\n\n_(sanitized host excerpt truncated)_`
    : excerptCut.text

  const { kind, severity } = resolveGitHubIssueSeverity(payload.report_kind, payload.log_excerpt)

  const body = [
    '## User Story',
    '',
    'As a tournament organizer / hall host,',
    'I want this crash or feedback fingerprint tracked as a single bug,',
    'so that maintainers can triage without duplicate GitHub issues.',
    '',
    '## Actual Behavior',
    '',
    actualBehavior,
    '',
    '## Reproduction Steps',
    '',
    '_Not provided — opened automatically by JudoSphere report-intake from a hall-host upload._',
    '',
    '## Environment',
    '',
    '- OS: _unknown (hall host)_',
    '- Browser: _n/a (Tauri desktop)_',
    `- App version: \`${payload.app_version}\``,
    `- Contract version: ${payload.contract_version}`,
    `- Fingerprint: \`${payload.fingerprint}\``,
    '',
    '## Screenshots / Logs',
    '',
    '```',
    excerptBlock,
    '```',
    '',
    '## Additional Information',
    '',
    `- Report kind: \`${kind}\``,
    `- Occurrence (wire): ${payload.occurrence}`,
    '- Severity is set on the GitHub Severity field (not duplicated in this body).',
    '- Source: JudoSphere report-intake GitHub gate (server-side; no GitHub token on the hall host)'
  ].join('\n')

  return { title, body, severity }
}
