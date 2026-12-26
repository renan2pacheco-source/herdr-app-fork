//! Minimal future contract for an on-demand CEF sidecar (P0-HD1).
//!
//! This does NOT implement or ship a CEF engine. Today the only real visual
//! engine is WebKitGTK; `EngineKind::Cef` stays unavailable. This module only
//! freezes the wire/frame contract a future sidecar would speak and provides a
//! REAL process healthcheck: CEF is reported ready only when an actual
//! executable exists and answers `--healthcheck` with a compatible report.
//! A test stub may exercise the mechanics, but it is not the CEF binary and
//! never flips the production capability flag.
//!
//! Lifecycle / fail-closed contract for the future persistent host:
//! `probe_sidecar` is a one-shot startup check. The real on-demand sidecar is a
//! long-lived child speaking JSON-RPC over stdio/socket plus SHM frames. If
//! that process exits or is killed, its pipe/socket reaches EOF or broken pipe,
//! an IO error occurs, or an in-flight RPC times out, the session MUST be
//! treated as dead/`Unreachable`: the engine is not exposed
//! (`available == false`), in-flight frames/RPC fail closed and the app falls
//! back explicitly to WebKit. Liveness is never simulated and a dead process is
//! never reported ready. Retake/reconnect means spawning a fresh process and
//! passing the healthcheck again; backoff, hibernation and zero-process
//! shutdown belong to the real host, which does not exist yet (no CEF binary,
//! no download in this slice).

use crate::ipc::{RpcRequest, RpcResponse};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// JSON-RPC envelope shared with the in-process daemon (`ipc.rs`).
pub type SidecarRequest = RpcRequest;
/// JSON-RPC response envelope shared with the in-process daemon.
pub type SidecarResponse = RpcResponse;

pub const SIDECAR_PROTOCOL_VERSION: u32 = 1;
pub const SIDECAR_HEALTH_ARG: &str = "--healthcheck";
pub const SIDECAR_BIN_ENV: &str = "HERDR_CEF_SIDECAR_BIN";
pub const SIDECAR_DEFAULT_BIN: &str = "herdr-cef-sidecar";

/// SHM ring contract, byte-compatible with the WebKit publisher
/// (`engine/webkit.rs`: `HRING02`, 96-byte header, 3 BGRA slots).
pub const SHM_MAGIC: &[u8; 8] = b"HRING02\0";
pub const SHM_HEADER_BYTES: usize = 96;
pub const SHM_SLOTS: u32 = 3;
pub const SHM_PIXEL_FORMAT: &str = "BGRA";
// Little-endian header offsets used by both the writer and the daemon reader.
pub const OFF_PUBLISH_WORD: usize = 8; // u64: (frame_seq << 2) | published_slot
pub const OFF_SLOT_CAP: usize = 16; // u32 bytes per slot
pub const OFF_SLOT_COUNT: usize = 20; // u32, <= SHM_SLOTS
pub const OFF_GEN_TABLE: usize = 24; // u64 generation counter per slot
pub const OFF_FRAME_DIM: usize = 48; // u32 width, u32 height

/// Minimal JSON-RPC method set a future CEF sidecar must implement. Names
/// align with the existing daemon dispatch so a sidecar host can reuse the
/// panel/IPC contract instead of inventing a parallel protocol.
pub mod methods {
    pub const HEALTH: &str = "engine.health";
    pub const SHUTDOWN: &str = "engine.shutdown";
    pub const TAB_CREATE: &str = "tab.create";
    pub const TAB_CLOSE: &str = "tab.close";
    pub const NAVIGATE: &str = "page.navigate";
    pub const EVAL: &str = "page.eval";
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HealthReport {
    pub ok: bool,
    #[serde(default)]
    pub protocol: Option<u32>,
    #[serde(default)]
    pub engine: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub enum SidecarHealth {
    /// No executable configured/found. This is the production state until a
    /// real CEF sidecar binary is shipped.
    Absent { reason: String },
    /// Path exists but is not an executable file.
    NotExecutable { path: PathBuf },
    /// Binary ran but timed out, crashed or exited unsuccessfully.
    Unreachable { reason: String },
    /// Binary answered but the payload/protocol is incompatible.
    Incompatible { reason: String },
    /// A real executable answered a compatible health report.
    Ready { report: HealthReport, binary: PathBuf },
}

impl SidecarHealth {
    /// Only a verified, responding binary is available. Absent/stub/static
    /// states never report `true`.
    pub fn available(&self) -> bool {
        matches!(self, SidecarHealth::Ready { .. })
    }

    pub fn status_name(&self) -> &'static str {
        match self {
            SidecarHealth::Absent { .. } => "absent",
            SidecarHealth::NotExecutable { .. } => "not_executable",
            SidecarHealth::Unreachable { .. } => "unreachable",
            SidecarHealth::Incompatible { .. } => "incompatible",
            SidecarHealth::Ready { .. } => "ready",
        }
    }

    pub fn detail(&self) -> String {
        match self {
            SidecarHealth::Absent { reason }
            | SidecarHealth::Unreachable { reason }
            | SidecarHealth::Incompatible { reason } => reason.clone(),
            SidecarHealth::NotExecutable { path } => {
                format!("não executável: {}", path.display())
            }
            SidecarHealth::Ready { report, binary } => format!(
                "{} {} via {}",
                report.engine.as_deref().unwrap_or("sidecar"),
                report.version.as_deref().unwrap_or("?"),
                binary.display()
            ),
        }
    }
}

#[derive(Debug)]
enum ProbeOutcome {
    Ready(HealthReport),
    Incompatible(String),
    Unreachable(String),
}

#[cfg(unix)]
fn is_executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    p.metadata()
        .map(|m| m.is_file() && (m.permissions().mode() & 0o111 != 0))
        .unwrap_or(false)
}

