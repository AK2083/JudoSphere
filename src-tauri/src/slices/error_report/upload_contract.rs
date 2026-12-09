//! Stable client↔server report upload contract (host → Edge Function).
//!
//! No Supabase service-role or GitHub tokens belong in this payload or the desktop app.
//! Intake `kind` is `bug` | `feature_request` (distinct from severity `report_kind`).

use serde::{Deserialize, Serialize};

/// Contract schema version embedded in every upload payload.
pub const REPORT_UPLOAD_CONTRACT_VERSION: u32 = 2;

/// Stable intake kind on the shared upload pipe.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum IntakeKind {
    #[default]
    Bug,
    FeatureRequest,
}

impl IntakeKind {
    /// Wire/snake_case token expected by the Edge Function.
    pub fn as_wire(self) -> &'static str {
        match self {
            Self::Bug => "bug",
            Self::FeatureRequest => "feature_request",
        }
    }
}

/// Optional intake classification for GitHub Bug severity (mirrors Edge `report_kind`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReportKind {
    Crash,
    Error,
    Feedback,
}

impl ReportKind {
    /// Wire/snake_case token expected by the Edge Function.
    pub fn as_wire(self) -> &'static str {
        match self {
            Self::Crash => "crash",
            Self::Error => "error",
            Self::Feedback => "feedback",
        }
    }
}

/// Optional feature-request importance on the wire.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FeatureImportance {
    NiceToHave,
    EventBlocking,
}

impl FeatureImportance {
    /// Wire/snake_case token expected by the Edge Function.
    pub fn as_wire(self) -> &'static str {
        match self {
            Self::NiceToHave => "nice_to_have",
            Self::EventBlocking => "event_blocking",
        }
    }
}

/// Host-facing upload payload (camelCase over the Tauri bridge).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportUploadPayload {
    pub contract_version: u32,
    /// Idempotent send key — stable draft id so retries do not create duplicates.
    pub event_id: String,
    #[serde(default)]
    pub kind: IntakeKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fingerprint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub occurrence: Option<i64>,
    /// Compact log excerpt JSON; must already be sanitized on the host (or `{}`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub log_excerpt: Option<String>,
    pub app_version: String,
    pub user_notes: Option<String>,
    /// Optional; when omitted the Edge gate infers from `log_excerpt` (bugs only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub report_kind: Option<ReportKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub desired_outcome: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub use_case: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workaround: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub importance: Option<FeatureImportance>,
}

/// Wire shape posted to the Edge Function (snake_case JSON).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportUploadWirePayload {
    pub contract_version: u32,
    pub event_id: String,
    pub kind: String,
    pub app_version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fingerprint: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub occurrence: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub log_excerpt: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub report_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub desired_outcome: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub use_case: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workaround: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub importance: Option<String>,
}

fn trim_optional(notes: Option<String>) -> Option<String> {
    notes.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    })
}

fn require_non_empty(field: &str, value: &str) -> Result<(), String> {
    if value.trim().is_empty() {
        Err(format!("{field} must not be empty"))
    } else {
        Ok(())
    }
}

impl ReportUploadPayload {
    /// Builds a validated bug payload. Rejects empty idempotency / fingerprint keys.
    pub fn new(
        event_id: impl Into<String>,
        fingerprint: impl Into<String>,
        occurrence: i64,
        log_excerpt: impl Into<String>,
        app_version: impl Into<String>,
        user_notes: Option<String>,
    ) -> Result<Self, String> {
        Self::new_bug_with_report_kind(
            event_id,
            fingerprint,
            occurrence,
            log_excerpt,
            app_version,
            user_notes,
            None,
        )
    }

