use std::time::Duration;

use rquickjs::{
    Ctx, Exception, IntoJs, Promise, Result, Value,
    function::{Func, Opt},
};
use serde::Deserialize;

use super::super::{host, scheduler};

/// Methods that read or write credentials, or inject persistent script into
/// pages. These need the credentials tier on top of the browser grant.
const CREDENTIAL_METHODS: &[&str] = &[
    "passwords.list",
    "passwords.save",
    "cookies.import",
    "extensions.upsert",
    "extensions.toggle",
    "extensions.list",
];

const RPC_TIMEOUT_DEFAULT: Duration = Duration::from_millis(1500);
const RPC_TIMEOUT_WAIT: Duration = Duration::from_millis(12_000);
const MAX_REPLY_BYTES: usize = 8 * 1024 * 1024;

pub(super) fn install(ctx: &Ctx<'_>) -> Result<()> {
    ctx.globals()
        .set("__herdrBrowserRpc", Func::from(browser_rpc))
}

fn browser_rpc<'js>(
    ctx: Ctx<'js>,
    method: String,
    params: Opt<Value<'js>>,
) -> Result<Promise<'js>> {
    if method.is_empty() || method.len() > 128 {
        return Err(Exception::throw_type(
            &ctx,
            "__herdrBrowserRpc method must contain 1 to 128 characters",
        ));
    }
    let capabilities = host::capabilities();
    if !capabilities.may_use_browser() {
        return Err(Exception::throw_type(
            &ctx,
            "__herdrBrowserRpc is not granted; declare capabilities.browser in the manifest",
        ));
    }
    if CREDENTIAL_METHODS.contains(&method.as_str()) && !capabilities.may_use_browser_credentials() {
        return Err(Exception::throw_type(
            &ctx,
            &format!(
                "__herdrBrowserRpc method `{method}` needs the browser credentials capability"
            ),
        ));
    }
    let params_raw = params_raw(&ctx, params.0)?;
    let method_json = serde_json::to_string(&method)
        .map_err(|err| Exception::throw_type(&ctx, &err.to_string()))?;
    let request_line = format!(
        "{{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":{method_json},\"params\":{params_raw}}}\n"
    );

    let timeout = if method == "page.wait" {
        RPC_TIMEOUT_WAIT
    } else {
        RPC_TIMEOUT_DEFAULT
    };

    scheduler::blocking(&ctx, "__herdrBrowserRpc(method, params)", move || {
        call_unix_rpc(&request_line, timeout)
    })
}

fn params_raw<'js>(ctx: &Ctx<'js>, value: Option<Value<'js>>) -> Result<String> {
    let Some(val) = value else {
        return Ok("{}".to_owned());
    };
    if val.is_null() || val.is_undefined() {
        return Ok("{}".to_owned());
    }
    if let Some(s) = val.as_string() {
        let raw = s.to_string()?;
        // Validate once here; the raw text is embedded verbatim below, so the
        // params are parsed once instead of parse→serialize→parse.
        serde_json::from_str::<serde_json::Value>(&raw).map_err(|err| {
            Exception::throw_type(ctx, &format!("invalid JSON params for __herdrBrowserRpc: {err}"))
        })?;
        return Ok(raw);
    }
    let Some(json_str) = ctx.json_stringify(val)? else {
        return Ok("{}".to_owned());
    };
    Ok(json_str.to_string()?)
}

struct JsonReply(String);

impl<'js> IntoJs<'js> for JsonReply {
    fn into_js(self, ctx: &Ctx<'js>) -> Result<Value<'js>> {
        ctx.json_parse(self.0)
    }
}

#[derive(Deserialize)]
struct RpcResponse {
    ok: bool,
    #[serde(default)]
    result: Option<Box<serde_json::value::RawValue>>,
    #[serde(default)]
    error: Option<String>,
}

#[cfg(unix)]
fn socket_path() -> std::path::PathBuf {
    if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR") {
        return std::path::PathBuf::from(dir).join("herdr-browser.sock");
    }
    std::env::temp_dir()
        .join(format!("herdr-browser-{}", unsafe { libc::geteuid() }))
        .join("herdr-browser.sock")
}

#[cfg(unix)]
fn call_unix_rpc(request_line: &str, timeout: Duration) -> std::result::Result<JsonReply, String> {
    call_unix_rpc_at(&socket_path(), request_line, timeout)
}

#[cfg(not(unix))]
fn call_unix_rpc(_request_line: &str, _timeout: Duration) -> std::result::Result<JsonReply, String> {
    Err("daemon_not_running".to_owned())
}

#[cfg(unix)]
fn rpc_pool() -> &'static std::sync::Mutex<Option<(std::path::PathBuf, std::os::unix::net::UnixStream)>> {
    static POOL: std::sync::OnceLock<
        std::sync::Mutex<Option<(std::path::PathBuf, std::os::unix::net::UnixStream)>>,
    > = std::sync::OnceLock::new();
    POOL.get_or_init(|| std::sync::Mutex::new(None))
}

#[cfg(unix)]
fn take_pooled_stream(path: &std::path::Path) -> Option<std::os::unix::net::UnixStream> {
    let mut guard = rpc_pool().lock().ok()?;
    match guard.take() {
        Some((p, s)) if p == path => Some(s),
        Some((p, s)) => {
            *guard = Some((p, s));
            None
        }
        None => None,
    }
}

#[cfg(unix)]
fn return_pooled_stream(path: &std::path::Path, stream: std::os::unix::net::UnixStream) {
    if let Ok(mut guard) = rpc_pool().lock() {
        if guard.is_none() {
            *guard = Some((path.to_path_buf(), stream));
        }
    }
}

