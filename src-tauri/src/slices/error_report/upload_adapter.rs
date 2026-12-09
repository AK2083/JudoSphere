//! Host adapter: local feedback drafts → report upload contract payloads.
//!
//! Prepares only — does not upload, and never touches Supabase Auth or secrets.

use rusqlite::Connection;

use super::store;
use super::types::{
    FeedbackDraft, FeedbackDraftImportance, FeedbackDraftKind, FeedbackDraftStatus,
};
use super::upload_contract::{FeatureImportance, ReportUploadPayload};

/// Default log excerpt when a draft has none attached.
const EMPTY_LOG_EXCERPT: &str = "{}";

/// Host app version stamped onto prepared payloads (aligned with Cargo / package SemVer).
pub fn host_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

fn map_importance(value: FeedbackDraftImportance) -> FeatureImportance {
    match value {
        FeedbackDraftImportance::NiceToHave => FeatureImportance::NiceToHave,
        FeedbackDraftImportance::EventBlocking => FeatureImportance::EventBlocking,
    }
}

fn required_feature_text<'a>(
    field: &str,
    value: Option<&'a str>,
) -> Result<&'a str, String> {
    value
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .ok_or_else(|| format!("feature_request draft is missing {field}"))
}

/// Maps one local draft (+ gate occurrence for bugs) into the upload contract.
///
/// Bug drafts require a fingerprint. Feature-request drafts require title / problem /
/// desired_outcome / use_case and omit fingerprint fold fields.
pub fn map_draft_to_upload_payload(
    draft: &FeedbackDraft,
    occurrence: i64,
    app_version: &str,
) -> Result<ReportUploadPayload, String> {
    match draft.kind {
        FeedbackDraftKind::Bug => {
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
        FeedbackDraftKind::FeatureRequest => {
            let title = required_feature_text("title", draft.title.as_deref())?;
            let problem = required_feature_text("problem", draft.problem.as_deref())?;
            let desired_outcome =
                required_feature_text("desired_outcome", draft.desired_outcome.as_deref())?;
            let use_case = required_feature_text("use_case", draft.use_case.as_deref())?;
            let workaround = draft
                .workaround
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string);
            let notes = {
                let trimmed = draft.notes.trim();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(trimmed.to_string())
                }
            };

            ReportUploadPayload::new_feature_request(
                draft.id.clone(),
                app_version,
                title,
                problem,
                desired_outcome,
                use_case,
                workaround,
                draft.importance.map(map_importance),
                notes,
            )
        }
    }
}

/// Resolves occurrence from the local gate, defaulting to `1` when none exists.
pub fn occurrence_for_fingerprint(conn: &Connection, fingerprint: &str) -> Result<i64, String> {
    match store::get_fingerprint_gate(conn, fingerprint)? {
        Some(gate) if gate.occurrence_count >= 1 => Ok(gate.occurrence_count),
        _ => Ok(1),
    }
}