    /// Builds a validated bug payload with an optional explicit report kind.
    #[allow(dead_code)] // public contract helper; used by tests and host prepare paths
    pub fn new_with_kind(
        event_id: impl Into<String>,
        fingerprint: impl Into<String>,
        occurrence: i64,
        log_excerpt: impl Into<String>,
        app_version: impl Into<String>,
        user_notes: Option<String>,
        report_kind: Option<ReportKind>,
    ) -> Result<Self, String> {
        Self::new_bug_with_report_kind(
            event_id,
            fingerprint,
            occurrence,
            log_excerpt,
            app_version,
            user_notes,
            report_kind,
        )
    }

    /// Builds a validated `kind=bug` payload.
    pub fn new_bug_with_report_kind(
        event_id: impl Into<String>,
        fingerprint: impl Into<String>,
        occurrence: i64,
        log_excerpt: impl Into<String>,
        app_version: impl Into<String>,
        user_notes: Option<String>,
        report_kind: Option<ReportKind>,
    ) -> Result<Self, String> {
        let event_id = event_id.into();
        let fingerprint = fingerprint.into();
        let log_excerpt = log_excerpt.into();
        let app_version = app_version.into();

        require_non_empty("event_id", &event_id)?;
        require_non_empty("fingerprint", &fingerprint)?;
        require_non_empty("app_version", &app_version)?;
        if occurrence < 1 {
            return Err("occurrence must be >= 1".into());
        }

        let report_kind =
            report_kind.or_else(|| Some(infer_report_kind_from_log_excerpt(&log_excerpt)));

        Ok(Self {
            contract_version: REPORT_UPLOAD_CONTRACT_VERSION,
            event_id,
            kind: IntakeKind::Bug,
            fingerprint: Some(fingerprint),
            occurrence: Some(occurrence),
            log_excerpt: Some(log_excerpt),
            app_version,
            user_notes: trim_optional(user_notes),
            report_kind,
            title: None,
            problem: None,
            desired_outcome: None,
            use_case: None,
            workaround: None,
            importance: None,
        })
    }

    /// Builds a validated `kind=feature_request` payload (fingerprint optional / omitted).
    #[allow(dead_code)] // public contract helper; host prepare wires this in later Tasks
    pub fn new_feature_request(
        event_id: impl Into<String>,
        app_version: impl Into<String>,
        title: impl Into<String>,
        problem: impl Into<String>,
        desired_outcome: impl Into<String>,
        use_case: impl Into<String>,
        workaround: Option<String>,
        importance: Option<FeatureImportance>,
        user_notes: Option<String>,
    ) -> Result<Self, String> {
        let event_id = event_id.into();
        let app_version = app_version.into();
        let title = title.into();
        let problem = problem.into();
        let desired_outcome = desired_outcome.into();
        let use_case = use_case.into();

        require_non_empty("event_id", &event_id)?;
        require_non_empty("app_version", &app_version)?;
        require_non_empty("title", &title)?;
        require_non_empty("problem", &problem)?;
        require_non_empty("desired_outcome", &desired_outcome)?;
        require_non_empty("use_case", &use_case)?;

        Ok(Self {
            contract_version: REPORT_UPLOAD_CONTRACT_VERSION,
            event_id,
            kind: IntakeKind::FeatureRequest,
            fingerprint: None,
            occurrence: None,
            log_excerpt: None,
            app_version,
            user_notes: trim_optional(user_notes),
            report_kind: None,
            title: Some(title),
            problem: Some(problem),
            desired_outcome: Some(desired_outcome),
            use_case: Some(use_case),
            workaround: trim_optional(workaround),
            importance,
        })
    }