#[cfg(unix)]
fn exchange_unix_rpc(
    stream: &mut std::os::unix::net::UnixStream,
    request_line: &str,
    timeout: Duration,
) -> std::result::Result<String, std::io::Error> {
    use std::io::{BufRead, BufReader, Read, Write};
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));
    stream.write_all(request_line.as_bytes())?;
    stream.flush()?;
    let mut reply = String::new();
    let mut reader = BufReader::new(std::io::Read::by_ref(stream).take((MAX_REPLY_BYTES + 1) as u64));
    reader.read_line(&mut reply)?;
    Ok(reply)
}

#[cfg(unix)]
fn call_unix_rpc_at(
    path: &std::path::Path,
    request_line: &str,
    timeout: Duration,
) -> std::result::Result<JsonReply, String> {
    use std::io::ErrorKind;
    use std::os::unix::net::UnixStream;

    let mut stream = if let Some(mut pooled) = take_pooled_stream(path) {
        match exchange_unix_rpc(&mut pooled, request_line, timeout) {
            Ok(reply) if !reply.trim().is_empty() => {
                return_pooled_stream(path, pooled);
                return parse_unix_rpc_reply(&reply);
            }
            _ => {
                // Stale keep-alive socket: fall back transparently to a fresh connect.
                match UnixStream::connect(path) {
                    Ok(s) => s,
                    Err(err)
                        if matches!(
                            err.kind(),
                            ErrorKind::ConnectionRefused | ErrorKind::NotFound
                        ) =>
                    {
                        return Err("daemon_not_running".to_owned());
                    }
                    Err(err) => return Err(format!("browser rpc connect failed: {err}")),
                }
            }
        }
    } else {
        match UnixStream::connect(path) {
            Ok(stream) => stream,
            Err(err)
                if matches!(
                    err.kind(),
                    ErrorKind::ConnectionRefused | ErrorKind::NotFound
                ) =>
            {
                return Err("daemon_not_running".to_owned());
            }
            Err(err) => return Err(format!("browser rpc connect failed: {err}")),
        }
    };

    let reply = exchange_unix_rpc(&mut stream, request_line, timeout)
        .map_err(|err| format!("browser rpc exchange failed: {err}"))?;
    let parsed = parse_unix_rpc_reply(&reply)?;
    return_pooled_stream(path, stream);
    Ok(parsed)
}

#[cfg(unix)]
fn parse_unix_rpc_reply(reply: &str) -> std::result::Result<JsonReply, String> {
    if reply.len() > MAX_REPLY_BYTES {
        return Err("browser rpc reply exceeded size limit".to_owned());
    }
    if reply.trim().is_empty() {
        return Err("browser rpc closed connection".to_owned());
    }
    let resp: RpcResponse =
        serde_json::from_str(reply).map_err(|err| format!("invalid browser rpc reply: {err}"))?;
    if resp.ok {
        let serialized = resp
            .result
            .map(|raw| raw.get().to_owned())
            .unwrap_or_else(|| "null".to_owned());
        Ok(JsonReply(serialized))
    } else {
        Err(resp.error.unwrap_or_else(|| "unknown error".to_owned()))
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::net::UnixListener;

    #[test]
    fn wait_rpc_timeout_is_longer_than_default() {
        assert!(RPC_TIMEOUT_WAIT > RPC_TIMEOUT_DEFAULT);
        assert_eq!(RPC_TIMEOUT_WAIT, Duration::from_millis(12_000));
        assert_eq!(RPC_TIMEOUT_DEFAULT, Duration::from_millis(1500));
    }

    #[test]
    fn missing_socket_returns_daemon_not_running() {
        let dir = tempfile::tempdir().expect("tempdir");
        let sock = dir.path().join("missing.sock");
        let err = call_unix_rpc_at(&sock, "{\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n", RPC_TIMEOUT_DEFAULT)
            .err()
            .expect("missing socket should error");
        assert_eq!(err, "daemon_not_running");
    }

    #[test]
    fn unix_rpc_roundtrips_ok_and_error_responses() {
        let dir = tempfile::tempdir().expect("tempdir");
        let sock = dir.path().join("herdr-browser.sock");
        let listener = UnixListener::bind(&sock).expect("bind test socket");

        let server = std::thread::spawn(move || {
            for idx in 0..2 {
                let (mut stream, _) = listener.accept().expect("accept");
                let mut line = String::new();
                BufReader::new(&stream)
                    .read_line(&mut line)
                    .expect("read request");
                let req: serde_json::Value = serde_json::from_str(&line).expect("valid json");
                assert_eq!(req["method"], "tab.list");
                let resp = if idx == 0 {
                    r#"{"id":1,"ok":true,"result":[{"id":"t1"}]}"#.to_owned() + "\n"
                } else {
                    r#"{"id":1,"ok":false,"error":"tab not found"}"#.to_owned() + "\n"
                };
                stream.write_all(resp.as_bytes()).expect("write response");
                stream.flush().expect("flush");
            }
        });

        let ok_reply = call_unix_rpc_at(&sock, "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n", RPC_TIMEOUT_DEFAULT)
            .expect("ok reply");
        assert_eq!(ok_reply.0, r#"[{"id":"t1"}]"#);

        let err_reply = call_unix_rpc_at(&sock, "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n", RPC_TIMEOUT_DEFAULT)
            .err()
            .expect("err reply");
        assert_eq!(err_reply, "tab not found");

        server.join().expect("server thread");
    }
}
