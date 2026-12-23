//! `herdr-app do <command> [--arg value ... | json]`, `herdr-app ls`, `herdr-app commands`
//! and `herdr-app status`: drive a running window from a shell (agents, tests)
//! over `$HERDR_APP_HOME/herdr-app.sock`, one JSON line each way.

use crate::mods::{self, Request};
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Read, Write};

const MAX_CONTROL_LINE: usize = 1024 * 1024;
const MAX_SERVE_THREADS: usize = 64;
const DEFAULT_DO_TIMEOUT_MS: u64 = 15_000;
const MIN_TIMEOUT_MS: u64 = 1_000;
const MAX_TIMEOUT_MS: u64 = 60_000;

#[cfg(unix)]
fn peer_is_same_user(stream: &UnixStream) -> bool {
    use std::os::fd::AsRawFd;
    #[cfg(target_os = "linux")]
    {
        let mut cred = std::mem::MaybeUninit::<libc::ucred>::uninit();
        let mut len = std::mem::size_of::<libc::ucred>() as libc::socklen_t;
        let ok = unsafe {
            libc::getsockopt(
                stream.as_raw_fd(),
                libc::SOL_SOCKET,
                libc::SO_PEERCRED,
                cred.as_mut_ptr().cast(),
                &mut len,
            ) == 0
        };
        ok && unsafe { cred.assume_init().uid } == unsafe { libc::geteuid() }
    }
    #[cfg(not(target_os = "linux"))]
    {
        let (mut uid, mut gid): (libc::uid_t, libc::gid_t) = (0, 0);
        unsafe {
            libc::getpeereid(stream.as_raw_fd(), &mut uid, &mut gid) == 0
                && uid == libc::geteuid()
        }
    }
}

struct ServePermit(std::sync::Arc<(std::sync::Mutex<usize>, std::sync::Condvar)>);

impl Drop for ServePermit {
    fn drop(&mut self) {
        let (lock, cvar) = &*self.0;
        let mut active = lock.lock().unwrap();
        *active = active.saturating_sub(1);
        cvar.notify_one();
    }
}
#[cfg(unix)]
use std::os::unix::net::{UnixListener, UnixStream};
#[cfg(windows)]
use uds_windows::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::time::Duration;

fn socket() -> PathBuf {
    mods::app_dir().join("herdr-app.sock")
}

/// Serves the socket for this window. A live socket means another window owns this home.
pub fn listen(tx: async_channel::Sender<Request>) {
    let path = socket();
    if UnixStream::connect(&path).is_ok() {
        tracing::warn!("another Herdr is serving {}; `herdr-app do` goes there", path.display());
        return;
    }
    let _ = std::fs::remove_file(&path);
    let listener = match UnixListener::bind(&path) {
        Ok(l) => l,
        Err(e) => return tracing::warn!("cannot serve {}: {e}", path.display()),
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    let permits = std::sync::Arc::new((std::sync::Mutex::new(0usize), std::sync::Condvar::new()));
    let _ = std::thread::Builder::new().name("herdr-app-control".into()).spawn(move || {
        for stream in listener.incoming().flatten() {
            let permit = {
                let (lock, _cvar) = &*permits;
                let mut active = lock.lock().unwrap();
                if *active >= MAX_SERVE_THREADS {
                    continue;
                }
                *active += 1;
                ServePermit(permits.clone())
            };
            let tx = tx.clone();
            std::thread::spawn(move || {
                let _permit = permit;
                serve(stream, tx);
            });
        }
    });
}

fn serve(stream: UnixStream, tx: async_channel::Sender<Request>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    #[cfg(unix)]
    if !peer_is_same_user(&stream) {
        return;
    }
    let mut line = String::new();
    let mut buffered = BufReader::new(&stream);
    let mut reader = buffered.by_ref().take(MAX_CONTROL_LINE as u64 + 1);
    if reader.read_line(&mut line).is_err() || line.len() > MAX_CONTROL_LINE {
        return;
    }
    let reply = match serde_json::from_str::<Value>(&line) {
        Ok(cmd) => {
            let timeout = if cmd.get("shot").is_some() {
                Duration::from_secs(30)
            } else if let Some(ms) = cmd.get("timeout_ms").and_then(Value::as_u64) {
                Duration::from_millis(ms.clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS))
            } else {
                Duration::from_millis(DEFAULT_DO_TIMEOUT_MS)
            };
            let (reply_tx, reply_rx) = std::sync::mpsc::channel();
            let _ = tx.send_blocking(Request::Control { cmd, reply: reply_tx });
            reply_rx.recv_timeout(timeout).unwrap_or_else(|_| json!({
                "ok": false,
                "error": "the window did not answer",
                "code": "timeout_ambiguous",
                "retryable": false,
                "hint": "The command may still be running or may have succeeded. Inspect `herdr-app ls` or `herdr-app status` before retrying, or reuse --request-id."
            }))
        }
        Err(e) => json!({ "ok": false, "error": format!("bad request: {e}"), "code": "invalid_args", "retryable": false }),
    };
    let _ = (&stream).write_all(format!("{reply}\n").as_bytes());
}

