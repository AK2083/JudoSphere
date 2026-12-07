//! Focused host tests for catalog sync into `known_fingerprints` (Feature #137 / Task #158).
//!
//! Covers apply-from-server-status and offline / not-allowed no-ops without
//! organizer Supabase Auth or service-role / GitHub secrets.

#![cfg(test)]

use std::cell::RefCell;

use rusqlite::Connection;

use crate::slices::database::migrations;
use crate::slices::error_report::host_cache_apply::{
    apply_host_cache_status, parse_host_cache_status_json,
};
use crate::slices::error_report::host_cache_refresh::{
    KnownFingerprintRefreshGate, KnownFingerprintRefreshResult, KnownFingerprintRefreshSkipReason,
    refresh_known_fingerprint_status,
};
use crate::slices::error_report::store::{get_known_fingerprint, upsert_known_fingerprint};
use crate::slices::error_report::types::{KnownFingerprintStatus, KnownFingerprintWrite};
use crate::slices::error_report::upload_contract::ReportUploadPayload;
use crate::slices::error_report::upload_send::{
    ReportUploadEndpointConfig, ReportUploadGate, ReportUploadHttpResponse,
    ReportUploadSendOutcome, ReportUploadSkipReason, ReportUploadTransport,
    send_report_upload_payload,
};

fn open_db() -> Connection {
    let conn = Connection::open_in_memory().expect("in-memory sqlite");
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .expect("pragma");
    migrations::run(&conn).expect("migrations");
    conn
}

fn host_cache_body(status: &str, remote_ref: &str) -> String {
    format!(
        r#"{{
          "ok": true,
          "outcome": "idempotent_replay",
          "event_id": "draft-sync-1",
          "fingerprint": "fp-sync",
          "occurrence_count": 3,
          "status": "{status}",
          "remote_ref": {remote_ref}
        }}"#
    )
}

fn seed_local_new(conn: &Connection) {
    upsert_known_fingerprint(
        conn,
        &KnownFingerprintWrite {
            fingerprint: "fp-sync".into(),
            status: KnownFingerprintStatus::New,
            remote_ref: None,
            notes: Some("local-only".into()),
        },
    )
    .unwrap();
}

#[derive(Default)]
struct FakeTransport {
    posts: RefCell<Vec<(String, String, String)>>,
    response_status: u16,
    response_body: String,
    fail: bool,
}

impl ReportUploadTransport for FakeTransport {
    fn is_online(&self, _functions_url: &str) -> bool {
        true
    }

    fn post_json(
        &self,
        functions_url: &str,
        anon_key: &str,
        wire_json: &str,
    ) -> Result<ReportUploadHttpResponse, String> {
        self.posts.borrow_mut().push((
            functions_url.to_string(),
            anon_key.to_string(),
            wire_json.to_string(),
        ));
        if self.fail {
            return Err("transport failed".into());
        }
        Ok(ReportUploadHttpResponse {
            status: self.response_status,
            body: self.response_body.clone(),
        })
    }
}

fn sample_payload() -> ReportUploadPayload {
    ReportUploadPayload::new(
        "draft-sync-1",
        "fp-sync",
        3,
        "{}",
        "0.0.0",
        Some("note".into()),
    )
    .unwrap()
}

fn sample_config() -> ReportUploadEndpointConfig {
    ReportUploadEndpointConfig::new(
        "http://127.0.0.1:54321/functions/v1/report-intake",
        "eyJhbGciOiJanon.test",
    )
    .unwrap()
}

