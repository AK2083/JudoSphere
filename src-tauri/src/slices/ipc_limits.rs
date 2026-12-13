//! Hard max lengths for host IPC write paths (disk / DoS guard).
//!
//! Reject oversized strings with stable errors before persist or durable log write.

/// Max bytes for a forwarded UI log message body.
pub const MAX_UI_LOG_MESSAGE_BYTES: usize = 16 * 1024;
/// Max bytes for an optional UI log source hint.
pub const MAX_UI_LOG_SOURCE_BYTES: usize = 512;
/// Max bytes for `sanitize_log_extract` input.
pub const MAX_LOG_EXTRACT_BYTES: usize = 512 * 1024;

/// Max bytes for an `app_kv` key.
pub const MAX_APP_KV_KEY_BYTES: usize = 256;
/// Max bytes for an `app_kv` value.
pub const MAX_APP_KV_VALUE_BYTES: usize = 256 * 1024;

/// Max bytes for error-event / draft identifiers and fingerprints.
pub const MAX_ID_BYTES: usize = 128;
/// Max bytes for error event `source`.
pub const MAX_ERROR_SOURCE_BYTES: usize = 256;
/// Max bytes for error event `message`.
pub const MAX_ERROR_MESSAGE_BYTES: usize = 16 * 1024;
/// Max bytes for error event `context_json`.
pub const MAX_ERROR_CONTEXT_JSON_BYTES: usize = 256 * 1024;

/// Max bytes for feedback draft notes.
pub const MAX_FEEDBACK_NOTES_BYTES: usize = 64 * 1024;
/// Max bytes for feedback draft attached log excerpt JSON.
pub const MAX_FEEDBACK_LOG_EXCERPT_BYTES: usize = 512 * 1024;
/// Max bytes for feedback draft title.
pub const MAX_FEEDBACK_TITLE_BYTES: usize = 512;
/// Max bytes for feedback draft description.
pub const MAX_FEEDBACK_DESCRIPTION_BYTES: usize = 64 * 1024;

/// Max bytes for known-fingerprint refresh `body_json`.
pub const MAX_HOST_CACHE_BODY_JSON_BYTES: usize = 256 * 1024;

/// Rejects `value` when its UTF-8 byte length exceeds `max`.
pub fn require_max_bytes(field: &str, value: &str, max: usize) -> Result<(), String> {
    if value.len() > max {
        Err(format!("{field} exceeds max length of {max} bytes"))
    } else {
        Ok(())
    }
}

/// Like [`require_max_bytes`], but skips when `value` is `None`.
pub fn require_optional_max_bytes(
    field: &str,
    value: Option<&str>,
    max: usize,
) -> Result<(), String> {
    match value {
        Some(text) => require_max_bytes(field, text, max),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn require_max_bytes_accepts_at_limit() {
        let value = "a".repeat(8);
        assert!(require_max_bytes("field", &value, 8).is_ok());
    }

    #[test]
    fn require_max_bytes_rejects_over_limit_with_stable_error() {
        let err = require_max_bytes("message", "abcdefghij", 8).unwrap_err();
        assert_eq!(err, "message exceeds max length of 8 bytes");
    }

    #[test]
    fn require_optional_max_bytes_skips_none() {
        assert!(require_optional_max_bytes("x", None, 1).is_ok());
        assert!(require_optional_max_bytes("x", Some("ab"), 1).is_err());
    }
}
