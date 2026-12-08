import { describe, expect, it } from 'vitest'

import {
  fingerprintRemoteRefFromIssueNumber,
  hasFingerprintRemoteRef,
  normalizeFingerprintRemoteRef,
  parseFingerprintRemoteRefIssueNumber
} from './fingerprintRemoteRef'

describe('fingerprintRemoteRef', () => {
  it('normalizes bare issue numbers and optional hash prefix', () => {
    expect(normalizeFingerprintRemoteRef('135')).toBe('135')
    expect(normalizeFingerprintRemoteRef('  #42  ')).toBe('42')
    expect(normalizeFingerprintRemoteRef('#7')).toBe('7')
  })

  it('returns null for empty, zero, and non-numeric refs', () => {
    expect(normalizeFingerprintRemoteRef(null)).toBeNull()
    expect(normalizeFingerprintRemoteRef(undefined)).toBeNull()
    expect(normalizeFingerprintRemoteRef('')).toBeNull()
    expect(normalizeFingerprintRemoteRef('   ')).toBeNull()
    expect(normalizeFingerprintRemoteRef('0')).toBeNull()
    expect(normalizeFingerprintRemoteRef('#0')).toBeNull()
    expect(normalizeFingerprintRemoteRef('-1')).toBeNull()
    expect(normalizeFingerprintRemoteRef('12.5')).toBeNull()
    expect(normalizeFingerprintRemoteRef('abc')).toBeNull()
    expect(normalizeFingerprintRemoteRef('https://github.com/o/r/issues/1')).toBeNull()
  })

  it('reports mapping presence from normalized refs', () => {
    expect(hasFingerprintRemoteRef('135')).toBe(true)
    expect(hasFingerprintRemoteRef('#9')).toBe(true)
    expect(hasFingerprintRemoteRef(null)).toBe(false)
    expect(hasFingerprintRemoteRef('')).toBe(false)
  })

  it('builds and parses issue numbers for catalog storage', () => {
    expect(fingerprintRemoteRefFromIssueNumber(135)).toBe('135')
    expect(fingerprintRemoteRefFromIssueNumber(1)).toBe('1')
    expect(fingerprintRemoteRefFromIssueNumber(0)).toBeNull()
    expect(fingerprintRemoteRefFromIssueNumber(-3)).toBeNull()
    expect(fingerprintRemoteRefFromIssueNumber(1.5)).toBeNull()
    expect(fingerprintRemoteRefFromIssueNumber(Number.NaN)).toBeNull()

    expect(parseFingerprintRemoteRefIssueNumber('135')).toBe(135)
    expect(parseFingerprintRemoteRefIssueNumber('#42')).toBe(42)
    expect(parseFingerprintRemoteRefIssueNumber(null)).toBeNull()
    expect(parseFingerprintRemoteRefIssueNumber('nope')).toBeNull()
  })
})
