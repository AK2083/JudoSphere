/**
 * In-memory per-fingerprint rate gate for anon callers (mirrors shared evaluateFingerprintRateGate).
 */

import type { ReportIntakeRateGateDecision } from './types.ts'
import { REPORT_INTAKE_RATE_MAX_REQUESTS, REPORT_INTAKE_RATE_WINDOW_MS } from './types.ts'

const fingerprintHits = new Map<string, number[]>()

/** Pure sliding-window evaluation (shared twin). */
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

/**
 * Applies the in-memory rate gate for one fingerprint.
 *
 * @param fingerprint - Validated SHA-256 fingerprint key
 * @param nowMs - Current time in ms
 * @returns Rate-gate decision
 */
export function applyFingerprintRateGate(
  fingerprint: string,
  nowMs: number = Date.now()
): ReportIntakeRateGateDecision {
  const prior = fingerprintHits.get(fingerprint) ?? []
  const decision = evaluateFingerprintRateGate(prior, nowMs)
  fingerprintHits.set(fingerprint, decision.timestamps)
  return decision
}
