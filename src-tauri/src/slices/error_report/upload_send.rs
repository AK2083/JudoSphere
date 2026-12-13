//! Gated report upload to a Supabase Edge Function (anon key only).
//!
//! Upload runs only on an explicit send when the host appears online.
//! Never embeds or accepts service-role / GitHub tokens.

use serde::{Deserialize, Serialize};

use super::host_cache_apply::{
    ReportIntakeHostCacheStatus, parse_host_cache_status_json,
};
use super::types::KnownFingerprintStatus;
use super::upload_contract::ReportUploadPayload;

/// Default Edge Function path under a Supabase API URL.
pub const DEFAULT_REPORT_INTAKE_FUNCTION_PATH: &str = "/functions/v1/report-intake";

/// Endpoint config held on the host (anon / public key only).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportUploadEndpointConfig {
    /// Full Edge Function URL, e.g. `http://127.0.0.1:54321/functions/v1/report-intake`.
    pub functions_url: String,
    /// Supabase project anon (publishable) key — never service_role.
    pub anon_key: String,
}

impl ReportUploadEndpointConfig {
    /// Validates URL + anon key and rejects service-role / GitHub token shapes.
    pub fn new(functions_url: impl Into<String>, anon_key: impl Into<String>) -> Result<Self, String> {
        let functions_url = functions_url.into().trim().to_string();
        let anon_key = anon_key.into().trim().to_string();
        require_non_empty("functions_url", &functions_url)?;
        require_non_empty("anon_key", &anon_key)?;
        reject_forbidden_secret(&anon_key)?;
        if !(functions_url.starts_with("http://") || functions_url.starts_with("https://")) {
            return Err("functions_url must be an http(s) URL".into());
        }
        Ok(Self {
            functions_url,
            anon_key,
        })
    }

    /// Builds config from a Supabase API base URL + anon key.
    pub fn from_supabase_base(
        supabase_url: &str,
        anon_key: &str,
    ) -> Result<Self, String> {
        let base = supabase_url.trim().trim_end_matches('/');
        require_non_empty("supabase_url", base)?;
        Self::new(
            format!("{base}{DEFAULT_REPORT_INTAKE_FUNCTION_PATH}"),
            anon_key,
        )
    }

    /// Loads from host env: `JUDOSPHERE_SUPABASE_URL` + `JUDOSPHERE_SUPABASE_ANON_KEY`.
    pub fn from_env() -> Result<Self, String> {
        let url = std::env::var("JUDOSPHERE_SUPABASE_URL")
            .map_err(|_| "JUDOSPHERE_SUPABASE_URL is not set".to_string())?;
        let anon = std::env::var("JUDOSPHERE_SUPABASE_ANON_KEY")
            .map_err(|_| "JUDOSPHERE_SUPABASE_ANON_KEY is not set".to_string())?;
        Self::from_supabase_base(&url, &anon)
    }
}

/// Explicit-send + connectivity gate (no silent live shipping).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportUploadGate {
    /// Must be true — calling code must opt in to send.
    pub explicit_send: bool,
    /// Host connectivity probe result (false → skip, do not POST).
    pub online: bool,
}

/// Why a send was skipped (not an error).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReportUploadSkipReason {
    SendNotAllowed,
    Offline,
}

/// Internal send outcome including the parsed intake host-cache body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReportUploadSendOutcome {
    /// HTTP POST completed; host-cache fields are ready to apply into SQLite.
    Sent {
        http_status: u16,
        host_cache: ReportIntakeHostCacheStatus,
    },
    Skipped {
        reason: ReportUploadSkipReason,
    },
}

/// IPC / facade outcome of a gated send attempt (camelCase for Tauri).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum ReportUploadSendResult {
    /// HTTP POST completed; host-cache fields mirror what was / should be applied.
    ///
    /// Idempotent retries of the same `event_id` are allowed.
    #[serde(rename_all = "camelCase")]
    Sent {
        http_status: u16,
        fingerprint: String,
        cache_status: KnownFingerprintStatus,
        remote_ref: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Skipped { reason: ReportUploadSkipReason },
}

