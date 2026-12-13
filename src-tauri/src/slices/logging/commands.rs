//! Tauri commands for host-UI → durable log intake and sanitized extracts.

use crate::slices::ipc_limits::{
    require_max_bytes, require_optional_max_bytes, MAX_LOG_EXTRACT_BYTES,
    MAX_UI_LOG_MESSAGE_BYTES, MAX_UI_LOG_SOURCE_BYTES,
};

use super::{accept_forwarded_ui_record, sanitize_structured_extract, ForwardedUiLogRecord};

/// Forward a host-UI log line into the local rolling log files (offline only).
///
/// Intended sink for the Vue forward facade (Feature #77 completes call-site wiring).
#[tauri::command]
pub fn forward_ui_log(
    level: String,
    message: String,
    source: Option<String>,
) -> Result<(), String> {
    require_max_bytes("message", &message, MAX_UI_LOG_MESSAGE_BYTES)?;
    require_optional_max_bytes("source", source.as_deref(), MAX_UI_LOG_SOURCE_BYTES)?;
    let parsed = ForwardedUiLogRecord::parse_level(&level)
        .ok_or_else(|| format!("unknown log level: {level}"))?;
    accept_forwarded_ui_record(&ForwardedUiLogRecord::new(parsed, message, source));
    Ok(())
}

/// Export path: return a sanitized log extract (same engine as feedback attach).
///
/// JSON payloads are walked with the shared redact rules; plain text uses the same rules.
#[tauri::command]
pub fn sanitize_log_extract(raw: String) -> Result<String, String> {
    require_max_bytes("raw", &raw, MAX_LOG_EXTRACT_BYTES)?;
    Ok(sanitize_structured_extract(&raw))
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::sanitize::REDACTED;
    use crate::slices::ipc_limits::{MAX_LOG_EXTRACT_BYTES, MAX_UI_LOG_MESSAGE_BYTES, MAX_UI_LOG_SOURCE_BYTES};

    #[test]
    fn forward_ui_log_accepts_known_level() {
        assert!(forward_ui_log("warn".into(), "hall noise".into(), None).is_ok());
        assert!(forward_ui_log(
            "error".into(),
            "boom".into(),
            Some("App.vue".into())
        )
        .is_ok());
    }

    #[test]
    fn forward_ui_log_redacts_secrets_before_durable_write() {
        assert!(forward_ui_log(
            "error".into(),
            "submit failed password=hall-secret".into(),
            Some("Form.vue".into())
        )
        .is_ok());
        // Sanitization is asserted on the intake record helper; this covers the
        // command → intake path without panicking on catalog-shaped secrets.
        let record = ForwardedUiLogRecord::new(
            log::Level::Error,
            "submit failed password=hall-secret",
            Some("Form.vue".into()),
        );
        let sanitized = record.sanitized_display_message();
        assert!(!sanitized.contains("hall-secret"));
        assert!(sanitized.contains(REDACTED));
    }

    #[test]
    fn forward_ui_log_rejects_unknown_level() {
        let err = forward_ui_log("loud".into(), "x".into(), None).unwrap_err();
        assert!(err.contains("unknown log level"));
    }

    #[test]
    fn forward_ui_log_rejects_oversized_message() {
        let huge = "x".repeat(MAX_UI_LOG_MESSAGE_BYTES + 1);
        let err = forward_ui_log("error".into(), huge, None).unwrap_err();
        assert!(err.contains("message exceeds max length"));
    }

    #[test]
    fn forward_ui_log_rejects_oversized_source() {
        let err = forward_ui_log(
            "warn".into(),
            "ok".into(),
            Some("s".repeat(MAX_UI_LOG_SOURCE_BYTES + 1)),
        )
        .unwrap_err();
        assert!(err.contains("source exceeds max length"));
    }

    #[test]
    fn sanitize_log_extract_redacts_secrets_via_shared_engine() {
        let out = sanitize_log_extract(r#"{"pin":"4242","note":"mat-1"}"#.into()).unwrap();
        assert!(!out.contains("4242"));
        assert!(out.contains(REDACTED));
        assert!(out.contains("mat-1"));
    }

    #[test]
    fn sanitize_log_extract_rejects_oversized_raw() {
        let err = sanitize_log_extract("y".repeat(MAX_LOG_EXTRACT_BYTES + 1)).unwrap_err();
        assert!(err.contains("raw exceeds max length"));
    }

    #[test]
    fn export_and_attach_helpers_share_the_same_sanitizer() {
        let raw = r#"{"password":"hall-secret","ok":true}"#;
        let exported = sanitize_log_extract(raw.into()).unwrap();
        let attached = crate::slices::error_report::sanitize_attached_log_excerpt(raw);
        assert_eq!(exported, attached);
        assert!(!exported.contains("hall-secret"));
    }
}
