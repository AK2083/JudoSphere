import { describe, expect, it } from 'vitest'

import { evaluateFingerprintRateGate } from './evaluateFingerprintRateGate'
import {
  REPORT_INTAKE_RATE_MAX_REQUESTS,
  REPORT_INTAKE_RATE_WINDOW_MS
} from './reportIntakeRateGateTypes'

describe('evaluateFingerprintRateGate', () => {
  it('allows the first request and records now', () => {
    const now = 1_000_000
    const decision = evaluateFingerprintRateGate([], now)
    expect(decision).toEqual({ allow: true, timestamps: [now] })
  })

  it('prunes timestamps outside the window', () => {
    const now = 1_000_000
    const stale = now - REPORT_INTAKE_RATE_WINDOW_MS - 1
    const recent = now - 1_000
    const decision = evaluateFingerprintRateGate([stale, recent], now)
    expect(decision.allow).toBe(true)
    if (!decision.allow) return
    expect(decision.timestamps).toEqual([recent, now])
  })

  it('denies when the window is full and reports retry_after_seconds', () => {
    const now = 1_000_000
    const filled = Array.from({ length: REPORT_INTAKE_RATE_MAX_REQUESTS }, (_, i) => now - i * 100)
    const decision = evaluateFingerprintRateGate(filled, now)
    expect(decision.allow).toBe(false)
    if (decision.allow) return
    expect(decision.error).toBe('rate_limited')
    expect(decision.retry_after_seconds).toBeGreaterThanOrEqual(1)
    expect(decision.timestamps).toHaveLength(REPORT_INTAKE_RATE_MAX_REQUESTS)
  })

  it('respects custom window and max', () => {
    const now = 5_000
    const decision = evaluateFingerprintRateGate([4_500, 4_800], now, 1_000, 2)
    expect(decision.allow).toBe(false)
    if (decision.allow) return
    expect(decision.retry_after_seconds).toBe(1)
  })
})
