use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};

pub const MAX_RPC_BYTES: usize = 8 * 1024 * 1024;
use std::collections::HashMap;
use std::os::unix::fs::FileTypeExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const CONSUMER_LEASE_TTL: Duration = Duration::from_millis(1500);

#[derive(Default)]
pub struct ConsumerLeases {
    leases: HashMap<String, Instant>,
}

impl ConsumerLeases {
    pub fn acquire(&mut self, id: String, now: Instant) {
        self.leases.insert(id, now);
    }

    pub fn renew(&mut self, id: &str, now: Instant) -> bool {
        if let Some(last_seen) = self.leases.get_mut(id) {
            *last_seen = now;
            true
        } else {
            false
        }
    }

    pub fn release(&mut self, id: &str) -> bool {
        self.leases.remove(id).is_some()
    }

    pub fn prune_expired(&mut self, now: Instant) {
        self.leases
            .retain(|_, last_seen| now.duration_since(*last_seen) < CONSUMER_LEASE_TTL);
    }

    pub fn is_empty(&self) -> bool {
        self.leases.is_empty()
    }
}

fn consumer_leases() -> &'static Mutex<ConsumerLeases> {
    static LEASES: OnceLock<Mutex<ConsumerLeases>> = OnceLock::new();
    LEASES.get_or_init(|| Mutex::new(ConsumerLeases::default()))
}

pub fn acquire_consumer() -> String {
    static NEXT_ID: AtomicU64 = AtomicU64::new(1);
    let id = format!(
        "{}-{}",
        std::process::id(),
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    );
    consumer_leases()
        .lock()
        .unwrap()
        .acquire(id.clone(), Instant::now());
    id
}

pub fn renew_consumer(id: &str) -> bool {
    let now = Instant::now();
    let mut leases = consumer_leases().lock().unwrap();
    leases.prune_expired(now);
    leases.renew(id, now)
}

pub fn release_consumer(id: &str) -> bool {
    consumer_leases().lock().unwrap().release(id)
}

pub fn live_consumers() -> usize {
    let now = Instant::now();
    let mut leases = consumer_leases().lock().unwrap();
    leases.prune_expired(now);
    leases.leases.len()
}

pub fn can_shutdown_daemon(no_tabs: bool, consumers: usize) -> bool {
    no_tabs && consumers == 0
}

pub fn should_shutdown_daemon(no_tabs: bool, consumers: usize, idle: Duration) -> bool {
    can_shutdown_daemon(no_tabs, consumers) && idle >= Duration::from_millis(500)
}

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
    let mut stream = UnixStream::connect(&path).or_else(|_| {
        spawn_daemon().map_err(std::io::Error::other)?;
        // Cold GTK/WebKit start can take seconds; retry with backoff up to the request timeout (cap 10s).
        let deadline = std::time::Instant::now()
            + timeout.min(Duration::from_secs(10)).max(Duration::from_millis(500));
        let mut delay = Duration::from_millis(50);
        loop {
            if let Ok(s) = UnixStream::connect(&path) {
                return Ok(s);
            }
            if std::time::Instant::now() >= deadline {
                return UnixStream::connect(&path);
            }
            std::thread::sleep(delay);
            delay = (delay * 2).min(Duration::from_millis(500));
        }
    })?;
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
    fn consumer_lease_keeps_other_panels_alive_and_releases_only_its_own_token() {
        let now = Instant::now();
        let mut leases = ConsumerLeases::default();
        leases.acquire("panel-a".into(), now);
        leases.acquire("panel-b".into(), now);

        assert!(leases.release("panel-a"));
        assert!(!leases.is_empty());
        assert!(!leases.release("unknown"));
        assert!(leases.renew("panel-b", now + Duration::from_millis(500)));
        leases.prune_expired(now + Duration::from_millis(1900));
        assert!(
            !leases.is_empty(),
            "renewed consumer must keep daemon alive"
        );
    }

    #[test]
    fn last_consumer_release_and_dead_consumer_expiry_allow_shutdown() {
        let now = Instant::now();
        let mut leases = ConsumerLeases::default();
        leases.acquire("panel".into(), now);
        assert!(leases.release("panel"));
        assert!(leases.is_empty());

        leases.acquire("crashed-panel".into(), now);
        leases.prune_expired(now + CONSUMER_LEASE_TTL);
        assert!(leases.is_empty());
    }

    #[test]
    fn shutdown_requires_no_tabs_no_other_owner_and_idle_grace() {
        let grace = Duration::from_millis(500);
        assert!(!should_shutdown_daemon(false, 0, grace));
        assert!(!should_shutdown_daemon(true, 1, grace));
        assert!(!should_shutdown_daemon(
            true,
            0,
            grace - Duration::from_millis(1)
        ));
        assert!(should_shutdown_daemon(true, 0, grace));
        assert!(!can_shutdown_daemon(false, 0));
        assert!(!can_shutdown_daemon(true, 1));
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
