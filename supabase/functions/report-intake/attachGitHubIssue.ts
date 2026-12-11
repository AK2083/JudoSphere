/**
 * Create vs update decisions for fingerprint → GitHub mapping (Tasks #162–#163).
 * Mirrors `attachGitHubIssueMapping.ts`.
 */

import { buildGitHubIssueDraft } from './issueDraft.ts'
import { buildGitHubIssueUpdateComment } from './issueUpdateComment.ts'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef,
  parseFingerprintRemoteRefIssueNumber
} from './remoteRef.ts'
import type { GitHubIssueDraft, ReportFingerprintStatus, ReportWireBugPayload } from './types.ts'

/** Create vs update decision for the fingerprint → GitHub issue gate. */
export type GitHubIssueMappingDecision =
  | { action: 'create'; draft: GitHubIssueDraft }
  | { action: 'update'; issueNumber: number; commentBody: string; remote_ref: string }

/** Returns create vs update for the GitHub issue gate. */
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

/** Applies a successful create onto catalog status fields. */
export function catalogFieldsAfterGitHubIssueCreate(
  issueNumber: number
): { remote_ref: string; status: ReportFingerprintStatus } | null {
  const remote_ref = fingerprintRemoteRefFromIssueNumber(issueNumber)
  if (remote_ref == null) {
    return null
  }
  return { remote_ref, status: 'known' }
}
