import { invoke } from '@tauri-apps/api/core'

import type {
  ErrorEvent,
  ErrorFingerprintInput,
  FeedbackDraft,
  FeedbackDraftStatus,
  FeedbackDraftWrite,
  FingerprintGate,
  FingerprintGateWrite,
  KnownFingerprint,
  KnownFingerprintRefreshResult,
  KnownFingerprintWrite,
  NewErrorEvent,
  PreprocessOptions,
  PreprocessResult,
  RefreshKnownFingerprintOptions,
  ReportUploadPayload,
  ReportUploadSendResult,
  SendReportUploadOptions
} from './errorReportTypes'

/**
 * Derives a stable error fingerprint on the host (sanitized + normalized).
 * Vue must not reimplement fingerprint rules.
 * @param input - Message, optional error type, and optional key stack frames.
 * @returns Hex SHA-256 fingerprint string.
 */
export async function deriveErrorFingerprint(input: ErrorFingerprintInput): Promise<string> {
  return invoke<string>('derive_error_fingerprint', { input })
}

/**
 * Applies the local preprocess gate (cooldown/dedup) on the host.
 * Identical fingerprints inside cooldown bump occurrence only — no full duplicate event.
 * @param event - Candidate error/report event (includes fingerprint).
 * @param options - Optional cooldown overrides.
 * @returns Disposition, gate row, local known status, and event when recorded.
 */
export async function preprocessErrorReportEvent(
  event: NewErrorEvent,
  options?: PreprocessOptions | null
): Promise<PreprocessResult> {
  return invoke<PreprocessResult>('preprocess_error_report_event', {
    event,
    options: options ?? null
  })
}

/**
 * Inserts an error/report event into the host SQLite database.
 * @param event - Event payload (caller-provided id).
 */
export async function insertErrorEvent(event: NewErrorEvent): Promise<void> {
  await invoke('insert_error_event', { event })
}

/**
 * Loads one error/report event by id.
 * @param id - Event id.
 * @returns The event, or `null` when missing.
 */
export async function getErrorEvent(id: string): Promise<ErrorEvent | null> {
  return invoke<ErrorEvent | null>('get_error_event', { id })
}

/**
 * Lists error/report events for a fingerprint (newest first).
 * @param fingerprint - Stable error fingerprint.
 * @returns Matching events, newest first.
 */
export async function listErrorEventsByFingerprint(fingerprint: string): Promise<ErrorEvent[]> {
  return invoke<ErrorEvent[]>('list_error_events_by_fingerprint', { fingerprint })
}

/**
 * Upserts occurrence/cooldown gate state for a fingerprint.
 * @param gate - Gate write payload.
 */
export async function upsertFingerprintGate(gate: FingerprintGateWrite): Promise<void> {
  await invoke('upsert_fingerprint_gate', { gate })
}

/**
 * Bumps occurrence count for a fingerprint and optionally sets cooldown.
 * @param fingerprint - Stable error fingerprint.
 * @param cooldownUntil - Optional cooldown timestamp.
 * @returns Updated gate row after the bump.
 */
export async function bumpFingerprintOccurrence(
  fingerprint: string,
  cooldownUntil?: string | null
): Promise<FingerprintGate> {
  return invoke<FingerprintGate>('bump_fingerprint_occurrence', {
    fingerprint,
    cooldownUntil: cooldownUntil ?? null
  })
}

/**
 * Loads gate state for a fingerprint.
 * @param fingerprint - Stable error fingerprint.
 * @returns The gate row, or `null` when missing.
 */
export async function getFingerprintGate(fingerprint: string): Promise<FingerprintGate | null> {
  return invoke<FingerprintGate | null>('get_fingerprint_gate', { fingerprint })
}

/**
 * Upserts a known-fingerprint cache entry.
 * @param entry - Cache write payload.
 */
export async function upsertKnownFingerprint(entry: KnownFingerprintWrite): Promise<void> {
  await invoke('upsert_known_fingerprint', { entry })
}

/**
 * Loads a known-fingerprint cache entry.
 * @param fingerprint - Stable error fingerprint.
 * @returns The cache entry, or `null` when missing.
 */
