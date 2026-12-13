//! Tauri command adapters for error/report SQLite state.

use tauri::State;

use crate::slices::database::connection::DbState;
use crate::slices::ipc_limits::{require_max_bytes, MAX_HOST_CACHE_BODY_JSON_BYTES};

use super::fingerprint::{derive_fingerprint, ErrorFingerprintInput};
use super::preprocess::{preprocess_error_report, PreprocessOptions, PreprocessResult};
use super::store;
use super::types::{
    ErrorEvent, FeedbackDraft, FeedbackDraftStatus, FeedbackDraftWrite, FingerprintGate,
    FingerprintGateWrite, KnownFingerprint, KnownFingerprintWrite, NewErrorEvent,
};
use super::host_cache_apply::apply_host_cache_status;
use super::host_cache_refresh::{
    KnownFingerprintRefreshGate, KnownFingerprintRefreshResult, refresh_known_fingerprint_status,
};
use super::upload_adapter::{
    host_app_version, prepare_upload_payload_for_draft, prepare_upload_payloads_from_queue,
};
use super::upload_contract::ReportUploadPayload;
use super::upload_send::{
    ReportUploadEndpointConfig, ReportUploadGate, ReportUploadSendOutcome, ReportUploadSendResult,
    UreqReportUploadTransport, resolve_online_gate, send_report_upload_payload,
};
use serde::Deserialize;

/// Derives a stable error fingerprint on the host (sanitized + normalized SHA-256).
#[tauri::command]
pub fn derive_error_fingerprint(input: ErrorFingerprintInput) -> String {
    derive_fingerprint(&input)
}

/// Applies the local preprocess gate (cooldown/dedup) before storing a full report event.
#[tauri::command]
pub fn preprocess_error_report_event(
    state: State<'_, DbState>,
    event: NewErrorEvent,
    options: Option<PreprocessOptions>,
) -> Result<PreprocessResult, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    preprocess_error_report(&conn, &event, &options.unwrap_or_default())
}

/// Inserts an error/report event into the local SQLite database.
#[tauri::command]
pub fn insert_error_event(state: State<'_, DbState>, event: NewErrorEvent) -> Result<(), String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::insert_error_event(&conn, &event)
}

/// Loads one error/report event by id.
#[tauri::command]
pub fn get_error_event(
    state: State<'_, DbState>,
    id: String,
) -> Result<Option<ErrorEvent>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::get_error_event(&conn, &id)
}

/// Lists error/report events for a fingerprint (newest first).
#[tauri::command]
pub fn list_error_events_by_fingerprint(
    state: State<'_, DbState>,
    fingerprint: String,
) -> Result<Vec<ErrorEvent>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::list_error_events_by_fingerprint(&conn, &fingerprint)
}

/// Upserts occurrence/cooldown gate state for a fingerprint.
#[tauri::command]
pub fn upsert_fingerprint_gate(
    state: State<'_, DbState>,
    gate: FingerprintGateWrite,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::upsert_fingerprint_gate(&conn, &gate)
}

/// Bumps occurrence count for a fingerprint and optionally sets cooldown_until.
#[tauri::command]
pub fn bump_fingerprint_occurrence(
    state: State<'_, DbState>,
    fingerprint: String,
    cooldown_until: Option<String>,
) -> Result<FingerprintGate, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::bump_fingerprint_occurrence(&conn, &fingerprint, cooldown_until.as_deref())
}

/// Loads gate state for a fingerprint.
#[tauri::command]
pub fn get_fingerprint_gate(
    state: State<'_, DbState>,
    fingerprint: String,
) -> Result<Option<FingerprintGate>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::get_fingerprint_gate(&conn, &fingerprint)
}

/// Upserts a known-fingerprint cache entry.
#[tauri::command]
pub fn upsert_known_fingerprint(
    state: State<'_, DbState>,
    entry: KnownFingerprintWrite,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::upsert_known_fingerprint(&conn, &entry)
}

/// Loads a known-fingerprint cache entry.
#[tauri::command]
pub fn get_known_fingerprint(
    state: State<'_, DbState>,
    fingerprint: String,
) -> Result<Option<KnownFingerprint>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::get_known_fingerprint(&conn, &fingerprint)
}

/// Upserts a local feedback draft (not uploaded in this milestone).
///
/// `log_excerpt_json` is sanitized on the host before persist (same rules as export).
#[tauri::command]
pub fn upsert_feedback_draft(
    state: State<'_, DbState>,
    draft: FeedbackDraftWrite,
) -> Result<(), String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::upsert_feedback_draft(&conn, &draft)
}

/// Loads one feedback draft by id.
#[tauri::command]
pub fn get_feedback_draft(
    state: State<'_, DbState>,
    id: String,
) -> Result<Option<FeedbackDraft>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::get_feedback_draft(&conn, &id)
}

/// Lists feedback drafts by status (newest first).
#[tauri::command]
pub fn list_feedback_drafts_by_status(
    state: State<'_, DbState>,
    status: FeedbackDraftStatus,
) -> Result<Vec<FeedbackDraft>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    store::list_feedback_drafts_by_status(&conn, &status)
}

