import { beforeEach, describe, expect, it } from 'vitest'

import {
  getLastFeedbackKindChoice,
  rememberFeedbackKindChoice,
  resetLastFeedbackKindChoice,
  resolveDefaultFeedbackKind
} from './resolveDefaultFeedbackKind'

describe('resolveDefaultFeedbackKind', () => {
  beforeEach(() => {
    resetLastFeedbackKindChoice()
  })

  it('prefers explicit initialKind', () => {
    expect(
      resolveDefaultFeedbackKind({
        initialKind: 'feature_request',
        source: 'recovery',
        fingerprint: 'fp-a'
      })
    ).toBe('feature_request')
  })

  it('forces bug for recovery and fingerprint contexts', () => {
    expect(resolveDefaultFeedbackKind({ source: 'recovery' })).toBe('bug')
    expect(resolveDefaultFeedbackKind({ source: 'status-bar', fingerprint: 'fp-a' })).toBe('bug')
  })

  it('uses last status-bar choice when opening generally', () => {
    rememberFeedbackKindChoice('feature_request', 'status-bar')
    expect(getLastFeedbackKindChoice()).toBe('feature_request')
    expect(resolveDefaultFeedbackKind({ source: 'status-bar' })).toBe('feature_request')
  })

  it('does not remember choices made during recovery opens', () => {
    rememberFeedbackKindChoice('feature_request', 'recovery')
    expect(getLastFeedbackKindChoice()).toBeNull()
    expect(resolveDefaultFeedbackKind({ source: 'status-bar' })).toBe('bug')
  })

  it('defaults to bug when nothing is remembered', () => {
    expect(resolveDefaultFeedbackKind()).toBe('bug')
    expect(resolveDefaultFeedbackKind({ source: 'status-bar', lastChoice: null })).toBe('bug')
  })
})
