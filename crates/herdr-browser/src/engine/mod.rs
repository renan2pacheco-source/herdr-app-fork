use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[cfg(feature = "webkit")]
pub mod webkit;

fn default_scale() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TabInfo {
    pub id: String,
    pub profile_id: String,
    pub url: String,
    pub title: String,
    pub can_go_back: bool,
    pub can_go_forward: bool,
    pub is_loading: bool,
    #[serde(default)]
    pub active: bool,
    pub zoom: f64,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub phys_width: u32,
    #[serde(default)]
    pub phys_height: u32,
    #[serde(default = "default_scale")]
    pub scale: f64,
    pub shm_path: String,
    pub frame_seq: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "state", content = "error", rename_all = "snake_case")]
pub enum LoadState {
    Idle,
    Started,
    Redirected,
    Committed,
    Finished,
    Failed(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DialogInfo {
    pub tab_id: String,
    pub kind: String,
    pub message: String,
    pub default_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapshotOptions {
    pub interactive: bool,
    pub delta: bool,
    pub full: bool,
    pub selector: Option<String>,
    pub depth: Option<usize>,
    pub compact: bool,
    pub urls: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapshotResult {
    pub url: String,
    pub title: String,
    pub delta: bool,
    pub unchanged: bool,
    pub content: String,
    pub refs_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FindStatus {
    pub query: String,
    pub active_match: u32,
    pub total_matches: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViewportSpec {
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_scale")]
    pub scale: f64,
    pub mobile: bool,
}

/// Computes line-level delta against the previous baseline for `snapshot --delta`.
pub struct DeltaTracker {
    baselines: HashMap<String, (String, String, Vec<String>)>,
}

impl Default for DeltaTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl DeltaTracker {
    pub fn new() -> Self {
        Self {
            baselines: HashMap::new(),
        }
    }

    pub fn compute(
        &mut self,
        tab_id: &str,
        url: &str,
        flags_key: &str,
        lines: &[String],
        force_full: bool,
    ) -> (bool, String) {
        if force_full {
            self.baselines.insert(
                tab_id.to_owned(),
                (url.to_owned(), flags_key.to_owned(), lines.to_vec()),
            );
            return (false, lines.join("\n"));
        }
        let Some((prev_url, prev_key, prev_lines)) = self.baselines.get(tab_id) else {
            self.baselines.insert(
                tab_id.to_owned(),
                (url.to_owned(), flags_key.to_owned(), lines.to_vec()),
            );
            return (false, lines.join("\n"));
        };
        if prev_url != url || prev_key != flags_key {
            self.baselines.insert(
                tab_id.to_owned(),
                (url.to_owned(), flags_key.to_owned(), lines.to_vec()),
            );
            return (false, lines.join("\n"));
        }
        if prev_lines == lines {
            return (true, "no change".to_owned());
        }
        let mut diff = Vec::new();
        let max_len = prev_lines.len().max(lines.len());
        for i in 0..max_len {
            let a = prev_lines.get(i);
            let b = lines.get(i);
            if a != b {
                match b {
                    Some(line) => diff.push(format!("L{}: {}", i + 1, line)),
                    None => diff.push(format!("L{}: (removed)", i + 1)),
                }
            }
        }
        // If >60% changed, send the full tree instead.
        if diff.len() * 5 > max_len * 3 {
            self.baselines.insert(
                tab_id.to_owned(),
                (url.to_owned(), flags_key.to_owned(), lines.to_vec()),
            );
            return (false, lines.join("\n"));
        }
        self.baselines.insert(
            tab_id.to_owned(),
            (url.to_owned(), flags_key.to_owned(), lines.to_vec()),
        );
        (false, diff.join("\n"))
    }

    pub fn invalidate(&mut self, tab_id: &str) {
        self.baselines.remove(tab_id);
    }
}

/// Pluggable non-Chromium browser engine contract (WebKitGTK default, Servo optional).
pub trait BrowserEngine {
    fn create_tab(&mut self, profile_id: &str, url: &str) -> Result<TabInfo>;
    fn close_tab(&mut self, tab_id: &str) -> Result<()>;
    fn activate_tab(&mut self, tab_id: &str) -> Result<TabInfo>;
    fn list_tabs(&self) -> Vec<TabInfo>;
    fn goto(&mut self, tab_id: &str, url: &str) -> Result<()>;
    fn back(&mut self, tab_id: &str) -> Result<()>;
    fn forward(&mut self, tab_id: &str) -> Result<()>;
    fn reload(&mut self, tab_id: &str, bypass_cache: bool) -> Result<()>;
    fn stop_loading(&mut self, tab_id: &str) -> Result<()>;
    fn set_zoom(&mut self, tab_id: &str, zoom: f64) -> Result<()>;
    fn set_viewport(&mut self, tab_id: &str, spec: ViewportSpec) -> Result<()>;
    fn set_appearance(&mut self, appearance: &str) -> Result<()>;
    fn open_devtools(&mut self, tab_id: &str) -> Result<()>;
    fn find(&mut self, tab_id: &str, query: &str, forward: bool) -> Result<FindStatus>;
    fn clear_find(&mut self, tab_id: &str) -> Result<()>;
    fn eval_js(&mut self, tab_id: &str, expr: &str) -> Result<serde_json::Value>;
    fn mouse_event(&mut self, tab_id: &str, kind: &str, x: f64, y: f64, button: u32) -> Result<()>;
    fn scroll_event(&mut self, tab_id: &str, x: f64, y: f64, dx: f64, dy: f64) -> Result<()>;
    fn key_event(&mut self, tab_id: &str, kind: &str, key: &str, mods: u32) -> Result<()>;
    fn pump_events(&mut self);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delta_tracker_reports_unchanged_and_small_diffs() {
        let mut dt = DeltaTracker::new();
        let a = vec!["[e1] button \"Go\"".into(), "[e2] input".into(), "[e3] link".into()];
        let (unchanged, _) = dt.compute("t1", "https://a.test", "i=1", &a, false);
        assert!(!unchanged);
        let (unchanged, msg) = dt.compute("t1", "https://a.test", "i=1", &a, false);
        assert!(unchanged);
        assert_eq!(msg, "no change");

        let b = vec!["[e1] button \"Go\"".into(), "[e2] input val=\"hi\"".into(), "[e3] link".into()];
        let (unchanged, diff) = dt.compute("t1", "https://a.test", "i=1", &b, false);
        assert!(!unchanged);
        assert!(diff.contains("L2: [e2] input val=\"hi\""));

        // URL change invalidates baseline and emits full tree.
        let (unchanged, full) = dt.compute("t1", "https://b.test", "i=1", &b, false);
        assert!(!unchanged);
        assert!(!full.starts_with("L2:"));
        assert!(full.contains("[e1] button \"Go\""));
    }
}