#[cfg(test)]
impl ReportUploadSendOutcome {
    /// Maps the internal outcome to the IPC send result shape (tests only).
    pub fn into_ipc(self) -> ReportUploadSendResult {
        match self {
            Self::Sent {
                http_status,
                host_cache,
            } => send_result_from_host_cache(http_status, host_cache),
            Self::Skipped { reason } => ReportUploadSendResult::Skipped { reason },
        }
    }
}

/// Minimal HTTP response from the Edge Function transport.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReportUploadHttpResponse {
    pub status: u16,
    pub body: String,
}

/// Pluggable transport for connectivity + POST (tests inject fakes).
pub trait ReportUploadTransport {
    fn is_online(&self, functions_url: &str) -> bool;
    fn post_json(
        &self,
        functions_url: &str,
        anon_key: &str,
        wire_json: &str,
    ) -> Result<ReportUploadHttpResponse, String>;
}

/// Blocking ureq transport used by the host command path.
#[derive(Debug, Default, Clone, Copy)]
pub struct UreqReportUploadTransport;

impl ReportUploadTransport for UreqReportUploadTransport {
    fn is_online(&self, functions_url: &str) -> bool {
        probe_url_reachable(functions_url)
    }

    fn post_json(
        &self,
        functions_url: &str,
        anon_key: &str,
        wire_json: &str,
    ) -> Result<ReportUploadHttpResponse, String> {
        let response = ureq::post(functions_url)
            .set("Authorization", &format!("Bearer {anon_key}"))
            .set("apikey", anon_key)
            .set("Content-Type", "application/json")
            .send_string(wire_json)
            .map_err(|error| error.to_string())?;

        let status = response.status();
        let body = response.into_string().unwrap_or_default();
        if !(200..300).contains(&status) {
            return Err(ipc_error_for_non_success_http(status, &body));
        }
        Ok(ReportUploadHttpResponse { status, body })
    }
}

/// IPC-safe error for non-2xx intake responses: status only to callers.
///
/// A redacted body is written to the durable host log for diagnosis.
pub(crate) fn ipc_error_for_non_success_http(status: u16, body: &str) -> String {
    let redacted = crate::slices::logging::sanitize_structured_extract(body);
    crate::slices::logging::HostLogger::warn(
        crate::slices::logging::HOST_TARGET,
        &format!("report intake HTTP {status}: {redacted}"),
    );
    format!("report intake HTTP {status}")
}

/// Sends one prepared payload when the gate allows it.
///
/// Idempotent retries: the same `event_id` / fingerprint may be POSTed again safely.
/// On HTTP success, parses the intake host-cache body (apply happens in the command).
pub fn send_report_upload_payload<T: ReportUploadTransport + ?Sized>(
    payload: &ReportUploadPayload,
    config: &ReportUploadEndpointConfig,
    gate: &ReportUploadGate,
    transport: &T,
) -> Result<ReportUploadSendOutcome, String> {
    if !gate.explicit_send {
        return Ok(ReportUploadSendOutcome::Skipped {
            reason: ReportUploadSkipReason::SendNotAllowed,
        });
    }
    if !gate.online {
        return Ok(ReportUploadSendOutcome::Skipped {
            reason: ReportUploadSkipReason::Offline,
        });
    }

    reject_forbidden_secret(&config.anon_key)?;
    let wire = payload.to_wire_json()?;
    let response = transport.post_json(&config.functions_url, &config.anon_key, &wire)?;
    let host_cache = parse_host_cache_status_json(&response.body)?;
    Ok(ReportUploadSendOutcome::Sent {
        http_status: response.status,
        host_cache,
    })
}

/// Builds the `Sent` variant from a parsed intake host-cache body (tests only).
#[cfg(test)]
pub fn send_result_from_host_cache(
    http_status: u16,
    host_cache: ReportIntakeHostCacheStatus,
) -> ReportUploadSendResult {
    ReportUploadSendResult::Sent {
        http_status,
        fingerprint: host_cache.fingerprint,
        cache_status: host_cache.status,
        remote_ref: host_cache.remote_ref,
    }
}

