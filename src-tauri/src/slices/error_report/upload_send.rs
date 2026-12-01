//! Gated report upload to a Supabase Edge Function (anon key only).
//!
//! Upload runs only on an explicit send when the host appears online.
//! Never embeds or accepts service-role / GitHub tokens.

use serde::{Deserialize, Serialize};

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

/// Outcome of a gated send attempt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum ReportUploadSendResult {
    /// HTTP POST completed (idempotent retries of the same `event_id` are allowed).
    #[serde(rename_all = "camelCase")]
    Sent { http_status: u16 },
    #[serde(rename_all = "camelCase")]
    Skipped { reason: ReportUploadSkipReason },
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
            return Err(format!("report intake HTTP {status}: {body}"));
        }
        Ok(ReportUploadHttpResponse { status, body })
    }
}

/// Sends one prepared payload when the gate allows it.
///
/// Idempotent retries: the same `event_id` / fingerprint may be POSTed again safely.
pub fn send_report_upload_payload<T: ReportUploadTransport + ?Sized>(
    payload: &ReportUploadPayload,
    config: &ReportUploadEndpointConfig,
    gate: &ReportUploadGate,
    transport: &T,
) -> Result<ReportUploadSendResult, String> {
    if !gate.explicit_send {
        return Ok(ReportUploadSendResult::Skipped {
            reason: ReportUploadSkipReason::SendNotAllowed,
        });
    }
    if !gate.online {
        return Ok(ReportUploadSendResult::Skipped {
            reason: ReportUploadSkipReason::Offline,
        });
    }

    reject_forbidden_secret(&config.anon_key)?;
    let wire = payload.to_wire_json()?;
    let response = transport.post_json(&config.functions_url, &config.anon_key, &wire)?;
    Ok(ReportUploadSendResult::Sent {
        http_status: response.status,
    })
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
    {
        return Err(
            "service_role and GitHub tokens must not be used for report upload (anon key only)"
                .into(),
        );
    }
    Ok(())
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
            Ok(ReportUploadHttpResponse {
                status: self.response_status,
                body: r#"{"ok":true}"#.into(),
            })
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

        assert_eq!(result, ReportUploadSendResult::Sent { http_status: 200 });
        let posts = transport.posts.borrow();
        assert_eq!(posts.len(), 1);
        assert!(posts[0].0.contains("report-intake"));
        assert_eq!(posts[0].1, "eyJhbGciOiJanon.test");
        assert!(posts[0].2.contains("\"event_id\":\"draft-1\""));
        assert!(posts[0].2.contains("\"fingerprint\":\"fp-a\""));
        assert!(!posts[0].2.to_lowercase().contains("service_role"));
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
            ReportUploadSendResult::Skipped {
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
            ReportUploadSendResult::Skipped {
                reason: ReportUploadSkipReason::Offline
            }
        );
        assert!(transport.posts.borrow().is_empty());
    }

    #[test]
    fn rejects_service_role_and_github_tokens_in_config() {
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "service_role_xxx")
                .unwrap_err()
                .contains("service_role")
        );
        assert!(
            ReportUploadEndpointConfig::new("http://localhost/functions/v1/x", "ghp_notallowed")
                .is_err()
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
        assert_eq!(result, ReportUploadSendResult::Sent { http_status: 201 });
    }
}
