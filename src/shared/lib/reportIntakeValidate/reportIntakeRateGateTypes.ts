/**
 * Server-side rate gate types for anon / app-key report intake (Task #152).
 */

/** Default window for per-fingerprint rate limiting (1 minute). */
export const REPORT_INTAKE_RATE_WINDOW_MS = 60_000

/** Max accepted requests per fingerprint inside the window (anon-friendly). */
export const REPORT_INTAKE_RATE_MAX_REQUESTS = 20

/** Stable rate-gate error code. */
export const REPORT_INTAKE_RATE_LIMITED_ERROR = 'rate_limited' as const

/** Rate gate allowed the request; returns pruned timestamp list including now. */
export type ReportIntakeRateGateAllow = {
  allow: true
  timestamps: number[]
}

/** Rate gate denied the request. */
export type ReportIntakeRateGateDeny = {
  allow: false
  error: typeof REPORT_INTAKE_RATE_LIMITED_ERROR
  retry_after_seconds: number
  timestamps: number[]
}

/** Discriminated rate-gate decision. */
export type ReportIntakeRateGateDecision = ReportIntakeRateGateAllow | ReportIntakeRateGateDeny