/// Resolves online flag: optional force override, else transport probe.
pub fn resolve_online_gate(
    transport: &dyn ReportUploadTransport,
    functions_url: &str,
    force_offline: Option<bool>,
) -> bool {
    match force_offline {
        Some(true) => false,
        Some(false) => true,
        None => transport.is_online(functions_url),
    }
}

fn probe_url_reachable(functions_url: &str) -> bool {
    use std::net::ToSocketAddrs;

    let Ok(parsed) = url::Url::parse(functions_url) else {
        return false;
    };
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let port = parsed.port_or_known_default().unwrap_or(443);
    let Ok(addrs) = (host, port).to_socket_addrs() else {
        return false;
    };
    addrs.take(3).any(|addr| {
        std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_secs(2)).is_ok()
    })
}

fn reject_forbidden_secret(value: &str) -> Result<(), String> {
    let lower = value.to_ascii_lowercase();
    if lower.contains("service_role")
        || value.starts_with("ghp_")
        || value.starts_with("github_pat_")
        || value.starts_with("sb_secret_")
    {
        return Err(
            "report upload accepts anon / publishable keys only (never service_role, sb_secret_, or GitHub tokens)"
                .into(),
        );
    }
    if let Some(role) = supabase_jwt_role_claim(value) {
        if role != "anon" {
            return Err(format!(
                "Supabase JWT role must be anon for report upload (got {role})"
            ));
        }
    }
    Ok(())
}

