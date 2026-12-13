//! Local retention for offline error/report SQLite rows (no cloud TTL).

use rusqlite::Connection;

/// Days to keep `error_events` and `feedback_drafts` rows on disk before startup purge.
///
/// Aligns with the rolling host log policy in [`crate::slices::logging::config`] (multi-day
/// competition trail); operator docs reference this constant.
pub const LOCAL_ERROR_DATA_RETENTION_DAYS: i64 = 90;

/// Row counts removed by [`purge_stale_local_error_data`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LocalErrorDataPurgeCounts {
    pub error_events: u64,
    pub feedback_drafts: u64,
}

fn retention_cutoff_sql(retention_days: i64) -> Result<String, String> {
    if retention_days < 1 {
        return Err("retention_days must be >= 1".into());
    }
    Ok(format!("datetime('now', '-{retention_days} days')"))
}

/// Deletes stale `error_events` (by `occurred_at`) and `feedback_drafts` (by `updated_at`).
pub fn purge_stale_local_error_data(
    conn: &Connection,
    retention_days: i64,
) -> Result<LocalErrorDataPurgeCounts, String> {
    let cutoff = retention_cutoff_sql(retention_days)?;
    let error_events = conn
        .execute(
            &format!("DELETE FROM error_events WHERE datetime(occurred_at) < {cutoff}"),
            [],
        )
        .map_err(|error| error.to_string())? as u64;
    let feedback_drafts = conn
        .execute(
            &format!("DELETE FROM feedback_drafts WHERE datetime(updated_at) < {cutoff}"),
            [],
        )
        .map_err(|error| error.to_string())? as u64;
    Ok(LocalErrorDataPurgeCounts {
        error_events,
        feedback_drafts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slices::database::migrations;
    use crate::slices::error_report::store::{insert_error_event, upsert_feedback_draft};
    use crate::slices::error_report::types::{
        FeedbackDraftKind, FeedbackDraftStatus, FeedbackDraftWrite, NewErrorEvent,
    };

    fn open_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        migrations::run(&conn).expect("migrations");
        conn
    }

    #[test]
    fn purge_removes_rows_older_than_retention() {
        let conn = open_db();
        insert_error_event(
            &conn,
            &NewErrorEvent {
                id: "evt-old".into(),
                fingerprint: "fp".into(),
                source: "ui".into(),
                message: "old".into(),
                context_json: None,
                occurred_at: Some("2020-01-01T00:00:00Z".into()),
            },
        )
        .unwrap();
        upsert_feedback_draft(
            &conn,
            &FeedbackDraftWrite {
                id: "draft-old".into(),
                fingerprint: None,
                notes: "notes".into(),
                log_excerpt_json: None,
                kind: FeedbackDraftKind::Bug,
                status: FeedbackDraftStatus::Pending,
                title: None,
                description: None,
            },
        )
        .unwrap();
        conn.execute(
            "UPDATE feedback_drafts SET updated_at = '2020-01-02T00:00:00Z' WHERE id = 'draft-old'",
            [],
        )
        .unwrap();

        let counts = purge_stale_local_error_data(&conn, 90).unwrap();
        assert_eq!(counts.error_events, 1);
        assert_eq!(counts.feedback_drafts, 1);
    }

    #[test]
    fn purge_rejects_invalid_retention() {
        let conn = open_db();
        let err = purge_stale_local_error_data(&conn, 0).unwrap_err();
        assert!(err.contains("retention_days"));
    }
}