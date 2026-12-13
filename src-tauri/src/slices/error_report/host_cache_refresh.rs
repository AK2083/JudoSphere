//! Explicit online refresh for the local known-fingerprint cache.
//!
//! Applies a previously obtained intake host-cache status body when the
//! tournament-director host is online and the caller opts in. Offline /
//! not-allowed paths are safe no-ops (no SQLite writes).

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use crate::slices::ipc_limits::{require_max_bytes, MAX_HOST_CACHE_BODY_JSON_BYTES};

use super::host_cache_apply::{apply_host_cache_status, parse_host_cache_status_json};
use super::types::KnownFingerprintStatus;

/// Why an explicit refresh was skipped (not an error).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KnownFingerprintRefreshSkipReason {
    RefreshNotAllowed,
    Offline,
}

/// Explicit-refresh + connectivity gate (no silent cloud apply).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownFingerprintRefreshGate {
    /// Must be true — calling code must opt in to refresh.
    pub explicit_refresh: bool,
    /// Host connectivity probe result (false → skip, do not write).
    pub online: bool,
}

/// Outcome of an explicit known-fingerprint refresh attempt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum KnownFingerprintRefreshResult {
    #[serde(rename_all = "camelCase")]
    Applied {
        fingerprint: String,
        cache_status: KnownFingerprintStatus,
        remote_ref: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Skipped {
        reason: KnownFingerprintRefreshSkipReason,
    },
}

/// Applies intake host-cache JSON into SQLite when the gate allows it.
///
/// Offline / not-allowed returns [`KnownFingerprintRefreshResult::Skipped`]
/// without mutating the local cache.
pub fn refresh_known_fingerprint_status(
    conn: &Connection,
    body_json: &str,
    gate: &KnownFingerprintRefreshGate,
) -> Result<KnownFingerprintRefreshResult, String> {
    require_max_bytes("body_json", body_json, MAX_HOST_CACHE_BODY_JSON_BYTES)?;
    if !gate.explicit_refresh {
        return Ok(KnownFingerprintRefreshResult::Skipped {
            reason: KnownFingerprintRefreshSkipReason::RefreshNotAllowed,
        });
    }
    if !gate.online {
        return Ok(KnownFingerprintRefreshResult::Skipped {
            reason: KnownFingerprintRefreshSkipReason::Offline,
        });
    }

    let host_cache = parse_host_cache_status_json(body_json)?;
    let applied = apply_host_cache_status(conn, &host_cache)?;
    Ok(KnownFingerprintRefreshResult::Applied {
        fingerprint: applied.fingerprint,
        cache_status: applied.status,
        remote_ref: applied.remote_ref,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slices::database::migrations;
    use crate::slices::error_report::store::{get_known_fingerprint, upsert_known_fingerprint};
    use crate::slices::error_report::types::{KnownFingerprintStatus, KnownFingerprintWrite};

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        migrations::run(&conn).expect("migrations");
        conn
    }

    fn sample_body(status: &str, remote_ref: &str) -> String {
        format!(
            r#"{{
              "ok": true,
              "outcome": "inserted",
              "event_id": "draft-1",
              "fingerprint": "fp-a",
              "occurrence_count": 1,
              "status": "{status}",
              "remote_ref": {remote_ref}
            }}"#
        )
    }

    #[test]
    fn applies_when_online_and_explicit() {
        let conn = open_db();
        let result = refresh_known_fingerprint_status(
            &conn,
            &sample_body("in_progress", r#""99""#),
            &KnownFingerprintRefreshGate {
                explicit_refresh: true,
                online: true,
            },
        )
        .unwrap();
        assert_eq!(
            result,
            KnownFingerprintRefreshResult::Applied {
                fingerprint: "fp-a".into(),
                cache_status: KnownFingerprintStatus::InProgress,
                remote_ref: Some("99".into()),
            }
        );
        assert_eq!(
            get_known_fingerprint(&conn, "fp-a")
                .unwrap()
                .unwrap()
                .status,
            KnownFingerprintStatus::InProgress
        );
    }

    #[test]
    fn offline_is_noop_and_preserves_cache() {
        let conn = open_db();
        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-a".into(),
                status: KnownFingerprintStatus::New,
                remote_ref: None,
                notes: Some("keep".into()),
            },
        )
        .unwrap();

        let result = refresh_known_fingerprint_status(
            &conn,
            &sample_body("known", r#""1""#),
            &KnownFingerprintRefreshGate {
                explicit_refresh: true,
                online: false,
            },
        )
        .unwrap();
        assert_eq!(
            result,
            KnownFingerprintRefreshResult::Skipped {
                reason: KnownFingerprintRefreshSkipReason::Offline
            }
        );
        let row = get_known_fingerprint(&conn, "fp-a").unwrap().unwrap();
        assert_eq!(row.status, KnownFingerprintStatus::New);
        assert_eq!(row.notes.as_deref(), Some("keep"));
        assert_eq!(row.remote_ref, None);
    }

    #[test]
    fn not_allowed_is_noop_without_parse() {
        let conn = open_db();
        let result = refresh_known_fingerprint_status(
            &conn,
            "not-json",
            &KnownFingerprintRefreshGate {
                explicit_refresh: false,
                online: true,
            },
        )
        .unwrap();
        assert_eq!(
            result,
            KnownFingerprintRefreshResult::Skipped {
                reason: KnownFingerprintRefreshSkipReason::RefreshNotAllowed
            }
        );
        assert!(get_known_fingerprint(&conn, "fp-a").unwrap().is_none());
    }

    #[test]
    fn online_explicit_rejects_invalid_body_without_partial_write() {
        let conn = open_db();
        let err = refresh_known_fingerprint_status(
            &conn,
            r#"{"ok":true}"#,
            &KnownFingerprintRefreshGate {
                explicit_refresh: true,
                online: true,
            },
        )
        .unwrap_err();
        assert!(err.contains("invalid host-cache") || err.contains("host-cache"));
        assert!(get_known_fingerprint(&conn, "fp-a").unwrap().is_none());
    }

    #[test]
    fn rejects_oversized_body_json_before_parse() {
        let conn = open_db();
        let err = refresh_known_fingerprint_status(
            &conn,
            &"x".repeat(MAX_HOST_CACHE_BODY_JSON_BYTES + 1),
            &KnownFingerprintRefreshGate {
                explicit_refresh: true,
                online: true,
            },
        )
        .unwrap_err();
        assert!(err.contains("body_json exceeds max length"));
    }
}
