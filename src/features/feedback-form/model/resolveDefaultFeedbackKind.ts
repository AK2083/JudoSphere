import type { FeedbackDraftKind } from '@shared/api'

/** How the feedback form was opened (host entry points). */
export type FeedbackFormOpenSource = 'status-bar' | 'recovery'

/** Inputs for choosing the initial Bug vs Feature-request tab. */
export type ResolveDefaultFeedbackKindInput = {
  /** Explicit Storybook / caller override. */
  initialKind?: FeedbackDraftKind | null
  source?: FeedbackFormOpenSource | null
  fingerprint?: string | null
  /** Last organizer choice from a previous status-bar open (session memory). */
  lastChoice?: FeedbackDraftKind | null
}

let lastStatusBarKindChoice: FeedbackDraftKind | null = null

/**
 * Remembers the last kind chosen on a status-bar / general open (session only).
 * Recovery / fingerprint opens still force Bug and do not overwrite this memory.
 *
 * @param kind - Kind the tournament director selected
 * @param source - Open source that triggered the change
 */
export function rememberFeedbackKindChoice(
  kind: FeedbackDraftKind,
  source: FeedbackFormOpenSource | null | undefined = 'status-bar'
): void {
  if (source === 'recovery') {
    return
  }
  lastStatusBarKindChoice = kind
}

/**
 * Returns the remembered status-bar kind choice (tests / Storybook isolation).
 * @returns Last chosen kind, or `null` when none was remembered
 */
export function getLastFeedbackKindChoice(): FeedbackDraftKind | null {
  return lastStatusBarKindChoice
}

/**
 * Clears remembered kind choice (tests / Storybook isolation).
 */
export function resetLastFeedbackKindChoice(): void {
  lastStatusBarKindChoice = null
}

/**
 * Picks the default feedback kind for a new form open.
 *
 * Rules (documented for Tournament director host UX):
 * - Explicit `initialKind` wins
 * - Recovery open or linked fingerprint → always `bug`
 * - Status-bar / general → last session choice, else `bug`
 *
 * @param input - Open context and optional remembered choice
 * @returns Default `bug` or `feature_request`
 */
export function resolveDefaultFeedbackKind(
  input: ResolveDefaultFeedbackKindInput = {}
): FeedbackDraftKind {
  if (input.initialKind === 'bug' || input.initialKind === 'feature_request') {
    return input.initialKind
  }

  const fingerprint = input.fingerprint?.trim() ?? ''
  if (input.source === 'recovery' || fingerprint.length > 0) {
    return 'bug'
  }

  const lastChoice = input.lastChoice ?? lastStatusBarKindChoice
  if (lastChoice === 'bug' || lastChoice === 'feature_request') {
    return lastChoice
  }

  return 'bug'
}
