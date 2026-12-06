use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcRequest {
    pub id: u64,
    pub method: String,
    #[serde(default)]
    pub params: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcResponse {
    pub id: u64,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

pub fn socket_path() -> PathBuf {
    if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR") {
        return PathBuf::from(dir).join("herdr-browser.sock");
    }
    std::env::temp_dir().join(format!("herdr-browser-{}.sock", std::process::id()))
}

pub fn bind_listener() -> Result<UnixListener> {
    let path = socket_path();
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let listener = UnixListener::bind(&path)
        .with_context(|| format!("binding herdr-browser socket at {}", path.display()))?;
    listener.set_nonblocking(true)?;
    Ok(listener)
}

pub fn send_rpc(method: &str, params: serde_json::Value) -> Result<serde_json::Value> {
    let path = socket_path();
    let mut stream = UnixStream::connect(&path).or_else(|_| {
        spawn_daemon().map_err(std::io::Error::other)?;
        for _ in 0..40 {
            if let Ok(s) = UnixStream::connect(&path) {
                return Ok(s);
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        UnixStream::connect(&path)
    })?;
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let req = RpcRequest {
        id: 1,
        method: method.to_owned(),
        params,
    };
    let line = serde_json::to_string(&req)? + "\n";
    stream.write_all(line.as_bytes())?;
    stream.flush()?;
    let mut reader = BufReader::new(stream);
    let mut reply = String::new();
    reader.read_line(&mut reply)?;
    let resp: RpcResponse = serde_json::from_str(&reply).context("invalid RPC reply")?;
    if resp.ok {
        Ok(resp.result.unwrap_or(serde_json::Value::Null))
    } else {
        anyhow::bail!(resp.error.unwrap_or_else(|| "unknown error".to_owned()))
    }
}

fn spawn_daemon() -> Result<()> {
    let exe = std::env::current_exe()?;
    std::process::Command::new(exe)
        .arg("daemon")
        .env("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
        .env("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .context("spawning herdr-browser daemon")?;
    Ok(())
}
