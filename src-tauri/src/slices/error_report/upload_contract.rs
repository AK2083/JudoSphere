//! Stable client↔server report upload contract (host → Edge Function).
//!
//! No Supabase service-role or GitHub tokens belong in this payload or the desktop app.

use serde::{Deserialize, Serialize};

/// Contract schema version embedded in every upload payload.
pub const REPORT_UPLOAD_CONTRACT_VERSION: u32 = 1;

/// Host-facing upload payload (camelCase over the Tauri bridge).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportUploadPayload {
    pub contract_version: u32,
    /// Idempotent send key — stable draft id so retries do not create duplicates.
    pub event_id: String,
    pub fingerprint: String,
    pub occurrence: i64,
    /// Already-sanitized log excerpt JSON (or compact placeholder).
    pub sanitized_excerpt: String,
    pub app_version: String,
    pub user_notes: Option<String>,
}

/// Wire shape posted to the Edge Function (snake_case JSON).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportUploadWirePayload {
    pub contract_version: u32,
    pub event_id: String,
    pub fingerprint: String,
    pub occurrence: i64,
    pub sanitized_excerpt: String,
    pub app_version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_notes: Option<String>,
}

impl ReportUploadPayload {
    /// Builds a validated payload. Rejects empty idempotency / fingerprint keys.
    pub fn new(
        event_id: impl Into<String>,
        fingerprint: impl Into<String>,
        occurrence: i64,
        sanitized_excerpt: impl Into<String>,
        app_version: impl Into<String>,
        user_notes: Option<String>,
    ) -> Result<Self, String> {
        let event_id = event_id.into();
        let fingerprint = fingerprint.into();
        let sanitized_excerpt = sanitized_excerpt.into();
        let app_version = app_version.into();

        require_non_empty("event_id", &event_id)?;
        require_non_empty("fingerprint", &fingerprint)?;
        require_non_empty("app_version", &app_version)?;
        if occurrence < 1 {
            return Err("occurrence must be >= 1".into());
        }

        let user_notes = user_notes.and_then(|notes| {
            let trimmed = notes.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        });

        Ok(Self {
            contract_version: REPORT_UPLOAD_CONTRACT_VERSION,
            event_id,
            fingerprint,
            occurrence,
            sanitized_excerpt,
            app_version,
            user_notes,
        })
    }

    /// Converts to the Edge Function wire shape (snake_case fields).
    pub fn to_wire(&self) -> ReportUploadWirePayload {
        ReportUploadWirePayload {
            contract_version: self.contract_version,
            event_id: self.event_id.clone(),
            fingerprint: self.fingerprint.clone(),
            occurrence: self.occurrence,
            sanitized_excerpt: self.sanitized_excerpt.clone(),
            app_version: self.app_version.clone(),
            user_notes: self.user_notes.clone(),
        }
    }

    /// Serializes the wire payload for HTTP upload (no secrets).
    pub fn to_wire_json(&self) -> Result<String, String> {
        serde_json::to_string(&self.to_wire()).map_err(|error| error.to_string())
    }

    /// Parses a wire JSON body back into the host payload shape.
    #[allow(dead_code)] // used by contract unit tests; kept for Edge Function consumers
    pub fn from_wire_json(raw: &str) -> Result<Self, String> {
        let wire: ReportUploadWirePayload =
            serde_json::from_str(raw).map_err(|error| error.to_string())?;
        let contract_version = wire.contract_version;
        Self::new(
            wire.event_id,
            wire.fingerprint,
            wire.occurrence,
            wire.sanitized_excerpt,
            wire.app_version,
            wire.user_notes,
        )
        .map(|mut payload| {
            // Preserve contract_version from the wire when callers round-trip older docs.
            payload.contract_version = contract_version;
            payload
        })
    }
}

fn require_non_empty(field: &str, value: &str) -> Result<(), String> {
    if value.trim().is_empty() {
        Err(format!("{field} must not be empty"))
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_payload_with_idempotent_keys() {
        let payload = ReportUploadPayload::new(
            "draft-1",
            "fp-a",
            3,
            r#"{"lines":[]}"#,
            "0.0.0",
            Some("  mat 2  ".into()),
        )
        .unwrap();

        assert_eq!(payload.contract_version, REPORT_UPLOAD_CONTRACT_VERSION);
        assert_eq!(payload.event_id, "draft-1");
        assert_eq!(payload.fingerprint, "fp-a");
        assert_eq!(payload.occurrence, 3);
        assert_eq!(payload.user_notes.as_deref(), Some("mat 2"));
    }

    #[test]
    fn rejects_missing_idempotent_or_fingerprint_keys() {
        assert!(
            ReportUploadPayload::new("", "fp", 1, "{}", "0.0.0", None)
                .unwrap_err()
                .contains("event_id")
        );
        assert!(
            ReportUploadPayload::new("id", " ", 1, "{}", "0.0.0", None)
                .unwrap_err()
                .contains("fingerprint")
        );
        assert!(
            ReportUploadPayload::new("id", "fp", 0, "{}", "0.0.0", None)
                .unwrap_err()
                .contains("occurrence")
        );
    }

    #[test]
    fn wire_json_round_trips_snake_case_without_secrets() {
        let payload = ReportUploadPayload::new(
            "draft-9",
            "fp-z",
            2,
            r#"{"ok":true}"#,
            "1.2.3",
            Some("note".into()),
        )
        .unwrap();

        let wire = payload.to_wire_json().unwrap();
        assert!(wire.contains("\"event_id\":\"draft-9\""));
        assert!(wire.contains("\"fingerprint\":\"fp-z\""));
        assert!(wire.contains("\"sanitized_excerpt\""));
        assert!(!wire.to_lowercase().contains("service_role"));
        assert!(!wire.to_lowercase().contains("github"));

        let restored = ReportUploadPayload::from_wire_json(&wire).unwrap();
        assert_eq!(restored.event_id, payload.event_id);
        assert_eq!(restored.fingerprint, payload.fingerprint);
        assert_eq!(restored.occurrence, payload.occurrence);
        assert_eq!(restored.user_notes, payload.user_notes);
    }

    #[test]
    fn blank_notes_become_none_on_wire() {
        let payload =
            ReportUploadPayload::new("draft-2", "fp-b", 1, "{}", "0.0.0", Some("   ".into()))
                .unwrap();
        assert!(payload.user_notes.is_none());
        let wire = payload.to_wire_json().unwrap();
        assert!(!wire.contains("user_notes"));
    }
}
