import {
  type FeedbackDraftImportance,
  type FeedbackDraftKind,
  type FeedbackDraftStatus,
  type FeedbackDraftWrite,
  upsertFeedbackDraft
} from '@shared/api'

/** Input for persisting a local feedback draft (SQLite only). */
export type SaveFeedbackDraftInput = {
  id: string
  notes: string
  /** Defaults to `bug` when omitted. */
  kind?: FeedbackDraftKind
  fingerprint?: string | null
  /** Already host-sanitized log excerpt JSON (or null when none attached). */
  logExcerptJson?: string | null
  status?: FeedbackDraftStatus
  title?: string | null
  problem?: string | null
  desiredOutcome?: string | null
  useCase?: string | null
  workaround?: string | null
  importance?: FeedbackDraftImportance | null
}

/**
 * Persists a local feedback draft in SQLite (no cloud upload).
 * Feature-request fields are stored when `kind` is `feature_request`.
 * @param input - Draft fields; `logExcerptJson` should already be sanitized for display consistency.
 */
export async function saveFeedbackDraft(input: SaveFeedbackDraftInput): Promise<void> {
  const draft: FeedbackDraftWrite = {
    id: input.id,
    kind: input.kind ?? 'bug',
    notes: input.notes,
    fingerprint: input.fingerprint ?? null,
    logExcerptJson: input.logExcerptJson ?? null,
    status: input.status ?? 'ready',
    title: input.title ?? null,
    problem: input.problem ?? null,
    desiredOutcome: input.desiredOutcome ?? null,
    useCase: input.useCase ?? null,
    workaround: input.workaround ?? null,
    importance: input.importance ?? null
  }
  await upsertFeedbackDraft(draft)
}