/// Reads the `role` claim from a JWT-shaped Supabase key without signature verification.
fn supabase_jwt_role_claim(token: &str) -> Option<String> {
    use base64::Engine;

    let payload_b64 = token.split('.').nth(1)?;
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(payload_b64)
        .ok()?;
    let value: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    value
        .get("role")
        .and_then(|role| role.as_str())
        .map(str::to_string)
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
    use std::cell::RefCell;
    use std::sync::Arc;

    #[derive(Default)]
    struct FakeTransport {
        online: bool,
        posts: RefCell<Vec<(String, String, String)>>,
        response_status: u16,
        response_body: Option<String>,
        fail: bool,
    }

    impl ReportUploadTransport for FakeTransport {
        fn is_online(&self, _functions_url: &str) -> bool {
            self.online
        }

        fn post_json(
            &self,
            functions_url: &str,
            anon_key: &str,
            wire_json: &str,
        ) -> Result<ReportUploadHttpResponse, String> {
            self.posts.borrow_mut().push((
                functions_url.to_string(),
                anon_key.to_string(),
                wire_json.to_string(),
            ));
            if self.fail {
                return Err("transport failed".into());
            }
            let status = self.response_status;
            let body = self
                .response_body
                .clone()
                .unwrap_or_else(sample_host_cache_body);
            if !(200..300).contains(&status) {
                return Err(ipc_error_for_non_success_http(status, &body));
            }
            Ok(ReportUploadHttpResponse { status, body })
        }
    }

    fn sample_host_cache_body() -> String {
        r#"{
          "ok": true,
          "outcome": "inserted",
          "event_id": "draft-1",
          "fingerprint": "fp-a",
          "occurrence_count": 2,
          "status": "known",
          "remote_ref": "42"
        }"#
        .into()
    }

    fn sent_known() -> ReportUploadSendOutcome {
        ReportUploadSendOutcome::Sent {
            http_status: 200,
            host_cache: parse_host_cache_status_json(&sample_host_cache_body()).unwrap(),
        }
    }

    fn sample_payload() -> ReportUploadPayload {
        ReportUploadPayload::new("draft-1", "fp-a", 2, "{}", "0.0.0", Some("note".into())).unwrap()
    }

    fn sample_config() -> ReportUploadEndpointConfig {
        ReportUploadEndpointConfig::new(
            "http://127.0.0.1:54321/functions/v1/report-intake",
            "eyJhbGciOiJanon.test",
        )
        .unwrap()
    }

    #[test]
    fn happy_path_posts_wire_json_with_anon_key() {
        let transport = FakeTransport {
            online: true,
            response_status: 200,
            ..FakeTransport::default()
        };
        let result = send_report_upload_payload(
            &sample_payload(),
            &sample_config(),
            &ReportUploadGate {
                explicit_send: true,
                online: true,
            },
            &transport,
        )
        .unwrap();

        assert_eq!(result, sent_known());
        assert_eq!(
            result.clone().into_ipc(),
            ReportUploadSendResult::Sent {
                http_status: 200,
                fingerprint: "fp-a".into(),
                cache_status: KnownFingerprintStatus::Known,
                remote_ref: Some("42".into()),
            }
        );
        let posts = transport.posts.borrow();
        assert_eq!(posts.len(), 1);
        assert!(posts[0].0.contains("report-intake"));
        assert_eq!(posts[0].1, "eyJhbGciOiJanon.test");
        assert!(posts[0].2.contains("\"event_id\":\"draft-1\""));
        assert!(posts[0].2.contains("\"fingerprint\":\"fp-a\""));
        assert!(!posts[0].2.to_lowercase().contains("service_role"));
    }

    #[test]
    fn send_then_apply_updates_known_fingerprints() {
        use crate::slices::database::migrations;
        use crate::slices::error_report::host_cache_apply::apply_host_cache_status;
        use crate::slices::error_report::store::get_known_fingerprint;
        use rusqlite::Connection;

        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        migrations::run(&conn).unwrap();

        let transport = FakeTransport {
            online: true,
            response_status: 200,
            ..FakeTransport::default()
        };
        let outcome = send_report_upload_payload(
            &sample_payload(),
            &sample_config(),
            &ReportUploadGate {
                explicit_send: true,
                online: true,
            },
            &transport,
        )
        .unwrap();

        let ReportUploadSendOutcome::Sent { host_cache, .. } = outcome else {
            panic!("expected Sent");
        };
        let applied = apply_host_cache_status(&conn, &host_cache).unwrap();
        assert_eq!(applied.status, KnownFingerprintStatus::Known);
        assert_eq!(applied.remote_ref.as_deref(), Some("42"));
        assert_eq!(
            get_known_fingerprint(&conn, "fp-a")
                .unwrap()
                .unwrap()
                .status,
            KnownFingerprintStatus::Known
        );
    }

    #[test]
    fn happy_path_rejects_invalid_host_cache_body() {
        let transport = FakeTransport {
            online: true,
            response_status: 200,
            response_body: Some(r#"{"ok":true}"#.into()),
            ..FakeTransport::default()
        };
        let err = send_report_upload_payload(
            &sample_payload(),
            &sample_config(),
            &ReportUploadGate {
                explicit_send: true,
                online: true,
            },
            &transport,
        )
        .unwrap_err();
        assert!(err.contains("invalid host-cache status JSON") || err.contains("host-cache"));
    }

    #[test]
    fn idempotent_retry_posts_same_event_id_again() {
        let transport = FakeTransport {
            online: true,
            response_status: 200,
            ..FakeTransport::default()
        };
        let payload = sample_payload();
        let config = sample_config();
        let gate = ReportUploadGate {
            explicit_send: true,
            online: true,
        };
        let first = send_report_upload_payload(&payload, &config, &gate, &transport).unwrap();
        let second = send_report_upload_payload(&payload, &config, &gate, &transport).unwrap();
        assert_eq!(first, second);
        assert_eq!(transport.posts.borrow().len(), 2);
        assert_eq!(transport.posts.borrow()[0].2, transport.posts.borrow()[1].2);
    }

    #[test]
    fn skips_when_send_not_allowed_or_offline() {
        let transport = FakeTransport {
            online: true,
            response_status: 200,
            ..FakeTransport::default()
        };
        let config = sample_config();
        let payload = sample_payload();

        let skipped_auth = send_report_upload_payload(
            &payload,
            &config,
            &ReportUploadGate {
                explicit_send: false,
                online: true,
            },
            &transport,
        )
        .unwrap();
        assert_eq!(
            skipped_auth,
            ReportUploadSendOutcome::Skipped {
                reason: ReportUploadSkipReason::SendNotAllowed
            }
        );

        let skipped_offline = send_report_upload_payload(
            &payload,
            &config,
            &ReportUploadGate {
                explicit_send: true,
                online: false,
            },
            &transport,
        )
        .unwrap();
        assert_eq!(
            skipped_offline,
            ReportUploadSendOutcome::Skipped {
                reason: ReportUploadSkipReason::Offline
            }
        );
        assert!(transport.posts.borrow().is_empty());
        assert_eq!(
            skipped_offline.into_ipc(),
            ReportUploadSendResult::Skipped {
                reason: ReportUploadSkipReason::Offline
            }
        );
    }

    #[test]
    fn rejects_service_role_and_github_tokens_in_config() {
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "service_role_xxx")
                .unwrap_err()
                .contains("service_role")
        );
        assert!(
            ReportUploadEndpointConfig::new(
                "http://localhost/functions/v1/x",
                "sb_secret_deadbeef"
            )
            .unwrap_err()
            .contains("sb_secret_")
        );
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "ghp_notallowed")
                .is_err()
        );
        let service_role_jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig";
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", service_role_jwt)
                .unwrap_err()
                .contains("role must be anon")
        );
        let anon_jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig";
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", anon_jwt).is_ok()
        );
        assert!(
            ReportUploadEndpointConfig::from_supabase_base("http://127.0.0.1:54321", "anon-ok")
                .unwrap()
                .functions_url
                .ends_with(DEFAULT_REPORT_INTAKE_FUNCTION_PATH)
        );
    }

    #[test]
    fn resolve_online_respects_force_offline() {
        let transport = FakeTransport {
            online: true,
            ..FakeTransport::default()
        };
        assert!(!resolve_online_gate(&transport, "http://127.0.0.1:1", Some(true)));
        assert!(resolve_online_gate(&transport, "http://127.0.0.1:1", Some(false)));
        assert!(resolve_online_gate(&transport, "http://127.0.0.1:1", None));
    }

    #[test]
    fn non_success_http_returns_status_only_to_ipc() {
        let secret_body =
            r#"{"error":"unauthorized","password":"hall-secret","detail":"token=leak.me"}"#;
        let transport = FakeTransport {
            online: true,
            response_status: 401,
            response_body: Some(secret_body.into()),
            ..FakeTransport::default()
        };
        let err = send_report_upload_payload(
            &sample_payload(),
            &sample_config(),
            &ReportUploadGate {
                explicit_send: true,
                online: true,
            },
            &transport,
        )
        .unwrap_err();

        assert_eq!(err, "report intake HTTP 401");
        assert!(!err.contains("hall-secret"));
        assert!(!err.contains("leak.me"));
        assert!(!err.contains(secret_body));

        let ipc_only = ipc_error_for_non_success_http(503, secret_body);
        assert_eq!(ipc_only, "report intake HTTP 503");
        assert!(!ipc_only.contains("hall-secret"));
    }

    #[test]
    fn shared_arc_fake_supports_parallel_style_reuse() {
        let transport = Arc::new(FakeTransport {
            online: true,
            response_status: 201,
            ..FakeTransport::default()
        });
        let result = send_report_upload_payload(
            &sample_payload(),
            &sample_config(),
            &ReportUploadGate {
                explicit_send: true,
                online: true,
            },
            transport.as_ref(),
        )
        .unwrap();
        match result {
            ReportUploadSendOutcome::Sent {
                http_status,
                host_cache,
            } => {
                assert_eq!(http_status, 201);
                assert_eq!(host_cache.fingerprint, "fp-a");
                assert_eq!(host_cache.status, KnownFingerprintStatus::Known);
                assert_eq!(host_cache.remote_ref.as_deref(), Some("42"));
                assert_eq!(
                    send_result_from_host_cache(http_status, host_cache.clone()),
                    ReportUploadSendResult::Sent {
                        http_status: 201,
                        fingerprint: "fp-a".into(),
                        cache_status: KnownFingerprintStatus::Known,
                        remote_ref: Some("42".into()),
                    }
                );
            }
            other => panic!("expected Sent, got {other:?}"),
        }
    }
}
