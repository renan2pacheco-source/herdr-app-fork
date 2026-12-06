use anyhow::{Context, Result, bail};
use clap::{Parser, Subcommand};
use herdr_browser::cookies_import::{find_firefox_cookie_dbs, parse_netscape_cookies, read_firefox_cookies};
use herdr_browser::engine::webkit::{WebKitEngine, start_picker_script};
use herdr_browser::engine::{BrowserEngine, DeltaTracker, ViewportSpec};
use herdr_browser::ipc::{RpcRequest, RpcResponse, bind_listener, send_rpc};
use herdr_browser::scripts::{A11Y_SNAPSHOT_JS, PASSWORD_READ_ON_CONSENT_JS};
use herdr_browser::storage::{BrowserSettings, BrowserStore, UserExtension, default_state_dir};
use herdr_browser::vault::{find_credentials, save_credential};
use serde_json::json;
use std::io::{BufRead, BufReader, Read, Write};
use std::time::{Duration, Instant};

#[derive(Parser)]
#[command(name = "herdr-browser", version, about = "Native Chromium-free Rust browser for Herdr")]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Run background WebKitGTK browser daemon (used by herdr-app & CLI)
    Daemon,
    /// Open URL in a tab (starts daemon automatically)
    Open {
        url: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        show: bool,
    },
    /// List open tabs
    Tabs,
    /// Close a tab
    Close { tab_id: String },
    /// Navigate an existing tab
    Goto {
        url: String,
        #[arg(long)]
        tab: Option<String>,
    },
    Back { #[arg(long)] tab: Option<String> },
    Forward { #[arg(long)] tab: Option<String> },
    Reload {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        hard: bool,
    },
    /// Accessibility/interactive snapshot with optional --delta diff
    Snapshot {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        interactive: bool,
        #[arg(long)]
        delta: bool,
        #[arg(long)]
        full: bool,
        #[arg(long)]
        selector: Option<String>,
        #[arg(long)]
        depth: Option<usize>,
        #[arg(long)]
        urls: bool,
    },
    /// Click an element by @eN ref or CSS selector
    Click {
        target: String,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Fill an input by @eN ref or CSS selector
    Fill {
        target: String,
        #[arg(long)]
        value: Option<String>,
        #[arg(long)]
        value_stdin: bool,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Evaluate JavaScript in the page
    Eval {
        expression: String,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Read recorded console logs/errors
    Console {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        clear: bool,
    },
    /// Read recorded network requests
    Network {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        clear: bool,
    },
    /// Save PNG screenshot of the current frame
    Screenshot {
        path: String,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Find text in page
    Find {
        query: String,
        #[arg(long)]
        prev: bool,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Set zoom level (e.g. 1.0, 1.25)
    Zoom {
        level: f64,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Set viewport size and optional mobile emulation
    Viewport {
        width: u32,
        height: u32,
        #[arg(long)]
        mobile: bool,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Open WebKit Web Inspector (DevTools)
    Devtools { #[arg(long)] tab: Option<String> },
    /// Trigger interactive element picker in page
    Pick { #[arg(long)] tab: Option<String> },
    /// Poll pending password/pick events from daemon
    Events,
    /// Manage isolated profiles
    Profile {
        action: String,
        id: Option<String>,
        name: Option<String>,
    },
    /// View or clear history
    History {
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        query: Option<String>,
        #[arg(long)]
        clear: bool,
    },
    /// Import cookies (firefox|netscape) or list sources
    Cookies {
        action: String,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        source: Option<String>,
        #[arg(long)]
        domain: Option<String>,
    },
    /// Manage UserScript extensions
    Extensions {
        action: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        id: Option<String>,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        path: Option<String>,
    },
    /// Save or list passwords via Linux Secret Service
    Passwords {
        action: String,
        origin: String,
        #[arg(long)]
        username: Option<String>,
        #[arg(long)]
        password: Option<String>,
    },
    /// Save the active submitted form after explicit UI consent (secret stays in daemon).
    SavePasswordFromTab {
        #[arg(long)]
        tab_id: String,
        #[arg(long)]
        origin: String,
        #[arg(long)]
        page_url: String,
        #[arg(long)]
        submitted_at: i64,
    },
    /// Send mouse event (move|down|up|click) to page coordinates
    Mouse {
        kind: String,
        #[arg(allow_hyphen_values = true)]
        x: f64,
        #[arg(allow_hyphen_values = true)]
        y: f64,
        #[arg(long, default_value_t = 0)]
        button: u32,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Send scroll wheel delta to page
    Scroll {
        #[arg(allow_hyphen_values = true)]
        x: f64,
        #[arg(allow_hyphen_values = true)]
        y: f64,
        #[arg(allow_hyphen_values = true)]
        dx: f64,
        #[arg(allow_hyphen_values = true)]
        dy: f64,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Send keyboard event (text|down|press) to page
    Key {
        kind: String,
        key: String,
        #[arg(long, default_value_t = 0)]
        mods: u32,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Get or set browser settings (appearance, home_page, engine)
    Settings {
        #[arg(long)]
        appearance: Option<String>,
        #[arg(long)]
        home_page: Option<String>,
        #[arg(long)]
        engine: Option<String>,
    },
    /// Print agent command reference
    AgentHelp,
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.cmd {
        Cmd::Daemon => {
            if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
                let exe = std::env::current_exe()?;
                let status = std::process::Command::new(exe)
                    .arg("daemon")
                    .env("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
                    .env("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
                    .status()?;
                std::process::exit(status.code().unwrap_or(1));
            }
            run_daemon()
        }
        Cmd::AgentHelp => {
            print_agent_help();
            Ok(())
        }
        Cmd::Open { url, profile, show } => {
            let norm = normalize_url(&url);
            let res = send_rpc(
                "tab.create",
                json!({ "url": norm, "profile_id": profile.unwrap_or_else(|| "default".into()), "show": show }),
            )?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Tabs => {
            let res = send_rpc("tab.list", json!({}))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Close { tab_id } => {
            let res = send_rpc("tab.close", json!({ "tab_id": tab_id }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Goto { url, tab } => {
            let res = send_rpc("tab.goto", json!({ "tab_id": tab, "url": normalize_url(&url) }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Back { tab } => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("tab.back", json!({ "tab_id": tab }))?)?);
            Ok(())
        }
        Cmd::Forward { tab } => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("tab.forward", json!({ "tab_id": tab }))?)?);
            Ok(())
        }
        Cmd::Reload { tab, hard } => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("tab.reload", json!({ "tab_id": tab, "hard": hard }))?)?);
            Ok(())
        }
        Cmd::Snapshot { tab, interactive, delta, full, selector, depth, urls } => {
            let res = send_rpc(
                "page.snapshot",
                json!({
                    "tab_id": tab, "interactive": interactive, "delta": delta,
                    "full": full, "selector": selector, "depth": depth, "urls": urls
                }),
            )?;
            if let Some(content) = res.get("content").and_then(|v| v.as_str()) {
                println!("{content}");
            } else {
                println!("{}", serde_json::to_string_pretty(&res)?);
            }
            Ok(())
        }
        Cmd::Click { target, tab } => {
            let res = send_rpc("page.click", json!({ "tab_id": tab, "target": target }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Fill { target, value, value_stdin, tab } => {
            let text = if value_stdin {
                let mut buf = String::new();
                std::io::stdin().read_to_string(&mut buf)?;
                buf.trim_end_matches(['\r', '\n']).to_owned()
            } else {
                value.unwrap_or_default()
            };
            let res = send_rpc("page.fill", json!({ "tab_id": tab, "target": target, "value": text }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Eval { expression, tab } => {
            let res = send_rpc("page.eval", json!({ "tab_id": tab, "expression": expression }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Console { tab, clear } => {
            let res = send_rpc("page.console", json!({ "tab_id": tab, "clear": clear }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Network { tab, clear } => {
            let res = send_rpc("page.network", json!({ "tab_id": tab, "clear": clear }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Screenshot { path, tab } => {
            let res = send_rpc("page.screenshot", json!({ "tab_id": tab, "path": path }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Find { query, prev, tab } => {
            let res = send_rpc("page.find", json!({ "tab_id": tab, "query": query, "forward": !prev }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Zoom { level, tab } => {
            let res = send_rpc("tab.zoom", json!({ "tab_id": tab, "zoom": level }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Viewport { width, height, mobile, tab } => {
            let res = send_rpc("tab.viewport", json!({ "tab_id": tab, "width": width, "height": height, "mobile": mobile }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Devtools { tab } => {
            let res = send_rpc("tab.devtools", json!({ "tab_id": tab }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Pick { tab } => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("page.pick", json!({ "tab_id": tab }))?)?);
            Ok(())
        }
        Cmd::Events => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("page.poll_events", json!({}))?)?);
            Ok(())
        }
        Cmd::Profile { action, id, name } => {
            let res = match action.as_str() {
                "list" => send_rpc("profile.list", json!({}))?,
                "create" => send_rpc("profile.create", json!({ "id": id, "name": name }))?,
                _ => bail!("profile action must be list or create"),
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::History { profile, query, clear } => {
            let res = if clear {
                send_rpc("history.clear", json!({ "profile_id": profile.unwrap_or_else(|| "default".into()) }))?
            } else {
                send_rpc("history.list", json!({ "profile_id": profile.unwrap_or_else(|| "default".into()), "query": query.unwrap_or_default() }))?
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Cookies { action, tab, source, domain } => {
            let res = match action.as_str() {
                "sources" => send_rpc("cookies.sources", json!({}))?,
                "firefox" => send_rpc("cookies.import", json!({ "tab_id": tab, "firefox_db": source, "domain": domain }))?,
                "netscape" => {
                    let raw = std::fs::read_to_string(source.context("source file required")?)?;
                    send_rpc("cookies.import", json!({ "tab_id": tab, "netscape": raw, "domain": domain }))?
                }
                _ => bail!("cookies action must be sources, firefox, or netscape"),
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Extensions { action, profile, id, name, path } => {
            let prof = profile.unwrap_or_else(|| "default".into());
            let res = match action.as_str() {
                "list" => send_rpc("extensions.list", json!({ "profile_id": prof }))?,
                "add" => {
                    let p = path.context("path required")?;
                    let n = name.unwrap_or_else(|| p.clone());
                    let ext_id = id.unwrap_or_else(|| n.to_lowercase().replace(' ', "-"));
                    send_rpc("extensions.upsert", json!({
                        "id": ext_id, "profile_id": prof, "name": n, "version": "1.0",
                        "description": "", "enabled": true, "script_path": p,
                        "run_at": "document_end", "matches": ["https://*/*", "http://*/*"]
                    }))?
                }
                "enable" | "disable" => send_rpc("extensions.toggle", json!({
                    "id": id.context("id required")?, "profile_id": prof, "enabled": action == "enable"
                }))?,
                _ => bail!("extensions action must be list, add, enable, or disable"),
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Passwords { action, origin, username, password } => {
            let res = match action.as_str() {
                "list" => send_rpc("passwords.list", json!({ "origin": origin }))?,
                "save" => send_rpc("passwords.save", json!({
                    "origin": origin,
                    "username": username.unwrap_or_default(),
                    "password": password.context("password required")?
                }))?,
                _ => bail!("passwords action must be list or save"),
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::SavePasswordFromTab { tab_id, origin, page_url, submitted_at } => {
            let res = send_rpc("passwords.save_from_tab", json!({
                "tab_id": tab_id, "origin": origin, "page_url": page_url, "submitted_at": submitted_at
            }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Mouse { kind, x, y, button, tab } => {
            let res = send_rpc("page.mouse", json!({ "tab_id": tab, "kind": kind, "x": x, "y": y, "button": button }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Scroll { x, y, dx, dy, tab } => {
            let res = send_rpc("page.scroll", json!({ "tab_id": tab, "x": x, "y": y, "dx": dx, "dy": dy }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Key { kind, key, mods, tab } => {
            let res = send_rpc("page.key", json!({ "tab_id": tab, "kind": kind, "key": key, "mods": mods }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Settings { appearance, home_page, engine } => {
            let mut cur = send_rpc("settings.get", json!({}))?;
            if appearance.is_some() || home_page.is_some() || engine.is_some() {
                if let Some(a) = appearance { cur["appearance"] = json!(a); }
                if let Some(h) = home_page { cur["home_page"] = json!(h); }
                if let Some(e) = engine { cur["engine"] = json!(e); }
                send_rpc("settings.set", cur.clone())?;
            }
            println!("{}", serde_json::to_string_pretty(&cur)?);
            Ok(())
        }
    }
}

fn normalize_url(raw: &str) -> String {
    let s = raw.trim();
    if s.contains("://") || s.starts_with("about:") || s.starts_with("data:") {
        return s.to_owned();
    }
    let host = s.split('/').next().unwrap_or(s);
    if host.starts_with("localhost")
        || host.starts_with("127.0.0.1")
        || host.starts_with("192.168.")
        || host.starts_with("10.")
        || host.ends_with(".local")
        || host.contains(".ts.net")
    {
        format!("http://{s}")
    } else if s.contains(' ') || (!host.contains('.') && !host.contains(':')) {
        let encoded: String = s
            .bytes()
            .map(|b| match b {
                b' ' => "+".to_owned(),
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    (b as char).to_string()
                }
                _ => format!("%{b:02X}"),
            })
            .collect();
        format!("https://www.google.com/search?q={encoded}")
    } else {
        format!("https://{s}")
    }
}

fn resolve_tab_id(engine: &WebKitEngine, requested: Option<&str>) -> Result<String> {
    if let Some(id) = requested {
        return Ok(id.to_owned());
    }
    engine
        .list_tabs()
        .first()
        .map(|t| t.id.clone())
        .context("no open browser tab; run `herdr-browser open <url>` first")
}

fn run_daemon() -> Result<()> {
    let base_dir = default_state_dir();
    let mut engine = WebKitEngine::new(&base_dir)?;
    let store = BrowserStore::open(&base_dir)?;
    let mut deltas = DeltaTracker::new();
    let listener = bind_listener()?;

    let settings = store.get_settings().unwrap_or_default();
    let _ = engine.set_appearance(&settings.appearance);

    let mut last_capture = Instant::now();
    loop {
        engine.pump_events();
        let mut handled = false;
        while let Ok((mut stream, _)) = listener.accept() {
            if !herdr_browser::ipc::peer_is_same_user(&stream) {
                continue;
            }
            let _ = stream.set_nonblocking(false);
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let mut line = String::new();
            let mut reader = BufReader::new(&stream);
            if reader.read_line(&mut line).is_ok() && !line.trim().is_empty() {
                handled = true;
                let resp = match serde_json::from_str::<RpcRequest>(&line) {
                    Ok(req) => handle_rpc(&req, &mut engine, &store, &mut deltas),
                    Err(e) => RpcResponse {
                        id: 0,
                        ok: false,
                        result: None,
                        error: Some(format!("bad json: {e}")),
                    },
                };
                if let Ok(out) = serde_json::to_string(&resp) {
                    let _ = stream.write_all(out.as_bytes());
                    let _ = stream.write_all(b"\n");
                    let _ = stream.flush();
                }
            }
        }
        if handled {
            engine.pump_events();
        }
        if last_capture.elapsed() >= Duration::from_millis(33) && !engine.list_tabs().is_empty() {
            engine.capture_frames();
            last_capture = Instant::now();
        }
        std::thread::sleep(Duration::from_millis(4));
    }
}

fn handle_rpc(
    req: &RpcRequest,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
    deltas: &mut DeltaTracker,
) -> RpcResponse {
    let res = dispatch_rpc(&req.method, &req.params, engine, store, deltas);
    match res {
        Ok(val) => RpcResponse {
            id: req.id,
            ok: true,
            result: Some(val),
            error: None,
        },
        Err(err) => RpcResponse {
            id: req.id,
            ok: false,
            result: None,
            error: Some(format!("{err:#}")),
        },
    }
}

fn dispatch_rpc(
    method: &str,
    p: &serde_json::Value,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
    deltas: &mut DeltaTracker,
) -> Result<serde_json::Value> {
    match method {
        "tab.create" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            let url = p.get("url").and_then(|v| v.as_str()).unwrap_or("https://www.google.com");
            let tab = engine.create_tab(profile, url)?;
            if let Ok(exts) = store.list_extensions(profile) {
                let _ = engine.apply_extensions(&tab.id, &exts);
            }
            let _ = store.record_history(profile, url, url);
            Ok(serde_json::to_value(tab)?)
        }
        "tab.list" => Ok(serde_json::to_value(engine.list_tabs())?),
        "tab.close" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str()).context("tab_id required")?;
            deltas.invalidate(tab_id);
            engine.close_tab(tab_id)?;
            Ok(json!({ "closed": tab_id }))
        }
        "tab.goto" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let url = p.get("url").and_then(|v| v.as_str()).context("url required")?;
            deltas.invalidate(&tab_id);
            engine.goto(&tab_id, url)?;
            if let Some(tab) = engine.list_tabs().into_iter().find(|t| t.id == tab_id) {
                let _ = store.record_history(&tab.profile_id, url, url);
            }
            Ok(json!({ "ok": true }))
        }
        "tab.back" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.back(&tab_id)?;
            Ok(json!({ "ok": true }))
        }
        "tab.forward" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.forward(&tab_id)?;
            Ok(json!({ "ok": true }))
        }
        "tab.reload" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let hard = p.get("hard").and_then(|v| v.as_bool()).unwrap_or(false);
            engine.reload(&tab_id, hard)?;
            Ok(json!({ "ok": true }))
        }
        "tab.zoom" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let zoom = p.get("zoom").and_then(|v| v.as_f64()).unwrap_or(1.0);
            engine.set_zoom(&tab_id, zoom)?;
            Ok(json!({ "zoom": zoom }))
        }
        "tab.viewport" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let width = p.get("width").and_then(|v| v.as_u64()).unwrap_or(1280) as u32;
            let height = p.get("height").and_then(|v| v.as_u64()).unwrap_or(800) as u32;
            let mobile = p.get("mobile").and_then(|v| v.as_bool()).unwrap_or(false);
            engine.set_viewport(&tab_id, ViewportSpec { width, height, scale: 1.0, mobile })?;
            Ok(json!({ "width": width, "height": height, "mobile": mobile }))
        }
        "tab.devtools" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.open_devtools(&tab_id)?;
            Ok(json!({ "ok": true }))
        }
        "page.find" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let query = p.get("query").and_then(|v| v.as_str()).unwrap_or("");
            if query.is_empty() {
                engine.clear_find(&tab_id)?;
                return Ok(json!({ "cleared": true }));
            }
            let forward = p.get("forward").and_then(|v| v.as_bool()).unwrap_or(true);
            Ok(serde_json::to_value(engine.find(&tab_id, query, forward)?)?)
        }
        "page.eval" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let expr = p.get("expression").and_then(|v| v.as_str()).context("expression required")?;
            engine.eval_js(&tab_id, expr)
        }
        "page.snapshot" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let interactive = p.get("interactive").and_then(|v| v.as_bool()).unwrap_or(false);
            let delta = p.get("delta").and_then(|v| v.as_bool()).unwrap_or(false);
            let full = p.get("full").and_then(|v| v.as_bool()).unwrap_or(false);
            let selector = p.get("selector").and_then(|v| v.as_str());
            let depth = p.get("depth").and_then(|v| v.as_u64());
            let urls = p.get("urls").and_then(|v| v.as_bool()).unwrap_or(false);
            let opts = json!({ "interactive": interactive, "selector": selector, "depth": depth, "urls": urls });
            let expr = format!("({A11Y_SNAPSHOT_JS})({opts})");
            let res = engine.eval_js(&tab_id, &expr)?;
            let val = res.get("value").cloned().unwrap_or(res);
            let lines: Vec<String> = val
                .get("lines")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|s| s.as_str().map(str::to_owned)).collect())
                .unwrap_or_default();
            let flags_key = format!("i={interactive}:s={}:d={}:u={urls}", selector.unwrap_or(""), depth.unwrap_or(12));
            let content = if delta {
                let (_, diff) = deltas.compute(&tab_id, &flags_key, &lines, full);
                diff
            } else {
                lines.join("\n")
            };
            Ok(json!({
                "url": val.get("url").cloned().unwrap_or(json!("")),
                "title": val.get("title").cloned().unwrap_or(json!("")),
                "content": content,
                "refs_count": val.get("refs").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
            }))
        }
        "page.click" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let t_json = serde_json::to_string(target)?;
            let expr = format!(
                "(() => {{ const el = window.__herdrRefs?.get({t_json}) || document.querySelector({t_json}); if (!el) throw new Error('element not found'); el.scrollIntoView({{ block: 'center' }}); el.focus?.(); el.click(); return true; }})()"
            );
            engine.eval_js(&tab_id, &expr)
        }
        "page.fill" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let value = p.get("value").and_then(|v| v.as_str()).unwrap_or("");
            let t_json = serde_json::to_string(target)?;
            let v_json = serde_json::to_string(value)?;
            let expr = format!(
                "(() => {{ const el = window.__herdrRefs?.get({t_json}) || document.querySelector({t_json}); if (!el) throw new Error('element not found'); el.focus?.(); el.value = {v_json}; el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }})); return true; }})()"
            );
            engine.eval_js(&tab_id, &expr)
        }
        "page.console" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let clear = p.get("clear").and_then(|v| v.as_bool()).unwrap_or(false);
            let expr = if clear {
                "(() => { const out = window.__herdrConsole || []; window.__herdrConsole = []; return out; })()"
            } else {
                "window.__herdrConsole || []"
            };
            engine.eval_js(&tab_id, expr)
        }
        "page.network" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let clear = p.get("clear").and_then(|v| v.as_bool()).unwrap_or(false);
            let expr = if clear {
                "(() => { const out = window.__herdrNetwork || []; window.__herdrNetwork = []; return out; })()"
            } else {
                "window.__herdrNetwork || []"
            };
            engine.eval_js(&tab_id, expr)
        }
        "page.pick" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            start_picker_script(engine, &tab_id)?;
            Ok(json!({ "picking": true }))
        }
        "page.poll_events" => Ok(json!({
            "passwords": engine.take_pending_passwords(),
            "picks": engine.take_pending_picks(),
        })),
        "passwords.save_from_tab" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str()).context("tab_id required")?;
            let expected_origin = p.get("origin").and_then(|v| v.as_str()).context("origin required")?;
            let expected_url = p.get("page_url").and_then(|v| v.as_str()).context("page_url required")?;
            let submitted_at = p.get("submitted_at").and_then(|v| v.as_i64()).context("submission id required")?;
            let now_ms = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .context("system clock before Unix epoch")?
                .as_millis() as i64;
            let pending = submitted_at <= now_ms
                && now_ms - submitted_at <= 120_000
                && engine.consume_pending_password(tab_id, expected_origin, expected_url, submitted_at);
            anyhow::ensure!(pending, "password save consent expired; submit the form again");
            let current_tab = engine.list_tabs().into_iter().find(|tab| tab.id == tab_id);
            anyhow::ensure!(
                current_tab.as_ref().is_some_and(|tab| tab.url == expected_url),
                "page changed; password was not saved"
            );
            let captured = engine.eval_js(tab_id, PASSWORD_READ_ON_CONSENT_JS)?;
            let Some(value) = captured.get("value").filter(|v| !v.is_null()) else {
                anyhow::bail!("password form is no longer available; submit again");
            };
            let origin = value.get("origin").and_then(|v| v.as_str()).context("form origin unavailable")?;
            anyhow::ensure!(origin == expected_origin && value.get("page_url").and_then(|v| v.as_str()) == Some(expected_url), "page changed; password was not saved");
            let username = value.get("username").and_then(|v| v.as_str()).unwrap_or("");
            let password = value.get("password").and_then(|v| v.as_str()).context("password unavailable")?;
            anyhow::ensure!(!password.is_empty(), "password field is empty");
            save_credential(origin, username, password)?;
            Ok(json!({"saved": true}))
        }
        "page.mouse" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let kind = p.get("kind").and_then(|v| v.as_str()).unwrap_or("click");
            let x = p.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let y = p.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let button = p.get("button").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            engine.mouse_event(&tab_id, kind, x, y, button)?;
            Ok(json!({ "ok": true }))
        }
        "page.scroll" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let x = p.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let y = p.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let dx = p.get("dx").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let dy = p.get("dy").and_then(|v| v.as_f64()).unwrap_or(0.0);
            engine.scroll_event(&tab_id, x, y, dx, dy)?;
            Ok(json!({ "ok": true }))
        }
        "page.key" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let kind = p.get("kind").and_then(|v| v.as_str()).unwrap_or("press");
            let key = p.get("key").and_then(|v| v.as_str()).unwrap_or("");
            let mods = p.get("mods").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            engine.key_event(&tab_id, kind, key, mods)?;
            Ok(json!({ "ok": true }))
        }
        "page.screenshot" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let path = p.get("path").and_then(|v| v.as_str()).context("path required")?;
            let tab = engine.list_tabs().into_iter().find(|t| t.id == tab_id).context("tab not found")?;
            let bytes = std::fs::read(&tab.shm_path).context("no frame captured yet")?;
            anyhow::ensure!(bytes.len() >= 8, "invalid frame buffer");
            let w = u32::from_le_bytes(bytes[0..4].try_into()?);
            let h = u32::from_le_bytes(bytes[4..8].try_into()?);
            let bgra = &bytes[8..];
            let mut rgba = Vec::with_capacity(bgra.len());
            for px in bgra.chunks_exact(4) {
                rgba.extend_from_slice(&[px[2], px[1], px[0], px[3]]);
            }
            let pb = gdk_pixbuf::Pixbuf::from_bytes(
                &gdk_pixbuf::glib::Bytes::from_owned(rgba),
                gdk_pixbuf::Colorspace::Rgb,
                true,
                8,
                w as i32,
                h as i32,
                (w * 4) as i32,
            );
            pb.savev(path, "png", &[])?;
            Ok(json!({ "path": path, "width": w, "height": h }))
        }
        "profile.list" => Ok(serde_json::to_value(store.list_profiles()?)?),
        "profile.create" => {
            let id = p.get("id").and_then(|v| v.as_str()).context("id required")?;
            let name = p.get("name").and_then(|v| v.as_str()).unwrap_or(id);
            Ok(serde_json::to_value(store.create_profile(id, name)?)?)
        }
        "history.list" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            let query = p.get("query").and_then(|v| v.as_str()).unwrap_or("");
            Ok(serde_json::to_value(store.search_history(profile, query, 100)?)?)
        }
        "history.clear" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            store.clear_history(profile)?;
            Ok(json!({ "cleared": true }))
        }
        "cookies.sources" => {
            let sources: Vec<_> = find_firefox_cookie_dbs()
                .into_iter()
                .map(|(name, path)| json!({ "browser": "firefox", "name": name, "path": path }))
                .collect();
            Ok(json!({ "sources": sources }))
        }
        "cookies.import" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let domain = p.get("domain").and_then(|v| v.as_str());
            let cookies = if let Some(netscape) = p.get("netscape").and_then(|v| v.as_str()) {
                parse_netscape_cookies(netscape, domain)
            } else if let Some(db) = p.get("firefox_db").and_then(|v| v.as_str()) {
                read_firefox_cookies(std::path::Path::new(db), domain)?
            } else {
                bail!("provide firefox_db or netscape");
            };
            let imported = engine.inject_cookies(&tab_id, &cookies)?;
            Ok(json!({ "imported": imported }))
        }
        "extensions.list" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            Ok(serde_json::to_value(store.list_extensions(profile)?)?)
        }
        "extensions.upsert" => {
            let ext: UserExtension = serde_json::from_value(p.clone())?;
            store.upsert_extension(&ext)?;
            if let Ok(exts) = store.list_extensions(&ext.profile_id) {
                for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == ext.profile_id) {
                    let _ = engine.apply_extensions(&tab.id, &exts);
                }
            }
            Ok(json!({ "ok": true }))
        }
        "extensions.toggle" => {
            let id = p.get("id").and_then(|v| v.as_str()).context("id required")?;
            let enabled = p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            store.set_extension_enabled(id, enabled)?;
            if let Ok(exts) = store.list_extensions(profile) {
                for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == profile) {
                    let _ = engine.apply_extensions(&tab.id, &exts);
                }
            }
            Ok(json!({ "ok": true }))
        }
        "passwords.save" => {
            let origin = p.get("origin").and_then(|v| v.as_str()).context("origin required")?;
            let username = p.get("username").and_then(|v| v.as_str()).unwrap_or("");
            let password = p.get("password").and_then(|v| v.as_str()).context("password required")?;
            save_credential(origin, username, password)?;
            Ok(json!({ "saved": true }))
        }
        "passwords.list" => {
            let origin = p.get("origin").and_then(|v| v.as_str()).context("origin required")?;
            Ok(serde_json::to_value(find_credentials(origin)?)?)
        }
        "settings.get" => Ok(serde_json::to_value(store.get_settings()?)?),
        "settings.set" => {
            let settings: BrowserSettings = serde_json::from_value(p.clone())?;
            engine.set_appearance(&settings.appearance)?;
            store.save_settings(&settings)?;
            Ok(json!({ "ok": true }))
        }
        _ => bail!("unknown method: {method}"),
    }
}

fn print_agent_help() {
    println!(
        "herdr-browser (Rust + WebKitGTK, zero Chromium)\n\
         Commands:\n\
         \x20 open <url> [--profile <id>] [--show]\n\
         \x20 tabs | close <tab_id> | goto <url> | back | forward | reload [--hard]\n\
         \x20 snapshot [--interactive] [--delta] [--full] [--selector <css>] [--depth <n>] [--urls]\n\
         \x20 click <@eN|css> | fill <@eN|css> [--value <v> | --value-stdin]\n\
         \x20 eval <js> | console [--clear] | network [--clear] | screenshot <path.png>\n\
         \x20 find <query> [--prev] | zoom <level> | viewport <w> <h> [--mobile] | devtools"
    );
}
