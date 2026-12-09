import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearFeedbackToast,
  resetFeedbackToast,
  showFeedbackToast,
  useFeedbackToast
} from './useFeedbackToast'

describe('useFeedbackToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetFeedbackToast()
  })

  afterEach(() => {
    resetFeedbackToast()
    vi.useRealTimers()
  })

  it('shows a toast, increments id on repeat, and auto-dismisses', () => {
    const { toast, visible } = useFeedbackToast()

    showFeedbackToast('feature_saved', 1000)
    expect(visible.value).toBe(true)
    expect(toast.value).toEqual({ kind: 'feature_saved', id: 1 })

    showFeedbackToast('feature_sent', 1000)
    expect(toast.value).toEqual({ kind: 'feature_sent', id: 2 })

    vi.advanceTimersByTime(999)
    expect(toast.value?.kind).toBe('feature_sent')
    vi.advanceTimersByTime(1)
    expect(toast.value).toBeNull()
    expect(visible.value).toBe(false)
  })

  it('keeps the toast when dismissMs is zero until cleared', () => {
    showFeedbackToast('bug_sent', 0)
    expect(useFeedbackToast().toast.value?.kind).toBe('bug_sent')
    vi.advanceTimersByTime(10_000)
    expect(useFeedbackToast().toast.value?.kind).toBe('bug_sent')

    clearFeedbackToast()
    expect(useFeedbackToast().toast.value).toBeNull()
  })

  it('clearFeedbackToast is a no-op when nothing is visible', () => {
    clearFeedbackToast()
    expect(useFeedbackToast().toast.value).toBeNull()
  })
})
