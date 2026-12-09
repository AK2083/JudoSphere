//! Host adapter: local feedback drafts → report upload contract payloads.
//!
//! Prepares only — does not upload, and never touches Supabase Auth or secrets.

use rusqlite::Connection;

use super::store;
use super::types::{FeedbackDraft, FeedbackDraftStatus};
use super::upload_contract::ReportUploadPayload;

/// Default log excerpt when a draft has none attached.
const EMPTY_LOG_EXCERPT: &str = "{}";

/// Host app version stamped onto prepared payloads (aligned with Cargo / package SemVer).
pub fn host_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Maps one local draft (+ gate occurrence) into the upload contract.
///
/// Drafts without a fingerprint cannot form a valid payload.
pub fn map_draft_to_upload_payload(
    draft: &FeedbackDraft,
    occurrence: i64,
    app_version: &str,
) -> Result<ReportUploadPayload, String> {
    let fingerprint = draft
        .fingerprint
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "feedback draft is missing fingerprint".to_string())?;

    let log_excerpt = draft
        .log_excerpt_json
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(EMPTY_LOG_EXCERPT);

    ReportUploadPayload::new(
        draft.id.clone(),
        fingerprint,
        occurrence,
        log_excerpt,
        app_version,
        Some(draft.notes.clone()),
    )
}

/// Resolves occurrence from the local gate, defaulting to `1` when none exists.
pub fn occurrence_for_fingerprint(conn: &Connection, fingerprint: &str) -> Result<i64, String> {
    match store::get_fingerprint_gate(conn, fingerprint)? {
        Some(gate) if gate.occurrence_count >= 1 => Ok(gate.occurrence_count),
        _ => Ok(1),
    }
}

/// Loads one draft by id and maps it to an upload payload when present and mappable.
pub fn prepare_upload_payload_for_draft(
    conn: &Connection,
    draft_id: &str,
    app_version: &str,
) -> Result<Option<ReportUploadPayload>, String> {
    let Some(draft) = store::get_feedback_draft(conn, draft_id)? else {
        return Ok(None);
    };
    if draft.status == FeedbackDraftStatus::Discarded {
        return Ok(None);
    }
    let fingerprint = match draft.fingerprint.as_deref() {
        Some(value) if !value.trim().is_empty() => value,
        _ => return Ok(None),
    };
    let occurrence = occurrence_for_fingerprint(conn, fingerprint)?;
    Ok(Some(map_draft_to_upload_payload(
        &draft,
        occurrence,
        app_version,
    )?))
}

