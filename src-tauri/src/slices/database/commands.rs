//! Tauri commands for host-owned SQLite access.

use tauri::State;

use crate::slices::ipc_limits::{
    require_max_bytes, MAX_APP_KV_KEY_BYTES, MAX_APP_KV_VALUE_BYTES,
};

use super::connection::DbState;

/// Validates `app_kv` write sizes before persist.
pub fn validate_app_kv_write(key: &str, value: &str) -> Result<(), String> {
    require_max_bytes("key", key, MAX_APP_KV_KEY_BYTES)?;
    require_max_bytes("value", value, MAX_APP_KV_VALUE_BYTES)?;
    Ok(())
}

/// Reads a value from `app_kv`.
#[tauri::command]
pub fn get_app_value(state: State<'_, DbState>, key: String) -> Result<Option<String>, String> {
    require_max_bytes("key", &key, MAX_APP_KV_KEY_BYTES)?;
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    let mut statement = conn
        .prepare("SELECT value FROM app_kv WHERE key = ?1 LIMIT 1")
        .map_err(|error| error.to_string())?;

    let mut rows = statement
        .query(rusqlite::params![key])
        .map_err(|error| error.to_string())?;

    match rows.next().map_err(|error| error.to_string())? {
        Some(row) => Ok(Some(row.get(0).map_err(|error| error.to_string())?)),
        None => Ok(None),
    }
}

/// Inserts or updates a value in `app_kv`.
#[tauri::command]
pub fn set_app_value(state: State<'_, DbState>, key: String, value: String) -> Result<(), String> {
    validate_app_kv_write(&key, &value)?;
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    conn.execute(
        "INSERT INTO app_kv (key, value, updated_at) VALUES (?1, ?2, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at",
        rusqlite::params![key, value],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Deletes a key from `app_kv`.
#[tauri::command]
pub fn delete_app_value(state: State<'_, DbState>, key: String) -> Result<(), String> {
    require_max_bytes("key", &key, MAX_APP_KV_KEY_BYTES)?;
    let conn = state.0.lock().map_err(|error| error.to_string())?;
    conn.execute("DELETE FROM app_kv WHERE key = ?1", rusqlite::params![key])
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_app_kv_write_accepts_within_budget() {
        assert!(validate_app_kv_write("prefs.theme", "dark").is_ok());
    }

    #[test]
    fn validate_app_kv_write_rejects_oversized_key_or_value() {
        let key_err = validate_app_kv_write(&"k".repeat(MAX_APP_KV_KEY_BYTES + 1), "v").unwrap_err();
        assert!(key_err.contains("key exceeds max length"));

        let value_err =
            validate_app_kv_write("k", &"v".repeat(MAX_APP_KV_VALUE_BYTES + 1)).unwrap_err();
        assert!(value_err.contains("value exceeds max length"));
    }
}
