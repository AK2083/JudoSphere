/**
 * Domain types for the host error/report facade (`errorReport.ts`).
 * Keep behavior (Tauri invoke wrappers) out of this module.
 */

/** Allowed statuses for the local known-fingerprint cache. */
export type KnownFingerprintStatus = 'new' | 'known' | 'in_progress'

/** Input for host-side stable error fingerprint derivation. */
export type ErrorFingerprintInput = {
  message: string
  errorType?: string | null
  frames?: string[] | null
}

/** Whether preprocess stored a full event or only bumped the gate. */
export type PreprocessDisposition = 'recorded' | 'gated'

/** Optional overrides for the local preprocess gate. */
export type PreprocessOptions = {
  cooldownSeconds?: number | null
}

/** Result of applying the local preprocess gate. */
export type PreprocessResult = {
  disposition: PreprocessDisposition
  fingerprint: string
  gate: FingerprintGate
  known: KnownFingerprint
  event: ErrorEvent | null
}

/** Local-only feedback draft lifecycle (no upload in this milestone). */
export type FeedbackDraftStatus = 'pending' | 'ready' | 'discarded'

/** Intake kind stored on local feedback drafts. */
export type FeedbackDraftKind = 'bug' | 'feature_request'

/** Optional importance for feature-request drafts. */
export type FeedbackDraftImportance = 'nice_to_have' | 'event_blocking'

/** Input for inserting an error/report event. */
export type NewErrorEvent = {
  id: string
  fingerprint: string
  source: string
  message: string
  contextJson?: string | null
  occurredAt?: string | null
}

/** Stored error/report event row. */
export type ErrorEvent = {
  id: string
  fingerprint: string
  source: string
  message: string
  contextJson: string | null
  occurredAt: string
  createdAt: string
}

/** Upsert payload for occurrence/cooldown gate state. */
export type FingerprintGateWrite = {
  fingerprint: string
  occurrenceCount: number
  firstSeenAt?: string | null
  lastSeenAt?: string | null
  cooldownUntil?: string | null
}

/** Stored fingerprint gate row. */
export type FingerprintGate = {
  fingerprint: string
  occurrenceCount: number
  firstSeenAt: string
  lastSeenAt: string
  cooldownUntil: string | null
  updatedAt: string
}

/** Upsert payload for the known-fingerprint cache. */
export type KnownFingerprintWrite = {
  fingerprint: string
  status: KnownFingerprintStatus
  remoteRef?: string | null
  notes?: string | null
}

/** Stored known-fingerprint cache row. */
export type KnownFingerprint = {
  fingerprint: string
  status: KnownFingerprintStatus
  remoteRef: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

/** Upsert payload for a local feedback draft. */
export type FeedbackDraftWrite = {
  id: string
  /** Defaults to `bug` on the host when omitted. */
  kind?: FeedbackDraftKind
  fingerprint?: string | null
  notes: string
  logExcerptJson?: string | null
  status: FeedbackDraftStatus
  title?: string | null
  problem?: string | null
  desiredOutcome?: string | null
  useCase?: string | null
  workaround?: string | null
  importance?: FeedbackDraftImportance | null
}

/** Stored feedback draft row. */
export type FeedbackDraft = {
  id: string
  kind: FeedbackDraftKind
  fingerprint: string | null
  notes: string
  logExcerptJson: string | null
  status: FeedbackDraftStatus
  title: string | null
  problem: string | null
  desiredOutcome: string | null
  useCase: string | null
  workaround: string | null
  importance: FeedbackDraftImportance | null
  createdAt: string
  updatedAt: string
}

/**
 * Host-facing report upload contract (camelCase over Tauri).
 * Wire JSON for Edge Functions uses snake_case — see docs/report-upload-contract.md.
 * Never includes Supabase service-role or GitHub tokens.
 */
/** Optional intake classification for GitHub Bug severity. */
export type ReportUploadReportKind = 'crash' | 'error' | 'feedback'

/** Stable intake kind on the shared upload pipe. */
export type ReportUploadIntakeKind = 'bug' | 'feature_request'

/** Optional feature-request importance. */
export type ReportUploadFeatureImportance = 'nice_to_have' | 'event_blocking'

/**
 * Host-facing report upload contract (camelCase over Tauri).
 * `kind` defaults to bug on the host; feature-request fields are optional until prepared.
 */
export type ReportUploadPayload = {
  contractVersion: number
  /** Idempotent send key (stable feedback draft id). */
  eventId: string
  /** Intake kind; omitted/`bug` for crash feedback, `feature_request` for ideas. */
  kind?: ReportUploadIntakeKind
  /** Required for bugs; optional/omitted for feature requests. */
  fingerprint?: string | null
  /** Required for bugs; optional/omitted for feature requests. */
  occurrence?: number | null
  /** Compact log excerpt; must already be sanitized on the host. */
  logExcerpt?: string | null
  appVersion: string
  userNotes: string | null
  /** Optional; host infers from excerpt when preparing; Edge uses it for severity. */
  reportKind?: ReportUploadReportKind | null
  title?: string | null
  problem?: string | null
  desiredOutcome?: string | null
  useCase?: string | null
  workaround?: string | null
  importance?: ReportUploadFeatureImportance | null
}

/** Why a gated upload was skipped (no HTTP POST). */
export type ReportUploadSkipReason = 'send_not_allowed' | 'offline'

/** Outcome of an explicit host upload attempt. */
export type ReportUploadSendResult =
  | {
      status: 'sent'
      httpStatus: number
      /** Fingerprint whose local known-cache row was / should be updated. */
      fingerprint: string
      /** Catalog status from the intake success body. */
      cacheStatus: KnownFingerprintStatus
      /** Optional GitHub issue ref from the server (`null` when absent). */
      remoteRef: string | null
    }
  | { status: 'skipped'; reason: ReportUploadSkipReason }

/** Options for `sendReportUploadPayload` (host-only; anon key, no service_role). */
export type SendReportUploadOptions = {
  /** Must be true — no silent live shipping. */
  explicitSend: boolean
  /** When true, skip as offline without probing. */
  forceOffline?: boolean | null
  /** Optional local/dev Supabase API base URL (pair with anonKey). */
  supabaseUrl?: string | null
  /** Optional local/dev anon key (never service_role / GitHub tokens). */
  anonKey?: string | null
}

/** Why an explicit known-fingerprint refresh was skipped (no SQLite write). */
export type KnownFingerprintRefreshSkipReason = 'refresh_not_allowed' | 'offline'

/** Outcome of an explicit host known-fingerprint refresh. */
export type KnownFingerprintRefreshResult =
  | {
      status: 'applied'
      fingerprint: string
      cacheStatus: KnownFingerprintStatus
      remoteRef: string | null
    }
  | { status: 'skipped'; reason: KnownFingerprintRefreshSkipReason }

/** Options for `refreshKnownFingerprintStatus` (host-only; anon key for probe URL). */
export type RefreshKnownFingerprintOptions = {
  /** Must be true — no silent cache writes. */
  explicitRefresh: boolean
  /** When true, skip as offline without probing. */
  forceOffline?: boolean | null
  /** Optional local/dev Supabase API base URL (pair with anonKey). */
  supabaseUrl?: string | null
  /** Optional local/dev anon key (never service_role / GitHub tokens). */
  anonKey?: string | null
}
