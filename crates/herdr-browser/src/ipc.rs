use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};

pub const MAX_RPC_BYTES: usize = 8 * 1024 * 1024;
use std::os::unix::net::{UnixListener, UnixStream};
use std::os::unix::fs::FileTypeExt;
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

#[cfg(target_os = "linux")]
pub fn peer_is_same_user(stream: &UnixStream) -> bool {
    use std::os::fd::AsRawFd;
    let mut cred = std::mem::MaybeUninit::<libc::ucred>::uninit();
    let mut len = std::mem::size_of::<libc::ucred>() as libc::socklen_t;
    let ok = unsafe {
        libc::getsockopt(stream.as_raw_fd(), libc::SOL_SOCKET, libc::SO_PEERCRED,
            cred.as_mut_ptr().cast(), &mut len) == 0
    };
    ok && unsafe { cred.assume_init().uid } == unsafe { libc::geteuid() }
}

#[cfg(any(target_os = "macos", target_os = "freebsd", target_os = "openbsd", target_os = "netbsd", target_os = "dragonfly"))]
pub fn peer_is_same_user(stream: &UnixStream) -> bool {
    use std::os::fd::AsRawFd;
    let (mut uid, mut gid): (libc::uid_t, libc::gid_t) = (0, 0);
    unsafe { libc::getpeereid(stream.as_raw_fd(), &mut uid, &mut gid) == 0 && uid == libc::geteuid() }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "freebsd", target_os = "openbsd", target_os = "netbsd", target_os = "dragonfly")))]
pub fn peer_is_same_user(_stream: &UnixStream) -> bool { true }

pub fn socket_path() -> PathBuf {
    if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR") {
        return PathBuf::from(dir).join("herdr-browser.sock");
    }
    std::env::temp_dir()
        .join(format!("herdr-browser-{}", unsafe { libc::geteuid() }))
        .join("herdr-browser.sock")
}

pub fn bind_listener() -> Result<UnixListener> {
    let path = socket_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::{MetadataExt, PermissionsExt};
            let meta = std::fs::symlink_metadata(parent)?;
            anyhow::ensure!(meta.is_dir() && !meta.file_type().is_symlink(), "socket parent must be a real directory");
            anyhow::ensure!(meta.uid() == unsafe { libc::geteuid() }, "socket parent owned by another user");
            if parent == std::env::temp_dir().join(format!("herdr-browser-{}", unsafe { libc::geteuid() })) {
                std::fs::set_permissions(parent, std::fs::Permissions::from_mode(0o700))?;
            } else {
                anyhow::ensure!(meta.mode() & 0o022 == 0, "socket parent is group/world writable");
            }
        }
    }
    // Reclaim only a stale socket, never a regular file or symlink.
    if let Ok(meta) = std::fs::symlink_metadata(&path) {
        anyhow::ensure!(meta.file_type().is_socket(), "refusing unsafe socket path: {}", path.display());
        if UnixStream::connect(&path).is_ok() {
            anyhow::bail!("browser daemon already running");
        }
        std::fs::remove_file(&path)?;
    }
    let listener = UnixListener::bind(&path)
        .with_context(|| format!("binding herdr-browser socket at {}", path.display()))?;
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    listener.set_nonblocking(true)?;
    Ok(listener)
}

pub fn send_rpc(method: &str, params: serde_json::Value) -> Result<serde_json::Value> {
    send_rpc_with_timeout(method, params, Duration::from_secs(10))
}

pub fn send_rpc_with_timeout(
    method: &str,
    params: serde_json::Value,
    timeout: Duration,
) -> Result<serde_json::Value> {
    let path = socket_path();
    let mut stream = connect_or_start(&path, timeout, spawn_daemon)?;
    rpc_on_stream(&mut stream, method, params, timeout)
}

pub fn send_shutdown_rpc() -> Result<serde_json::Value> {
    send_shutdown_rpc_at(&socket_path())
}

fn send_shutdown_rpc_at(path: &std::path::Path) -> Result<serde_json::Value> {
    let Some(mut stream) = connect_shutdown(path)? else {
        return Ok(serde_json::Value::Null);
    };
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let request = RpcRequest {
        id: 1,
        method: "daemon.shutdown".to_owned(),
        params: serde_json::json!({}),
    };
    let line = serde_json::to_string(&request)? + "\n";
    stream.write_all(line.as_bytes())?;
    stream.flush()?;
    let mut response = String::new();
    BufReader::new(stream).read_line(&mut response)?;
    let response: RpcResponse = serde_json::from_str(&response).context("invalid RPC reply")?;
    if response.ok {
        Ok(response.result.unwrap_or(serde_json::Value::Null))
    } else {
        anyhow::bail!(response.error.unwrap_or_else(|| "unknown error".to_owned()))
    }
}

