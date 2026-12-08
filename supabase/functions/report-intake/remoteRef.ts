/**
 * Catalog `remote_ref` helpers (Feature #138 / Task #161).
 * Mirrors `src/shared/lib/reportIntakeValidate/fingerprintRemoteRef.ts`.
 * Format: GitHub issue number as a decimal string (no `#`, no URL).
 */

const ISSUE_NUMBER_RE = /^[1-9][0-9]*$/

/** Normalizes catalog `remote_ref` to a bare issue-number string, or `null`. */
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

/** True when the catalog already maps this fingerprint to a GitHub issue. */
export function hasFingerprintRemoteRef(value: string | null | undefined): boolean {
  return normalizeFingerprintRemoteRef(value) != null
}

/** Builds a catalog `remote_ref` from a GitHub issue number. */
export function fingerprintRemoteRefFromIssueNumber(issueNumber: number): string | null {
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return null
  }
  return String(issueNumber)
}

/** Parses a catalog `remote_ref` into a GitHub issue number. */
export function parseFingerprintRemoteRefIssueNumber(
  value: string | null | undefined
): number | null {
  const normalized = normalizeFingerprintRemoteRef(value)
  if (normalized == null) {
    return null
  }
  return Number(normalized)
}
