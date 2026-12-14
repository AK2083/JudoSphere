import { describe, expect, it } from 'vitest'

import {
  logTextLikelyContainsEmail,
  REDACTED,
  sanitizeLogTextForClient,
  sanitizeStructuredExtractForClient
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

describe('sanitizeStructuredExtractForClient', () => {
  it('redacts sensitive JSON keys and string leaves', () => {
    const out = sanitizeStructuredExtractForClient(
      '{"token":"abc","note":"email=ada@test.example"}'
    )
    expect(out).toContain(REDACTED)
    expect(out).not.toContain('abc')
    expect(out).not.toContain('ada@test.example')
  })

  it('falls back to plain-text rules when JSON is invalid', () => {
    const out = sanitizeStructuredExtractForClient('pin=1234 ready')
    expect(out).not.toContain('1234')
    expect(out).toContain('ready')
  })

  it('walks arrays and leaves non-string primitives', () => {
    const out = sanitizeStructuredExtractForClient('{"n":1,"ok":true,"lines":["token=abc"]}')
    expect(out).toContain('"n":1')
    expect(out).toContain('"ok":true')
    expect(out).not.toContain('token=abc')
  })
})

describe('logTextLikelyContainsEmail', () => {
  it('detects bare email shapes', () => {
    expect(logTextLikelyContainsEmail('reach me at ada@test.example thanks')).toBe(true)
    expect(logTextLikelyContainsEmail('no contact info here')).toBe(false)
  })
})
