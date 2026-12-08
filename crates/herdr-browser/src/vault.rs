use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedCredential {
    pub origin: String,
    pub username: String,
    pub password: String,
}

/// Store a credential in the Linux Secret Service (`org.freedesktop.secrets`) via `oo7`.
pub fn save_credential(origin: &str, username: &str, password: &str) -> Result<()> {
    anyhow::ensure!(!origin.trim().is_empty(), "origin required");
    anyhow::ensure!(!password.is_empty(), "password required");
    futures_lite::future::block_on(async {
        let keyring = oo7::Keyring::new().await?;
        let mut attrs = HashMap::new();
        attrs.insert("application", "herdr-browser");
        attrs.insert("origin", origin);
        attrs.insert("username", username);
        let label = format!("Herdr Browser — {origin} ({username})");
        keyring.create_item(&label, &attrs, password.as_bytes(), true).await?;
        Ok(())
    })
}

/// Look up saved credentials for a given origin.
pub fn find_credentials(origin: &str) -> Result<Vec<SavedCredential>> {
    anyhow::ensure!(!origin.trim().is_empty(), "origin required");
    futures_lite::future::block_on(async {
        let keyring = oo7::Keyring::new().await?;
        let mut attrs = HashMap::new();
        attrs.insert("application", "herdr-browser");
        attrs.insert("origin", origin);
        let items = keyring.search_items(&attrs).await?;
        let mut out = Vec::new();
        for item in items {
            let item_attrs = item.attributes().await?;
            let secret = item.secret().await?;
            let password = String::from_utf8_lossy(secret.as_bytes()).into_owned();
            let username = item_attrs
                .get("username")
                .cloned()
                .unwrap_or_default();
            out.push(SavedCredential {
                origin: origin.to_owned(),
                username,
                password,
            });
        }
        Ok(out)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // Validation must fail before any Secret Service access, so these run
    // without a keyring.
    #[test]
    fn save_rejects_empty_origin_or_password() {
        assert!(save_credential("", "user", "secret").is_err());
        assert!(save_credential("  ", "user", "secret").is_err());
        assert!(save_credential("https://example.com", "user", "").is_err());
    }

    #[test]
    fn find_rejects_empty_origin() {
        assert!(find_credentials("").is_err());
        assert!(find_credentials("   ").is_err());
    }

    #[test]
    fn saved_credential_roundtrips_through_json() {
        let cred = SavedCredential {
            origin: "https://example.com".into(),
            username: "user@example.com".into(),
            password: "päss\nword".into(),
        };
        let json = serde_json::to_string(&cred).unwrap();
        let back: SavedCredential = serde_json::from_str(&json).unwrap();
        assert_eq!(back.origin, cred.origin);
        assert_eq!(back.username, cred.username);
        assert_eq!(back.password, cred.password);
    }
}