/// One Herdr per home: a second launch brings the running window to the
/// front and quits. True when one is running (even one too busy to answer:
/// a second window would ring every alert twice).
pub fn raise_running() -> bool {
    raise_running_at(&socket())
}

fn raise_running_at(path: &std::path::Path) -> bool {
    let Ok(mut stream) = UnixStream::connect(path) else { return false };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    if stream.write_all(format!("{}\n", json!({ "raise": true })).as_bytes()).is_ok() {
        let _ = BufReader::new(&stream).read_line(&mut String::new());
    }
    true
}

enum ClientAction {
    Commands,
    Send(Value),
    Wait(WaitOptions),
}

struct WaitOptions {
    until: String,
    space: Option<String>,
    machine: Option<String>,
    timeout_ms: u64,
}

fn parse_wait(rest: &[String]) -> Result<WaitOptions, String> {
    let mut until: Option<String> = None;
    let mut space: Option<String> = None;
    let mut machine: Option<String> = None;
    let mut timeout_ms: u64 = 10_000;
    let mut it = rest.iter();
    while let Some(flag) = it.next() {
        match flag.as_str() {
            "--json" => {}
            "--until" => {
                let v = it.next().ok_or_else(|| "--until needs a value".to_owned())?;
                until = Some(v.clone());
            }
            "--space" => {
                let v = it.next().ok_or_else(|| "--space needs a value".to_owned())?;
                space = Some(v.clone());
            }
            "--machine" => {
                let v = it.next().ok_or_else(|| "--machine needs a value".to_owned())?;
                machine = Some(v.clone());
            }
            "--timeout-ms" => {
                let v = it.next().ok_or_else(|| "--timeout-ms needs a number".to_owned())?;
                let parsed = v.parse::<u64>().map_err(|_| format!("invalid --timeout-ms {v:?}"))?;
                timeout_ms = parsed.clamp(100, 120_000);
            }
            other => return Err(format!("wait: unknown flag {other:?}")),
        }
    }
    let until = until.ok_or_else(|| "wait requires --until <ready|core-connected|machine-ready|panel-shown>".to_owned())?;
    if !matches!(until.as_str(), "ready" | "core-connected" | "machine-ready" | "panel-shown") {
        return Err(format!("wait: unknown --until {until:?}; expected ready, core-connected, machine-ready, or panel-shown"));
    }
    Ok(WaitOptions { until, space, machine, timeout_ms })
}