export async function getKnownFingerprint(fingerprint: string): Promise<KnownFingerprint | null> {
  return invoke<KnownFingerprint | null>('get_known_fingerprint', { fingerprint })
}

/**
 * Upserts a local feedback draft (not uploaded in this milestone).
 * @param draft - Draft write payload.
 */
export async function upsertFeedbackDraft(draft: FeedbackDraftWrite): Promise<void> {
  await invoke('upsert_feedback_draft', { draft })
}

/**
 * Loads one feedback draft by id.
 * @param id - Draft id.
 * @returns The draft, or `null` when missing.
 */
export async function getFeedbackDraft(id: string): Promise<FeedbackDraft | null> {
  return invoke<FeedbackDraft | null>('get_feedback_draft', { id })
}

/**
 * Lists feedback drafts by status (newest first).
 * @param status - Draft status filter.
 * @returns Matching drafts, newest first.
 */
export async function listFeedbackDraftsByStatus(
  status: FeedbackDraftStatus
): Promise<FeedbackDraft[]> {
  return invoke<FeedbackDraft[]>('list_feedback_drafts_by_status', { status })
}

/**
 * Prepares one upload-contract payload from a local feedback draft (no upload).
 * @param draftId - Local feedback draft id (`event_id` on the wire).
 * @returns Payload, or `null` when missing / discarded / no fingerprint.
 */
export async function prepareReportUploadPayload(
  draftId: string
): Promise<ReportUploadPayload | null> {
  return invoke<ReportUploadPayload | null>('prepare_report_upload_payload', { draftId })
}

/**
 * Prepares upload-contract payloads for pending + ready local drafts (no upload).
 * @returns Payloads ready for a later explicit send path.
 */
export async function prepareReportUploadPayloads(): Promise<ReportUploadPayload[]> {
  return invoke<ReportUploadPayload[]>('prepare_report_upload_payloads')
}

/**
 * Serializes a prepared payload to Edge Function wire JSON (snake_case).
 * @param payload - Host contract payload (no service-role / GitHub tokens).
 * @returns Wire JSON string for a later explicit upload.
 */
export async function serializeReportUploadPayload(payload: ReportUploadPayload): Promise<string> {
  return invoke<string>('serialize_report_upload_payload', { payload })
}

/**
 * Explicitly sends one prepared payload to the Edge Function when online.
 * On success the host applies intake host-cache status into local SQLite.
 * Tournament-director host only; uses anon key from host env or optional overrides.
 * @param payload - Prepared upload contract payload.
 * @param options - Must set `explicitSend: true`; optional offline force / local URL+anon.
 * @returns Sent (with cache fields) or skipped (not allowed / offline); never embeds service_role.
 */
export async function sendReportUploadPayload(
  payload: ReportUploadPayload,
  options: SendReportUploadOptions
): Promise<ReportUploadSendResult> {
  return invoke<ReportUploadSendResult>('send_report_upload_payload_cmd', {
    payload,
    options: {
      explicitSend: options.explicitSend,
      forceOffline: options.forceOffline ?? null,
      supabaseUrl: options.supabaseUrl ?? null,
      anonKey: options.anonKey ?? null
    }
  })
}

/**
 * Explicitly applies an intake host-cache status JSON body into local SQLite when online.
 * Offline / not-allowed returns skipped and leaves the cache unchanged.
 * Tournament-director host only; no organizer Supabase Auth.
 * @param bodyJson - Intake success body (`status`, optional `remote_ref`, …).
 * @param options - Must set `explicitRefresh: true`; optional offline force / local URL+anon.
 * @returns Applied cache fields or skipped (not allowed / offline).
 */
export async function refreshKnownFingerprintStatus(
  bodyJson: string,
  options: RefreshKnownFingerprintOptions
): Promise<KnownFingerprintRefreshResult> {
  return invoke<KnownFingerprintRefreshResult>('refresh_known_fingerprint_status_cmd', {
    bodyJson,
    options: {
      explicitRefresh: options.explicitRefresh,
      forceOffline: options.forceOffline ?? null,
      supabaseUrl: options.supabaseUrl ?? null,
      anonKey: options.anonKey ?? null
    }
  })
}
