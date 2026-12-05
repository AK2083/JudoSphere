/**
 * Pure per-fingerprint rate gate for report intake (no I/O).
 */

import {
  REPORT_INTAKE_RATE_MAX_REQUESTS,
  REPORT_INTAKE_RATE_WINDOW_MS,
  type ReportIntakeRateGateDecision
} from './reportIntakeRateGateTypes'

/**
 * Evaluates whether another intake for a fingerprint is allowed in the sliding window.
 *
 * @param priorTimestamps - Prior accepted request times (ms since epoch) for this fingerprint
 * @param nowMs - Current time in ms
 * @param windowMs - Sliding window length
 * @param maxRequests - Max requests allowed inside the window
 * @returns Allow/deny decision plus the timestamp list to store next
 */
export function evaluateFingerprintRateGate(
  priorTimestamps: readonly number[],
  nowMs: number,
  windowMs: number = REPORT_INTAKE_RATE_WINDOW_MS,
  maxRequests: number = REPORT_INTAKE_RATE_MAX_REQUESTS
): ReportIntakeRateGateDecision {
  const windowStart = nowMs - windowMs
  const inWindow = priorTimestamps.filter((ts) => ts > windowStart)

  if (inWindow.length >= maxRequests) {
    const oldest = Math.min(...inWindow)
    const retryAfterMs = Math.max(0, oldest + windowMs - nowMs)
    return {
      allow: false,
      error: 'rate_limited',
      retry_after_seconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      timestamps: inWindow
    }
  }

  return {
    allow: true,
    timestamps: [...inWindow, nowMs]
  }
}