#[cfg(not(unix))]
fn is_executable(p: &Path) -> bool {
    p.is_file()
}

fn find_in_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let candidate = dir.join(name);
        if is_executable(&candidate) {
            return Some(candidate);
        }
    }
    None
}

fn classify(outcome: ProbeOutcome, binary: PathBuf) -> SidecarHealth {
    match outcome {
        ProbeOutcome::Ready(report) => SidecarHealth::Ready { report, binary },
        ProbeOutcome::Incompatible(reason) => SidecarHealth::Incompatible { reason },
        ProbeOutcome::Unreachable(reason) => SidecarHealth::Unreachable { reason },
    }
}

fn run_healthcheck(bin: &Path, timeout: Duration) -> ProbeOutcome {
    let mut child = match Command::new(bin)
        .arg(SIDECAR_HEALTH_ARG)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(c) => c,
        Err(e) => {
            return ProbeOutcome::Unreachable(format!(
                "falha ao executar {}: {e}",
                bin.display()
            ));
        }
    };

    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if start.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return ProbeOutcome::Unreachable("healthcheck timeout".to_string());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(e) => return ProbeOutcome::Unreachable(format!("wait: {e}")),
        }
    };

    let mut output = String::new();
    if let Some(stdout) = child.stdout.take() {
        if let Ok(s) = std::io::read_to_string(stdout) {
            output = s;
        }
    }

    if !status.success() {
        return ProbeOutcome::Unreachable(format!(
            "healthcheck saiu com status {status}"
        ));
    }

    let report: HealthReport = match serde_json::from_str(output.trim()) {
        Ok(r) => r,
        Err(e) => {
            return ProbeOutcome::Incompatible(format!(
                "resposta do healthcheck não é HealthReport JSON: {e}"
            ));
        }
    };

    if !report.ok {
        return ProbeOutcome::Incompatible("health report retornou ok=false".to_string());
    }

    match report.protocol {
        Some(p) if p == SIDECAR_PROTOCOL_VERSION => ProbeOutcome::Ready(report),
        Some(p) => ProbeOutcome::Incompatible(format!(
            "protocol {p} incompatível com o sidecar esperado {SIDECAR_PROTOCOL_VERSION}"
        )),
        None => ProbeOutcome::Incompatible("health report sem campo protocol".to_string()),
    }
}

