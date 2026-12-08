/**
 * Severity heuristic for intake-created Bug issues (Feature #138).
 * Impact-oriented: crash → High, recovered error → Medium, feedback → Low.
 * Do not raise severity from occurrence_count alone (that is triage volume, not impact).
 */

/** Host/Edge report classification for severity (optional on the wire). */
export const REPORT_KINDS = ['crash', 'error', 'feedback'] as const

/** One of {@link REPORT_KINDS} (`crash` | `error` | `feedback`). */
export type ReportKind = (typeof REPORT_KINDS)[number]

/** Bug-template severity labels. */
export const GITHUB_ISSUE_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const

/** One of {@link GITHUB_ISSUE_SEVERITIES}. */
export type GitHubIssueSeverity = (typeof GITHUB_ISSUE_SEVERITIES)[number]

const CRASH_SIGNAL_RE =
  /\b(unhandledrejection|uncaught|fatal|panic|abort|segfault|access violation|process crashed|fatalerror)\b/i

const ERROR_SIGNAL_RE =
  /\b(exception|typeerror|referenceerror|rangeerror|syntaxerror|error:|"level"\s*:\s*"error"|'level'\s*:\s*'error')\b/i

/**
 * Maps an explicit report kind to Bug-template severity.
 *
 * @param kind - crash | error | feedback
 * @returns Suggested severity (Critical is reserved for maintainer override)
 */
export function severityForReportKind(kind: ReportKind): GitHubIssueSeverity {
  switch (kind) {
    case 'crash':
      return 'High'
    case 'error':
      return 'Medium'
    case 'feedback':
      return 'Low'
  }
}

/**
 * Infers report kind from a sanitized log excerpt when the host omits `report_kind`.
 *
 * @param logExcerpt - Host-sanitized excerpt JSON or text
 * @returns Best-effort kind (defaults to feedback for empty `{}`)
 */
export function inferReportKindFromLogExcerpt(logExcerpt: string): ReportKind {
  const trimmed = logExcerpt.trim()
  if (trimmed === '' || trimmed === '{}') {
    return 'feedback'
  }
  if (CRASH_SIGNAL_RE.test(trimmed)) {
    return 'crash'
  }
  if (ERROR_SIGNAL_RE.test(trimmed)) {
    return 'error'
  }
  // Non-empty excerpt without clear crash/error markers — treat as recovered error signal.
  return 'error'
}

/**
 * Resolves severity for a GitHub Bug draft.
 *
 * @param reportKind - Optional explicit kind from the upload contract
 * @param logExcerpt - Sanitized excerpt used when kind is omitted
 * @returns Severity plus the kind that produced it
 */
export function resolveGitHubIssueSeverity(
  reportKind: ReportKind | undefined,
  logExcerpt: string
): { kind: ReportKind; severity: GitHubIssueSeverity } {
  const kind = reportKind ?? inferReportKindFromLogExcerpt(logExcerpt)
  return { kind, severity: severityForReportKind(kind) }
}

/**
 * Parses an optional wire `report_kind` value.
 *
 * @param raw - JSON value from the upload body
 * @returns Kind, undefined when omitted, or null when invalid
 */
export function parseOptionalReportKind(
  raw: string | undefined | null
): ReportKind | null | undefined {
  if (raw === undefined || raw === null) {
    return undefined
  }
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === '') {
    return undefined
  }
  if ((REPORT_KINDS as readonly string[]).includes(trimmed)) {
    return trimmed as ReportKind
  }
  return null
}