fn parse_do(command: &str, rest: &[String]) -> Result<Value, String> {
    let mut request_id: Option<String> = None;
    let mut strict_target = false;
    let mut timeout_ms: Option<u64> = None;
    let mut forwarded = Vec::new();
    let mut it = rest.iter().peekable();
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--strict-target" => {
                strict_target = true;
            }
            "--request-id" => {
                let v = it.next().ok_or_else(|| "--request-id needs a value".to_owned())?;
                if v.trim().is_empty() {
                    return Err("--request-id cannot be empty".into());
                }
                request_id = Some(v.clone());
            }
            "--timeout-ms" => {
                let v = it.next().ok_or_else(|| "--timeout-ms needs a number".to_owned())?;
                let parsed = v.parse::<u64>().map_err(|_| format!("invalid --timeout-ms {v:?}"))?;
                timeout_ms = Some(parsed.clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS));
            }
            _ => forwarded.push(arg.clone()),
        }
    }
    let mut payload = json!({ "do": command, "args": parse_args(&forwarded)? });
    if let Some(id) = request_id {
        payload["request_id"] = Value::String(id);
    }
    if strict_target {
        payload["strict_target"] = Value::Bool(true);
    }
    if let Some(ms) = timeout_ms {
        payload["timeout_ms"] = json!(ms);
    }
    Ok(payload)
}

fn parse_client(args: &[String]) -> Result<ClientAction, String> {
    match args {
        [verb] if verb == "commands" => Ok(ClientAction::Commands),
        [verb, flag] if verb == "commands" && flag == "--json" => Ok(ClientAction::Commands),
        [verb, rest @ ..] if verb == "shot" && rest.len() <= 1 => {
            let path = PathBuf::from(rest.first().map(String::as_str).unwrap_or("herdr-shot.png"));
            let path = std::path::absolute(path).map_err(|e| format!("cannot resolve screenshot path: {e}"))?;
            if path.extension().is_none_or(|ext| !ext.eq_ignore_ascii_case("png")) {
                return Err("screenshot path must end in .png".into());
            }
            Ok(ClientAction::Send(json!({ "shot": path })))
        }
        [verb] if verb == "status" => Ok(ClientAction::Send(json!({ "status": true }))),
        [verb, flag] if verb == "status" && flag == "--json" => Ok(ClientAction::Send(json!({ "status": true }))),
        [verb] if verb == "ls" => Ok(ClientAction::Send(json!({ "ls": true }))),
        [verb, flag] if verb == "ls" && flag == "--json" => Ok(ClientAction::Send(json!({ "ls": true }))),
        [verb, rest @ ..] if verb == "wait" => Ok(ClientAction::Wait(parse_wait(rest)?)),
        [verb, message] if verb == "feedback" => Ok(ClientAction::Send(json!({ "do": "app.feedback", "args": { "message": message, "from": "agent" } }))),
        [verb, command, rest @ ..] if verb == "do" => Ok(ClientAction::Send(parse_do(command, rest)?)),
        _ => Err("usage: herdr-app ls | herdr-app commands | herdr-app status | herdr-app wait --until <cond> [--space <id>] [--machine <name>] [--timeout-ms <ms>] | herdr-app shot [file.png] | herdr-app feedback <text> | herdr-app do <command> [--request-id <id>] [--strict-target] [--timeout-ms <ms>] [--arg value ... | json]".into()),
    }
}

fn wait_condition_met(status: &Value, opts: &WaitOptions) -> bool {
    let core_connected = status.pointer("/core/connected").and_then(Value::as_bool).unwrap_or(true);
    let target_machine = opts.machine.as_deref().unwrap_or("local");
    let machine_ready = status.get("machines").and_then(Value::as_array).is_some_and(|list| {
        list.iter().any(|m| m.get("machine").and_then(Value::as_str) == Some(target_machine) && m.get("layout").and_then(Value::as_str) == Some("ready"))
    });
    match opts.until.as_str() {
        "core-connected" => core_connected,
        "machine-ready" => core_connected && machine_ready,
        "panel-shown" => {
            let space_ok = opts.space.as_deref().is_none_or(|s| status.get("space").and_then(Value::as_str) == Some(s));
            space_ok && status.pointer("/panel/visible").and_then(Value::as_bool) == Some(true)
        }
        "ready" => {
            let space_ok = opts.space.as_deref().is_none_or(|s| status.get("space").and_then(Value::as_str) == Some(s));
            let machine_ok = opts.machine.is_none() || machine_ready;
            core_connected && space_ok && machine_ok && status.get("errors").and_then(Value::as_array).is_none_or(Vec::is_empty)
        }
        _ => false,
    }
}