/// Prepares one upload-contract payload from a local feedback draft (no network).
///
/// Returns `null` when the draft is missing, discarded, a bug draft without fingerprint,
/// or otherwise not mappable. Feature-request drafts prepare without fingerprint.
#[tauri::command]
pub fn prepare_report_upload_payload(
    state: State<'_, DbState>,
    draft_id: String,
) -> Result<Option<ReportUploadPayload>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    prepare_upload_payload_for_draft(&conn, &draft_id, host_app_version())
}

/// Prepares upload-contract payloads for pending + ready local drafts (no network).
#[tauri::command]
pub fn prepare_report_upload_payloads(
    state: State<'_, DbState>,
) -> Result<Vec<ReportUploadPayload>, String> {
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    prepare_upload_payloads_from_queue(&conn, host_app_version())
}

/// Serializes a prepared payload to Edge Function wire JSON (snake_case, no secrets).
#[tauri::command]
pub fn serialize_report_upload_payload(payload: ReportUploadPayload) -> Result<String, String> {
    payload.to_wire_json()
}

/// Options for an explicit, gated report upload (tournament-director host only).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendReportUploadOptions {
    /// Must be `true` — no silent shipping without an explicit send.
    pub explicit_send: bool,
    /// When `Some(true)`, skip as offline without probing.
    pub force_offline: Option<bool>,
    /// Optional local/dev override (with `anon_key`); otherwise host env is used.
    pub supabase_url: Option<String>,
    /// Optional local/dev anon key override (never service_role / GitHub tokens).
    pub anon_key: Option<String>,
}

/// Uploads one prepared payload to the Edge Function when online + explicit send.
///
/// On success, applies the intake host-cache status into local `known_fingerprints`.
/// Uses the project anon key only. Idempotent retries of the same `event_id` are allowed.
#[tauri::command]
pub fn send_report_upload_payload_cmd(
    state: State<'_, DbState>,
    payload: ReportUploadPayload,
    options: SendReportUploadOptions,
) -> Result<ReportUploadSendResult, String> {
    if !options.explicit_send {
        return Ok(ReportUploadSendResult::Skipped {
            reason: super::upload_send::ReportUploadSkipReason::SendNotAllowed,
        });
    }

    let config = match (options.supabase_url, options.anon_key) {
        (Some(url), Some(key)) => ReportUploadEndpointConfig::from_supabase_base(&url, &key)?,
        (None, None) => ReportUploadEndpointConfig::from_env()?,
        _ => {
            return Err(
                "supabase_url and anon_key must both be provided or both omitted (use host env)"
                    .into(),
            );
        }
    };

    let transport = UreqReportUploadTransport;
    let online = resolve_online_gate(
        &transport,
        &config.functions_url,
        options.force_offline,
    );
    let outcome = send_report_upload_payload(
        &payload,
        &config,
        &ReportUploadGate {
            explicit_send: true,
            online,
        },
        &transport,
    )?;

    match outcome {
        ReportUploadSendOutcome::Skipped { reason } => {
            Ok(ReportUploadSendResult::Skipped { reason })
        }
        ReportUploadSendOutcome::Sent {
            http_status,
            host_cache,
        } => {
            let conn = state.0.lock().map_err(|error| error.to_string())?;
            let applied = apply_host_cache_status(&conn, &host_cache)?;
            Ok(ReportUploadSendResult::Sent {
                http_status,
                fingerprint: applied.fingerprint,
                cache_status: applied.status,
                remote_ref: applied.remote_ref,
            })
        }
    }
}

/// Options for an explicit known-fingerprint catalog refresh (host only).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshKnownFingerprintOptions {
    /// Must be `true` — no silent cache writes without an explicit refresh.
    pub explicit_refresh: bool,
    /// When `Some(true)`, skip as offline without probing.
    pub force_offline: Option<bool>,
    /// Optional local/dev override (with `anon_key`); otherwise host env is used for the probe URL.
    pub supabase_url: Option<String>,
    /// Optional local/dev anon key override (never service_role / GitHub tokens).
    pub anon_key: Option<String>,
}

/// Applies an intake host-cache status JSON body into local SQLite when online + explicit.
///
/// Offline / not-allowed returns a skipped result and does not mutate the cache.
/// No organizer Supabase Auth — connectivity uses the same anon/env probe as upload.
#[tauri::command]
pub fn refresh_known_fingerprint_status_cmd(
    state: State<'_, DbState>,
    body_json: String,
    options: RefreshKnownFingerprintOptions,
) -> Result<KnownFingerprintRefreshResult, String> {
    require_max_bytes("body_json", &body_json, MAX_HOST_CACHE_BODY_JSON_BYTES)?;
    if !options.explicit_refresh {
        return Ok(KnownFingerprintRefreshResult::Skipped {
            reason: super::host_cache_refresh::KnownFingerprintRefreshSkipReason::RefreshNotAllowed,
        });
    }

    let config = match (options.supabase_url, options.anon_key) {
        (Some(url), Some(key)) => ReportUploadEndpointConfig::from_supabase_base(&url, &key)?,
        (None, None) => ReportUploadEndpointConfig::from_env()?,
        _ => {
            return Err(
                "supabase_url and anon_key must both be provided or both omitted (use host env)"
                    .into(),
            );
        }
    };

    let transport = UreqReportUploadTransport;
    let online = resolve_online_gate(
        &transport,
        &config.functions_url,
        options.force_offline,
    );
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    refresh_known_fingerprint_status(
        &conn,
        &body_json,
        &KnownFingerprintRefreshGate {
            explicit_refresh: true,
            online,
        },
    )
}
