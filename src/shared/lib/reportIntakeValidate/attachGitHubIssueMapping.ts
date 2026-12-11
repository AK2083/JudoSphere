/**
 * Decides create vs update for the fingerprint → GitHub issue gate (Feature #138 / Task #162–#163).
 * Network I/O stays in create/update helpers.
 */

import { buildGitHubIssueDraft, type GitHubIssueDraft } from './buildGitHubIssueDraft'
import { buildGitHubIssueUpdateComment } from './buildGitHubIssueUpdateComment'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef,
  parseFingerprintRemoteRefIssueNumber
} from './fingerprintRemoteRef'
import type { ReportFingerprintStatus } from './reportIntakePersistTypes'
import type { ReportWireBugPayload } from './reportWireTypes'

/** Create vs update decision for the fingerprint → GitHub issue gate. */
export type GitHubIssueMappingDecision =
  | { action: 'create'; draft: GitHubIssueDraft }
  | { action: 'update'; issueNumber: number; commentBody: string; remote_ref: string }

/**
 * Returns create vs update for the GitHub issue gate.
 *
 * @param remoteRef - Current catalog `remote_ref`
 * @param payload - Validated wire payload
 * @param occurrenceCount - Folded catalog occurrence count after this intake
 * @returns Create draft when unmapped; update comment when mapped
 */
export function decideGitHubIssueMapping(
  remoteRef: string | null | undefined,
  payload: ReportWireBugPayload,
  occurrenceCount: number
): GitHubIssueMappingDecision {
  if (hasFingerprintRemoteRef(remoteRef)) {
    const normalized = normalizeFingerprintRemoteRef(remoteRef) as string
    const issueNumber = parseFingerprintRemoteRefIssueNumber(normalized) as number
    return {
      action: 'update',
      issueNumber,
      remote_ref: normalized,
      commentBody: buildGitHubIssueUpdateComment(payload, occurrenceCount)
    }
  }
  return { action: 'create', draft: buildGitHubIssueDraft(payload) }
}

/**
 * Applies a successful create onto catalog status fields.
 *
 * @param issueNumber - Positive GitHub issue number
 * @returns Updated `remote_ref` + `known` status, or null when the number is invalid
 */
export function catalogFieldsAfterGitHubIssueCreate(
  issueNumber: number
): { remote_ref: string; status: ReportFingerprintStatus } | null {
  const remote_ref = fingerprintRemoteRefFromIssueNumber(issueNumber)
  if (remote_ref == null) {
    return null
  }
  return { remote_ref, status: 'known' }
}