/// Lists pending + ready drafts and maps each fingerprint-bearing draft to a payload.
///
/// Discarded drafts and drafts without fingerprint are skipped. Empty queue → empty vec.
pub fn prepare_upload_payloads_from_queue(
    conn: &Connection,
    app_version: &str,
) -> Result<Vec<ReportUploadPayload>, String> {
    let mut drafts = store::list_feedback_drafts_by_status(conn, &FeedbackDraftStatus::Ready)?;
    drafts.extend(store::list_feedback_drafts_by_status(
        conn,
        &FeedbackDraftStatus::Pending,
    )?);

    let mut payloads = Vec::new();
    for draft in drafts {
        let Some(fingerprint) = draft
            .fingerprint
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        else {
            continue;
        };
        let occurrence = occurrence_for_fingerprint(conn, fingerprint)?;
        payloads.push(map_draft_to_upload_payload(
            &draft,
            occurrence,
            app_version,
        )?);
    }
    Ok(payloads)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slices::database::migrations;
    use crate::slices::error_report::store::{
        bump_fingerprint_occurrence, upsert_feedback_draft,
    };
    use crate::slices::error_report::types::{FeedbackDraftKind, FeedbackDraftWrite};

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        migrations::run(&conn).expect("migrations");
        conn
    }

    fn seed_draft(
        conn: &Connection,
        id: &str,
        fingerprint: Option<&str>,
        status: FeedbackDraftStatus,
        notes: &str,
        excerpt: Option<&str>,
    ) {
        upsert_feedback_draft(
            conn,
            &FeedbackDraftWrite {
                id: id.into(),
                kind: FeedbackDraftKind::Bug,
                fingerprint: fingerprint.map(str::to_string),
                notes: notes.into(),
                log_excerpt_json: excerpt.map(str::to_string),
                status,
                title: None,
                problem: None,
                desired_outcome: None,
                use_case: None,
                workaround: None,
                importance: None,
            },
        )
        .unwrap();
    }

    #[test]
    fn maps_draft_and_gate_into_contract() {
        let conn = open_db();
        seed_draft(
            &conn,
            "draft-1",
            Some("fp-a"),
            FeedbackDraftStatus::Ready,
            "hall note",
            Some(r#"{"lines":["boom"]}"#),
        );
        bump_fingerprint_occurrence(&conn, "fp-a", None).unwrap();
        bump_fingerprint_occurrence(&conn, "fp-a", None).unwrap();

        let payload = prepare_upload_payload_for_draft(&conn, "draft-1", "0.0.0")
            .unwrap()
            .expect("payload");
        assert_eq!(payload.event_id, "draft-1");
        assert_eq!(payload.fingerprint.as_deref(), Some("fp-a"));
        assert_eq!(payload.occurrence, Some(2));
        assert_eq!(payload.log_excerpt.as_deref(), Some(r#"{"lines":["boom"]}"#));
        assert_eq!(payload.app_version, "0.0.0");
        assert_eq!(payload.user_notes.as_deref(), Some("hall note"));
        assert!(!payload.to_wire_json().unwrap().contains("service_role"));
    }

    #[test]
    fn missing_draft_and_empty_queue_yield_empty() {
        let conn = open_db();
        assert!(
            prepare_upload_payload_for_draft(&conn, "missing", "0.0.0")
                .unwrap()
                .is_none()
        );
        assert!(prepare_upload_payloads_from_queue(&conn, "0.0.0")
            .unwrap()
            .is_empty());
    }

    #[test]
    fn skips_discarded_and_fingerprintless_drafts() {
        let conn = open_db();
        seed_draft(
            &conn,
            "draft-discard",
            Some("fp-x"),
            FeedbackDraftStatus::Discarded,
            "gone",
            None,
        );
        seed_draft(
            &conn,
            "draft-nofp",
            None,
            FeedbackDraftStatus::Pending,
            "no fp",
            None,
        );
        seed_draft(
            &conn,
            "draft-ok",
            Some("fp-ok"),
            FeedbackDraftStatus::Pending,
            "readyish",
            None,
        );

        assert!(
            prepare_upload_payload_for_draft(&conn, "draft-discard", "0.0.0")
                .unwrap()
                .is_none()
        );
        assert!(
            prepare_upload_payload_for_draft(&conn, "draft-nofp", "0.0.0")
                .unwrap()
                .is_none()
        );

        let payloads = prepare_upload_payloads_from_queue(&conn, "9.9.9").unwrap();
        assert_eq!(payloads.len(), 1);
        assert_eq!(payloads[0].event_id, "draft-ok");
        assert_eq!(payloads[0].occurrence, Some(1));
        assert_eq!(payloads[0].log_excerpt.as_deref(), Some(EMPTY_LOG_EXCERPT));
        assert_eq!(payloads[0].app_version, "9.9.9");
    }

    #[test]
    fn map_draft_rejects_missing_fingerprint() {
        let draft = FeedbackDraft {
            id: "d".into(),
            kind: FeedbackDraftKind::Bug,
            fingerprint: None,
            notes: String::new(),
            log_excerpt_json: None,
            status: FeedbackDraftStatus::Ready,
            title: None,
            problem: None,
            desired_outcome: None,
            use_case: None,
            workaround: None,
            importance: None,
            created_at: "t".into(),
            updated_at: "t".into(),
        };
        let err = map_draft_to_upload_payload(&draft, 1, "0.0.0").unwrap_err();
        assert!(err.contains("fingerprint"));
    }

    #[test]
    fn host_app_version_is_non_empty() {
        assert!(!host_app_version().trim().is_empty());
    }
}
