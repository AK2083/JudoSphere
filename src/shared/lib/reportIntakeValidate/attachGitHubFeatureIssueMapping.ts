/**
 * Create vs update decisions for feature-request → GitHub Feature issues (Task #178).
 * Mapping is per receipt `event_id` / `remote_ref` — never the fingerprint catalog.
 */

import {
  buildGitHubFeatureIssueDraft,
  type GitHubFeatureIssueDraft
} from './buildGitHubFeatureIssueDraft'
import { buildGitHubFeatureIssueUpdateComment } from './buildGitHubFeatureIssueUpdateComment'
import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef,
  parseFingerprintRemoteRefIssueNumber
} from './fingerprintRemoteRef'
import type { ReportFingerprintStatus } from './reportIntakePersistTypes'
import type { ReportWireFeatureRequestPayload } from './reportWireTypes'

/** Create vs update decision for the feature-request GitHub gate. */
export type GitHubFeatureIssueMappingDecision =
  | { action: 'create'; draft: GitHubFeatureIssueDraft }
  | { action: 'update'; issueNumber: number; commentBody: string; remote_ref: string }

/**
 * Returns create vs update for a feature-request receipt’s GitHub Feature issue.
 *
 * @param remoteRef - Current receipt `remote_ref` (issue number string)
 * @param payload - Validated feature-request payload
 * @returns Create draft when unmapped; comment update when mapped
 */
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

/**
 * Applies a successful Feature issue create onto receipt status fields.
 *
 * @param issueNumber - Positive GitHub issue number
 * @returns Updated `remote_ref` + `known` status, or null when the number is invalid
 */
export function eventFieldsAfterGitHubFeatureIssueCreate(
  issueNumber: number
): { remote_ref: string; status: ReportFingerprintStatus } | null {
  const remote_ref = fingerprintRemoteRefFromIssueNumber(issueNumber)
  if (remote_ref == null) {
    return null
  }
  return { remote_ref, status: 'known' }
}
