/**
 * Unknown-fingerprint GitHub mapping decisions (mirrors attachGitHubIssueMapping.ts).
 */

import { buildGitHubIssueDraft } from './issueDraft.ts'
import type { GitHubIssueDraft } from './types.ts'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef
} from './remoteRef.ts'
import type { ReportFingerprintStatus, ReportWirePayload } from './types.ts'

export type GitHubIssueMappingDecision =
  | { action: 'skip_mapped'; remote_ref: string }
  | { action: 'create'; draft: GitHubIssueDraft }

/** Returns create vs skip for the GitHub issue gate. */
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
