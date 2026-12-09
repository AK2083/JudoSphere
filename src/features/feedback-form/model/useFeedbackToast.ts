import { computed, readonly, ref } from 'vue'

/** Outcomes announced after the feedback dialog closes (or after a later send). */
export type FeedbackToastKind = 'feature_saved' | 'feature_sent' | 'bug_sent'

/**
 *
 */
export type FeedbackToastState = {
  kind: FeedbackToastKind
  /** Monotonic id so Vue remounts / restarts live regions when the same kind repeats. */
  id: number
}

const DEFAULT_DISMISS_MS = 4500

const toast = ref<FeedbackToastState | null>(null)
let nextId = 1
let dismissTimer: ReturnType<typeof setTimeout> | null = null

function clearDismissTimer(): void {
  if (dismissTimer == null) {
    return
  }
  clearTimeout(dismissTimer)
  dismissTimer = null
}

/**
 * Clears any visible feedback toast and its auto-dismiss timer.
 */
export function clearFeedbackToast(): void {
  clearDismissTimer()
  toast.value = null
}

/**
 * Resets toast singleton state (tests / Storybook isolation).
 */
export function resetFeedbackToast(): void {
  clearFeedbackToast()
  nextId = 1
}

/**
 * Shows a short confirmation toast (auto-dismisses).
 * @param kind - Saved or sent outcome to announce
 * @param dismissMs - Optional auto-dismiss delay (default ~4.5s)
 */
export function showFeedbackToast(
  kind: FeedbackToastKind,
  dismissMs: number = DEFAULT_DISMISS_MS
): void {
  clearDismissTimer()
  toast.value = { kind, id: nextId++ }
  if (dismissMs <= 0) {
    return
  }
  dismissTimer = setTimeout(() => {
    toast.value = null
    dismissTimer = null
  }, dismissMs)
}

/**
 * Shared toast bindings for the feedback-form host shell.
 * @returns Readonly toast state plus show/clear helpers
 */
export function useFeedbackToast() {
  return {
    toast: readonly(toast),
    visible: computed(() => toast.value != null),
    showFeedbackToast,
    clearFeedbackToast,
    resetFeedbackToast
  }
}