fn query_socket(cmd: &Value, read_timeout: Duration) -> Result<Value, String> {
    let mut stream = UnixStream::connect(socket()).map_err(|e| format!("no Herdr window at {}: {e}", socket().display()))?;
    let _ = stream.set_read_timeout(Some(read_timeout));
    let mut line = String::new();
    if stream.write_all(format!("{cmd}\n").as_bytes()).is_err() || BufReader::new(&stream).read_line(&mut line).is_err() {
        return Err("the window hung up".into());
    }
    Ok(serde_json::from_str(&line).unwrap_or(Value::Null))
}

/// The client side; returns the process exit code.
pub fn client(args: &[String]) -> i32 {
    let cmd = match parse_client(args) {
        Ok(ClientAction::Commands) => {
            println!("{}", serde_json::to_string_pretty(&crate::commands::listing()).unwrap());
            return 0;
        }
        Ok(ClientAction::Wait(opts)) => {
            let start = std::time::Instant::now();
            let deadline = start + Duration::from_millis(opts.timeout_ms);
            loop {
                match query_socket(&json!({ "status": true }), Duration::from_secs(5)) {
                    Ok(status) if wait_condition_met(&status, &opts) => {
                        let out = json!({
                            "ok": true,
                            "until": opts.until,
                            "elapsed_ms": start.elapsed().as_millis() as u64,
                            "status": status,
                        });
                        println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
                        return 0;
                    }
                    Ok(_) | Err(_) if std::time::Instant::now() < deadline => {
                        std::thread::sleep(Duration::from_millis(100));
                    }
                    Err(e) => return fail(&e),
                    Ok(last_status) => {
                        let out = json!({
                            "ok": false,
                            "error": format!("wait timed out after {}ms waiting for {}", opts.timeout_ms, opts.until),
                            "code": "timeout",
                            "retryable": true,
                            "until": opts.until,
                            "status": last_status,
                        });
                        println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
                        return 1;
                    }
                }
            }
        }
        Ok(ClientAction::Send(cmd)) => cmd,
        Err(e) => return fail(&e),
    };
    let read_timeout = cmd
        .get("timeout_ms")
        .and_then(Value::as_u64)
        .map(|ms| Duration::from_millis(ms.saturating_add(5_000)))
        .unwrap_or(Duration::from_secs(35));
    let reply = match query_socket(&cmd, read_timeout) {
        Ok(r) => r,
        Err(_) if args.first().is_some_and(|v| v == "feedback") => {
            let body = crate::feedback::draft(&args[1], "", 0, "agent", "other");
            println!("{}", serde_json::to_string_pretty(&body).unwrap_or_default());
            eprintln!("Herdr must be open to review and send this feedback. Nothing was sent; core version and layout will reflect the open window.");
            return 1;
        }
        Err(e) => return fail(&e),
    };
    if args.first().is_some_and(|v| v == "shot") {
        if let Some(error) = reply.get("error") {
            return fail(error.as_str().unwrap_or("screenshot failed"));
        }
        let Some(path) = reply.get("path").and_then(Value::as_str) else {
            return fail("the window returned no screenshot path");
        };
        println!("{path}");
    } else {
        println!("{}", serde_json::to_string_pretty(&reply).unwrap_or_default());
    }
    if reply.get("error").is_some() { 1 } else { 0 }
}

