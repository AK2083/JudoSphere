/**
 * Create vs update for feature-request → Feature issues (mirrors attachGitHubFeatureIssueMapping.ts).
 */

import { buildGitHubFeatureIssueDraft } from './issueFeatureDraft.ts'
import { buildGitHubFeatureIssueUpdateComment } from './issueFeatureUpdateComment.ts'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef,
  parseFingerprintRemoteRefIssueNumber
} from './remoteRef.ts'
import type {
  GitHubFeatureIssueDraft,
  ReportFingerprintStatus,
  ReportWireFeatureRequestPayload
} from './types.ts'

export type GitHubFeatureIssueMappingDecision =
  | { action: 'create'; draft: GitHubFeatureIssueDraft }
  | { action: 'update'; issueNumber: number; commentBody: string; remote_ref: string }

/** Returns create vs update for a feature-request receipt’s GitHub Feature issue. */
export function decideGitHubFeatureIssueMapping(
  remoteRef: string | null | undefined,
  payload: ReportWireFeatureRequestPayload
): GitHubFeatureIssueMappingDecision {
  if (hasFingerprintRemoteRef(remoteRef)) {
    const normalized = normalizeFingerprintRemoteRef(remoteRef) as string
    const issueNumber = parseFingerprintRemoteRefIssueNumber(normalized) as number
    return {
      action: 'update',
      issueNumber,
      remote_ref: normalized,
      commentBody: buildGitHubFeatureIssueUpdateComment(payload)
    }
  }
  return { action: 'create', draft: buildGitHubFeatureIssueDraft(payload) }
}

/** Applies a successful Feature issue create onto receipt status fields. */
export function eventFieldsAfterGitHubFeatureIssueCreate(
  issueNumber: number
): { remote_ref: string; status: ReportFingerprintStatus } | null {
  const remote_ref = fingerprintRemoteRefFromIssueNumber(issueNumber)
  if (remote_ref == null) {
    return null
  }
  return { remote_ref, status: 'known' }
}
