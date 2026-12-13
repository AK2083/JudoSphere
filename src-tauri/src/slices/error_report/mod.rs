//! Offline error/report SQLite state (events, gates, known fingerprints, drafts).

pub mod commands;
pub mod fingerprint;
pub mod host_cache_apply;
pub mod host_cache_refresh;
pub mod log_excerpt;
pub mod preprocess;
pub mod retention;
pub mod store;
pub mod types;
pub mod upload_adapter;
pub mod upload_contract;
pub mod upload_send;

#[cfg(test)]
mod host_cache_sync_tests;
#[cfg(test)]
mod pipeline_tests;

pub use log_excerpt::sanitize_attached_log_excerpt;