const STRING_KEYS: &[&str] = &[
    "id", "space", "tab", "pane", "target", "terminal",
    "name", "title", "path", "machine", "folder", "mod",
    "child", "stack",
];

/// `--name api --argv '["pi"]'` (values that parse as JSON are JSON, except string-typed keys), or one JSON object.
fn parse_args(rest: &[String]) -> Result<Value, String> {
    match rest {
        [] => Ok(Value::Null),
        [raw] if raw.trim_start().starts_with('{') => serde_json::from_str(raw).map_err(|e| format!("args are not JSON: {e}")),
        _ => {
            let mut out = serde_json::Map::new();
            let mut it = rest.iter();
            while let Some(flag) = it.next() {
                let key = flag.strip_prefix("--").ok_or_else(|| format!("expected --<arg>, got {flag:?}"))?;
                let value = it.next().ok_or_else(|| format!("--{key} needs a value"))?;
                let v = if STRING_KEYS.contains(&key) {
                    Value::String(value.clone())
                } else {
                    serde_json::from_str::<Value>(value).ok().filter(|v| !v.is_string()).unwrap_or_else(|| Value::String(value.clone()))
                };
                out.insert(key.to_owned(), v);
            }
            Ok(Value::Object(out))
        }
    }
}

/// Encode before opening the destination: GPU errors must not truncate a good shot.
pub fn save_shot<C: gpui::AppContext>(
    window: gpui::AnyWindowHandle,
    cx: &mut C,
    path: &std::path::Path,
) -> anyhow::Result<()> {
    let image = window.render_current_to_image(cx)?;
    let mut bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut bytes, image.width(), image.height());
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_source_srgb(png::SrgbRenderingIntent::Perceptual);
        encoder.write_header()?.write_image_data(image.as_raw())?;
    }
    // A sibling temporary file keeps publication on the same filesystem.
    let temporary = path.with_file_name(format!(".herdr-shot-{}.png", std::process::id()));
    let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&temporary)?;
    let result = (|| -> anyhow::Result<()> {
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&temporary, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

fn fail(message: &str) -> i32 {
    eprintln!("herdr-app: {message}");
    2
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn flag_values_that_parse_as_json_are_json() {
        let args: Vec<String> = ["--name", "eng-123", "--focus", "false", "--argv", r#"["claude"]"#].map(String::from).into();
        assert_eq!(parse_args(&args).unwrap(), json!({ "name": "eng-123", "focus": false, "argv": ["claude"] }));
    }

    #[test]
    fn string_typed_keys_stay_strings_even_when_numeric_or_boolean() {
        let args: Vec<String> = [
            "--id", "1",
            "--space", "2",
            "--tab", "3",
            "--pane", "4",
            "--target", "5",
            "--terminal", "6",
            "--name", "123",
            "--title", "true",
            "--path", "404",
            "--machine", "false",
            "--folder", "0",
            "--mod", "true",
            "--focus", "false",
            "--index", "7",
        ].map(String::from).into();
        assert_eq!(
            parse_args(&args).unwrap(),
            json!({
                "id": "1",
                "space": "2",
                "tab": "3",
                "pane": "4",
                "target": "5",
                "terminal": "6",
                "name": "123",
                "title": "true",
                "path": "404",
                "machine": "false",
                "folder": "0",
                "mod": "true",
                "focus": false,
                "index": 7,
            })
        );
    }

    #[test]
    fn json_flag_is_accepted_on_ls_status_and_commands() {
        let to_vec = |items: &[&str]| -> Vec<String> { items.iter().map(|s| (*s).to_owned()).collect() };
        assert!(matches!(parse_client(&to_vec(&["commands"])), Ok(ClientAction::Commands)));
        assert!(matches!(parse_client(&to_vec(&["commands", "--json"])), Ok(ClientAction::Commands)));
        assert!(matches!(parse_client(&to_vec(&["ls"])), Ok(ClientAction::Send(v)) if v == json!({ "ls": true })));
        assert!(matches!(parse_client(&to_vec(&["ls", "--json"])), Ok(ClientAction::Send(v)) if v == json!({ "ls": true })));
        assert!(matches!(parse_client(&to_vec(&["status"])), Ok(ClientAction::Send(v)) if v == json!({ "status": true })));
        assert!(matches!(parse_client(&to_vec(&["status", "--json"])), Ok(ClientAction::Send(v)) if v == json!({ "status": true })));
        assert!(parse_client(&to_vec(&["ls", "--bad"])).is_err());
        assert!(parse_client(&to_vec(&["status", "--bad"])).is_err());
        assert!(parse_client(&to_vec(&["commands", "--bad"])).is_err());
    }

    #[test]
    fn a_second_launch_raises_the_running_window() {
        let dir = std::env::temp_dir().join(format!("herdr-app-raise-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("herdr-app.sock");
        // Nothing running: this launch opens its own window.
        assert!(!raise_running_at(&path));
        // One running: it gets asked to come to the front.
        let listener = UnixListener::bind(&path).unwrap();
        let asked = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut line = String::new();
            BufReader::new(&stream).read_line(&mut line).unwrap();
            (&stream).write_all(b"{\"ok\":true}\n").unwrap();
            serde_json::from_str::<Value>(&line).unwrap()
        });
        assert!(raise_running_at(&path));
        assert_eq!(asked.join().unwrap(), json!({ "raise": true }));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn do_supports_request_id_strict_target_and_timeout_ms() {
        let to_vec = |items: &[&str]| -> Vec<String> { items.iter().map(|s| (*s).to_owned()).collect() };
        let ClientAction::Send(v) = parse_client(&to_vec(&[
            "do", "tab.new", "--request-id", "req-123", "--strict-target", "--timeout-ms", "20000", "--space", "sp1", "--name", "build"
        ])).unwrap() else { panic!("expected Send") };
        assert_eq!(v, json!({
            "do": "tab.new",
            "args": { "space": "sp1", "name": "build" },
            "request_id": "req-123",
            "strict_target": true,
            "timeout_ms": 20000,
        }));
        assert!(parse_client(&to_vec(&["do", "tab.new", "--request-id", "   "])).is_err());
    }

    #[test]
    fn wait_parses_conditions_and_validates_until() {
        let to_vec = |items: &[&str]| -> Vec<String> { items.iter().map(|s| (*s).to_owned()).collect() };
        let ClientAction::Wait(opts) = parse_client(&to_vec(&[
            "wait", "--until", "panel-shown", "--space", "sp1", "--timeout-ms", "5000", "--json"
        ])).unwrap() else { panic!("expected Wait") };
        assert_eq!(opts.until, "panel-shown");
        assert_eq!(opts.space.as_deref(), Some("sp1"));
        assert_eq!(opts.timeout_ms, 5000);
        assert!(wait_condition_met(&json!({
            "space": "sp1",
            "core": { "connected": true },
            "panel": { "visible": true },
            "errors": []
        }), &opts));
        assert!(!wait_condition_met(&json!({
            "space": "sp2",
            "core": { "connected": true },
            "panel": { "visible": true },
            "errors": []
        }), &opts));
        assert!(parse_client(&to_vec(&["wait", "--until", "invalid"])).is_err());
        let ClientAction::Wait(ready_machine) = parse_client(&to_vec(&[
            "wait", "--until", "ready", "--machine", "vps"
        ])).unwrap() else { panic!("expected Wait") };
        assert!(!wait_condition_met(&json!({
            "core": { "connected": true },
            "machines": [{ "machine": "vps", "layout": "loading" }],
            "errors": []
        }), &ready_machine));
        assert!(wait_condition_met(&json!({
            "core": { "connected": true },
            "machines": [{ "machine": "vps", "layout": "ready" }],
            "errors": []
        }), &ready_machine));
    }
}