/// Real process probe. `explicit` is an optional binary path (test/override);
/// otherwise `HERDR_CEF_SIDECAR_BIN` and `PATH` are consulted. Never reports
/// ready without an existing, executable, answering binary.
pub fn probe_sidecar(explicit: Option<&Path>, timeout: Duration) -> SidecarHealth {
    if let Some(p) = explicit {
        if !p.is_file() {
            return SidecarHealth::Absent {
                reason: format!("binário sidecar não encontrado: {}", p.display()),
            };
        }
        if !is_executable(p) {
            return SidecarHealth::NotExecutable {
                path: p.to_path_buf(),
            };
        }
        return classify(run_healthcheck(p, timeout), p.to_path_buf());
    }

    if let Ok(env) = std::env::var(SIDECAR_BIN_ENV) {
        let env = env.trim();
        if !env.is_empty() {
            let p = PathBuf::from(env);
            if !p.is_file() {
                return SidecarHealth::Absent {
                    reason: format!(
                        "{SIDECAR_BIN_ENV} aponta para binário ausente: {}",
                        p.display()
                    ),
                };
            }
            if !is_executable(&p) {
                return SidecarHealth::NotExecutable { path: p };
            }
            return classify(run_healthcheck(&p, timeout), p);
        }
    }

    match find_in_path(SIDECAR_DEFAULT_BIN) {
        None => SidecarHealth::Absent {
            reason: format!(
                "nenhum binário '{SIDECAR_DEFAULT_BIN}' no PATH e {SIDECAR_BIN_ENV} não definido"
            ),
        },
        Some(p) => {
            if !is_executable(&p) {
                SidecarHealth::NotExecutable { path: p }
            } else {
                classify(run_healthcheck(&p, timeout), p)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::EngineKind;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::thread;
    use std::time::Duration;

    const SHORT: Duration = Duration::from_millis(300);

    #[test]
    fn absent_when_explicit_binary_missing() {
        let h = probe_sidecar(
            Some(Path::new("/definitely/not/a/herdr-cef-sidecar-bin")),
            SHORT,
        );
        assert_eq!(h.status_name(), "absent");
        assert!(!h.available());
    }

    #[test]
    fn cef_static_capability_still_requires_a_real_binary() {
        // The static engine selector must not flip CEF on just because the
        // sidecar contract/healthcheck module exists.
        assert!(!EngineKind::Cef.is_available());
        assert!(!EngineKind::Servo.is_available());
    }

    #[test]
    fn json_rpc_contract_envelope_methods_and_shm_layout() {
        let req = SidecarRequest {
            id: 1,
            method: methods::HEALTH.to_string(),
            params: serde_json::json!({}),
        };
        let v = serde_json::to_value(&req).unwrap();
        assert_eq!(v["method"], "engine.health");
        let back: SidecarRequest = serde_json::from_value(v).unwrap();
        assert_eq!(back.id, 1);

        let resp = SidecarResponse {
            id: 1,
            ok: true,
            result: Some(serde_json::json!({ "protocol": SIDECAR_PROTOCOL_VERSION })),
            error: None,
        };
        let rv = serde_json::to_value(&resp).unwrap();
        assert_eq!(rv["ok"], true);
        assert_eq!(rv["result"]["protocol"], 1);

        assert_eq!(methods::TAB_CREATE, "tab.create");
        assert_eq!(methods::NAVIGATE, "page.navigate");
        assert_eq!(methods::EVAL, "page.eval");

        // HRING02 ring contract, byte-compatible with engine/webkit.rs.
        assert_eq!(SHM_MAGIC, &b"HRING02\0");
        assert_eq!(SHM_HEADER_BYTES, 96);
        assert_eq!(SHM_SLOTS, 3);
        assert_eq!(SHM_PIXEL_FORMAT, "BGRA");

        let mut h = [0u8; SHM_HEADER_BYTES];
        h[0..8].copy_from_slice(SHM_MAGIC);
        h[OFF_SLOT_CAP..OFF_SLOT_CAP + 4].copy_from_slice(&4096u32.to_le_bytes());
        h[OFF_SLOT_COUNT..OFF_SLOT_COUNT + 4].copy_from_slice(&SHM_SLOTS.to_le_bytes());
        h[OFF_GEN_TABLE..OFF_GEN_TABLE + 8].copy_from_slice(&2u64.to_le_bytes());
        h[OFF_FRAME_DIM..OFF_FRAME_DIM + 4].copy_from_slice(&64u32.to_le_bytes());
        h[OFF_FRAME_DIM + 4..OFF_FRAME_DIM + 8].copy_from_slice(&32u32.to_le_bytes());

        assert_eq!(&h[0..8], &SHM_MAGIC[..]);
        assert_eq!(u32::from_le_bytes(h[16..20].try_into().unwrap()), 4096);
        assert_eq!(u32::from_le_bytes(h[20..24].try_into().unwrap()), 3);
        assert_eq!(u64::from_le_bytes(h[24..32].try_into().unwrap()), 2);
        assert_eq!(u32::from_le_bytes(h[48..52].try_into().unwrap()), 64);
        assert_eq!(u32::from_le_bytes(h[52..56].try_into().unwrap()), 32);
    }

    #[test]
    fn local_http_fixture_serves_synthetic_dom_js_and_image() {
        let html = include_str!("../../../../docs/qa/fixtures/sidecar-smoke.html");
        assert!(html.contains("data-smoke=\"herdr-sidecar\""));
        assert!(html.contains("<script"));
        assert!(html.contains("addEventListener"));
        assert!(html.contains("data:image/svg+xml"));
        let lower = html.to_lowercase();
        for secret in ["password", "passwd", "cookie", "token", "secret"] {
            assert!(!lower.contains(secret), "fixture must not contain {secret}");
        }

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut req = [0u8; 2048];
            let _ = stream.read(&mut req);
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {len}\r\nConnection: close\r\n\r\n{body}",
                len = html.len(),
                body = html
            );
            stream.write_all(response.as_bytes()).unwrap();
        });

        let mut client = TcpStream::connect(("127.0.0.1", port)).unwrap();
        client
            .write_all(b"GET / HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n")
            .unwrap();
        let mut buf = String::new();
        client.read_to_string(&mut buf).unwrap();
        server.join().unwrap();

        assert!(buf.starts_with("HTTP/1.1 200"));
        assert!(buf.contains("herdr-sidecar"));
        assert!(buf.contains("dom-ready"));
    }

    #[cfg(unix)]
    fn make_stub(dir: &tempfile::TempDir, body: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let p = dir.path().join("stub-sidecar.sh");
        std::fs::write(&p, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }

    #[cfg(unix)]
    #[test]
    fn healthcheck_ready_for_a_real_answering_executable_stub() {
        let dir = tempfile::tempdir().unwrap();
        let stub = make_stub(
            &dir,
            "echo '{\"ok\":true,\"protocol\":1,\"engine\":\"cef-sidecar-stub\",\"version\":\"0.0.1\"}'",
        );
        let h = probe_sidecar(Some(&stub), Duration::from_secs(2));
        assert_eq!(h.status_name(), "ready", "detail: {}", h.detail());
        assert!(h.available());
        match h {
            SidecarHealth::Ready { report, binary } => {
                assert_eq!(report.engine.as_deref(), Some("cef-sidecar-stub"));
                assert_eq!(report.protocol, Some(SIDECAR_PROTOCOL_VERSION));
                assert!(binary.ends_with("stub-sidecar.sh"));
            }
            other => panic!("expected ready, got {other:?}"),
        }
    }

    #[cfg(unix)]
    #[test]
    fn healthcheck_rejects_non_json_and_protocol_mismatch() {
        let dir = tempfile::tempdir().unwrap();

        let bad = make_stub(&dir, "echo 'this is not json'");
        let h = probe_sidecar(Some(&bad), Duration::from_secs(2));
        assert!(!h.available());
        assert!(matches!(
            h,
            SidecarHealth::Incompatible { .. } | SidecarHealth::Unreachable { .. }
        ));

        let mismatch = make_stub(
            &dir,
            "echo '{\"ok\":true,\"protocol\":999,\"engine\":\"cef-sidecar\",\"version\":\"9\"}'",
        );
        let h2 = probe_sidecar(Some(&mismatch), Duration::from_secs(2));
        assert_eq!(h2.status_name(), "incompatible");
        assert!(!h2.available());
    }

    #[cfg(unix)]
    #[test]
    fn not_executable_file_is_not_ready() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("plain-file");
        std::fs::write(&p, b"not executable").unwrap();
        let h = probe_sidecar(Some(&p), SHORT);
        assert_eq!(h.status_name(), "not_executable");
        assert!(!h.available());
    }

    #[cfg(unix)]
    #[test]
    fn dead_or_crashed_healthcheck_process_is_fail_closed() {
        let dir = tempfile::tempdir().unwrap();

        // Starts, writes to stderr and exits with an error: a sidecar binary
        // that dies during startup/health. Must be Unreachable, never Ready.
        let failed = make_stub(&dir, "echo 'cef sidecar crashed' >&2; exit 1");
        let h = probe_sidecar(Some(&failed), Duration::from_secs(2));
        assert!(!h.available(), "dead process must not be ready: {h:?}");
        assert!(matches!(
            h,
            SidecarHealth::Unreachable { .. } | SidecarHealth::Incompatible { .. }
        ));

        // Killed by a signal is also a dead child, fail-closed.
        let killed = make_stub(&dir, "kill -9 $$");
        let h2 = probe_sidecar(Some(&killed), Duration::from_secs(2));
        assert!(!h2.available(), "signalled process must not be ready: {h2:?}");
        assert!(matches!(
            h2,
            SidecarHealth::Unreachable { .. } | SidecarHealth::Incompatible { .. }
        ));
    }
}