fn try_map_draft(
    conn: &Connection,
    draft: &FeedbackDraft,
    app_version: &str,
) -> Result<Option<ReportUploadPayload>, String> {
    if draft.status == FeedbackDraftStatus::Discarded {
        return Ok(None);
    }

    match draft.kind {
        FeedbackDraftKind::Bug => {
            let fingerprint = match draft.fingerprint.as_deref() {
                Some(value) if !value.trim().is_empty() => value,
                _ => return Ok(None),
            };
            let occurrence = occurrence_for_fingerprint(conn, fingerprint)?;
            Ok(Some(map_draft_to_upload_payload(
                draft,
                occurrence,
                app_version,
            )?))
        }
        FeedbackDraftKind::FeatureRequest => {
            Ok(Some(map_draft_to_upload_payload(draft, 1, app_version)?))
        }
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
    try_map_draft(conn, &draft, app_version)
}

/// Lists pending + ready drafts and maps each mappable draft to a payload.
///
/// Discarded drafts are skipped. Bug drafts without fingerprint are skipped.
/// Feature-request drafts are included when their required fields are present.
/// Empty queue → empty vec.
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
        if let Some(payload) = try_map_draft(conn, &draft, app_version)? {
            payloads.push(payload);
        }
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
    use crate::slices::error_report::types::FeedbackDraftWrite;
    use crate::slices::error_report::upload_contract::{FeatureImportance, IntakeKind};
    use crate::slices::error_report::upload_send::{
        send_report_upload_payload, ReportUploadEndpointConfig, ReportUploadGate,
        ReportUploadHttpResponse, ReportUploadSendOutcome, ReportUploadSkipReason,
        ReportUploadTransport,
    };
    use std::cell::RefCell;

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        migrations::run(&conn).expect("migrations");
        conn
    }

    fn seed_bug_draft(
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

    fn seed_feature_draft(
        conn: &Connection,
        id: &str,
        status: FeedbackDraftStatus,
        importance: Option<FeedbackDraftImportance>,
    ) {
        upsert_feedback_draft(
            conn,
            &FeedbackDraftWrite {
                id: id.into(),
                kind: FeedbackDraftKind::FeatureRequest,
                fingerprint: None,
                notes: "desk".into(),
                log_excerpt_json: None,
                status,
                title: Some("Queue on LAN".into()),
                problem: Some("Staff leave the host".into()),
                desired_outcome: Some("Read-only queue".into()),
                use_case: Some("Weigh-in morning".into()),
                workaround: Some("Paper".into()),
                importance,
            },
        )
        .unwrap();
    }

    #[test]
    fn maps_draft_and_gate_into_contract() {
        let conn = open_db();
        seed_bug_draft(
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
        assert_eq!(payload.kind, IntakeKind::Bug);
        assert_eq!(payload.fingerprint.as_deref(), Some("fp-a"));
        assert_eq!(payload.occurrence, Some(2));
        assert_eq!(payload.log_excerpt.as_deref(), Some(r#"{"lines":["boom"]}"#));
        assert_eq!(payload.app_version, "0.0.0");
        assert_eq!(payload.user_notes.as_deref(), Some("hall note"));
        assert!(!payload.to_wire_json().unwrap().contains("service_role"));
    }

    #[test]
    fn prepares_and_serializes_feature_request_drafts() {
        let conn = open_db();
        seed_feature_draft(
            &conn,
            "draft-fr",
            FeedbackDraftStatus::Ready,
            Some(FeedbackDraftImportance::EventBlocking),
        );

        let payload = prepare_upload_payload_for_draft(&conn, "draft-fr", "1.2.3")
            .unwrap()
            .expect("feature payload");
        assert_eq!(payload.kind, IntakeKind::FeatureRequest);
        assert!(payload.fingerprint.is_none());
        assert_eq!(payload.title.as_deref(), Some("Queue on LAN"));
        assert_eq!(payload.importance, Some(FeatureImportance::EventBlocking));

        let wire = payload.to_wire_json().unwrap();
        assert!(wire.contains("\"kind\":\"feature_request\""));
        assert!(wire.contains("\"desired_outcome\""));
        assert!(!wire.contains("fingerprint"));
        assert!(!wire.to_lowercase().contains("service_role"));
        assert!(!wire.to_lowercase().contains("github"));
    }

    #[test]
    fn queue_includes_feature_and_bug_drafts() {
        let conn = open_db();
        seed_bug_draft(
            &conn,
            "draft-bug",
            Some("fp-ok"),
            FeedbackDraftStatus::Pending,
            "readyish",
            None,
        );
        seed_feature_draft(&conn, "draft-fr", FeedbackDraftStatus::Pending, None);
        seed_bug_draft(
            &conn,
            "draft-nofp",
            None,
            FeedbackDraftStatus::Pending,
            "no fp",
            None,
        );

        let payloads = prepare_upload_payloads_from_queue(&conn, "9.9.9").unwrap();
        assert_eq!(payloads.len(), 2);
        assert!(payloads.iter().any(|p| p.event_id == "draft-bug"));
        assert!(payloads.iter().any(|p| {
            p.event_id == "draft-fr" && p.kind == IntakeKind::FeatureRequest
        }));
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
    fn skips_discarded_and_fingerprintless_bug_drafts() {
        let conn = open_db();
        seed_bug_draft(
            &conn,
            "draft-discard",
            Some("fp-x"),
            FeedbackDraftStatus::Discarded,
            "gone",
            None,
        );
        seed_bug_draft(
            &conn,
            "draft-nofp",
            None,
            FeedbackDraftStatus::Pending,
            "no fp",
            None,
        );
        seed_bug_draft(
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
    fn map_draft_rejects_missing_fingerprint_for_bugs() {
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
    fn map_feature_draft_rejects_missing_required_fields() {
        let draft = FeedbackDraft {
            id: "d".into(),
            kind: FeedbackDraftKind::FeatureRequest,
            fingerprint: None,
            notes: String::new(),
            log_excerpt_json: None,
            status: FeedbackDraftStatus::Ready,
            title: Some("Title".into()),
            problem: None,
            desired_outcome: Some("Outcome".into()),
            use_case: Some("Use".into()),
            workaround: None,
            importance: None,
            created_at: "t".into(),
            updated_at: "t".into(),
        };
        let err = map_draft_to_upload_payload(&draft, 1, "0.0.0").unwrap_err();
        assert!(err.contains("problem"));
    }

    #[test]
    fn maps_nice_to_have_and_omits_blank_notes() {
        let draft = FeedbackDraft {
            id: "d-nice".into(),
            kind: FeedbackDraftKind::FeatureRequest,
            fingerprint: None,
            notes: "   ".into(),
            log_excerpt_json: None,
            status: FeedbackDraftStatus::Ready,
            title: Some("Title".into()),
            problem: Some("Problem".into()),
            desired_outcome: Some("Outcome".into()),
            use_case: Some("Use".into()),
            workaround: Some("  ".into()),
            importance: Some(FeedbackDraftImportance::NiceToHave),
            created_at: "t".into(),
            updated_at: "t".into(),
        };
        let payload = map_draft_to_upload_payload(&draft, 1, "0.0.0").unwrap();
        assert_eq!(payload.importance, Some(FeatureImportance::NiceToHave));
        assert!(payload.user_notes.is_none());
        assert!(payload.workaround.is_none());
    }

    #[test]
    fn skips_discarded_feature_request_and_blank_bug_fingerprint() {
        let conn = open_db();
        upsert_feedback_draft(
            &conn,
            &FeedbackDraftWrite {
                id: "draft-fr-discard".into(),
                kind: FeedbackDraftKind::FeatureRequest,
                fingerprint: None,
                notes: String::new(),
                log_excerpt_json: None,
                status: FeedbackDraftStatus::Discarded,
                title: Some("Title".into()),
                problem: Some("Problem".into()),
                desired_outcome: Some("Outcome".into()),
                use_case: Some("Use".into()),
                workaround: None,
                importance: None,
            },
        )
        .unwrap();
        seed_bug_draft(
            &conn,
            "draft-blank-fp",
            Some("   "),
            FeedbackDraftStatus::Pending,
            "blank fp",
            None,
        );

        assert!(
            prepare_upload_payload_for_draft(&conn, "draft-fr-discard", "0.0.0")
                .unwrap()
                .is_none()
        );
        assert!(
            prepare_upload_payload_for_draft(&conn, "draft-blank-fp", "0.0.0")
                .unwrap()
                .is_none()
        );
        assert!(prepare_upload_payloads_from_queue(&conn, "0.0.0")
            .unwrap()
            .is_empty());
    }

    #[derive(Default)]
    struct NeverCalledTransport {
        posts: RefCell<usize>,
    }

    impl ReportUploadTransport for NeverCalledTransport {
        fn is_online(&self, _functions_url: &str) -> bool {
            true
        }

        fn post_json(
            &self,
            _functions_url: &str,
            _anon_key: &str,
            _wire_json: &str,
        ) -> Result<ReportUploadHttpResponse, String> {
            *self.posts.borrow_mut() += 1;
            Err("transport must not be called when gated".into())
        }
    }

    #[test]
    fn feature_request_send_skips_when_offline_or_not_allowed() {
        let payload = ReportUploadPayload::new_feature_request(
            "draft-fr",
            "0.0.0",
            "Title",
            "Problem",
            "Outcome",
            "Use case",
            None,
            None,
            None,
        )
        .unwrap();
        let config =
            ReportUploadEndpointConfig::from_supabase_base("https://example.supabase.co", "anon")
                .unwrap();
        let transport = NeverCalledTransport::default();

        let offline = send_report_upload_payload(
            &payload,
            &config,
            &ReportUploadGate {
                explicit_send: true,
                online: false,
            },
            &transport,
        )
        .unwrap();
        assert!(matches!(
            offline,
            ReportUploadSendOutcome::Skipped {
                reason: ReportUploadSkipReason::Offline
            }
        ));

        let not_allowed = send_report_upload_payload(
            &payload,
            &config,
            &ReportUploadGate {
                explicit_send: false,
                online: true,
            },
            &transport,
        )
        .unwrap();
        assert!(matches!(
            not_allowed,
            ReportUploadSendOutcome::Skipped {
                reason: ReportUploadSkipReason::SendNotAllowed
            }
        ));
        assert_eq!(*transport.posts.borrow(), 0);
    }

    #[test]
    fn host_app_version_is_non_empty() {
        assert!(!host_app_version().trim().is_empty());
    }
}
