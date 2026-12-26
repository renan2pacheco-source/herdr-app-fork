use anyhow::{Context, Result};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BrowserProfile {
    pub id: String,
    pub name: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HistoryEntry {
    pub id: i64,
    pub profile_id: String,
    pub url: String,
    pub title: String,
    pub visited_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct UserExtension {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub enabled: bool,
    pub script_path: String,
    pub run_at: String,
    pub matches: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrowserSettings {
    pub home_page: String,
    pub default_profile: String,
    pub appearance: String, // "system" | "light" | "dark"
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<String>,
}

impl Default for BrowserSettings {
    fn default() -> Self {
        Self {
            home_page: "https://www.google.com".to_owned(),
            default_profile: "default".to_owned(),
            appearance: "system".to_owned(),
            engine: None,
        }
    }
}

pub struct BrowserStore {
    conn: Connection,
    base_dir: PathBuf,
}

impl BrowserStore {
    pub fn open(base_dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(base_dir)?;
        let db_path = base_dir.join("browser.sqlite3");
        let conn = Connection::open(&db_path)
            .with_context(|| format!("opening browser db {}", db_path.display()))?;
        let store = Self {
            conn,
            base_dir: base_dir.to_path_buf(),
        };
        store.migrate()?;
        Ok(store)
    }

    pub fn profile_data_dir(&self, profile_id: &str) -> PathBuf {
        self.base_dir.join("profiles").join(profile_id)
    }

    pub fn profile_exists(&self, id: &str) -> Result<bool> {
        let mut stmt = self
            .conn
            .prepare("SELECT 1 FROM profiles WHERE id = ?1")?;
        let exists = stmt.exists(params![id])?;
        Ok(exists)
    }

    fn migrate(&self) -> Result<()> {
        self.conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS profiles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id TEXT NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                visited_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_history_profile_time ON history(profile_id, visited_at DESC);
            CREATE TABLE IF NOT EXISTS extensions (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                name TEXT NOT NULL,
                version TEXT NOT NULL,
                description TEXT NOT NULL,
                enabled INTEGER NOT NULL,
                script_path TEXT NOT NULL,
                run_at TEXT NOT NULL,
                matches_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            ",
        )?;
        let now = now_unix();
        self.conn.execute(
            "INSERT OR IGNORE INTO profiles (id, name, created_at) VALUES (?1, ?2, ?3)",
            params!["default", "Padrão", now],
        )?;
        Ok(())
    }

    pub fn list_profiles(&self) -> Result<Vec<BrowserProfile>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, created_at FROM profiles ORDER BY created_at ASC")?;
        let rows = stmt.query_map([], |row| {
            Ok(BrowserProfile {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn create_profile(&self, id: &str, name: &str) -> Result<BrowserProfile> {
        anyhow::ensure!(is_valid_profile_id(id), "invalid profile id");
        let clean_id = id.to_owned();
        let now = now_unix();
        self.conn.execute(
            "INSERT INTO profiles (id, name, created_at) VALUES (?1, ?2, ?3)",
            params![clean_id, name, now],
        )?;
        std::fs::create_dir_all(self.profile_data_dir(&clean_id))?;
        Ok(BrowserProfile {
            id: clean_id,
            name: name.to_owned(),
            created_at: now,
        })
    }

    pub fn delete_profile(&self, id: &str) -> Result<()> {
        anyhow::ensure!(is_valid_profile_id(id), "invalid profile id");
        anyhow::ensure!(id != "default", "cannot delete default profile");
        self.conn
            .execute("DELETE FROM profiles WHERE id = ?1", params![id])?;
        self.conn
            .execute("DELETE FROM history WHERE profile_id = ?1", params![id])?;
        self.conn
            .execute("DELETE FROM extensions WHERE profile_id = ?1", params![id])?;
        let dir = self.profile_data_dir(id);
        if dir.is_dir() {
            std::fs::remove_dir_all(&dir)?;
        }
        Ok(())
    }

    pub fn record_history(&self, profile_id: &str, url: &str, title: &str) -> Result<()> {
        if url.is_empty() || url.starts_with("about:") || url.starts_with("data:") {
            return Ok(());
        }
        self.conn.execute(
            "INSERT INTO history (profile_id, url, title, visited_at) VALUES (?1, ?2, ?3, ?4)",
            params![profile_id, url, title, now_unix()],
        )?;
        Ok(())
    }

    pub fn search_history(
        &self,
        profile_id: &str,
        query: &str,
        limit: usize,
    ) -> Result<Vec<HistoryEntry>> {
        let escaped = query
            .trim()
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        let pattern = format!("%{escaped}%");
        let mut stmt = self.conn.prepare(
            "SELECT id, profile_id, url, title, visited_at
             FROM history
             WHERE profile_id = ?1 AND (url LIKE ?2 ESCAPE '\\' OR title LIKE ?2 ESCAPE '\\')
             ORDER BY visited_at DESC
             LIMIT ?3",
        )?;
        let rows = stmt.query_map(params![profile_id, pattern, limit as i64], |row| {
            Ok(HistoryEntry {
                id: row.get(0)?,
                profile_id: row.get(1)?,
                url: row.get(2)?,
                title: row.get(3)?,
                visited_at: row.get(4)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn clear_history(&self, profile_id: &str) -> Result<()> {
        self.conn.execute(
            "DELETE FROM history WHERE profile_id = ?1",
            params![profile_id],
        )?;
        Ok(())
    }

    pub fn list_extensions(&self, profile_id: &str) -> Result<Vec<UserExtension>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, profile_id, name, version, description, enabled, script_path, run_at, matches_json
             FROM extensions WHERE profile_id = ?1 ORDER BY name ASC",
        )?;
        let rows = stmt.query_map(params![profile_id], |row| {
            let matches_json: String = row.get(8)?;
            let matches = serde_json::from_str(&matches_json).unwrap_or_default();
            Ok(UserExtension {
                id: row.get(0)?,
                profile_id: row.get(1)?,
                name: row.get(2)?,
                version: row.get(3)?,
                description: row.get(4)?,
                enabled: row.get::<_, i64>(5)? != 0,
                script_path: row.get(6)?,
                run_at: row.get(7)?,
                matches,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(Into::into)
    }

    pub fn upsert_extension(&self, ext: &UserExtension) -> Result<()> {
        anyhow::ensure!(!ext.matches.is_empty(), "extension requires explicit URL scope");
        anyhow::ensure!(ext.matches.iter().all(|m| m != "<all_urls>" && (m.starts_with("https://") || m.starts_with("http://"))), "extension URL scope must be explicit http(s)");
        anyhow::ensure!(Path::new(&ext.script_path).is_file(), "extension script file not found");
        let matches_json = serde_json::to_string(&ext.matches)?;
        self.conn.execute(
            "INSERT INTO extensions (id, profile_id, name, version, description, enabled, script_path, run_at, matches_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               version = excluded.version,
               description = excluded.description,
               enabled = excluded.enabled,
               script_path = excluded.script_path,
               run_at = excluded.run_at,
               matches_json = excluded.matches_json",
            params![
                ext.id,
                ext.profile_id,
                ext.name,
                ext.version,
                ext.description,
                i64::from(ext.enabled),
                ext.script_path,
                ext.run_at,
                matches_json
            ],
        )?;
        Ok(())
    }

    pub fn set_extension_enabled(&self, id: &str, enabled: bool) -> Result<()> {
        self.conn.execute(
            "UPDATE extensions SET enabled = ?2 WHERE id = ?1",
            params![id, i64::from(enabled)],
        )?;
        Ok(())
    }

    pub fn get_settings(&self) -> Result<BrowserSettings> {
        let mut stmt = self
            .conn
            .prepare("SELECT value FROM settings WHERE key = 'app'")?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            let raw: String = row.get(0)?;
            if let Ok(parsed) = serde_json::from_str::<BrowserSettings>(&raw) {
                return Ok(parsed);
            }
        }
        Ok(BrowserSettings::default())
    }

    pub fn save_settings(&self, settings: &BrowserSettings) -> Result<()> {
        let raw = serde_json::to_string(settings)?;
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES ('app', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![raw],
        )?;
        Ok(())
    }
}

pub fn is_valid_profile_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub fn default_state_dir() -> PathBuf {
    std::env::var_os("XDG_STATE_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/state")))
        .unwrap_or_else(std::env::temp_dir)
        .join("herdr-browser")
}

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profiles_history_and_settings_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let store = BrowserStore::open(tmp.path()).unwrap();
        assert_eq!(store.list_profiles().unwrap().len(), 1);
        store.create_profile("work", "Trabalho").unwrap();
        assert_eq!(store.list_profiles().unwrap().len(), 2);

        store
            .record_history("work", "https://example.com", "Example")
            .unwrap();
        let found = store.search_history("work", "example", 10).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].title, "Example");

        let mut cfg = store.get_settings().unwrap();
        cfg.appearance = "dark".to_owned();
        store.save_settings(&cfg).unwrap();
        assert_eq!(store.get_settings().unwrap().appearance, "dark");
    }

    #[test]
    fn settings_engine_is_optional_legacy_compatible_and_round_trips() {
        let legacy = r#"{"home_page":"https://example.com","default_profile":"default","appearance":"dark"}"#;
        let parsed: BrowserSettings = serde_json::from_str(legacy).unwrap();
        assert_eq!(parsed.engine, None);

        let mut cfg = BrowserSettings::default();
        assert_eq!(cfg.engine, None);
        let none_raw = serde_json::to_string(&cfg).unwrap();
        assert!(!none_raw.contains("engine"));

        cfg.engine = Some("webkit".to_owned());
        let raw = serde_json::to_string(&cfg).unwrap();
        assert!(raw.contains("\"engine\":\"webkit\""));
        let back: BrowserSettings = serde_json::from_str(&raw).unwrap();
        assert_eq!(back.engine.as_deref(), Some("webkit"));
    }

    #[test]
    fn extensions_require_existing_script_and_explicit_scope() {
        let tmp = tempfile::tempdir().unwrap();
        let store = BrowserStore::open(tmp.path()).unwrap();
        let script = tmp.path().join("userscript.js");
        std::fs::write(&script, "/* userscript */").unwrap();
        let ext = UserExtension {
            id: "x".into(), profile_id: "default".into(), name: "x".into(),
            version: "1".into(), description: "".into(), enabled: true,
            script_path: script.to_string_lossy().into(), run_at: "document_end".into(),
            matches: vec!["<all_urls>".into()],
        };
        assert!(store.upsert_extension(&ext).is_err());
        let mut scoped = ext;
        scoped.matches = vec!["https://example.com/*".into()];
        store.upsert_extension(&scoped).unwrap();
        assert_eq!(store.list_extensions("default").unwrap().len(), 1);
    }

    #[test]
    fn history_search_treats_wildcards_literally() {
        let tmp = tempfile::tempdir().unwrap();
        let store = BrowserStore::open(tmp.path()).unwrap();
        store.record_history("work", "https://example.com/100%_x", "pct").unwrap();
        store.record_history("work", "https://example.com/1000x", "other").unwrap();
        let found = store.search_history("work", "100%_", 10).unwrap();
        assert_eq!(found.len(), 1);
        assert!(found[0].url.contains("100%_x"));
    }

    #[test]
    fn delete_profile_cascades_rows_and_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let store = BrowserStore::open(tmp.path()).unwrap();
        store.create_profile("gone", "Gone").unwrap();
        store.record_history("gone", "https://example.com/", "gone").unwrap();
        store.conn.execute(
            "INSERT INTO extensions (id, profile_id, name, version, description, enabled, script_path, run_at, matches_json) VALUES ('e1', 'gone', 'x', '1', '', 1, '/tmp/x.js', 'document_end', '[]')",
            [],
        ).unwrap();
        let dir = store.profile_data_dir("gone");
        assert!(dir.is_dir());
        store.delete_profile("gone").unwrap();
        assert!(!store.profile_exists("gone").unwrap());
        assert!(store.search_history("gone", "example", 10).unwrap().is_empty());
        assert_eq!(store.list_extensions("gone").unwrap().len(), 0);
        assert!(!dir.exists());
    }

    #[test]
    fn create_profile_rejects_traversal_ids() {
        let tmp = tempfile::tempdir().unwrap();
        let store = BrowserStore::open(tmp.path()).unwrap();
        assert!(store.create_profile("../evil", "Evil").is_err());
        assert!(store.create_profile("a/b", "Slash").is_err());
        assert!(store.create_profile("", "Empty").is_err());
    }
}
