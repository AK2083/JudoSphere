//! Loads host `.env*` files into the process environment for local/dev runs.
//! Existing process variables win — files only fill missing keys.

use std::fs;
use std::path::PathBuf;

const ENV_CANDIDATES: &[&str] = &[
    ".env.local",
    ".env.development",
    ".env",
    "../.env.local",
    "../.env.development",
    "../.env",
];

/// Applies KEY=VALUE pairs from repo `.env*` files when the key is unset.
///
/// Skips empty lines and `#` comments. Does not override variables already in the process.
pub fn load_host_env_files() {
    for relative in ENV_CANDIDATES {
        let path = PathBuf::from(relative);
        if !path.is_file() {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        apply_env_file_contents(&content, |key, value| {
            if std::env::var_os(key).is_none() {
                // SAFETY: called during single-threaded host startup before workers spawn.
                unsafe { std::env::set_var(key, value) };
            }
        });
    }
}

/// Parses dotenv-style content and invokes `on_pair` for each non-empty assignment.
fn apply_env_file_contents(content: &str, mut on_pair: impl FnMut(&str, &str)) {
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((name, value)) = line.split_once('=') else {
            continue;
        };
        let key = name.trim();
        if key.is_empty() {
            continue;
        }
        let value = value.trim().trim_matches('"').trim_matches('\'');
        if value.is_empty() {
            continue;
        }
        on_pair(key, value);
    }
}

/// Test helper: parse pairs from a file path without mutating the process env.
#[cfg(test)]
fn read_env_pairs(path: &std::path::Path) -> Vec<(String, String)> {
    let content = fs::read_to_string(path).unwrap_or_default();
    let mut pairs = Vec::new();
    apply_env_file_contents(&content, |key, value| {
        pairs.push((key.to_string(), value.to_string()));
    });
    pairs
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_env_path(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        std::env::temp_dir().join(format!("judosphere-host-env-{label}-{nanos}.env"))
    }

    #[test]
    fn parses_assignments_and_skips_comments() {
        let path = temp_env_path("parse");
        {
            let mut file = fs::File::create(&path).expect("create");
            writeln!(
                file,
                "# comment\n\nJUDOSPHERE_SUPABASE_URL=http://127.0.0.1:54321\nEMPTY=\nQUOTED=\"abc\"\nBADLINE\nLOG_LEVEL='debug'\n"
            )
            .expect("write");
        }
        let pairs = read_env_pairs(&path);
        let _ = fs::remove_file(&path);
        assert_eq!(
            pairs,
            vec![
                (
                    "JUDOSPHERE_SUPABASE_URL".to_string(),
                    "http://127.0.0.1:54321".to_string()
                ),
                ("QUOTED".to_string(), "abc".to_string()),
                ("LOG_LEVEL".to_string(), "debug".to_string()),
            ]
        );
    }

    #[test]
    fn load_host_env_files_is_idempotent_smoke() {
        // Must not panic when candidate files are missing or present.
        load_host_env_files();
    }
}
