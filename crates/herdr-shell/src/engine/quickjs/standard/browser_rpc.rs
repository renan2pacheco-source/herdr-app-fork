use std::time::Duration;

use rquickjs::{
    Ctx, Exception, IntoJs, Promise, Result, Value,
    function::{Func, Opt},
};
use serde::Deserialize;

use super::super::scheduler;

const RPC_TIMEOUT: Duration = Duration::from_millis(1500);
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
    let params_json = parse_params(&ctx, params.0)?;
    let request_line = serde_json::to_string(&serde_json::json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": method,
        "params": params_json,
    }))
    .map_err(|err| Exception::throw_type(&ctx, &err.to_string()))?
        + "\n";

    scheduler::blocking(&ctx, "__herdrBrowserRpc(method, params)", move || {
        call_unix_rpc(&request_line)
    })
}

fn parse_params<'js>(
    ctx: &Ctx<'js>,
    value: Option<Value<'js>>,
) -> Result<serde_json::Value> {
    let Some(val) = value else {
        return Ok(serde_json::Value::Object(Default::default()));
    };
    if val.is_null() || val.is_undefined() {
        return Ok(serde_json::Value::Object(Default::default()));
    }
    if let Some(s) = val.as_string() {
        let raw = s.to_string()?;
        return serde_json::from_str(&raw).map_err(|err| {
            Exception::throw_type(ctx, &format!("invalid JSON params for __herdrBrowserRpc: {err}"))
        });
    }
    let Some(json_str) = ctx.json_stringify(val)? else {
        return Ok(serde_json::Value::Object(Default::default()));
    };
    let raw = json_str.to_string()?;
    serde_json::from_str(&raw).map_err(|err| {
        Exception::throw_type(ctx, &format!("invalid params for __herdrBrowserRpc: {err}"))
    })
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
    result: Option<serde_json::Value>,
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
fn call_unix_rpc(request_line: &str) -> std::result::Result<JsonReply, String> {
    call_unix_rpc_at(&socket_path(), request_line)
}

#[cfg(not(unix))]
fn call_unix_rpc(_request_line: &str) -> std::result::Result<JsonReply, String> {
    Err("daemon_not_running".to_owned())
}

#[cfg(unix)]
fn call_unix_rpc_at(
    path: &std::path::Path,
    request_line: &str,
) -> std::result::Result<JsonReply, String> {
    use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
    use std::os::unix::net::UnixStream;

    let mut stream = match UnixStream::connect(path) {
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
    };
    let _ = stream.set_read_timeout(Some(RPC_TIMEOUT));
    let _ = stream.set_write_timeout(Some(RPC_TIMEOUT));
    stream
        .write_all(request_line.as_bytes())
        .map_err(|err| format!("browser rpc write failed: {err}"))?;
    stream
        .flush()
        .map_err(|err| format!("browser rpc flush failed: {err}"))?;

    let mut reply = String::new();
    let mut reader = BufReader::new(stream.take((MAX_REPLY_BYTES + 1) as u64));
    reader
        .read_line(&mut reply)
        .map_err(|err| format!("browser rpc read failed: {err}"))?;
    if reply.len() > MAX_REPLY_BYTES {
        return Err("browser rpc reply exceeded size limit".to_owned());
    }
    if reply.trim().is_empty() {
        return Err("browser rpc closed connection".to_owned());
    }

    let resp: RpcResponse =
        serde_json::from_str(&reply).map_err(|err| format!("invalid browser rpc reply: {err}"))?;
    if resp.ok {
        let payload = resp.result.unwrap_or(serde_json::Value::Null);
        let serialized = serde_json::to_string(&payload).map_err(|err| err.to_string())?;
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
    fn missing_socket_returns_daemon_not_running() {
        let dir = tempfile::tempdir().expect("tempdir");
        let sock = dir.path().join("missing.sock");
        let err = call_unix_rpc_at(&sock, "{\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n")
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

        let ok_reply = call_unix_rpc_at(&sock, "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n")
            .expect("ok reply");
        assert_eq!(ok_reply.0, r#"[{"id":"t1"}]"#);

        let err_reply = call_unix_rpc_at(&sock, "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tab.list\",\"params\":{}}\n")
            .err()
            .expect("err reply");
        assert_eq!(err_reply, "tab not found");

        server.join().expect("server thread");
    }
}
