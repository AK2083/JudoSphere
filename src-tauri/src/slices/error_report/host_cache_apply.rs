//! Apply report-intake host-cache status into the local known-fingerprint cache.
//!
//! Parses the Edge Function success body (`ReportIntakeHostCacheStatus`) and upserts
//! matching `known_fingerprints` rows. Host-only; no Supabase Auth.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::store::{get_known_fingerprint, upsert_known_fingerprint};
use super::types::{KnownFingerprint, KnownFingerprintStatus, KnownFingerprintWrite};

/// Wire JSON returned by `report-intake` after a successful persist (snake_case).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportIntakeHostCacheStatus {
    pub ok: bool,
    pub outcome: String,
    pub event_id: String,
    pub fingerprint: String,
    pub occurrence_count: i64,
    pub status: KnownFingerprintStatus,
    pub remote_ref: Option<String>,
}

/// Parses and validates a host-cache status body from a successful intake response.
pub fn parse_host_cache_status_json(body: &str) -> Result<ReportIntakeHostCacheStatus, String> {
    let parsed: ReportIntakeHostCacheStatus = serde_json::from_str(body)
        .map_err(|error| format!("invalid host-cache status JSON: {error}"))?;
    validate_host_cache_status(&parsed)?;
    Ok(parsed)
}

/// Validates required host-cache fields after JSON decode.
pub fn validate_host_cache_status(status: &ReportIntakeHostCacheStatus) -> Result<(), String> {
    if !status.ok {
        return Err("host-cache status ok must be true".into());
    }
    if status.fingerprint.trim().is_empty() {
        return Err("host-cache fingerprint must not be empty".into());
    }
    if status.event_id.trim().is_empty() {
        return Err("host-cache event_id must not be empty".into());
    }
    if status.occurrence_count < 0 {
        return Err("host-cache occurrence_count must be >= 0".into());
    }
    match status.outcome.as_str() {
        "inserted" | "idempotent_replay" => Ok(()),
        other => Err(format!("unknown host-cache outcome: {other}")),
    }
}

/// Upserts local `known_fingerprints` from a parsed intake host-cache status.
///
/// - Always applies server `status` (`new` / `known` / `in_progress`).
/// - Stores `remote_ref` when the server provides a non-empty value; keeps the
///   existing local ref when the server sends `null`.
/// - Preserves any existing local `notes`.
pub fn apply_host_cache_status(
    conn: &Connection,
    status: &ReportIntakeHostCacheStatus,
) -> Result<KnownFingerprint, String> {
    validate_host_cache_status(status)?;

    let existing = get_known_fingerprint(conn, &status.fingerprint)?;
    let remote_ref = match status
        .remote_ref
        .as_ref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
    {
        Some(value) => Some(value.to_string()),
        None => existing
            .as_ref()
            .and_then(|row| row.remote_ref.clone())
            .filter(|value| !value.trim().is_empty()),
    };
    let notes = existing.as_ref().and_then(|row| row.notes.clone());

    upsert_known_fingerprint(
        conn,
        &KnownFingerprintWrite {
            fingerprint: status.fingerprint.clone(),
            status: status.status.clone(),
            remote_ref,
            notes,
        },
    )?;

    get_known_fingerprint(conn, &status.fingerprint)?
        .ok_or_else(|| "known fingerprint missing after host-cache apply".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slices::database::migrations;
    use crate::slices::error_report::store::upsert_known_fingerprint;
    use crate::slices::error_report::types::KnownFingerprintWrite;

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        migrations::run(&conn).expect("migrations");
        conn
    }

    fn sample_json(status: &str, remote_ref: &str) -> String {
        format!(
            r#"{{
              "ok": true,
              "outcome": "inserted",
              "event_id": "draft-1",
              "fingerprint": "fp-a",
              "occurrence_count": 2,
              "status": "{status}",
              "remote_ref": {remote_ref}
            }}"#
        )
    }

    #[test]
    fn parses_known_and_in_progress_with_optional_remote_ref() {
        let known = parse_host_cache_status_json(&sample_json("known", r#""42""#)).unwrap();
        assert_eq!(known.status, KnownFingerprintStatus::Known);
        assert_eq!(known.remote_ref.as_deref(), Some("42"));

        let in_progress =
            parse_host_cache_status_json(&sample_json("in_progress", "null")).unwrap();
        assert_eq!(in_progress.status, KnownFingerprintStatus::InProgress);
        assert_eq!(in_progress.remote_ref, None);
    }

    #[test]
    fn rejects_invalid_host_cache_bodies() {
        assert!(parse_host_cache_status_json(r#"{"ok":false}"#).is_err());
        assert!(parse_host_cache_status_json(&sample_json("done", "null")).is_err());
        let mut bad = sample_json("new", "null");
        bad = bad.replace("\"fp-a\"", "\"\"");
        assert!(parse_host_cache_status_json(&bad).is_err());
    }

    #[test]
    fn apply_writes_status_and_remote_ref_without_wiping_notes() {
        let conn = open_db();
        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-a".into(),
                status: KnownFingerprintStatus::New,
                remote_ref: None,
                notes: Some("local note".into()),
            },
        )
        .unwrap();

        let status = parse_host_cache_status_json(&sample_json("known", r#""gh-99""#)).unwrap();
        let applied = apply_host_cache_status(&conn, &status).unwrap();
        assert_eq!(applied.status, KnownFingerprintStatus::Known);
        assert_eq!(applied.remote_ref.as_deref(), Some("gh-99"));
        assert_eq!(applied.notes.as_deref(), Some("local note"));
    }

    #[test]
    fn apply_preserves_existing_remote_ref_when_server_sends_null() {
        let conn = open_db();
        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-a".into(),
                status: KnownFingerprintStatus::New,
                remote_ref: Some("keep-me".into()),
                notes: None,
            },
        )
        .unwrap();

        let status = parse_host_cache_status_json(&sample_json("in_progress", "null")).unwrap();
        let applied = apply_host_cache_status(&conn, &status).unwrap();
        assert_eq!(applied.status, KnownFingerprintStatus::InProgress);
        assert_eq!(applied.remote_ref.as_deref(), Some("keep-me"));
    }

    #[test]
    fn apply_inserts_row_when_cache_was_empty() {
        let conn = open_db();
        let status = parse_host_cache_status_json(&sample_json("known", "null")).unwrap();
        let applied = apply_host_cache_status(&conn, &status).unwrap();
        assert_eq!(applied.fingerprint, "fp-a");
        assert_eq!(applied.status, KnownFingerprintStatus::Known);
        assert_eq!(applied.remote_ref, None);
    }

    #[test]
    fn apply_accepts_new_status_compatible_with_local_seed() {
        let conn = open_db();
        let status = parse_host_cache_status_json(&sample_json("new", "null")).unwrap();
        let applied = apply_host_cache_status(&conn, &status).unwrap();
        assert_eq!(applied.status, KnownFingerprintStatus::New);
    }

    #[test]
    fn validate_rejects_negative_occurrence_and_bad_outcome() {
        let mut status = parse_host_cache_status_json(&sample_json("known", "null")).unwrap();
        status.occurrence_count = -1;
        assert!(validate_host_cache_status(&status).is_err());
        status.occurrence_count = 1;
        status.outcome = "folded".into();
        assert!(validate_host_cache_status(&status).is_err());
        status.outcome = "idempotent_replay".into();
        status.ok = false;
        assert!(validate_host_cache_status(&status).is_err());
        status.ok = true;
        status.event_id = "  ".into();
        assert!(validate_host_cache_status(&status).is_err());
    }
}
