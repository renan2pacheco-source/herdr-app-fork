use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};

const SUPPORTED_IDS: &[&str] = &["webkit", "servo", "cef"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EngineKind {
    WebKit,
    Servo,
    Cef,
}

impl EngineKind {
    pub fn parse(input: &str) -> Result<EngineKind> {
        let normalized = input.trim().to_ascii_lowercase();
        match normalized.as_str() {
            "webkit" | "webkitgtk" => Ok(EngineKind::WebKit),
            "servo" => Ok(EngineKind::Servo),
            "cef" | "chromium" => Ok(EngineKind::Cef),
            other => bail!(
                "engine desconhecido: {other:?}; ids suportados: {}",
                SUPPORTED_IDS.join(", ")
            ),
        }
    }

    pub fn id(&self) -> &'static str {
        match self {
            EngineKind::WebKit => "webkit",
            EngineKind::Servo => "servo",
            EngineKind::Cef => "cef",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            EngineKind::WebKit => "WebKitGTK",
            EngineKind::Servo => "Servo",
            EngineKind::Cef => "CEF (Chromium embed)",
        }
    }

    pub fn is_available(&self) -> bool {
        match self {
            // O bin/daemon herdr-browser só é construído com a feature webkit
            // (usa WebKitEngine diretamente). Em builds --no-default-features
            // apenas a lib é compilada para testes e o WebKit não está presente;
            // não reportamos disponibilidade falsa nesse caso.
            EngineKind::WebKit => cfg!(feature = "webkit"),
            // Ainda não integrados: sem construtor neste build. Os ids existem
            // apenas para rejeição explícita e capability report honesto.
            EngineKind::Servo | EngineKind::Cef => false,
        }
    }

    pub fn unavailable_reason(&self) -> Option<&'static str> {
        if self.is_available() {
            return None;
        }
        Some(match self {
            EngineKind::WebKit => {
                "build sem a feature 'webkit': bindings WebKitGTK não compilados; o daemon herdr-browser requer webkit"
            }
            EngineKind::Servo => {
                "engine Servo ainda não integrado; ver docs/qa/browser-engine-migration-plan.md"
            }
            EngineKind::Cef => {
                "engine CEF ainda não integrado; ver docs/qa/browser-engine-migration-plan.md"
            }
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineInfo {
    pub id: String,
    pub display_name: String,
    pub available: bool,
    pub active: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FallbackNotice {
    pub requested: String,
    pub active: String,
    pub reason: String,
    pub explicit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineCapabilities {
    pub active: String,
    pub requested: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fallback: Option<FallbackNotice>,
    pub engines: Vec<EngineInfo>,
}

fn default_engine() -> Result<EngineKind> {
    let webkit = EngineKind::WebKit;
    if webkit.is_available() {
        Ok(webkit)
    } else {
        bail!(
            "nenhum engine de navegador disponível: WebKit não compilado (feature 'webkit' ausente) e Servo/CEF não integrados"
        )
    }
}

/// Caminho estrito de escrita (settings.set): rejeita engine inválido ou
/// indisponível sem persistir nem aplicar parcialmente. `None` = default.
pub fn resolve_requested(configured: Option<&str>) -> Result<EngineKind> {
    let Some(raw) = configured.map(str::trim).filter(|s| !s.is_empty()) else {
        return default_engine();
    };
    let kind = EngineKind::parse(raw)?;
    if kind.is_available() {
        return Ok(kind);
    }
    let available: Vec<&'static str> = [EngineKind::WebKit, EngineKind::Servo, EngineKind::Cef]
        .into_iter()
        .filter(|k| k.is_available())
        .map(|k| k.id())
        .collect();
    let reason = kind.unavailable_reason().unwrap_or("indisponível");
    let list = if available.is_empty() {
        "(nenhum)".to_string()
    } else {
        available.join(", ")
    };
    bail!(
        "engine '{}' não disponível neste build ({reason}); disponíveis: {list}",
        kind.id()
    );
}

/// Caminho de leitura/startup: valor já persistido de fonte legada/externa e
/// indisponível cai para o default com aviso explícito, sem reescrever a
/// preferência. Só faz fallback se o default (WebKit) estiver compilado.
pub fn resolve_for_startup(
    configured: Option<&str>,
) -> Result<(EngineKind, Option<FallbackNotice>)> {
    match resolve_requested(configured) {
        Ok(kind) => Ok((kind, None)),
        Err(err) => {
            let fallback = EngineKind::WebKit;
            if !fallback.is_available() {
                return Err(err);
            }
            let requested = configured
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| fallback.id().to_string());
            Ok((
                fallback,
                Some(FallbackNotice {
                    requested,
                    active: fallback.id().to_string(),
                    reason: format!("{err:#}"),
                    explicit: true,
                }),
            ))
        }
    }
}

pub fn capability_report(configured: Option<&str>, active: EngineKind) -> EngineCapabilities {
    let engines = [EngineKind::WebKit, EngineKind::Servo, EngineKind::Cef]
        .into_iter()
        .map(|k| EngineInfo {
            id: k.id().to_string(),
            display_name: k.display_name().to_string(),
            available: k.is_available(),
            active: k == active,
            reason: k.unavailable_reason().map(|r| r.to_string()),
        })
        .collect();

    let fallback = resolve_for_startup(configured)
        .ok()
        .and_then(|(_, notice)| notice);

    EngineCapabilities {
        active: active.id().to_string(),
        requested: configured.map(|s| s.to_string()),
        fallback,
        engines,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_normalizes_case_whitespace_and_aliases() {
        assert_eq!(EngineKind::parse("webkit").unwrap(), EngineKind::WebKit);
        assert_eq!(EngineKind::parse("  WebKit ").unwrap(), EngineKind::WebKit);
        assert_eq!(EngineKind::parse("WEBKITGTK").unwrap(), EngineKind::WebKit);
        assert_eq!(EngineKind::parse("servo").unwrap(), EngineKind::Servo);
        assert_eq!(EngineKind::parse("cef").unwrap(), EngineKind::Cef);
        assert_eq!(EngineKind::parse("Chromium").unwrap(), EngineKind::Cef);
        assert_eq!(EngineKind::WebKit.id(), "webkit");
        assert_eq!(EngineKind::Servo.id(), "servo");
        assert_eq!(EngineKind::Cef.id(), "cef");
    }

    #[test]
    fn servo_and_cef_are_known_but_unavailable_and_rejected() {
        for requested in ["servo", "cef"] {
            let kind = EngineKind::parse(requested).unwrap();
            assert!(!kind.is_available(), "{requested} não deve estar disponível");
            assert!(kind.unavailable_reason().is_some());
            let err = resolve_requested(Some(requested)).unwrap_err();
            let msg = err.to_string();
            assert!(msg.contains(requested), "erro deve citar o id: {msg}");
            assert!(
                msg.contains("não disponível"),
                "erro deve ser explícito sobre indisponibilidade: {msg}"
            );
        }
    }

    #[test]
    fn unknown_engine_errors_with_supported_ids() {
        let err = resolve_requested(Some("gecko")).unwrap_err();
        let msg = err.to_string();
        assert!(msg.contains("gecko"), "{msg}");
        assert!(msg.contains("webkit"), "{msg}");
        assert!(msg.contains("servo"), "{msg}");
        assert!(msg.contains("cef"), "{msg}");
    }

    #[test]
    fn capability_report_lists_engines_honestly() {
        let rep = capability_report(None, EngineKind::WebKit);
        assert_eq!(rep.engines.len(), 3);
        let by_id = |id: &str| rep.engines.iter().find(|e| e.id == id).unwrap();
        assert!(!by_id("servo").available);
        assert!(!by_id("cef").available);
        assert_eq!(by_id("webkit").available, cfg!(feature = "webkit"));
        assert_eq!(rep.requested, None);
        assert!(rep.fallback.is_none());
    }

    #[cfg(feature = "webkit")]
    #[test]
    fn default_and_webkit_resolve_when_feature_enabled() {
        assert_eq!(resolve_requested(None).unwrap(), EngineKind::WebKit);
        assert_eq!(
            resolve_requested(Some("webkit")).unwrap(),
            EngineKind::WebKit
        );
        assert_eq!(
            resolve_requested(Some(" WebKitGTK ")).unwrap(),
            EngineKind::WebKit
        );
    }

    #[cfg(feature = "webkit")]
    #[test]
    fn startup_fallback_is_explicit_for_unavailable_persisted_engine() {
        let (active, notice) = resolve_for_startup(Some("servo")).unwrap();
        assert_eq!(active, EngineKind::WebKit);
        let notice = notice.expect("fallback notice explícito");
        assert_eq!(notice.requested, "servo");
        assert_eq!(notice.active, "webkit");
        assert!(notice.explicit);

        let (_, none_notice) = resolve_for_startup(None).unwrap();
        assert!(none_notice.is_none());
        let (_, webkit_notice) = resolve_for_startup(Some("webkit")).unwrap();
        assert!(webkit_notice.is_none());
    }

    #[cfg(feature = "webkit")]
    #[test]
    fn capability_report_marks_webkit_active_and_reports_fallback() {
        let rep = capability_report(Some("servo"), EngineKind::WebKit);
        assert_eq!(rep.active, "webkit");
        assert_eq!(rep.requested.as_deref(), Some("servo"));

        let webkit = rep.engines.iter().find(|e| e.id == "webkit").unwrap();
        assert!(webkit.available && webkit.active);
        let servo = rep.engines.iter().find(|e| e.id == "servo").unwrap();
        assert!(!servo.available && !servo.active);

        let fb = rep.fallback.expect("fallback reportado");
        assert_eq!(fb.requested, "servo");
        assert_eq!(fb.active, "webkit");
        assert!(fb.explicit);
    }

    #[cfg(not(feature = "webkit"))]
    #[test]
    fn no_engine_resolves_without_webkit_feature() {
        // Build de lib sem bindings: não há engine funcional; não fingimos
        // disponibilidade nem fallback para um WebKit ausente.
        assert!(resolve_requested(None).is_err());
        assert!(resolve_requested(Some("webkit")).is_err());
        assert!(resolve_for_startup(None).is_err());
        assert!(resolve_for_startup(Some("servo")).is_err());

        let rep = capability_report(None, EngineKind::WebKit);
        let webkit = rep.engines.iter().find(|e| e.id == "webkit").unwrap();
        assert!(!webkit.available);
    }
}
