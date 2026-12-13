//! Opens and owns the local SQLite connection.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use super::migrations;
use crate::slices::error_report::retention::{
    purge_stale_local_error_data, LOCAL_ERROR_DATA_RETENTION_DAYS,
};

/// Shared SQLite connection for the Tauri host.
pub struct DbState(pub Mutex<Connection>);

/// Resolves `…/<app-data>/judosphere.db` and creates the parent directory if needed.
pub fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("judosphere.db"))
}

/// Opens SQLite, runs migrations, and wraps the connection for managed state.
pub fn open(app: &AppHandle) -> Result<DbState, String> {
    let path = database_path(app)?;
    let conn = Connection::open(&path).map_err(|error| error.to_string())?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|error| error.to_string())?;
    migrations::run(&conn)?;
    if let Err(error) = purge_stale_local_error_data(&conn, LOCAL_ERROR_DATA_RETENTION_DAYS) {
        log::warn!("local error data purge skipped: {error}");
    }
    log::info!("sqlite ready ({})", sqlite_ready_log_label(&path));
    Ok(DbState(Mutex::new(conn)))
}

/// Basename for sqlite startup logs (avoid full app-data paths with usernames).
pub fn sqlite_ready_log_label(path: &std::path::Path) -> &str {
    path.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("judosphere.db")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn sqlite_ready_log_label_uses_basename_only() {
        assert_eq!(
            sqlite_ready_log_label(Path::new("/Users/alice/Library/judosphere.db")),
            "judosphere.db"
        );
    }
}
