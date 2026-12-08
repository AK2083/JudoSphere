/**
 * Catalog `remote_ref` helpers for fingerprint → GitHub issue mapping (Feature #138 / Task #161).
 * Stored value is the issue number as a decimal string (no `#`, no URL) — matches schema docs.
 */

const ISSUE_NUMBER_RE = /^[1-9][0-9]*$/

/**
 * Normalizes a catalog `remote_ref` to a bare issue-number string, or `null` when unmapped.
 *
 * Accepts optional leading `#` and surrounding whitespace. Rejects zero, negatives, and non-digits.
 *
 * @param value - Raw `remote_ref` from aggregates or host-cache
 * @returns Normalized issue number string, or `null` when empty/invalid
 */
export function normalizeFingerprintRemoteRef(value: string | null | undefined): string | null {
  if (value == null) {
    return null
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    return null
  }
  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1).trim() : trimmed
  if (!ISSUE_NUMBER_RE.test(withoutHash)) {
    return null
  }
  return withoutHash
}

/**
 * True when the catalog already maps this fingerprint to a GitHub issue.
 *
 * @param value - Raw `remote_ref`
 * @returns Whether a valid issue mapping is present
 */
export function hasFingerprintRemoteRef(value: string | null | undefined): boolean {
  return normalizeFingerprintRemoteRef(value) != null
}

/**
 * Builds a catalog `remote_ref` from a GitHub issue number.
 *
 * @param issueNumber - Positive GitHub issue number
 * @returns Decimal string, or `null` when the number is not a positive integer
 */
export function fingerprintRemoteRefFromIssueNumber(issueNumber: number): string | null {
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return null
  }
  return String(issueNumber)
}

/**
 * Parses a catalog `remote_ref` into a GitHub issue number.
 *
 * @param value - Raw `remote_ref`
 * @returns Positive issue number, or `null` when unmapped/invalid
 */
export function parseFingerprintRemoteRefIssueNumber(
  value: string | null | undefined
): number | null {
  const normalized = normalizeFingerprintRemoteRef(value)
  if (normalized == null) {
    return null
  }
  return Number(normalized)
}
