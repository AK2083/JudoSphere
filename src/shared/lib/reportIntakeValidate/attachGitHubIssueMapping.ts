/**
 * Decides whether an unmapped fingerprint should open a GitHub issue (Task #162).
 * Pure decision + draft helpers; network create stays in `createFingerprintGitHubIssue`.
 */

import { buildGitHubIssueDraft, type GitHubIssueDraft } from './buildGitHubIssueDraft'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef
} from './fingerprintRemoteRef'
import type { ReportFingerprintStatus } from './reportIntakePersistTypes'
import type { ReportWirePayload } from './reportWireTypes'

/**
 *
 */
export type GitHubIssueMappingDecision =
  { action: 'skip_mapped'; remote_ref: string } | { action: 'create'; draft: GitHubIssueDraft }

/**
 * Returns create vs skip for the GitHub issue gate.
 *
 * @param remoteRef - Current catalog `remote_ref`
 * @param payload - Validated wire payload used only when creating
 * @returns Skip when already mapped; otherwise a privacy-minimized draft
 */
export function decideGitHubIssueMapping(
  remoteRef: string | null | undefined,
  payload: ReportWirePayload
): GitHubIssueMappingDecision {
  if (hasFingerprintRemoteRef(remoteRef)) {
    return {
      action: 'skip_mapped',
      remote_ref: normalizeFingerprintRemoteRef(remoteRef) as string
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