    /// Converts to the Edge Function wire shape (snake_case fields).
    pub fn to_wire(&self) -> ReportUploadWirePayload {
        match self.kind {
            IntakeKind::Bug => ReportUploadWirePayload {
                contract_version: self.contract_version,
                event_id: self.event_id.clone(),
                kind: IntakeKind::Bug.as_wire().to_string(),
                app_version: self.app_version.clone(),
                fingerprint: self.fingerprint.clone(),
                occurrence: self.occurrence,
                log_excerpt: self.log_excerpt.clone(),
                user_notes: self.user_notes.clone(),
                report_kind: self.report_kind.map(ReportKind::as_wire).map(str::to_string),
                title: None,
                problem: None,
                desired_outcome: None,
                use_case: None,
                workaround: None,
                importance: None,
            },
            IntakeKind::FeatureRequest => ReportUploadWirePayload {
                contract_version: self.contract_version,
                event_id: self.event_id.clone(),
                kind: IntakeKind::FeatureRequest.as_wire().to_string(),
                app_version: self.app_version.clone(),
                fingerprint: self.fingerprint.clone(),
                occurrence: self.occurrence,
                log_excerpt: self.log_excerpt.clone(),
                user_notes: self.user_notes.clone(),
                report_kind: None,
                title: self.title.clone(),
                problem: self.problem.clone(),
                desired_outcome: self.desired_outcome.clone(),
                use_case: self.use_case.clone(),
                workaround: self.workaround.clone(),
                importance: self
                    .importance
                    .map(FeatureImportance::as_wire)
                    .map(str::to_string),
            },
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
        let kind = match wire.kind.trim() {
            "" | "bug" => IntakeKind::Bug,
            "feature_request" => IntakeKind::FeatureRequest,
            other => return Err(format!("invalid kind: {other}")),
        };

        let payload = match kind {
            IntakeKind::Bug => {
                let fingerprint = wire
                    .fingerprint
                    .filter(|value| !value.trim().is_empty())
                    .ok_or_else(|| "fingerprint must not be empty".to_string())?;
                let occurrence = wire
                    .occurrence
                    .ok_or_else(|| "occurrence must be >= 1".to_string())?;
                let log_excerpt = wire.log_excerpt.unwrap_or_else(|| "{}".into());
                let report_kind =
                    match wire.report_kind.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
                        None => None,
                        Some("crash") => Some(ReportKind::Crash),
                        Some("error") => Some(ReportKind::Error),
                        Some("feedback") => Some(ReportKind::Feedback),
                        Some(other) => return Err(format!("invalid report_kind: {other}")),
                    };
                Self::new_bug_with_report_kind(
                    wire.event_id,
                    fingerprint,
                    occurrence,
                    log_excerpt,
                    wire.app_version,
                    wire.user_notes,
                    report_kind,
                )?
            }
            IntakeKind::FeatureRequest => {
                let importance = match wire
                    .importance
                    .as_deref()
                    .map(str::trim)
                    .filter(|v| !v.is_empty())
                {
                    None => None,
                    Some("nice_to_have") => Some(FeatureImportance::NiceToHave),
                    Some("event_blocking") => Some(FeatureImportance::EventBlocking),
                    Some(other) => return Err(format!("invalid importance: {other}")),
                };
                let mut payload = Self::new_feature_request(
                    wire.event_id,
                    wire.app_version,
                    wire.title.unwrap_or_default(),
                    wire.problem.unwrap_or_default(),
                    wire.desired_outcome.unwrap_or_default(),
                    wire.use_case.unwrap_or_default(),
                    wire.workaround,
                    importance,
                    wire.user_notes,
                )?;
                payload.fingerprint = wire.fingerprint.filter(|v| !v.trim().is_empty());
                payload.occurrence = wire.occurrence;
                payload.log_excerpt = wire.log_excerpt;
                payload
            }
        };

        Ok(Self {
            contract_version,
            ..payload
        })
    }
}

