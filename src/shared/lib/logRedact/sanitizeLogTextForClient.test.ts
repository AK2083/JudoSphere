import { describe, expect, it } from 'vitest'

import {
  logTextLikelyContainsEmail,
  REDACTED,
  sanitizeLogTextForClient
} from './sanitizeLogTextForClient'

describe('sanitizeLogTextForClient', () => {
  it('redacts bearer tokens, labeled secrets, and bare emails', () => {
    const input = 'Authorization Bearer abc.def email=user@test.example'
    const out = sanitizeLogTextForClient(input)
    expect(out).toContain(`Bearer ${REDACTED}`)
    expect(out).not.toContain('user@test.example')
    expect(out).toContain(REDACTED)
  })

  it('redacts German labels and unlabeled phone/date shapes', () => {
    const input = 'Telefon=+49 170 111 Contact ada@club.test dob 1990-05-01'
    const out = sanitizeLogTextForClient(input)
    expect(out).not.toContain('170 111')
    expect(out).not.toContain('ada@club.test')
    expect(out).not.toContain('1990-05-01')
  })

  it('preserves quote style for labeled secret values', () => {
    const out = sanitizeLogTextForClient(`token="secret" pin='1234'`)
    expect(out).toContain(`token="${REDACTED}"`)
    expect(out).toContain(`pin='${REDACTED}'`)
  })
})

describe('logTextLikelyContainsEmail', () => {
  it('detects bare email shapes', () => {
    expect(logTextLikelyContainsEmail('reach me at ada@test.example thanks')).toBe(true)
    expect(logTextLikelyContainsEmail('no contact info here')).toBe(false)
  })
})
