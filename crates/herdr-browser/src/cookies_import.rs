use anyhow::{Context, Result};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ImportedCookie {
    pub host: String,
    pub name: String,
    pub value: String,
    pub path: String,
    pub expires_unix: i64,
    pub secure: bool,
    pub http_only: bool,
}

/// Discover Firefox profiles on Linux (`~/.mozilla/firefox/*/cookies.sqlite`).
pub fn find_firefox_cookie_dbs() -> Vec<(String, PathBuf)> {
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else {
        return Vec::new();
    };
    let root = home.join(".mozilla/firefox");
    let Ok(entries) = std::fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            let db = p.join("cookies.sqlite");
            if db.is_file() {
                let label = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("firefox")
                    .to_owned();
                out.push((label, db));
            }
        }
    }
    out
}

/// Read cookies from a Firefox `cookies.sqlite` file (copying to temp first if locked).
pub fn read_firefox_cookies(db_path: &Path, domain_filter: Option<&str>) -> Result<Vec<ImportedCookie>> {
    let tmp = tempfile::NamedTempFile::new()?;
    std::fs::copy(db_path, tmp.path())
        .with_context(|| format!("copying {}", db_path.display()))?;
    let conn = Connection::open(tmp.path())?;
    let mut stmt = conn.prepare(
        "SELECT host, name, value, path, expiry, isSecure, isHttpOnly FROM moz_cookies",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(ImportedCookie {
            host: row.get(0)?,
            name: row.get(1)?,
            value: row.get(2)?,
            path: row.get(3)?,
            expires_unix: row.get(4)?,
            secure: row.get::<_, i64>(5)? != 0,
            http_only: row.get::<_, i64>(6)? != 0,
        })
    })?;
    let mut out = Vec::new();
    for item in rows {
        let c = item?;
        if let Some(filter) = domain_filter
            && !filter.is_empty()
            && !domain_matches(&c.host, filter)
        {
            continue;
        }
        out.push(c);
    }
    Ok(out)
}

/// Parse Netscape `cookies.txt` format.
pub fn parse_netscape_cookies(content: &str, domain_filter: Option<&str>) -> Vec<ImportedCookie> {
    let mut out = Vec::new();
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || (line.starts_with('#') && !line.starts_with("#HttpOnly_")) {
            continue;
        }
        let (http_only, clean) = if let Some(rest) = line.strip_prefix("#HttpOnly_") {
            (true, rest)
        } else {
            (false, line)
        };
        let parts: Vec<&str> = clean.split('\t').collect();
        if parts.len() < 7 {
            continue;
        }
        let host = parts[0].to_owned();
        if let Some(filter) = domain_filter
            && !filter.is_empty()
            && !domain_matches(&host, filter)
        {
            continue;
        }
        out.push(ImportedCookie {
            host,
            path: parts[2].to_owned(),
            secure: parts[3].eq_ignore_ascii_case("TRUE"),
            expires_unix: parts[4].parse().unwrap_or(0),
            name: parts[5].to_owned(),
            value: parts[6].to_owned(),
            http_only,
        });
    }
    out
}

fn domain_matches(host: &str, filter: &str) -> bool {
    let host = host.trim_start_matches('.').to_ascii_lowercase();
    let filter = filter.trim_start_matches('.').to_ascii_lowercase();
    host == filter || host.strip_suffix(&filter).is_some_and(|prefix| prefix.ends_with('.'))
}

pub fn validate_cookie(cookie: &ImportedCookie) -> bool {
    let host = cookie.host.trim_start_matches('.');
    !host.is_empty()
        && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        && cookie.path.starts_with('/')
        && !cookie.path.contains(['\n', '\r', '\0'])
        && !cookie.name.is_empty()
        && !cookie.name.contains(['\n', '\r', '\0', ';', '='])
        && !cookie.value.contains(['\n', '\r', '\0', ';'])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_netscape_cookies_and_filters_domain() {
        let sample = "# Netscape HTTP Cookie File\n\
            .example.com\tTRUE\t/\tTRUE\t1893456000\tsid\tabc123\n\
            #HttpOnly_.other.org\tTRUE\t/\tFALSE\t1893456000\ttok\txyz\n";
        let all = parse_netscape_cookies(sample, None);
        assert_eq!(all.len(), 2);
        assert!(!all[0].http_only);
        assert!(all[1].http_only);
        let filtered = parse_netscape_cookies(sample, Some("example.com"));
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].name, "sid");
    }

    #[test]
    fn domain_filter_is_label_bounded_and_cookie_fields_validated() {
        assert!(!domain_matches("notexample.com", "example.com"));
        assert!(domain_matches(".sub.example.com", "example.com"));
        let cookie = ImportedCookie {
            host: "example.com".into(), name: "sid".into(), value: "v".into(),
            path: "/".into(), expires_unix: 0, secure: false, http_only: false,
        };
        assert!(validate_cookie(&cookie));
        let mut bad = cookie;
        bad.path = "relative".into();
        assert!(!validate_cookie(&bad));
    }

    #[test]
    fn reads_firefox_cookies_from_sqlite_with_domain_filter() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("cookies.sqlite");
        {
            let conn = rusqlite::Connection::open(&db).unwrap();
            conn.execute_batch(
                "CREATE TABLE moz_cookies (host TEXT, name TEXT, value TEXT, path TEXT, expiry INTEGER, isSecure INTEGER, isHttpOnly INTEGER);",
            )
            .unwrap();
            conn.execute(
                "INSERT INTO moz_cookies VALUES \
                 ('.example.com', 'session', 'abc', '/', 0, 1, 0), \
                 ('example.com', 'old', 'xyz', '/', 1000, 0, 1), \
                 ('other.org', 'tok', 'q', '/', 0, 0, 0)",
                [],
            )
            .unwrap();
        }
        let all = read_firefox_cookies(&db, None).unwrap();
        assert_eq!(all.len(), 3);
        let filtered = read_firefox_cookies(&db, Some("example.com")).unwrap();
        assert_eq!(filtered.len(), 2);
        assert!(filtered.iter().any(|c| c.name == "session" && c.expires_unix == 0 && c.secure));
        assert!(filtered.iter().any(|c| c.name == "old" && c.http_only));
    }
}
