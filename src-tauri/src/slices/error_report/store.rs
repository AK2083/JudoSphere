//! rusqlite read/write helpers for error/report tables.

use rusqlite::{Connection, OptionalExtension, params};

use crate::slices::logging::{sanitize_log_text, sanitize_structured_extract};
use crate::slices::ipc_limits::{
    require_max_bytes, require_optional_max_bytes, MAX_ERROR_CONTEXT_JSON_BYTES,
    MAX_ERROR_MESSAGE_BYTES, MAX_ERROR_SOURCE_BYTES, MAX_FEEDBACK_DESCRIPTION_BYTES,
    MAX_FEEDBACK_LOG_EXCERPT_BYTES, MAX_FEEDBACK_NOTES_BYTES, MAX_FEEDBACK_TITLE_BYTES,
    MAX_ID_BYTES,
};

use super::types::{
    ErrorEvent, FeedbackDraft, FeedbackDraftKind, FeedbackDraftStatus,
    FeedbackDraftWrite, FingerprintGate, FingerprintGateWrite, KnownFingerprint,
    KnownFingerprintStatus, KnownFingerprintWrite, NewErrorEvent,
};

fn require_non_empty(field: &str, value: &str) -> Result<(), String> {
    if value.trim().is_empty() {
        Err(format!("{field} must not be empty"))
    } else {
        Ok(())
    }
}

fn require_new_error_event_limits(event: &NewErrorEvent) -> Result<(), String> {
    require_max_bytes("id", &event.id, MAX_ID_BYTES)?;
    require_max_bytes("fingerprint", &event.fingerprint, MAX_ID_BYTES)?;
    require_max_bytes("source", &event.source, MAX_ERROR_SOURCE_BYTES)?;
    require_max_bytes("message", &event.message, MAX_ERROR_MESSAGE_BYTES)?;
    require_optional_max_bytes(
        "context_json",
        event.context_json.as_deref(),
        MAX_ERROR_CONTEXT_JSON_BYTES,
    )?;
    Ok(())
}

fn require_feedback_draft_limits(draft: &FeedbackDraftWrite) -> Result<(), String> {
    require_max_bytes("id", &draft.id, MAX_ID_BYTES)?;
    require_optional_max_bytes("fingerprint", draft.fingerprint.as_deref(), MAX_ID_BYTES)?;
    require_max_bytes("notes", &draft.notes, MAX_FEEDBACK_NOTES_BYTES)?;
    require_optional_max_bytes(
        "log_excerpt_json",
        draft.log_excerpt_json.as_deref(),
        MAX_FEEDBACK_LOG_EXCERPT_BYTES,
    )?;
    require_optional_max_bytes("title", draft.title.as_deref(), MAX_FEEDBACK_TITLE_BYTES)?;
    require_optional_max_bytes(
        "description",
        draft.description.as_deref(),
        MAX_FEEDBACK_DESCRIPTION_BYTES,
    )?;
    Ok(())
}

/// Inserts a new error/report event.
pub fn insert_error_event(conn: &Connection, event: &NewErrorEvent) -> Result<(), String> {
    require_non_empty("id", &event.id)?;
    require_non_empty("fingerprint", &event.fingerprint)?;
    require_non_empty("source", &event.source)?;
    require_non_empty("message", &event.message)?;
    require_new_error_event_limits(event)?;

    let message = sanitize_log_text(&event.message);
    let context_json = event
        .context_json
        .as_deref()
        .map(sanitize_structured_extract);

    match &event.occurred_at {
        Some(occurred_at) => {
            require_non_empty("occurred_at", occurred_at)?;
            conn.execute(
                "INSERT INTO error_events (
                    id, fingerprint, source, message, context_json, occurred_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    event.id,
                    event.fingerprint,
                    event.source,
                    message,
                    context_json,
                    occurred_at
                ],
            )
            .map_err(|error| error.to_string())?;
        }
        None => {
            conn.execute(
                "INSERT INTO error_events (
                    id, fingerprint, source, message, context_json
                 ) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    event.id,
                    event.fingerprint,
                    event.source,
                    message,
                    context_json
                ],
            )
            .map_err(|error| error.to_string())?;
        }
    }

    Ok(())
}