#[test]
fn apply_from_server_status_writes_known_and_in_progress_with_remote_ref() {
    let conn = open_db();
    seed_local_new(&conn);

    let known = parse_host_cache_status_json(&host_cache_body("known", r#""gh-7""#)).unwrap();
    let applied_known = apply_host_cache_status(&conn, &known).unwrap();
    assert_eq!(applied_known.status, KnownFingerprintStatus::Known);
    assert_eq!(applied_known.remote_ref.as_deref(), Some("gh-7"));
    assert_eq!(applied_known.notes.as_deref(), Some("local-only"));

    let in_progress =
        parse_host_cache_status_json(&host_cache_body("in_progress", r#""gh-7""#)).unwrap();
    let applied_progress = apply_host_cache_status(&conn, &in_progress).unwrap();
    assert_eq!(
        applied_progress.status,
        KnownFingerprintStatus::InProgress
    );
    assert_eq!(applied_progress.remote_ref.as_deref(), Some("gh-7"));

    let row = get_known_fingerprint(&conn, "fp-sync").unwrap().unwrap();
    assert_eq!(row.status, KnownFingerprintStatus::InProgress);
    assert_eq!(row.remote_ref.as_deref(), Some("gh-7"));
}

#[test]
fn blank_server_remote_ref_preserves_existing_local_ref() {
    let conn = open_db();
    upsert_known_fingerprint(
        &conn,
        &KnownFingerprintWrite {
            fingerprint: "fp-sync".into(),
            status: KnownFingerprintStatus::New,
            remote_ref: Some("keep-local".into()),
            notes: None,
        },
    )
    .unwrap();

    let status = parse_host_cache_status_json(&host_cache_body("known", r#""  ""#)).unwrap();
    let applied = apply_host_cache_status(&conn, &status).unwrap();
    assert_eq!(applied.status, KnownFingerprintStatus::Known);
    assert_eq!(applied.remote_ref.as_deref(), Some("keep-local"));
}

#[test]
fn upload_send_then_apply_updates_cache_without_service_role() {
    let conn = open_db();
    seed_local_new(&conn);

    let transport = FakeTransport {
        response_status: 200,
        response_body: host_cache_body("known", r#""55""#),
        ..FakeTransport::default()
    };
    let outcome = send_report_upload_payload(
        &sample_payload(),
        &sample_config(),
        &ReportUploadGate {
            explicit_send: true,
            online: true,
        },
        &transport,
    )
    .unwrap();

    let ReportUploadSendOutcome::Sent { host_cache, .. } = outcome else {
        panic!("expected Sent");
    };
    let applied = apply_host_cache_status(&conn, &host_cache).unwrap();
    assert_eq!(applied.status, KnownFingerprintStatus::Known);
    assert_eq!(applied.remote_ref.as_deref(), Some("55"));

    let posts = transport.posts.borrow();
    assert_eq!(posts.len(), 1);
    assert!(!posts[0].1.to_lowercase().contains("service_role"));
    assert!(!posts[0].1.starts_with("ghp_"));
    assert!(!posts[0].2.to_lowercase().contains("service_role"));
}

#[test]
fn upload_offline_or_not_allowed_is_noop_on_cache() {
    let conn = open_db();
    seed_local_new(&conn);

    let transport = FakeTransport {
        response_status: 200,
        response_body: host_cache_body("known", r#""1""#),
        ..FakeTransport::default()
    };

    let offline = send_report_upload_payload(
        &sample_payload(),
        &sample_config(),
        &ReportUploadGate {
            explicit_send: true,
            online: false,
        },
        &transport,
    )
    .unwrap();
    assert_eq!(
        offline,
        ReportUploadSendOutcome::Skipped {
            reason: ReportUploadSkipReason::Offline
        }
    );

    let blocked = send_report_upload_payload(
        &sample_payload(),
        &sample_config(),
        &ReportUploadGate {
            explicit_send: false,
            online: true,
        },
        &transport,
    )
    .unwrap();
    assert_eq!(
        blocked,
        ReportUploadSendOutcome::Skipped {
            reason: ReportUploadSkipReason::SendNotAllowed
        }
    );

    assert!(transport.posts.borrow().is_empty());
    let row = get_known_fingerprint(&conn, "fp-sync").unwrap().unwrap();
    assert_eq!(row.status, KnownFingerprintStatus::New);
    assert_eq!(row.remote_ref, None);
    assert_eq!(row.notes.as_deref(), Some("local-only"));
}

#[test]
fn refresh_offline_and_not_allowed_are_safe_noops() {
    let conn = open_db();
    seed_local_new(&conn);
    let body = host_cache_body("in_progress", r#""99""#);

    let offline = refresh_known_fingerprint_status(
        &conn,
        &body,
        &KnownFingerprintRefreshGate {
            explicit_refresh: true,
            online: false,
        },
    )
    .unwrap();
    assert_eq!(
        offline,
        KnownFingerprintRefreshResult::Skipped {
            reason: KnownFingerprintRefreshSkipReason::Offline
        }
    );

    let blocked = refresh_known_fingerprint_status(
        &conn,
        &body,
        &KnownFingerprintRefreshGate {
            explicit_refresh: false,
            online: true,
        },
    )
    .unwrap();
    assert_eq!(
        blocked,
        KnownFingerprintRefreshResult::Skipped {
            reason: KnownFingerprintRefreshSkipReason::RefreshNotAllowed
        }
    );

    let row = get_known_fingerprint(&conn, "fp-sync").unwrap().unwrap();
    assert_eq!(row.status, KnownFingerprintStatus::New);
    assert_eq!(row.remote_ref, None);
    assert_eq!(row.notes.as_deref(), Some("local-only"));
}

#[test]
fn refresh_online_applies_in_progress_with_remote_ref() {
    let conn = open_db();
    seed_local_new(&conn);

    let result = refresh_known_fingerprint_status(
        &conn,
        &host_cache_body("in_progress", r#""88""#),
        &KnownFingerprintRefreshGate {
            explicit_refresh: true,
            online: true,
        },
    )
    .unwrap();

    assert_eq!(
        result,
        KnownFingerprintRefreshResult::Applied {
            fingerprint: "fp-sync".into(),
            cache_status: KnownFingerprintStatus::InProgress,
            remote_ref: Some("88".into()),
        }
    );
    let row = get_known_fingerprint(&conn, "fp-sync").unwrap().unwrap();
    assert_eq!(row.status, KnownFingerprintStatus::InProgress);
    assert_eq!(row.remote_ref.as_deref(), Some("88"));
    assert_eq!(row.notes.as_deref(), Some("local-only"));
}

#[test]
fn endpoint_config_rejects_service_role_and_github_tokens() {
    assert!(
        ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "service_role_secret")
            .is_err()
    );
    assert!(ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "ghp_notallowed")
        .is_err());
    assert!(
        ReportUploadEndpointConfig::new(
            "http://localhost/functions/v1/x",
            "github_pat_notallowed"
        )
        .is_err()
    );
}
