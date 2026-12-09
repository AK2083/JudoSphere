/**
 * Privacy-minimized GitHub Feature issue draft (mirrors buildGitHubFeatureIssueDraft.ts).
 */

import type { GitHubFeatureIssueDraft, ReportWireFeatureRequestPayload } from './types.ts'

/** Max characters of optional notes / workaround included in the issue body. */
export const GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS = 500 as const

/** Max characters of the title used in the GitHub issue title line. */
export const GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS = 80 as const

export type { GitHubFeatureIssueDraft }

function truncate(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { text: value, truncated: false }
  }
  return { text: value.slice(0, maxChars), truncated: true }
}

/** Builds a GitHub Feature issue draft from a validated feature-request payload. */
export function buildGitHubFeatureIssueDraft(
  payload: ReportWireFeatureRequestPayload
): GitHubFeatureIssueDraft {
  const titleCut = truncate(payload.title.trim(), GITHUB_FEATURE_ISSUE_TITLE_MAX_CHARS)
  const title = `Feature: ${titleCut.truncated ? `${titleCut.text}…` : titleCut.text}`

  const notesRaw = payload.user_notes?.trim() ?? ''
  const notesBlock =
    notesRaw.length === 0
      ? '_No additional organizer notes._'
      : (() => {
          const cut = truncate(notesRaw, GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS)
          return cut.truncated ? `${cut.text}… _(truncated)_` : cut.text
        })()

  const workaroundRaw = payload.workaround?.trim() ?? ''
  const workaroundBlock =
    workaroundRaw.length === 0
      ? '_None provided._'
      : (() => {
          const cut = truncate(workaroundRaw, GITHUB_FEATURE_ISSUE_NOTES_MAX_CHARS)
          return cut.truncated ? `${cut.text}… _(truncated)_` : cut.text
        })()

  const importance = payload.importance ?? 'unspecified'

  const body = [
    '## User Story',
    '',
    'As a Tournament director,',
    `I want ${payload.title.trim()},`,
    `so that ${payload.desired_outcome.trim()}.`,
    '',
    '## Problem / motivation',
    '',
    payload.problem.trim(),
    '',
    '## Desired outcome',
    '',
    payload.desired_outcome.trim(),
    '',
    '## Use case / competition-day context',
    '',
    payload.use_case.trim(),
    '',
    '## Workaround today',
    '',
    workaroundBlock,
    '',
    '## Acceptance Criteria',
    '',
    `- [ ] ${payload.desired_outcome.trim()}`,
    '- [ ] Hall-host feature-request intake remains distinct from crash fingerprint fold',
    '',
    '## Additional Information',
    '',
    notesBlock,
    '',
    `- Importance: \`${importance}\``,
    `- App version: \`${payload.app_version}\``,
    `- Contract version: ${payload.contract_version}`,
    '- Source: JudoSphere report-intake GitHub Feature gate (server-side; no GitHub token on the hall host)'
  ].join('\n')

  return { title, body }
}