/// Loads one error/report event by id.
pub fn get_error_event(conn: &Connection, id: &str) -> Result<Option<ErrorEvent>, String> {
    require_non_empty("id", id)?;
    conn.query_row(
        "SELECT id, fingerprint, source, message, context_json, occurred_at, created_at
         FROM error_events WHERE id = ?1",
        [id],
        |row| {
            Ok(ErrorEvent {
                id: row.get(0)?,
                fingerprint: row.get(1)?,
                source: row.get(2)?,
                message: row.get(3)?,
                context_json: row.get(4)?,
                occurred_at: row.get(5)?,
                created_at: row.get(6)?,
            })
        },
    )
    .optional()
    .map_err(|error| error.to_string())
}

/// Lists error/report events for a fingerprint (newest first).
pub fn list_error_events_by_fingerprint(
    conn: &Connection,
    fingerprint: &str,
) -> Result<Vec<ErrorEvent>, String> {
    require_non_empty("fingerprint", fingerprint)?;
    let mut statement = conn
        .prepare(
            "SELECT id, fingerprint, source, message, context_json, occurred_at, created_at
             FROM error_events
             WHERE fingerprint = ?1
             ORDER BY occurred_at DESC, created_at DESC",
        )
        .map_err(|error| error.to_string())?;

    let rows = statement
        .query_map([fingerprint], |row| {
            Ok(ErrorEvent {
                id: row.get(0)?,
                fingerprint: row.get(1)?,
                source: row.get(2)?,
                message: row.get(3)?,
                context_json: row.get(4)?,
                occurred_at: row.get(5)?,
                created_at: row.get(6)?,
            })
        })
        .map_err(|error| error.to_string())?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

/// Inserts or replaces occurrence/cooldown gate state for a fingerprint.
pub fn upsert_fingerprint_gate(
    conn: &Connection,
    gate: &FingerprintGateWrite,
) -> Result<(), String> {
    require_non_empty("fingerprint", &gate.fingerprint)?;
    if gate.occurrence_count < 0 {
        return Err("occurrence_count must be >= 0".into());
    }

    conn.execute(
        "INSERT INTO error_fingerprint_gates (
            fingerprint, occurrence_count, first_seen_at, last_seen_at, cooldown_until, updated_at
         ) VALUES (
            ?1,
            ?2,
            COALESCE(?3, datetime('now')),
            COALESCE(?4, datetime('now')),
            ?5,
            datetime('now')
         )
         ON CONFLICT(fingerprint) DO UPDATE SET
           occurrence_count = excluded.occurrence_count,
           first_seen_at = COALESCE(?3, error_fingerprint_gates.first_seen_at),
           last_seen_at = COALESCE(?4, datetime('now')),
           cooldown_until = excluded.cooldown_until,
           updated_at = datetime('now')",
        params![
            gate.fingerprint,
            gate.occurrence_count,
            gate.first_seen_at,
            gate.last_seen_at,
            gate.cooldown_until
        ],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Increments occurrence count (or creates the gate row) and refreshes last_seen / cooldown.
pub fn bump_fingerprint_occurrence(
    conn: &Connection,
    fingerprint: &str,
    cooldown_until: Option<&str>,
) -> Result<FingerprintGate, String> {
    require_non_empty("fingerprint", fingerprint)?;

    conn.execute(
        "INSERT INTO error_fingerprint_gates (
            fingerprint, occurrence_count, first_seen_at, last_seen_at, cooldown_until, updated_at
         ) VALUES (?1, 1, datetime('now'), datetime('now'), ?2, datetime('now'))
         ON CONFLICT(fingerprint) DO UPDATE SET
           occurrence_count = error_fingerprint_gates.occurrence_count + 1,
           last_seen_at = datetime('now'),
           cooldown_until = excluded.cooldown_until,
           updated_at = datetime('now')",
        params![fingerprint, cooldown_until],
    )
    .map_err(|error| error.to_string())?;

    get_fingerprint_gate(conn, fingerprint)?
        .ok_or_else(|| "fingerprint gate missing after bump".into())
}

/// Loads gate state for a fingerprint.
pub fn get_fingerprint_gate(
    conn: &Connection,
    fingerprint: &str,
) -> Result<Option<FingerprintGate>, String> {
    require_non_empty("fingerprint", fingerprint)?;
    conn.query_row(
        "SELECT fingerprint, occurrence_count, first_seen_at, last_seen_at, cooldown_until, updated_at
         FROM error_fingerprint_gates WHERE fingerprint = ?1",
        [fingerprint],
        |row| {
            Ok(FingerprintGate {
                fingerprint: row.get(0)?,
                occurrence_count: row.get(1)?,
                first_seen_at: row.get(2)?,
                last_seen_at: row.get(3)?,
                cooldown_until: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
    .optional()
    .map_err(|error| error.to_string())
}

/// Returns true when the fingerprint has an active cooldown (`cooldown_until` in the future).
pub fn is_fingerprint_in_cooldown(conn: &Connection, fingerprint: &str) -> Result<bool, String> {
    require_non_empty("fingerprint", fingerprint)?;
    conn.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM error_fingerprint_gates
            WHERE fingerprint = ?1
              AND cooldown_until IS NOT NULL
              AND datetime(cooldown_until) > datetime('now')
         )",
        [fingerprint],
        |row| row.get(0),
    )
    .map_err(|error| error.to_string())
}

/// Inserts or updates a known-fingerprint cache entry.
pub fn upsert_known_fingerprint(
    conn: &Connection,
    entry: &KnownFingerprintWrite,
) -> Result<(), String> {
    require_non_empty("fingerprint", &entry.fingerprint)?;

    conn.execute(
        "INSERT INTO known_fingerprints (
            fingerprint, status, remote_ref, notes, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, datetime('now'), datetime('now'))
         ON CONFLICT(fingerprint) DO UPDATE SET
           status = excluded.status,
           remote_ref = excluded.remote_ref,
           notes = excluded.notes,
           updated_at = datetime('now')",
        params![
            entry.fingerprint,
            entry.status.as_str(),
            entry.remote_ref,
            entry.notes
        ],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Ensures a local known-fingerprint row exists; seeds `new` when missing.
///
/// Existing `known` / `in_progress` rows are left unchanged (no cloud refresh here).
pub fn ensure_local_known_fingerprint(
    conn: &Connection,
    fingerprint: &str,
) -> Result<KnownFingerprint, String> {
    require_non_empty("fingerprint", fingerprint)?;
    if let Some(existing) = get_known_fingerprint(conn, fingerprint)? {
        return Ok(existing);
    }
    upsert_known_fingerprint(
        conn,
        &KnownFingerprintWrite {
            fingerprint: fingerprint.to_string(),
            status: KnownFingerprintStatus::New,
            remote_ref: None,
            notes: None,
        },
    )?;
    get_known_fingerprint(conn, fingerprint)?
        .ok_or_else(|| "known fingerprint missing after ensure".into())
}

/// Loads a known-fingerprint cache entry.
pub fn get_known_fingerprint(
    conn: &Connection,
    fingerprint: &str,
) -> Result<Option<KnownFingerprint>, String> {
    require_non_empty("fingerprint", fingerprint)?;
    conn.query_row(
        "SELECT fingerprint, status, remote_ref, notes, created_at, updated_at
         FROM known_fingerprints WHERE fingerprint = ?1",
        [fingerprint],
        |row| {
            let status_raw: String = row.get(1)?;
            Ok((
                row.get::<_, String>(0)?,
                status_raw,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        },
    )
    .optional()
    .map_err(|error| error.to_string())?
    .map(
        |(fingerprint, status_raw, remote_ref, notes, created_at, updated_at)| {
            Ok(KnownFingerprint {
                fingerprint,
                status: KnownFingerprintStatus::parse(&status_raw)?,
                remote_ref,
                notes,
                created_at,
                updated_at,
            })
        },
    )
    .transpose()
}

fn trim_optional_text(value: &Option<String>) -> Option<String> {
    value.as_ref().and_then(|raw| {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    })
}

fn require_feature_request_fields(draft: &FeedbackDraftWrite) -> Result<(), String> {
    for (field, value) in [("title", &draft.title), ("description", &draft.description)] {
        match value.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            Some(_) => {}
            None => return Err(format!("{field} must not be empty for feature_request drafts")),
        }
    }
    Ok(())
}

type FeedbackDraftRow = (
    String,
    String,
    Option<String>,
    String,
    Option<String>,
    String,
    Option<String>,
    Option<String>,
    String,
    String,
);

fn map_feedback_draft_row(
    (
        id,
        kind_raw,
        fingerprint,
        notes,
        log_excerpt_json,
        status_raw,
        title,
        description,
        created_at,
        updated_at,
    ): FeedbackDraftRow,
) -> Result<FeedbackDraft, String> {
    Ok(FeedbackDraft {
        id,
        kind: FeedbackDraftKind::parse(&kind_raw)?,
        fingerprint,
        notes,
        log_excerpt_json,
        status: FeedbackDraftStatus::parse(&status_raw)?,
        title,
        description,
        created_at,
        updated_at,
    })
}

fn read_feedback_draft_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FeedbackDraftRow> {
    Ok((
        row.get(0)?,
        row.get(1)?,
        row.get(2)?,
        row.get(3)?,
        row.get(4)?,
        row.get(5)?,
        row.get(6)?,
        row.get(7)?,
        row.get(8)?,
        row.get(9)?,
    ))
}

const FEEDBACK_DRAFT_SELECT: &str = "SELECT id, kind, fingerprint, notes, log_excerpt_json, status,
            title, description, created_at, updated_at
     FROM feedback_drafts";

/// Inserts or updates a local feedback draft.
///
/// `log_excerpt_json` is sanitized with the shared logging redact rules before persist
/// so attach never stores a raw unsanitized dump. Feature-request drafts require title /
/// title / description; no cloud upload happens here.
pub fn upsert_feedback_draft(conn: &Connection, draft: &FeedbackDraftWrite) -> Result<(), String> {
    require_non_empty("id", &draft.id)?;
    require_feedback_draft_limits(draft)?;
    if draft.kind == FeedbackDraftKind::FeatureRequest {
        require_feature_request_fields(draft)?;
    }

    let log_excerpt_json = draft
        .log_excerpt_json
        .as_ref()
        .map(|raw| super::sanitize_attached_log_excerpt(raw));

    let title = trim_optional_text(&draft.title);
    let description = trim_optional_text(&draft.description);

    conn.execute(
        "INSERT INTO feedback_drafts (
            id, kind, fingerprint, notes, log_excerpt_json, status,
            title, description, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, datetime('now'), datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           kind = excluded.kind,
           fingerprint = excluded.fingerprint,
           notes = excluded.notes,
           log_excerpt_json = excluded.log_excerpt_json,
           status = excluded.status,
           title = excluded.title,
           description = excluded.description,
           updated_at = datetime('now')",
        params![
            draft.id,
            draft.kind.as_str(),
            draft.fingerprint,
            draft.notes,
            log_excerpt_json,
            draft.status.as_str(),
            title,
            description
        ],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Loads one feedback draft by id.
pub fn get_feedback_draft(conn: &Connection, id: &str) -> Result<Option<FeedbackDraft>, String> {
    require_non_empty("id", id)?;
    conn.query_row(
        &format!("{FEEDBACK_DRAFT_SELECT} WHERE id = ?1"),
        [id],
        read_feedback_draft_row,
    )
    .optional()
    .map_err(|error| error.to_string())?
    .map(map_feedback_draft_row)
    .transpose()
}

/// Lists feedback drafts with the given status (newest first).
pub fn list_feedback_drafts_by_status(
    conn: &Connection,
    status: &FeedbackDraftStatus,
) -> Result<Vec<FeedbackDraft>, String> {
    let mut statement = conn
        .prepare(&format!(
            "{FEEDBACK_DRAFT_SELECT}
             WHERE status = ?1
             ORDER BY updated_at DESC, created_at DESC"
        ))
        .map_err(|error| error.to_string())?;

    let rows = statement
        .query_map([status.as_str()], read_feedback_draft_row)
        .map_err(|error| error.to_string())?;

    let mut drafts = Vec::new();
    for row in rows {
        let mapped = map_feedback_draft_row(row.map_err(|error| error.to_string())?)?;
        drafts.push(mapped);
    }
    Ok(drafts)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slices::database::migrations;

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        migrations::run(&conn).expect("migrations");
        conn
    }

    #[test]
    fn error_event_round_trip_and_list() {
        let conn = open_db();
        insert_error_event(
            &conn,
            &NewErrorEvent {
                id: "evt-1".into(),
                fingerprint: "fp-a".into(),
                source: "ui".into(),
                message: "boom".into(),
                context_json: Some(r#"{"route":"/"}"#.into()),
                occurred_at: Some("2026-11-27T12:00:00Z".into()),
            },
        )
        .unwrap();
        insert_error_event(
            &conn,
            &NewErrorEvent {
                id: "evt-2".into(),
                fingerprint: "fp-a".into(),
                source: "host".into(),
                message: "boom again".into(),
                context_json: None,
                occurred_at: None,
            },
        )
        .unwrap();

        let loaded = get_error_event(&conn, "evt-1").unwrap().unwrap();
        assert_eq!(loaded.fingerprint, "fp-a");
        assert_eq!(loaded.context_json.as_deref(), Some(r#"{"route":"/"}"#));
        assert_eq!(loaded.occurred_at, "2026-11-27T12:00:00Z");

        let listed = list_error_events_by_fingerprint(&conn, "fp-a").unwrap();
        assert_eq!(listed.len(), 2);
        assert!(get_error_event(&conn, "missing").unwrap().is_none());
    }

    #[test]
    fn insert_error_event_sanitizes_message_and_context() {
        let conn = open_db();
        insert_error_event(
            &conn,
            &NewErrorEvent {
                id: "evt-pii".into(),
                fingerprint: "fp".into(),
                source: "ui".into(),
                message: "failed for ada@test.example tel +49 170 1234567".into(),
                context_json: Some(r#"{"email":"secret@club.test","note":"ok"}"#.into()),
                occurred_at: None,
            },
        )
        .unwrap();
        let loaded = get_error_event(&conn, "evt-pii").unwrap().unwrap();
        assert!(!loaded.message.contains("ada@test.example"));
        assert!(!loaded.message.contains("170 1234567"));
        let ctx = loaded.context_json.unwrap();
        assert!(!ctx.contains("secret@club.test"));
        assert!(ctx.contains("[REDACTED]"));
    }

    #[test]
    fn insert_error_event_rejects_empty_fields() {
        let conn = open_db();
        let err = insert_error_event(
            &conn,
            &NewErrorEvent {
                id: " ".into(),
                fingerprint: "fp".into(),
                source: "ui".into(),
                message: "x".into(),
                context_json: None,
                occurred_at: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("id"));
    }

    #[test]
    fn fingerprint_cooldown_detection() {
        let conn = open_db();
        assert!(!is_fingerprint_in_cooldown(&conn, "fp-missing").unwrap());

        upsert_fingerprint_gate(
            &conn,
            &FingerprintGateWrite {
                fingerprint: "fp-cool".into(),
                occurrence_count: 1,
                first_seen_at: None,
                last_seen_at: None,
                cooldown_until: Some("2099-01-01 00:00:00".into()),
            },
        )
        .unwrap();
        assert!(is_fingerprint_in_cooldown(&conn, "fp-cool").unwrap());

        upsert_fingerprint_gate(
            &conn,
            &FingerprintGateWrite {
                fingerprint: "fp-cool".into(),
                occurrence_count: 1,
                first_seen_at: None,
                last_seen_at: None,
                cooldown_until: Some("2000-01-01 00:00:00".into()),
            },
        )
        .unwrap();
        assert!(!is_fingerprint_in_cooldown(&conn, "fp-cool").unwrap());

        upsert_fingerprint_gate(
            &conn,
            &FingerprintGateWrite {
                fingerprint: "fp-cool".into(),
                occurrence_count: 1,
                first_seen_at: None,
                last_seen_at: None,
                cooldown_until: None,
            },
        )
        .unwrap();
        assert!(!is_fingerprint_in_cooldown(&conn, "fp-cool").unwrap());
    }

    #[test]
    fn fingerprint_gate_upsert_and_bump() {
        let conn = open_db();
        upsert_fingerprint_gate(
            &conn,
            &FingerprintGateWrite {
                fingerprint: "fp-gate".into(),
                occurrence_count: 2,
                first_seen_at: Some("2026-11-27T10:00:00Z".into()),
                last_seen_at: Some("2026-11-27T11:00:00Z".into()),
                cooldown_until: Some("2026-11-27T12:00:00Z".into()),
            },
        )
        .unwrap();

        let gate = get_fingerprint_gate(&conn, "fp-gate").unwrap().unwrap();
        assert_eq!(gate.occurrence_count, 2);
        assert_eq!(gate.cooldown_until.as_deref(), Some("2026-11-27T12:00:00Z"));

        let bumped =
            bump_fingerprint_occurrence(&conn, "fp-gate", Some("2026-11-27T13:00:00Z")).unwrap();
        assert_eq!(bumped.occurrence_count, 3);
        assert_eq!(
            bumped.cooldown_until.as_deref(),
            Some("2026-11-27T13:00:00Z")
        );

        let created = bump_fingerprint_occurrence(&conn, "fp-new", None).unwrap();
        assert_eq!(created.occurrence_count, 1);
        assert!(created.cooldown_until.is_none());

        assert!(
            upsert_fingerprint_gate(
                &conn,
                &FingerprintGateWrite {
                    fingerprint: "fp-bad".into(),
                    occurrence_count: -1,
                    first_seen_at: None,
                    last_seen_at: None,
                    cooldown_until: None,
                },
            )
            .is_err()
        );
    }

    #[test]
    fn known_fingerprint_round_trip() {
        let conn = open_db();
        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-k".into(),
                status: KnownFingerprintStatus::New,
                remote_ref: None,
                notes: Some("first sighting".into()),
            },
        )
        .unwrap();
        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-k".into(),
                status: KnownFingerprintStatus::InProgress,
                remote_ref: Some("GH-12".into()),
                notes: None,
            },
        )
        .unwrap();

        let entry = get_known_fingerprint(&conn, "fp-k").unwrap().unwrap();
        assert_eq!(entry.status, KnownFingerprintStatus::InProgress);
        assert_eq!(entry.remote_ref.as_deref(), Some("GH-12"));
        assert!(get_known_fingerprint(&conn, "missing").unwrap().is_none());
    }

    #[test]
    fn ensure_local_known_fingerprint_seeds_new_and_preserves() {
        let conn = open_db();
        let seeded = ensure_local_known_fingerprint(&conn, "fp-ensure").unwrap();
        assert_eq!(seeded.status, KnownFingerprintStatus::New);

        upsert_known_fingerprint(
            &conn,
            &KnownFingerprintWrite {
                fingerprint: "fp-ensure".into(),
                status: KnownFingerprintStatus::Known,
                remote_ref: Some("GH-9".into()),
                notes: None,
            },
        )
        .unwrap();
        let kept = ensure_local_known_fingerprint(&conn, "fp-ensure").unwrap();
        assert_eq!(kept.status, KnownFingerprintStatus::Known);
        assert_eq!(kept.remote_ref.as_deref(), Some("GH-9"));
    }

    fn bug_draft_write(
        id: &str,
        fingerprint: Option<&str>,
        notes: &str,
        excerpt: Option<&str>,
        status: FeedbackDraftStatus,
    ) -> FeedbackDraftWrite {
        FeedbackDraftWrite {
            id: id.into(),
            kind: FeedbackDraftKind::Bug,
            fingerprint: fingerprint.map(str::to_string),
            notes: notes.into(),
            log_excerpt_json: excerpt.map(str::to_string),
            status,
            title: None,
            description: None,
        }
    }

    #[test]
    fn feedback_draft_round_trip_and_list_by_status() {
        let conn = open_db();
        upsert_feedback_draft(
            &conn,
            &bug_draft_write(
                "draft-1",
                Some("fp-a"),
                "mat 2 crashed",
                Some(r#"{"lines":[]}"#),
                FeedbackDraftStatus::Pending,
            ),
        )
        .unwrap();
        upsert_feedback_draft(
            &conn,
            &bug_draft_write(
                "draft-2",
                None,
                "ready to send later",
                None,
                FeedbackDraftStatus::Ready,
            ),
        )
        .unwrap();

        let pending = list_feedback_drafts_by_status(&conn, &FeedbackDraftStatus::Pending).unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, "draft-1");
        assert_eq!(pending[0].kind, FeedbackDraftKind::Bug);

        upsert_feedback_draft(
            &conn,
            &bug_draft_write(
                "draft-1",
                Some("fp-a"),
                "updated",
                None,
                FeedbackDraftStatus::Discarded,
            ),
        )
        .unwrap();

        let draft = get_feedback_draft(&conn, "draft-1").unwrap().unwrap();
        assert_eq!(draft.status, FeedbackDraftStatus::Discarded);
        assert_eq!(draft.notes, "updated");
        assert!(get_feedback_draft(&conn, "missing").unwrap().is_none());
    }

    #[test]
    fn feature_request_draft_round_trips_in_same_queue() {
        let conn = open_db();
        upsert_feedback_draft(
            &conn,
            &FeedbackDraftWrite {
                id: "draft-fr".into(),
                kind: FeedbackDraftKind::FeatureRequest,
                fingerprint: None,
                notes: "desk note".into(),
                log_excerpt_json: None,
                status: FeedbackDraftStatus::Pending,
                title: Some("  Queue on LAN  ".into()),
                description: Some("Staff need a read-only queue on desk clients.".into()),
            },
        )
        .unwrap();

        let pending = list_feedback_drafts_by_status(&conn, &FeedbackDraftStatus::Pending).unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].kind, FeedbackDraftKind::FeatureRequest);
        assert_eq!(pending[0].title.as_deref(), Some("Queue on LAN"));
        assert_eq!(
            pending[0].description.as_deref(),
            Some("Staff need a read-only queue on desk clients.")
        );

        let loaded = get_feedback_draft(&conn, "draft-fr").unwrap().unwrap();
        assert_eq!(
            loaded.description.as_deref(),
            Some("Staff need a read-only queue on desk clients.")
        );
        assert!(loaded.fingerprint.is_none());
    }

    #[test]
    fn feature_request_draft_rejects_missing_fields() {
        let conn = open_db();
        let err = upsert_feedback_draft(
            &conn,
            &FeedbackDraftWrite {
                id: "draft-bad".into(),
                kind: FeedbackDraftKind::FeatureRequest,
                fingerprint: None,
                notes: String::new(),
                log_excerpt_json: None,
                status: FeedbackDraftStatus::Ready,
                title: Some("Title".into()),
                description: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("description"));
    }

    #[test]
    fn feedback_draft_attach_persists_sanitized_log_excerpt_only() {
        let conn = open_db();
        upsert_feedback_draft(
            &conn,
            &bug_draft_write(
                "draft-secret",
                Some("fp-s"),
                "organizer note without secrets",
                Some(r#"{"pin":"4242","token":"leak","message":"mat-2 boom"}"#),
                FeedbackDraftStatus::Pending,
            ),
        )
        .unwrap();

        let draft = get_feedback_draft(&conn, "draft-secret").unwrap().unwrap();
        let excerpt = draft.log_excerpt_json.expect("excerpt stored");
        assert!(!excerpt.contains("4242"));
        assert!(!excerpt.contains("leak"));
        assert!(excerpt.contains("mat-2 boom"));
        assert!(excerpt.contains("[REDACTED]"));
        assert_eq!(draft.notes, "organizer note without secrets");
    }

    #[test]
    fn insert_error_event_rejects_oversized_message() {
        use crate::slices::ipc_limits::MAX_ERROR_MESSAGE_BYTES;

        let conn = open_db();
        let err = insert_error_event(
            &conn,
            &NewErrorEvent {
                id: "evt-huge".into(),
                fingerprint: "fp-huge".into(),
                source: "test".into(),
                message: "m".repeat(MAX_ERROR_MESSAGE_BYTES + 1),
                context_json: None,
                occurred_at: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("message exceeds max length"));
    }

    #[test]
    fn upsert_feedback_draft_rejects_oversized_log_excerpt() {
        use crate::slices::ipc_limits::MAX_FEEDBACK_LOG_EXCERPT_BYTES;

        let conn = open_db();
        let err = upsert_feedback_draft(
            &conn,
            &bug_draft_write(
                "draft-huge",
                Some("fp-h"),
                "note",
                Some(&"x".repeat(MAX_FEEDBACK_LOG_EXCERPT_BYTES + 1)),
                FeedbackDraftStatus::Pending,
            ),
        )
        .unwrap_err();
        assert!(err.contains("log_excerpt_json exceeds max length"));
    }
}