fn connect_shutdown(path: &std::path::Path) -> Result<Option<UnixStream>> {
    match UnixStream::connect(path) {
        Ok(stream) => Ok(Some(stream)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

fn rpc_on_stream(
    stream: &mut UnixStream,
    method: &str,
    params: serde_json::Value,
    timeout: Duration,
) -> Result<serde_json::Value> {
    stream.set_read_timeout(Some(timeout))?;
    let req = RpcRequest {
        id: 1,
        method: method.to_owned(),
        params,
    };
    let line = serde_json::to_string(&req)? + "\n";
    anyhow::ensure!(line.len() <= MAX_RPC_BYTES, "RPC request exceeds 8MiB cap");
    stream.write_all(line.as_bytes())?;
    stream.flush()?;
    let mut reader = BufReader::new(stream);
    let mut reply = String::new();
    reader
        .by_ref()
        .take(MAX_RPC_BYTES as u64 + 1)
        .read_line(&mut reply)?;
    anyhow::ensure!(reply.len() <= MAX_RPC_BYTES, "RPC reply exceeds 8MiB cap");
    let resp: RpcResponse = serde_json::from_str(&reply).context("invalid RPC reply")?;
    if resp.ok {
        Ok(resp.result.unwrap_or(serde_json::Value::Null))
    } else {
        anyhow::bail!(resp.error.unwrap_or_else(|| "unknown error".to_owned()))
    }
}

fn rpc_with_start(
    method: &str,
    path: &std::path::Path,
    timeout: Duration,
    start: impl FnOnce() -> Result<()>,
) -> Result<serde_json::Value> {
    let mut stream = connect_or_start(path, timeout, start)?;
    rpc_on_stream(&mut stream, method, serde_json::json!({}), timeout)
}

fn connect_or_start(
    path: &std::path::Path,
    timeout: Duration,
    start: impl FnOnce() -> Result<()>,
) -> Result<UnixStream> {
    if let Ok(stream) = UnixStream::connect(path) {
        return Ok(stream);
    }
    let lock_path = path.with_extension("lock");
    if let Some(parent) = lock_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let lock = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(lock_path)?;
    use std::os::fd::AsRawFd;
    anyhow::ensure!(
        unsafe { libc::flock(lock.as_raw_fd(), libc::LOCK_EX) } == 0,
        "locking browser daemon startup"
    );

    if let Ok(stream) = UnixStream::connect(path) {
        return Ok(stream);
    }
    start()?;
    let deadline = std::time::Instant::now()
        + timeout.min(Duration::from_secs(10)).max(Duration::from_millis(500));
    let mut delay = Duration::from_millis(50);
    loop {
        if let Ok(stream) = UnixStream::connect(path) {
            return Ok(stream);
        }
        if std::time::Instant::now() >= deadline {
            return Err(std::io::Error::new(
                std::io::ErrorKind::NotFound,
                "browser daemon socket did not appear",
            )
            .into());
        }
        std::thread::sleep(delay);
        delay = (delay * 2).min(Duration::from_millis(500));
    }
}

fn spawn_daemon() -> Result<()> {
    let exe = std::env::current_exe()?;
    let state_dir = crate::storage::default_state_dir();
    let _ = std::fs::create_dir_all(&state_dir);
    let log = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(state_dir.join("daemon.log"));
    let mut cmd = std::process::Command::new(exe);
    cmd.arg("daemon")
        .env("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
        .env("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null());
    match log {
        Ok(file) => {
            cmd.stderr(std::process::Stdio::from(file));
        }
        Err(_) => {
            cmd.stderr(std::process::Stdio::null());
        }
    }
    cmd.spawn().context("spawning herdr-browser daemon")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::net::UnixStream;

    #[test]
    fn lifecycle_shutdown_missing_socket_does_not_start_daemon() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("browser.sock");
        assert_eq!(
            send_shutdown_rpc_at(&path).expect("idempotent shutdown"),
            serde_json::Value::Null
        );
        assert!(!path.exists());
    }

    #[test]
    fn lifecycle_concurrent_cold_starts_start_only_one_daemon() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("browser.sock");
        let starts = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(3));
        let mut workers = Vec::new();
        for _ in 0..2 {
            let path = path.clone();
            let starts = starts.clone();
            let barrier = barrier.clone();
            workers.push(std::thread::spawn(move || {
                barrier.wait();
                rpc_with_start("tabs.list", &path, Duration::from_secs(2), || {
                    starts.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    let listener = UnixListener::bind(&path)?;
                    std::thread::spawn(move || {
                        for _ in 0..2 {
                            let (mut stream, _) = listener.accept().expect("accept");
                            let mut request = String::new();
                            BufReader::new(&mut stream)
                                .read_line(&mut request)
                                .expect("read request");
                            let reply = RpcResponse {
                                id: 1,
                                ok: true,
                                result: Some(serde_json::Value::Null),
                                error: None,
                            };
                            writeln!(
                                stream,
                                "{}",
                                serde_json::to_string(&reply).expect("serialize")
                            )
                            .expect("reply");
                        }
                    });
                    Ok(())
                })
            }));
        }
        barrier.wait();
        for worker in workers {
            let _ = worker.join().expect("worker");
        }
        assert_eq!(starts.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    // One fn for all cases: they share the XDG_RUNTIME_DIR mutation, so they
    // must not run in parallel with each other.
    #[test]
    fn bind_listener_modes_and_stale_reclaim() {
        let dir = tempfile::tempdir().expect("tempdir");
        // SAFETY: only this test mutates XDG_RUNTIME_DIR in this test binary,
        // and all socket cases run sequentially inside this fn.
        unsafe { std::env::set_var("XDG_RUNTIME_DIR", dir.path()) };
        let sock = socket_path();

        // A regular file at the socket path is refused, never unlinked.
        std::fs::write(&sock, b"not a socket").expect("plant regular file");
        assert!(bind_listener().is_err());
        assert!(sock.exists());
        std::fs::remove_file(&sock).unwrap();

        let listener = bind_listener().expect("bind private socket");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&sock).expect("socket meta").permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        let (a, _b) = UnixStream::pair().expect("pair");
        assert!(peer_is_same_user(&a), "own process must pass peer check");
        assert!(bind_listener().is_err(), "second bind must bail while live");
        drop(listener);

        // Dead socket file left behind: next bind reclaims it.
        let _listener2 = bind_listener().expect("reclaim stale socket");
    }
}