/// Infers report kind from a sanitized log excerpt (mirrors Edge heuristic).
pub fn infer_report_kind_from_log_excerpt(log_excerpt: &str) -> ReportKind {
    let trimmed = log_excerpt.trim();
    if trimmed.is_empty() || trimmed == "{}" {
        return ReportKind::Feedback;
    }
    let lower = trimmed.to_ascii_lowercase();
    const CRASH_SIGNALS: &[&str] = &[
        "unhandledrejection",
        "uncaught",
        "fatal",
        "panic",
        "abort",
        "segfault",
        "access violation",
        "process crashed",
        "fatalerror",
    ];
    if CRASH_SIGNALS.iter().any(|signal| lower.contains(signal)) {
        return ReportKind::Crash;
    }
    const ERROR_SIGNALS: &[&str] = &[
        "exception",
        "typeerror",
        "referenceerror",
        "rangeerror",
        "syntaxerror",
        "error:",
        "\"level\":\"error\"",
        "\"level\": \"error\"",
    ];
    if ERROR_SIGNALS.iter().any(|signal| lower.contains(signal)) {
        return ReportKind::Error;
    }
    ReportKind::Error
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
        assert_eq!(payload.kind, IntakeKind::Bug);
        assert_eq!(payload.event_id, "draft-1");
        assert_eq!(payload.fingerprint.as_deref(), Some("fp-a"));
        assert_eq!(payload.occurrence, Some(3));
        assert_eq!(payload.user_notes.as_deref(), Some("mat 2"));
        assert_eq!(payload.report_kind, Some(ReportKind::Error));
    }

    #[test]
    fn builds_feature_request_without_fingerprint() {
        let payload = ReportUploadPayload::new_feature_request(
            "draft-fr",
            "0.0.0",
            "Queue on LAN",
            "Staff leave the host",
            "Read-only queue view",
            "Weigh-in morning",
            Some("  print paper  ".into()),
            Some(FeatureImportance::EventBlocking),
            None,
        )
        .unwrap();

        assert_eq!(payload.kind, IntakeKind::FeatureRequest);
        assert!(payload.fingerprint.is_none());
        assert!(payload.occurrence.is_none());
        assert!(payload.log_excerpt.is_none());
        assert_eq!(payload.title.as_deref(), Some("Queue on LAN"));
        assert_eq!(payload.workaround.as_deref(), Some("print paper"));

        let wire = payload.to_wire_json().unwrap();
        assert!(wire.contains("\"kind\":\"feature_request\""));
        assert!(wire.contains("\"desired_outcome\""));
        assert!(!wire.contains("fingerprint"));
        assert!(!wire.to_lowercase().contains("service_role"));
        assert!(!wire.to_lowercase().contains("github"));
    }

    #[test]
    fn infers_crash_and_feedback_kinds_from_excerpt() {
        assert_eq!(
            infer_report_kind_from_log_excerpt("UnhandledRejection boom"),
            ReportKind::Crash
        );
        assert_eq!(infer_report_kind_from_log_excerpt("{}"), ReportKind::Feedback);
        let payload = ReportUploadPayload::new_with_kind(
            "draft-crash",
            "fp-c",
            1,
            "fatal panic",
            "0.0.0",
            None,
            Some(ReportKind::Feedback),
        )
        .unwrap();
        assert_eq!(payload.report_kind, Some(ReportKind::Feedback));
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
        assert!(wire.contains("\"kind\":\"bug\""));
        assert!(wire.contains("\"log_excerpt\""));
        assert!(!wire.to_lowercase().contains("service_role"));
        assert!(!wire.to_lowercase().contains("github"));

        let restored = ReportUploadPayload::from_wire_json(&wire).unwrap();
        assert_eq!(restored.event_id, payload.event_id);
        assert_eq!(restored.fingerprint, payload.fingerprint);
        assert_eq!(restored.occurrence, payload.occurrence);
        assert_eq!(restored.user_notes, payload.user_notes);
        assert_eq!(restored.kind, IntakeKind::Bug);
    }

    #[test]
    fn feature_request_wire_round_trips() {
        let payload = ReportUploadPayload::new_feature_request(
            "draft-fr-2",
            "1.0.0",
            "Title",
            "Problem",
            "Outcome",
            "Use case",
            None,
            Some(FeatureImportance::NiceToHave),
            Some("note".into()),
        )
        .unwrap();
        let wire = payload.to_wire_json().unwrap();
        let restored = ReportUploadPayload::from_wire_json(&wire).unwrap();
        assert_eq!(restored.kind, IntakeKind::FeatureRequest);
        assert_eq!(restored.title, payload.title);
        assert_eq!(restored.importance, Some(FeatureImportance::NiceToHave));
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
