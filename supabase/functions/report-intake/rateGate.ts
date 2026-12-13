/**
 * Per-fingerprint rate gate for anon callers (mirrors shared evaluateFingerprintRateGate).
 * State persists in `report_intake_rate_limit_buckets` via service role.
 */

import { loadRateLimitTimestamps, saveRateLimitTimestamps } from './rateLimitStore.ts'
import type { ReportIntakeRateGateDecision } from './types.ts'
import { REPORT_INTAKE_RATE_MAX_REQUESTS, REPORT_INTAKE_RATE_WINDOW_MS } from './types.ts'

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
 * Applies the rate gate for one fingerprint (DB-backed when service role is configured).
 *
 * @param fingerprint - Validated SHA-256 fingerprint key
 * @param nowMs - Current time in ms
 * @returns Rate-gate decision
 */
export async function applyFingerprintRateGate(
  fingerprint: string,
  nowMs: number = Date.now()
): Promise<ReportIntakeRateGateDecision> {
  const prior = await loadRateLimitTimestamps(fingerprint)
  const decision = evaluateFingerprintRateGate(prior, nowMs)
  await saveRateLimitTimestamps(fingerprint, decision.timestamps)
  return decision
}
