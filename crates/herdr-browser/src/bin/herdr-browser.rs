use anyhow::{Context, Result, bail};
use clap::{Parser, Subcommand};
use herdr_browser::cookies_import::{find_firefox_cookie_dbs, parse_netscape_cookies, read_firefox_cookies};
use herdr_browser::engine::webkit::{WebKitEngine, start_picker_script};
use herdr_browser::engine::{BrowserEngine, DeltaTracker, LoadState, ViewportSpec};
use herdr_browser::ipc::{
    RpcRequest, RpcResponse, bind_listener, send_rpc, send_rpc_existing, send_rpc_with_timeout,
};
use herdr_browser::scripts::{
    A11Y_SNAPSHOT_JS, PASSWORD_READ_ON_CONSENT_JS, action_check_js, action_fill_js_indexed,
    action_focus_js, action_hover_js, action_read_text_js,
    action_select_js, action_type_js, query_js, with_target_index, wait_selector_js, wait_text_js,
};
use herdr_browser::storage::{BrowserSettings, BrowserStore, UserExtension, default_state_dir};
use herdr_browser::vault::{find_credentials, save_credential};
use serde_json::json;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::sync::atomic::{AtomicI32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

static SHUTDOWN_SIGNAL: AtomicI32 = AtomicI32::new(0);

extern "C" fn on_shutdown_signal(sig: libc::c_int) {
    SHUTDOWN_SIGNAL.store(sig, Ordering::SeqCst);
}

fn install_signal_handlers() {
    unsafe {
        libc::signal(libc::SIGTERM, on_shutdown_signal as *const () as libc::sighandler_t);
        libc::signal(libc::SIGINT, on_shutdown_signal as *const () as libc::sighandler_t);
    }
}

#[derive(Parser)]
#[command(name = "herdr-browser", version, about = "Native Chromium-free Rust browser for Herdr")]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum DaemonCmd {
    /// Ask the running daemon to shut down
    Shutdown,
}

#[derive(Subcommand)]
enum ConsumerAction {
    Acquire,
    Renew { consumer_id: String },
    Release { consumer_id: String },
}

#[derive(Subcommand)]
enum DialogCmd {
    /// Accept the pending JavaScript alert/confirm/prompt dialog
    Accept {
        #[arg(long)]
        text: Option<String>,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Dismiss/cancel the pending JavaScript dialog
    Dismiss {
        #[arg(long)]
        tab: Option<String>,
    },
}

#[derive(Subcommand)]
enum Cmd {
    /// Run the fixture-scoped Model Context Protocol server over stdio
    McpStdio,
    /// Run background WebKitGTK browser daemon (used by herdr-app & CLI)
    Daemon {
        #[command(subcommand)]
        action: Option<DaemonCmd>,
    },
    /// Hold the shared daemon for one browser pane until release or lease expiry
    #[command(hide = true)]
    Consumer {
        #[command(subcommand)]
        action: ConsumerAction,
    },
    /// Open URL in a tab (starts daemon automatically); --wait waits for load before returning. On wait failure, the tab remains open.
    Open {
        url: String,
        #[arg(long)]
        profile: Option<String>,
        #[arg(long)]
        show: bool,
        /// Wait for the page's load state before returning; the tab remains open if waiting fails
        #[arg(long)]
        wait: bool,
        #[arg(long, default_value_t = 10000)]
        timeout_ms: u64,
    },
    /// List open tabs
    Tabs,
    /// Read capture-stage metrics; --reset starts a fresh measurement window
    Metrics {
        #[arg(long)]
        reset: bool,
    },
    /// Switch active tab
    Switch { tab_id: String },
    /// Close a tab
    Close { tab_id: String },
    /// Navigate an existing tab; --wait waits for load before returning. On wait failure, navigation remains in effect.
    Goto {
        url: String,
        #[arg(long)]
        tab: Option<String>,
        /// Wait for the page's load state before returning; navigation remains in effect if waiting fails
        #[arg(long)]
        wait: bool,
        #[arg(long, default_value_t = 10000)]
        timeout_ms: u64,
    },
    Back {
        #[arg(long)]
        tab: Option<String>,
    },
    Forward {
        #[arg(long)]
        tab: Option<String>,
    },
    Reload {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        hard: bool,
    },
    /// Stop loading the current page
    Stop {
        #[arg(long)]
        tab: Option<String>,
    },
    /// Wait for page load state, selector, text, or URL substring
    Wait {
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        load: Option<String>,
        #[arg(long)]
        selector: Option<String>,
        #[arg(long)]
        text: Option<String>,
        #[arg(long)]
        url: Option<String>,
        #[arg(long, default_value_t = 10000)]
        timeout_ms: u64,
    },
    /// Accessibility/interactive snapshot with optional --delta diff and --json output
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
        #[arg(long)]
        expect_url: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Read visible text from the page or an element
    Text {
        #[arg(long)]
        selector: Option<String>,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    Query {
        target: String,
        #[arg(long = "attr")]
        attrs: Vec<String>,
        #[arg(long = "prop")]
        props: Vec<String>,
        #[arg(long)]
        all: bool,
        #[arg(long)]
        text: bool,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Click an element by @eN ref or CSS selector
    Click {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
        /// Document generation returned by snapshot; rejects references after navigation
        #[arg(long)]
        document_generation: Option<u64>,
    },
    /// Fill an input by @eN ref or CSS selector
    Fill {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        value: Option<String>,
        #[arg(long)]
        value_stdin: bool,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
        /// Document generation returned by snapshot; rejects references after navigation
        #[arg(long)]
        document_generation: Option<u64>,
    },
    /// Type text key-by-key into an element by @eN ref or CSS selector
    Type {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        text: Option<String>,
        #[arg(long)]
        value: Option<String>,
        #[arg(long)]
        value_stdin: bool,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Select an option in a <select> element by value or visible label
    Select {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        value: Option<String>,
        #[arg(long = "value")]
        value_flag: Option<String>,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Dismiss the pending select menu for a tab
    DismissSelect {
        #[arg(long)]
        tab: Option<String>,
    },
    /// Choose an option by index in a pending select menu
    SelectOption {
        select_id: String,
        index: usize,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Check a checkbox, radio, or ARIA switch/checkbox
    Check {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Uncheck a checkbox or ARIA switch/checkbox
    Uncheck {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Hover over an element by @eN ref or CSS selector
    Hover {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Focus an element by @eN ref or CSS selector
    Focus {
        target: String,
        #[arg(long, default_value_t = 0)]
        index: usize,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Accept or dismiss a pending JavaScript dialog (alert/confirm/prompt)
    Dialog {
        #[command(subcommand)]
        action: DialogCmd,
    },
    /// Evaluate JavaScript in the page
    Eval {
        expression: String,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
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
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Find text in page
    Find {
        query: String,
        #[arg(long)]
        prev: bool,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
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
        #[arg(long, default_value_t = 1.0)]
        scale: f64,
        #[arg(long)]
        mobile: bool,
        #[arg(long)]
        tab: Option<String>,
    },
    /// Open WebKit Web Inspector (DevTools)
    Devtools {
        #[arg(long)]
        tab: Option<String>,
    },
    /// Trigger interactive element picker in page
    Pick {
        #[arg(long)]
        tab: Option<String>,
    },
    /// Poll pending password/pick/dialog events from daemon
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
        #[arg(long)]
        expect_url: Option<String>,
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
        #[arg(long)]
        expect_url: Option<String>,
    },
    /// Send keyboard event (text|down|press) to page
    Key {
        kind: String,
        key: String,
        #[arg(long, default_value_t = 0)]
        mods: u32,
        #[arg(long)]
        tab: Option<String>,
        #[arg(long)]
        expect_url: Option<String>,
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

fn read_text_arg(positional: Option<String>, flag: Option<String>, from_stdin: bool) -> Result<String> {
    if from_stdin {
        let mut buf = String::new();
        std::io::stdin().read_to_string(&mut buf)?;
        return Ok(buf.trim_end_matches(['\r', '\n']).to_owned());
    }
    Ok(flag.or(positional).unwrap_or_default())
}

fn run_mcp_stdio() -> Result<()> {
    const MAX_LINE_BYTES: usize = 1024 * 1024;
    let fixture_url = std::env::var("HERDR_BROWSER_MCP_FIXTURE_URL").ok();
    let lease_id = Arc::new(Mutex::new(None::<String>));
    let stop_heartbeat = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let heartbeat_id = Arc::clone(&lease_id);
    let heartbeat_stop = Arc::clone(&stop_heartbeat);
    let heartbeat = std::thread::spawn(move || {
        while !heartbeat_stop.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(500));
            if heartbeat_stop.load(Ordering::Relaxed) { break; }
            let id = heartbeat_id.lock().unwrap().clone();
            if let Some(id) = id {
                let renewal = send_rpc_existing("consumer.renew", json!({"consumer_id": id}));
                let expired = renewal.as_ref().map(|v| v.get("renewed").and_then(|b| b.as_bool()) != Some(true)).unwrap_or(true);
                if expired {
                    if let Ok(lease) = send_rpc_existing("consumer.acquire", json!({})) {
                        if let Some(next) = lease.get("consumer_id").and_then(|v| v.as_str()) {
                            let mut current = heartbeat_id.lock().unwrap();
                            if current.as_deref() == Some(id.as_str()) {
                                *current = Some(next.to_owned());
                            }
                        }
                    }
                }
            }
        }
    });
    let transport_id = Arc::clone(&lease_id);
    let mut server = herdr_browser::mcp::BrowserMcp::new(fixture_url, move |method: &str, mut params: serde_json::Value| {
        let mut current = transport_id.lock().unwrap();
        if current.is_none() {
            let lease = send_rpc_existing("consumer.acquire", json!({}))
                .map_err(|error| format!("{error:#}"))?;
            *current = lease.get("consumer_id").and_then(|v| v.as_str()).map(str::to_owned);
            if current.is_none() { return Err("daemon returned no consumer lease".into()); }
        }
        params["consumer_id"] = json!(current.as_deref().unwrap());
        send_rpc_existing(method, params).map_err(|error| format!("{error:#}"))
    });
    let stdin = std::io::stdin();
    let mut input = BufReader::new(stdin.lock());
    let mut stdout = std::io::stdout().lock();
    let mut line = Vec::new();
    let result = (|| -> Result<()> { loop {
        line.clear();
        let count = input.read_until(b'\n', &mut line)?;
        if count == 0 {
            break;
        }
        if line.len() > MAX_LINE_BYTES {
            anyhow::bail!("MCP stdio request exceeds 1 MiB cap");
        }
        let response = match serde_json::from_slice::<serde_json::Value>(&line) {
            Ok(request) => server.handle_request(request),
            Err(error) => Some(serde_json::json!({
                "jsonrpc":"2.0", "id":null,
                "error":{"code":-32700,"message":format!("parse error: {error}")}
            })),
        };
        if let Some(response) = response {
            serde_json::to_writer(&mut stdout, &response)?;
            stdout.write_all(b"\n")?;
            stdout.flush()?;
        }
    } Ok(()) })();
    stop_heartbeat.store(true, Ordering::Relaxed);
    let _ = heartbeat.join();
    if let Some(id) = lease_id.lock().unwrap().take() {
        let _ = send_rpc_existing("consumer.release", json!({"consumer_id": id}));
    }
    result
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.cmd {
        Cmd::McpStdio => run_mcp_stdio(),
        Cmd::Daemon { action } => match action {
            Some(DaemonCmd::Shutdown) => {
                let res = send_rpc("daemon.shutdown", json!({}))?;
                println!("{}", serde_json::to_string_pretty(&res)?);
                Ok(())
            }
            None => {
                if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
                    install_signal_handlers();
                    let exe = std::env::current_exe()?;
                    let mut child = std::process::Command::new(exe)
                        .arg("daemon")
                        .env("WEBKIT_DISABLE_COMPOSITING_MODE", "1")
                        .env("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
                        .stdin(std::process::Stdio::null())
                        .spawn()?;
                    loop {
                        if let Some(status) = child.try_wait()? {
                            std::process::exit(status.code().unwrap_or(1));
                        }
                        let sig = SHUTDOWN_SIGNAL.load(Ordering::SeqCst);
                        if sig != 0 {
                            unsafe {
                                libc::kill(child.id() as i32, libc::SIGTERM);
                            }
                            let _ = child.wait();
                            std::process::exit(128 + sig);
                        }
                        std::thread::sleep(Duration::from_millis(50));
                    }
                }
                run_daemon()
            }
        },
        Cmd::AgentHelp => {
            print_agent_help();
            Ok(())
        }
        Cmd::Consumer { action } => {
            let (method, params, starts_daemon) = match action {
                ConsumerAction::Acquire => ("consumer.acquire", json!({}), true),
                ConsumerAction::Renew { consumer_id } => {
                    ("consumer.renew", json!({ "consumer_id": consumer_id }), false)
                }
                ConsumerAction::Release { consumer_id } => {
                    ("consumer.release", json!({ "consumer_id": consumer_id }), false)
                }
            };
            let response = if starts_daemon { send_rpc(method, params)? }
                else { send_rpc_existing(method, params)? };
            println!(
                "{}",
                serde_json::to_string_pretty(&response)?
            );
            Ok(())
        }
        Cmd::Open { url, profile, show, wait, timeout_ms } => {
            let norm = normalize_url(&url);
            let res = send_rpc(
                "tab.create",
                json!({ "url": norm, "profile_id": profile.unwrap_or_else(|| "default".into()), "show": show }),
            )?;
            if show {
                show_browser_pane(&norm);
            }
            if wait {
                let tab_id = res.get("id").and_then(|v| v.as_str()).context("tab.create response missing tab id")?;
                wait_for_page(Some(tab_id), Some("load"), None, None, None, timeout_ms)?;
            }
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Tabs => {
            let res = send_rpc("tab.list", json!({}))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Metrics { reset } => {
            let res = send_rpc("metrics.capture", json!({ "reset": reset }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Switch { tab_id } => {
            let res = send_rpc("tab.activate", json!({ "tab_id": tab_id }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Close { tab_id } => {
            let res = send_rpc("tab.close", json!({ "tab_id": tab_id }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Goto { url, tab, wait, timeout_ms } => {
            let res = send_rpc("tab.goto", json!({ "tab_id": tab, "url": normalize_url(&url) }))?;
            if wait {
                let tab_id = res.get("tab_id").and_then(|v| v.as_str()).context("tab.goto response missing tab id")?;
                wait_for_page(Some(tab_id), Some("load"), None, None, None, timeout_ms)?;
            }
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
        Cmd::Stop { tab } => {
            println!("{}", serde_json::to_string_pretty(&send_rpc("tab.stop", json!({ "tab_id": tab }))?)?);
            Ok(())
        }
        Cmd::Wait { tab, load, selector, text, url, timeout_ms } => {
            if let Some(ref l) = load {
                anyhow::ensure!(
                    l == "domcontentloaded" || l == "load",
                    "--load must be 'domcontentloaded' or 'load'"
                );
            }
            let res = wait_for_page(tab.as_deref(), load.as_deref(), selector.as_deref(), text.as_deref(), url.as_deref(), timeout_ms)?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Snapshot { tab, interactive, delta, full, selector, depth, urls, expect_url, json } => {
            let res = send_rpc(
                "page.snapshot",
                json!({
                    "tab_id": tab, "interactive": interactive, "delta": delta,
                    "full": full, "selector": selector, "depth": depth, "urls": urls,
                    "expect_url": expect_url
                }),
            )?;
            println!("{}", format_snapshot_output(&res, json));
            Ok(())
        }
        Cmd::Text { selector, index, tab, expect_url } => {
            let res = send_rpc(
                "page.text",
                json!({ "tab_id": tab, "selector": selector, "index": index, "expect_url": expect_url }),
            )?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Query { target, attrs, props, all, text, index, tab, expect_url } => {
            let res = send_rpc("page.query", query_params(tab, target, attrs, props, all, text, index, expect_url))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Click {
            target,
            index,
            tab,
            expect_url,
            document_generation,
        } => {
            let res = send_rpc(
                "page.click",
                target_params(tab, target, index, expect_url, document_generation),
            )?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Fill {
            target,
            index,
            value,
            value_stdin,
            tab,
            expect_url,
            document_generation,
        } => {
            let text = read_text_arg(None, value, value_stdin)?;
            let mut params = target_params(tab, target, index, expect_url, document_generation);
            params["value"] = json!(text);
            let res = send_rpc("page.fill", params)?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Type { target, index, text, value, value_stdin, tab, expect_url } => {
            let input = read_text_arg(text, value, value_stdin)?;
            let res = send_rpc("page.type", json!({ "tab_id": tab, "target": target, "index": index, "value": input, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Select { target, index, value, value_flag, tab, expect_url } => {
            let val = value.or(value_flag).context("option value required")?;
            let res = send_rpc("page.select", json!({ "tab_id": tab, "target": target, "index": index, "value": val, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::DismissSelect { tab } => {
            let res = send_rpc("page.dismiss_select", json!({ "tab_id": tab }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::SelectOption { select_id, index, tab } => {
            let res = send_rpc(
                "page.select_option",
                json!({ "tab_id": tab, "select_id": select_id, "index": index }),
            )?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Check { target, index, tab, expect_url } => {
            let res = send_rpc("page.check", json!({ "tab_id": tab, "target": target, "index": index, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Uncheck { target, index, tab, expect_url } => {
            let res = send_rpc("page.uncheck", json!({ "tab_id": tab, "target": target, "index": index, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Hover { target, index, tab, expect_url } => {
            let res = send_rpc("page.hover", json!({ "tab_id": tab, "target": target, "index": index, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Focus { target, index, tab, expect_url } => {
            let res = send_rpc("page.focus", json!({ "tab_id": tab, "target": target, "index": index, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Dialog { action } => {
            let res = match action {
                DialogCmd::Accept { text, tab } => {
                    send_rpc("page.dialog_accept", json!({ "tab_id": tab, "text": text }))?
                }
                DialogCmd::Dismiss { tab } => {
                    send_rpc("page.dialog_dismiss", json!({ "tab_id": tab }))?
                }
            };
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Eval { expression, tab, expect_url } => {
            let res = send_rpc("page.eval", json!({ "tab_id": tab, "expression": expression, "expect_url": expect_url }))?;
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
        Cmd::Screenshot { path, tab, expect_url } => {
            let res = send_rpc("page.screenshot", json!({ "tab_id": tab, "path": path, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Find { query, prev, tab, expect_url } => {
            let res = send_rpc("page.find", json!({ "tab_id": tab, "query": query, "forward": !prev, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Zoom { level, tab } => {
            let res = send_rpc("tab.zoom", json!({ "tab_id": tab, "zoom": level }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Viewport { width, height, scale, mobile, tab } => {
            let params = json!({
                "tab_id": tab,
                "width": width,
                "height": height,
                "scale": scale,
                "mobile": mobile,
            });
            let res = send_rpc("tab.viewport", params)?;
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
        Cmd::Mouse { kind, x, y, button, tab, expect_url } => {
            let res = send_rpc("page.mouse", json!({ "tab_id": tab, "kind": kind, "x": x, "y": y, "button": button, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Scroll { x, y, dx, dy, tab, expect_url } => {
            let res = send_rpc("page.scroll", json!({ "tab_id": tab, "x": x, "y": y, "dx": dx, "dy": dy, "expect_url": expect_url }))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Key { kind, key, mods, tab, expect_url } => {
            let res = send_rpc("page.key", json!({ "tab_id": tab, "kind": kind, "key": key, "mods": mods, "expect_url": expect_url }))?;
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

fn format_snapshot_output(res: &serde_json::Value, json: bool) -> String {
    if !json {
        if let Some(content) = res.get("content").and_then(|v| v.as_str()) {
            return content.to_owned();
        }
    }
    serde_json::to_string_pretty(res).expect("serializing a JSON value cannot fail")
}

fn wait_params(
    tab_id: Option<&str>,
    load: Option<&str>,
    selector: Option<&str>,
    text: Option<&str>,
    url: Option<&str>,
    timeout_ms: u64,
) -> serde_json::Value {
    json!({
        "tab_id": tab_id,
        "load": load,
        "selector": selector,
        "text": text,
        "url": url,
        "timeout_ms": timeout_ms,
    })
}

fn query_params(
    tab: Option<String>, target: String, attrs: Vec<String>, props: Vec<String>,
    all: bool, text: bool, index: usize, expect_url: Option<String>,
) -> serde_json::Value {
    json!({"tab_id":tab,"target":target,"attrs":attrs,"props":props,"all":all,"text":text,"index":index,"expect_url":expect_url})
}

fn target_params(
    tab: Option<String>,
    target: String,
    index: usize,
    expect_url: Option<String>,
    document_generation: Option<u64>,
) -> serde_json::Value {
    json!({
        "tab_id": tab,
        "target": target,
        "index": index,
        "expect_url": expect_url,
        "document_generation": document_generation
    })
}

fn wait_for_page(
    tab_id: Option<&str>,
    load: Option<&str>,
    selector: Option<&str>,
    text: Option<&str>,
    url: Option<&str>,
    timeout_ms: u64,
) -> Result<serde_json::Value> {
    send_rpc_with_timeout(
        "page.wait",
        wait_params(tab_id, load, selector, text, url, timeout_ms),
        Duration::from_millis(timeout_ms.saturating_add(5000)),
    )
}

fn find_herdr_app_bin() -> Option<std::path::PathBuf> {
    if let Ok(exe) = std::env::current_exe()
        && let Some(dir) = exe.parent()
    {
        let sibling = dir.join("herdr-app");
        if sibling.is_file() {
            return Some(sibling);
        }
    }
    if let Some(home) = std::env::var_os("HOME") {
        let local = std::path::PathBuf::from(home).join(".local/bin/herdr-app");
        if local.is_file() {
            return Some(local);
        }
    }
    Some(std::path::PathBuf::from("herdr-app"))
}

fn run_herdr_app(bin: &std::path::Path, args: &[&str]) -> bool {
    std::process::Command::new(bin)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

fn show_browser_pane(url: &str) {
    let Some(bin) = find_herdr_app_bin() else {
        return;
    };
    if run_herdr_app(&bin, &["do", "herdr-browser.focus"]) {
        return;
    }
    let split_args = json!({
        "direction": "right",
        "mod": "herdr-browser",
        "props": { "url": url }
    })
    .to_string();
    if run_herdr_app(&bin, &["do", "pane.split", &split_args]) {
        return;
    }
    let tab_args = json!({
        "name": "Navegador",
        "mod": "herdr-browser",
        "focus": true,
        "props": { "url": url }
    })
    .to_string();
    if !run_herdr_app(&bin, &["do", "tab.new", &tab_args]) {
        eprintln!("warning: could not open or focus herdr-browser pane in herdr-app");
    }
}

fn normalize_url(raw: &str) -> String {
    let s = raw.trim();
    if s.is_empty() {
        return "https://www.google.com".to_owned();
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("about:")
        || lower.starts_with("data:")
        || lower.starts_with("javascript:")
        || lower.starts_with("blob:")
    {
        return s.to_owned();
    }
    if lower.starts_with("file://") {
        return format!("file://{}", &s[7..]);
    }
    if lower.starts_with("file:/") {
        return format!("file:///{}", s[6..].trim_start_matches('/'));
    }
    if s.contains("://") {
        return s.to_owned();
    }
    let authority = s.split('/').next().unwrap_or(s);
    let host_only = if authority.starts_with('[') {
        authority
            .split(']')
            .next()
            .unwrap_or(authority)
            .trim_start_matches('[')
    } else {
        authority.split(':').next().unwrap_or(authority)
    };
    let host_lower = host_only.to_ascii_lowercase();
    if host_lower == "localhost"
        || host_lower.ends_with(".localhost")
        || host_lower == "127.0.0.1"
        || host_lower.starts_with("127.")
        || host_lower == "0.0.0.0"
        || host_lower == "::1"
        || authority == "::1"
        || host_lower.starts_with("192.168.")
        || host_lower.starts_with("10.")
        || host_lower.ends_with(".local")
        || host_lower.contains(".ts.net")
    {
        format!("http://{s}")
    } else if s.contains(' ') || (!authority.contains('.') && !authority.contains(':')) {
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
    let tabs = engine.list_tabs();
    if let Some(active) = engine.active_tab_id()
        && tabs.iter().any(|t| t.id == active)
    {
        return Ok(active.to_owned());
    }
    tabs.last()
        .map(|t| t.id.clone())
        .context("no open browser tab; run `herdr-browser open <url>` first")
}

fn check_expect_url(engine: &WebKitEngine, tab_id: &str, expect_url: Option<&str>) -> Result<()> {
    let Some(expected) = expect_url else {
        return Ok(());
    };
    let current = engine
        .list_tabs()
        .into_iter()
        .find(|t| t.id == tab_id)
        .map(|t| t.url)
        .unwrap_or_default();
    if !current.contains(expected) {
        bail!("browser_expected_url_mismatch: expected URL containing {expected:?}, got {current:?}");
    }
    Ok(())
}

fn actual_document_generation(engine: &WebKitEngine, tab_id: &str) -> u64 {
    engine.list_tabs()
        .into_iter()
        .find(|tab| tab.id == tab_id)
        .map(|tab| tab.document_generation)
        .unwrap_or(0)
}

fn check_document_generation(expected: Option<u64>, actual: u64) -> Result<()> {
    if let Some(expected) = expected {
        anyhow::ensure!(expected == actual, "browser_document_changed: generation changed from {expected} to {actual}");
    }
    Ok(())
}

fn nav_summary(engine: &WebKitEngine, tab_id: &str) -> Result<serde_json::Value> {
    let tab = engine
        .list_tabs()
        .into_iter()
        .find(|t| t.id == tab_id)
        .context("tab not found")?;
    Ok(json!({
        "tab_id": tab.id,
        "url": tab.url,
        "title": tab.title,
        "is_loading": tab.is_loading,
        "can_go_back": tab.can_go_back,
        "can_go_forward": tab.can_go_forward,
    }))
}

fn flush_history(engine: &WebKitEngine, store: &BrowserStore) {
    for (profile_id, url, title) in engine.take_finished_history() {
        if let Err(e) = store.record_history(&profile_id, &url, &title) {
            eprintln!("herdr-browser: record_history failed: {e:#}");
        }
    }
}

fn read_request_line(
    stream: &UnixStream,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
) -> Option<String> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(50)));
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        let remaining = (herdr_browser::ipc::MAX_RPC_BYTES + 1).saturating_sub(line.len()) as u64;
        let mut chunk = String::new();
        match reader.by_ref().take(remaining).read_line(&mut chunk) {
            Ok(0) => break,
            Ok(_) => {
                let complete = chunk.ends_with('\n');
                line.push_str(&chunk);
                if complete || line.len() > herdr_browser::ipc::MAX_RPC_BYTES {
                    break;
                }
            }
            Err(ref e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                engine.pump_events();
                flush_history(engine, store);
                if Instant::now() >= deadline {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    if line.trim().is_empty() {
        None
    } else {
        Some(line)
    }
}

fn write_resp(stream: &mut UnixStream, resp: &RpcResponse) {
    if let Ok(mut value) = serde_json::to_value(resp) {
        if let Some(code) = resp.error.as_deref().and_then(failure_code) {
            value["failure_code"] = json!(code);
        }
        if let Ok(out) = serde_json::to_string(&value) {
            let _ = stream.write_all(out.as_bytes());
            let _ = stream.write_all(b"\n");
            let _ = stream.flush();
        }
    }
}

fn failure_code(error: &str) -> Option<&'static str> {
    [
        ("browser_wait_timeout", "condition_unmet"),
        ("browser_document_changed", "document_changed"),
        ("browser_stale_ref", "stale_ref"),
    ]
    .into_iter()
    .find_map(|(marker, code)| error.contains(marker).then_some(code))
}

fn respond_to_line(
    line: &str,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
    deltas: &mut DeltaTracker,
    listener: &UnixListener,
    pending: &mut Vec<(UnixStream, String)>,
) -> (RpcResponse, bool, bool) {
    match serde_json::from_str::<RpcRequest>(line) {
        Ok(req) => {
            let active = rpc_is_active(&req.method, &req.params);
            let response = handle_rpc(&req, engine, store, deltas, listener, pending);
            let is_shutdown = req.method == "daemon.shutdown" && response.ok;
            (
                response,
                active,
                is_shutdown,
            )
        }
        Err(e) => (
            RpcResponse {
                id: 0,
                ok: false,
                result: None,
                error: Some(format!("bad json: {e}")),
            },
            true,
            false,
        ),
    }
}

fn rpc_is_read_only(method: &str, params: &serde_json::Value) -> bool {
    if method == "metrics.capture" {
        return params["reset"].as_bool() != Some(true);
    }
    matches!(
        method,
        "tab.list" | "page.poll_events" | "page.snapshot" | "page.text" | "page.query" | "settings.get" | "profile.list"
    ) && !(method == "tab.list" && params["capture_demand"].as_bool() == Some(true))
}

fn rpc_is_active(method: &str, params: &serde_json::Value) -> bool {
    if method == "tab.list" && params["capture_demand"].as_bool() == Some(true) {
        return true;
    }
    if method == "metrics.capture" {
        return false;
    }
    !matches!(
        method,
        "tab.list" | "page.poll_events" | "settings.get" | "profile.list"
    )
}

fn drain_pending_readonly(
    listener: &UnixListener,
    pending: &mut Vec<(UnixStream, String)>,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
    deltas: &mut DeltaTracker,
) {
    while let Ok((mut stream, _)) = listener.accept() {
        if !herdr_browser::ipc::peer_is_same_user(&stream) {
            continue;
        }
        let Some(line) = read_request_line(&stream, engine, store) else {
            continue;
        };
        match serde_json::from_str::<RpcRequest>(&line) {
            Ok(req) if rpc_is_read_only(&req.method, &req.params) => {
                let resp = handle_rpc(&req, engine, store, deltas, listener, pending);
                write_resp(&mut stream, &resp);
            }
            _ => pending.push((stream, line)),
        }
    }
}

enum PendingWaitOutcome {
    Ready(RpcResponse),
    TimedOut(RpcResponse),
    Pending,
}

struct PendingWait {
    stream: UnixStream,
    request_id: u64,
    tab_id: String,
    load: Option<String>,
    selector: Option<String>,
    text: Option<String>,
    url_substr: Option<String>,
    timeout_ms: u64,
    deadline: Instant,
}

fn poll_pending_wait(engine: &mut WebKitEngine, _store: &BrowserStore, wait: &PendingWait) -> PendingWaitOutcome {
    let tab = match engine.list_tabs().into_iter().find(|t| t.id == wait.tab_id) {
        Some(tab) => tab,
        None => return PendingWaitOutcome::TimedOut(RpcResponse {
            id: wait.request_id,
            ok: false,
            result: None,
            error: Some("tab not found".to_owned()),
        }),
    };

    let load_state = match engine.load_state(&wait.tab_id) {
        Ok(state) => state,
        Err(err) => return PendingWaitOutcome::TimedOut(RpcResponse {
            id: wait.request_id,
            ok: false,
            result: None,
            error: Some(format!("{err:#}")),
        }),
    };

    if let LoadState::Failed(msg) = &load_state {
        if wait.load.is_some() || wait.selector.is_none() && wait.text.is_none() && wait.url_substr.is_none() {
            return PendingWaitOutcome::TimedOut(RpcResponse {
                id: wait.request_id,
                ok: false,
                result: None,
                error: Some(format!("page load failed: {msg}")),
            });
        }
    }

    let mut ready = true;
    if let Some(mode) = wait.load.as_deref() {
        let ok = match mode {
            "domcontentloaded" => matches!(load_state, LoadState::Committed | LoadState::Finished)
                || engine.eval_js(&wait.tab_id, "document.readyState === 'interactive' || document.readyState === 'complete'")
                    .ok().and_then(|v| v.get("value").and_then(|b| b.as_bool())) == Some(true),
            "load" => matches!(load_state, LoadState::Finished) && !tab.is_loading,
            other => return PendingWaitOutcome::TimedOut(RpcResponse {
                id: wait.request_id,
                ok: false,
                result: None,
                error: Some(format!("invalid --load mode: {other}")),
            }),
        };
        ready &= ok;
    }
    if let Some(substr) = wait.url_substr.as_deref() {
        ready &= tab.url.contains(substr);
    }
    if let Some(selector) = wait.selector.as_deref() {
        let js = match wait_selector_js(selector) {
            Ok(js) => js,
            Err(err) => return PendingWaitOutcome::TimedOut(RpcResponse {
                id: wait.request_id,
                ok: false,
                result: None,
                error: Some(format!("{err:#}")),
            }),
        };
        ready &= engine.eval_js(&wait.tab_id, &js).ok()
            .and_then(|v| v.get("value").and_then(|b| b.as_bool())) == Some(true);
    }
    if let Some(text) = wait.text.as_deref() {
        let js = match wait_text_js(text) {
            Ok(js) => js,
            Err(err) => return PendingWaitOutcome::TimedOut(RpcResponse {
                id: wait.request_id,
                ok: false,
                result: None,
                error: Some(format!("{err:#}")),
            }),
        };
        ready &= engine.eval_js(&wait.tab_id, &js).ok()
            .and_then(|v| v.get("value").and_then(|b| b.as_bool())) == Some(true);
    }

    if ready {
        PendingWaitOutcome::Ready(RpcResponse {
            id: wait.request_id,
            ok: true,
            result: Some(json!({
                "ok": true,
                "tab_id": tab.id,
                "url": tab.url,
                "title": tab.title,
                "is_loading": tab.is_loading,
                "load_state": load_state,
            })),
            error: None,
        })
    } else if Instant::now() >= wait.deadline {
        PendingWaitOutcome::TimedOut(RpcResponse {
            id: wait.request_id,
            ok: false,
            result: None,
            error: Some(format!("browser_wait_timeout: timed out after {}ms", wait.timeout_ms)),
        })
    } else {
        PendingWaitOutcome::Pending
    }
}

fn run_daemon() -> Result<()> {
    let base_dir = default_state_dir();
    let mut engine = WebKitEngine::new(&base_dir)?;
    if std::env::var("HERDR_BROWSER_CAPTURE_METRICS").as_deref() == Ok("1") {
        engine.start_capture_stage_metrics();
    }
    let store = BrowserStore::open(&base_dir)?;
    let mut deltas = DeltaTracker::new();
    let listener = bind_listener()?;
    install_signal_handlers();
    let mut pending: Vec<(UnixStream, String)> = Vec::new();
    let mut pending_waits: Vec<PendingWait> = Vec::new();
    let mut shutdown = false;

    let settings = store.get_settings().unwrap_or_default();
    if let Err(e) = engine.set_appearance(&settings.appearance) {
        eprintln!("herdr-browser: set_appearance failed: {e:#}");
    }

    let mut capture_schedule = CaptureSchedule::new(Instant::now());
    let mut last_activity_at = Instant::now();
    loop {
        if shutdown || SHUTDOWN_SIGNAL.load(Ordering::SeqCst) != 0 {
            break;
        }

        if !pending_waits.is_empty() {
            engine.pump_events();
            flush_history(&engine, &store);
            let now = Instant::now();
            let mut remaining_waits = Vec::new();
            for mut wait in pending_waits.drain(..) {
                let outcome = poll_pending_wait(&mut engine, &store, &mut wait);
                match outcome {
                    PendingWaitOutcome::Ready(resp) => write_resp(&mut wait.stream, &resp),
                    PendingWaitOutcome::TimedOut(resp) => write_resp(&mut wait.stream, &resp),
                    PendingWaitOutcome::Pending => {
                        if now >= wait.deadline {
                            write_resp(&mut wait.stream, &RpcResponse {
                                id: wait.request_id,
                                ok: false,
                                result: None,
                                error: Some(format!("browser_wait_timeout: timed out after {}ms", wait.timeout_ms)),
                            });
                        } else {
                            remaining_waits.push(wait);
                        }
                    }
                }
            }
            pending_waits = remaining_waits;
        }

        if !pending.is_empty() {
            let (mut stream, line) = pending.remove(0);
            let (resp, _active, is_shutdown) =
                respond_to_line(&line, &mut engine, &store, &mut deltas, &listener, &mut pending);
            write_resp(&mut stream, &resp);
            if is_shutdown {
                shutdown = true;
            }
        }
        engine.pump_events();
        flush_history(&engine, &store);
        let mut handled = false;
        let mut active_rpc = false;
        while let Ok((mut stream, _)) = listener.accept() {
            if !herdr_browser::ipc::peer_is_same_user(&stream) {
                continue;
            }
            if let Some(line) = read_request_line(&stream, &mut engine, &store) {
                handled = true;
                if let Ok(req) = serde_json::from_str::<RpcRequest>(&line) {
                    if req.method == "page.wait" {
                        let tab_id = resolve_tab_id(&engine, req.params.get("tab_id").and_then(|v| v.as_str()))
                            .unwrap_or_default();
                        let timeout_ms = req.params.get("timeout_ms").and_then(|v| v.as_u64()).unwrap_or(10_000);
                        pending_waits.push(PendingWait {
                            stream,
                            request_id: req.id,
                            tab_id,
                            load: req.params.get("load").and_then(|v| v.as_str()).map(str::to_owned),
                            selector: req.params.get("selector").and_then(|v| v.as_str()).map(str::to_owned),
                            text: req.params.get("text").and_then(|v| v.as_str()).map(str::to_owned),
                            url_substr: req.params.get("url").and_then(|v| v.as_str()).map(str::to_owned),
                            timeout_ms,
                            deadline: Instant::now() + Duration::from_millis(timeout_ms),
                        });
                        continue;
                    }
                }
                if line.len() > herdr_browser::ipc::MAX_RPC_BYTES {
                    let resp = RpcResponse {
                        id: 0,
                        ok: false,
                        result: None,
                        error: Some("request exceeds 8MiB cap".to_owned()),
                    };
                    write_resp(&mut stream, &resp);
                    active_rpc = true;
                    continue;
                }
                if let Ok(req) = serde_json::from_str::<RpcRequest>(&line) {
                    if req.method == "page.wait" {
                        let tab_id = resolve_tab_id(&engine, req.params.get("tab_id").and_then(|v| v.as_str()))
                            .unwrap_or_default();
                        let timeout_ms = req.params.get("timeout_ms").and_then(|v| v.as_u64()).unwrap_or(10_000);
                        pending_waits.push(PendingWait {
                            stream,
                            request_id: req.id,
                            tab_id,
                            load: req.params.get("load").and_then(|v| v.as_str()).map(str::to_owned),
                            selector: req.params.get("selector").and_then(|v| v.as_str()).map(str::to_owned),
                            text: req.params.get("text").and_then(|v| v.as_str()).map(str::to_owned),
                            url_substr: req.params.get("url").and_then(|v| v.as_str()).map(str::to_owned),
                            timeout_ms,
                            deadline: Instant::now() + Duration::from_millis(timeout_ms),
                        });
                        continue;
                    }
                }
                let (resp, active, is_shutdown) =
                    respond_to_line(&line, &mut engine, &store, &mut deltas, &listener, &mut pending);
                if active {
                    active_rpc = true;
                }
                write_resp(&mut stream, &resp);
                if is_shutdown {
                    shutdown = true;
                    break;
                }
            }
        }
        if active_rpc {
            last_activity_at = Instant::now();
        }
        if handled {
            engine.pump_events();
            flush_history(&engine, &store);
        }
        let tabs = engine.list_tabs();
        let mut next_capture_deadline = None;
        if !tabs.is_empty() {
            let any_loading = tabs.iter().any(|t| t.is_loading);
            if any_loading {
                last_activity_at = Instant::now();
            }
            let capture_interval = if any_loading || last_activity_at.elapsed() < Duration::from_millis(2500) {
                Duration::from_millis(16)
            } else {
                Duration::from_millis(50)
            };
            next_capture_deadline = Some(capture_schedule.deadline(capture_interval));
            if capture_schedule.is_due(Instant::now(), capture_interval) {
                let capture_started = Instant::now();
                engine.capture_frames();
                capture_schedule.record(capture_started, Instant::now(), capture_interval);
                next_capture_deadline = Some(capture_schedule.deadline(capture_interval));
            }
        }
        engine.prune_dead_focus_owner(herdr_browser::ipc::is_consumer_live);
        if herdr_browser::ipc::should_shutdown_daemon(
            tabs.is_empty(),
            herdr_browser::ipc::live_consumers(),
            last_activity_at.elapsed(),
        ) {
            shutdown = true;
            break;
        }
        std::thread::sleep(capture_poll_sleep(Instant::now(), next_capture_deadline));
    }
    let _ = std::fs::remove_file(herdr_browser::ipc::socket_path());
    Ok(())
}

#[derive(Clone, Copy)]
struct CaptureSchedule {
    last_start: Instant,
}

impl CaptureSchedule {
    fn new(now: Instant) -> Self {
        Self { last_start: now }
    }

    fn is_due(&mut self, now: Instant, interval: Duration) -> bool {
        now >= self.last_start + interval
    }

    fn deadline(&self, interval: Duration) -> Instant {
        self.last_start + interval
    }

    fn record(&mut self, started: Instant, finished: Instant, interval: Duration) {
        self.last_start = if finished.duration_since(started) >= interval {
            finished
        } else {
            started
        };
    }
}

fn capture_poll_sleep(now: Instant, deadline: Option<Instant>) -> Duration {
    let poll_interval = Duration::from_millis(4);
    match deadline {
        Some(deadline) => deadline
            .checked_duration_since(now)
            .unwrap_or(Duration::from_millis(1))
            .min(poll_interval)
            .max(Duration::from_millis(1)),
        None => poll_interval,
    }
}

fn handle_rpc(
    req: &RpcRequest,
    engine: &mut WebKitEngine,
    store: &BrowserStore,
    deltas: &mut DeltaTracker,
    listener: &UnixListener,
    pending: &mut Vec<(UnixStream, String)>,
) -> RpcResponse {
    let params = match herdr_browser::ipc::authorize_consumer_params(&req.method, &req.params) {
        Ok(params) => params,
        Err(error) => return RpcResponse {
            id: req.id, ok: false, result: None, error: Some(error.into()),
        },
    };
    let res = dispatch_rpc(&req.method, &params, engine, store, deltas, listener, pending);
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
    listener: &UnixListener,
    pending: &mut Vec<(UnixStream, String)>,
) -> Result<serde_json::Value> {
    match method {
        "consumer.acquire" => {
            Ok(json!({ "consumer_id": herdr_browser::ipc::acquire_consumer() }))
        }
        "consumer.renew" => {
            let consumer_id = p
                .get("consumer_id")
                .and_then(|v| v.as_str())
                .context("consumer_id required")?;
            Ok(json!({ "renewed": herdr_browser::ipc::renew_consumer(consumer_id) }))
        }
        "consumer.release" => {
            let consumer_id = p
                .get("consumer_id")
                .and_then(|v| v.as_str())
                .context("consumer_id required")?;
            let released = herdr_browser::ipc::release_consumer(consumer_id);
            if released {
                engine.blur_consumer(consumer_id);
            }
            Ok(json!({ "released": released }))
        }
        "tab.create" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            anyhow::ensure!(
                herdr_browser::storage::is_valid_profile_id(profile),
                "invalid profile id"
            );
            anyhow::ensure!(store.profile_exists(profile)?, "profile not found: {profile}");
            let url = p.get("url").and_then(|v| v.as_str()).unwrap_or("https://www.google.com");
            let tab = engine.create_tab(profile, url)?;
            let ext_error = match store.list_extensions(profile) {
                Ok(exts) => engine.apply_extensions(&tab.id, &exts).err().map(|e| format!("{e:#}")),
                Err(e) => Some(format!("{e:#}")),
            };
            if let Some(err) = &ext_error {
                eprintln!("herdr-browser: apply_extensions failed: {err}");
            }
            engine.pump_events();
            flush_history(engine, store);
            let mut val = serde_json::to_value(tab)?;
            if let Some(err) = ext_error {
                val["extensions_error"] = json!(err);
            }
            Ok(val)
        }
        "tab.list" => Ok(serde_json::to_value(engine.list_tabs())?),
        "metrics.capture" => {
            let reset = p.get("reset").and_then(|v| v.as_bool()).unwrap_or(false);
            Ok(serde_json::to_value(engine.capture_stage_report(reset))?)
        }
        "tab.activate" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str()).context("tab_id required")?;
            let tab = engine.activate_tab(tab_id)?;
            Ok(serde_json::to_value(tab)?)
        }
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
            engine.pump_events();
            flush_history(engine, store);
            nav_summary(engine, &tab_id)
        }
        "tab.back" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            deltas.invalidate(&tab_id);
            engine.back(&tab_id)?;
            engine.pump_events();
            nav_summary(engine, &tab_id)
        }
        "tab.forward" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            deltas.invalidate(&tab_id);
            engine.forward(&tab_id)?;
            engine.pump_events();
            nav_summary(engine, &tab_id)
        }
        "tab.reload" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let hard = p.get("hard").and_then(|v| v.as_bool()).unwrap_or(false);
            deltas.invalidate(&tab_id);
            engine.reload(&tab_id, hard)?;
            engine.pump_events();
            nav_summary(engine, &tab_id)
        }
        "tab.stop" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.stop_loading(&tab_id)?;
            engine.pump_events();
            nav_summary(engine, &tab_id)
        }
        "tab.zoom" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let zoom = p.get("zoom").and_then(|v| v.as_f64()).unwrap_or(1.0);
            engine.set_zoom(&tab_id, zoom)?;
            Ok(json!({ "zoom": zoom }))
        }
        "tab.focus" => {
            let consumer_id = p
                .get("consumer_id")
                .and_then(|v| v.as_str())
                .context("consumer_id required")?;
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let focused = p
                .get("focused")
                .and_then(|v| v.as_bool())
                .context("focused boolean required")?;
            let generation = p
                .get("generation")
                .and_then(|v| v.as_u64())
                .context("generation u64 required")?;
            let applied = engine.set_tab_focus(&tab_id, consumer_id, generation, focused)?;
            engine.pump_events();
            Ok(json!({ "ok": true, "applied": applied }))
        }
        "tab.viewport" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let width = p.get("width").and_then(|v| v.as_u64()).unwrap_or(1280) as u32;
            let height = p.get("height").and_then(|v| v.as_u64()).unwrap_or(800) as u32;
            let scale = p.get("scale").and_then(|v| v.as_f64()).unwrap_or(1.0);
            let mobile = p.get("mobile").and_then(|v| v.as_bool()).unwrap_or(false);
            engine.set_viewport(&tab_id, ViewportSpec { width, height, scale, mobile })?;
            let tab = engine
                .list_tabs()
                .into_iter()
                .find(|t| t.id == tab_id)
                .context("tab not found")?;
            Ok(serde_json::to_value(tab)?)
        }
        "tab.devtools" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.open_devtools(&tab_id)?;
            Ok(json!({ "ok": true }))
        }
        "page.wait" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let load = p.get("load").and_then(|v| v.as_str());
            let selector = p.get("selector").and_then(|v| v.as_str());
            let text = p.get("text").and_then(|v| v.as_str());
            let url_substr = p.get("url").and_then(|v| v.as_str());
            let timeout_ms = p.get("timeout_ms").and_then(|v| v.as_u64()).unwrap_or(10_000);
            let effective_load = if load.is_none() && selector.is_none() && text.is_none() && url_substr.is_none() {
                Some("load")
            } else {
                load
            };
            let deadline = Instant::now() + Duration::from_millis(timeout_ms);
            loop {
                engine.pump_events();
                flush_history(engine, store);
                let tab = engine
                    .list_tabs()
                    .into_iter()
                    .find(|t| t.id == tab_id)
                    .context("tab not found")?;
                let load_state = engine.load_state(&tab_id)?;
                if let LoadState::Failed(msg) = &load_state
                    && effective_load.is_some()
                {
                    bail!("page load failed: {msg}");
                }
                let mut ready = true;
                if let Some(mode) = effective_load {
                    let ok = match mode {
                        "domcontentloaded" => matches!(
                            load_state,
                            LoadState::Committed | LoadState::Finished
                        ) || engine
                            .eval_js(&tab_id, "document.readyState === 'interactive' || document.readyState === 'complete'")
                            .ok()
                            .and_then(|v| v.get("value").and_then(|b| b.as_bool()))
                            == Some(true),
                        "load" => (matches!(load_state, LoadState::Finished) && !tab.is_loading)
                            || (!tab.is_loading
                                && engine
                                    .eval_js(&tab_id, "document.readyState === 'complete'")
                                    .ok()
                                    .and_then(|v| v.get("value").and_then(|b| b.as_bool()))
                                    == Some(true)),
                        other => bail!("invalid --load mode: {other}"),
                    };
                    if !ok {
                        ready = false;
                    }
                }
                if ready && let Some(substr) = url_substr {
                    if !tab.url.contains(substr) {
                        ready = false;
                    }
                }
                if ready && let Some(sel) = selector {
                    let js = wait_selector_js(sel)?;
                    let found = engine
                        .eval_js(&tab_id, &js)
                        .ok()
                        .and_then(|v| v.get("value").and_then(|b| b.as_bool()))
                        == Some(true);
                    if !found {
                        ready = false;
                    }
                }
                if ready && let Some(txt) = text {
                    let js = wait_text_js(txt)?;
                    let found = engine
                        .eval_js(&tab_id, &js)
                        .ok()
                        .and_then(|v| v.get("value").and_then(|b| b.as_bool()))
                        == Some(true);
                    if !found {
                        ready = false;
                    }
                }
                if ready {
                    return Ok(json!({
                        "ok": true,
                        "tab_id": tab.id,
                        "url": tab.url,
                        "title": tab.title,
                        "is_loading": tab.is_loading,
                        "load_state": load_state,
                    }));
                }
                if Instant::now() >= deadline {
                    bail!("browser_wait_timeout: timed out after {timeout_ms}ms");
                }
                engine.capture_frames();
                drain_pending_readonly(listener, pending, engine, store, deltas);
                std::thread::sleep(Duration::from_millis(25));
            }
        }
        "page.find" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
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
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let expr = p.get("expression").and_then(|v| v.as_str()).context("expression required")?;
            engine.eval_js(&tab_id, expr)
        }
        "page.snapshot" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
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
            let page_url = val.get("url").and_then(|v| v.as_str()).unwrap_or("");
            let lines: Vec<String> = val
                .get("lines")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|s| s.as_str().map(str::to_owned)).collect())
                .unwrap_or_default();
            let flags_key = format!("i={interactive}:s={}:d={}:u={urls}", selector.unwrap_or(""), depth.unwrap_or(12));
            let content = if delta {
                let (_, diff) = deltas.compute(&tab_id, page_url, &flags_key, &lines, full);
                diff
            } else {
                lines.join("\n")
            };
            let document_generation = engine.list_tabs()
                .into_iter()
                .find(|tab| tab.id == tab_id)
                .map(|tab| tab.document_generation)
                .unwrap_or(0);
            Ok(json!({
                "tab_id": tab_id,
                "document_generation": document_generation,
                "url": val.get("url").cloned().unwrap_or(json!("")),
                "title": val.get("title").cloned().unwrap_or(json!("")),
                "content": content,
                "refs_count": val.get("refs").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
                "refs": val.get("refs").cloned().unwrap_or(json!([])),
                "lines": val.get("lines").cloned().unwrap_or(json!([])),
            }))
        }
        "page.text" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let selector = p.get("selector").and_then(|v| v.as_str());
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = match selector {
                Some(target) => with_target_index(action_read_text_js(Some(target))?, target, index)?,
                None => action_read_text_js(None)?,
            };
            let res = engine.eval_js(&tab_id, &expr)?;
            let text = res.get("value").cloned().unwrap_or(json!(""));
            let tab = engine.list_tabs().into_iter().find(|t| t.id == tab_id);
            Ok(json!({
                "url": tab.as_ref().map(|t| t.url.as_str()).unwrap_or(""),
                "title": tab.as_ref().map(|t| t.title.as_str()).unwrap_or(""),
                "text": text,
            }))
        }
        "page.query" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let strings = |key: &str| -> Vec<String> {
                p.get(key).and_then(|v| v.as_array()).into_iter().flatten()
                    .filter_map(|v| v.as_str().map(str::to_owned)).collect()
            };
            let expr = query_js(target, &strings("attrs"), &strings("props"), p.get("all").and_then(|v| v.as_bool()).unwrap_or(false), p.get("text").and_then(|v| v.as_bool()).unwrap_or(false), p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize)?;
            let res = engine.eval_js(&tab_id, &expr)?;
            Ok(res.get("value").cloned().unwrap_or(res))
        }
        "page.click" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            check_document_generation(p.get("document_generation").and_then(|v| v.as_u64()), actual_document_generation(engine, &tab_id))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = herdr_browser::scripts::action_click_js_indexed(target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.fill" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            check_document_generation(p.get("document_generation").and_then(|v| v.as_u64()), actual_document_generation(engine, &tab_id))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let value = p.get("value").and_then(|v| v.as_str()).unwrap_or("");
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = action_fill_js_indexed(target, value, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.type" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let value = p.get("value").and_then(|v| v.as_str()).unwrap_or("");
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_type_js(target, value)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.select" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let value = p.get("value").and_then(|v| v.as_str()).context("value required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_select_js(target, value)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.check" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_check_js(target, true)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.uncheck" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_check_js(target, false)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.hover" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_hover_js(target)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.focus" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let target = p.get("target").and_then(|v| v.as_str()).context("target required")?;
            let index = p.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let expr = with_target_index(action_focus_js(target)?, target, index)?;
            engine.eval_js(&tab_id, &expr)
        }
        "page.dialog_accept" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str());
            let text = p.get("text").and_then(|v| v.as_str());
            let info = engine.accept_dialog(tab_id, text)?;
            Ok(json!({ "accepted": true, "dialog": info }))
        }
        "page.dialog_dismiss" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str());
            let info = engine.dismiss_dialog(tab_id)?;
            Ok(json!({ "dismissed": true, "dialog": info }))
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
            "dialogs": engine.pending_dialogs(),
            "selects": engine.take_pending_selects(),
        })),
        "page.select_option" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            let select_id = p.get("select_id").and_then(|v| v.as_str()).context("select_id required")?;
            let index = p.get("index").and_then(|v| v.as_i64()).context("index required")?;
            engine.select_option(&tab_id, select_id, index)?;
            Ok(json!({ "ok": true }))
        }
        "page.dismiss_select" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            engine.dismiss_select(&tab_id)?;
            Ok(json!({ "ok": true }))
        }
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
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let kind = p.get("kind").and_then(|v| v.as_str()).unwrap_or("click");
            let x = p.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let y = p.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let button = p.get("button").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            engine.mouse_event(&tab_id, kind, x, y, button)?;
            Ok(json!({ "ok": true }))
        }
        "page.scroll" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let x = p.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let y = p.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let dx = p.get("dx").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let dy = p.get("dy").and_then(|v| v.as_f64()).unwrap_or(0.0);
            engine.scroll_event(&tab_id, x, y, dx, dy)?;
            Ok(json!({ "ok": true }))
        }
        "page.key" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let kind = p.get("kind").and_then(|v| v.as_str()).unwrap_or("press");
            let key = p.get("key").and_then(|v| v.as_str()).unwrap_or("");
            let mods = p.get("mods").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            engine.key_event(&tab_id, kind, key, mods)?;
            Ok(json!({ "ok": true }))
        }
        "page.screenshot" => {
            let tab_id = resolve_tab_id(engine, p.get("tab_id").and_then(|v| v.as_str()))?;
            check_expect_url(engine, &tab_id, p.get("expect_url").and_then(|v| v.as_str()))?;
            let path = p.get("path").and_then(|v| v.as_str()).context("path required")?;
            let mut tab = engine
                .list_tabs()
                .into_iter()
                .find(|t| t.id == tab_id)
                .context("tab not found")?;
            if tab.frame_seq == 0 || !std::path::Path::new(&tab.shm_path).exists() {
                tab = engine.ensure_frame_captured(&tab_id)?;
            }
            let bytes = std::fs::read(&tab.shm_path).context("no frame captured yet")?;
            anyhow::ensure!(bytes.len() >= 8, "invalid frame buffer");
            let w = u32::from_le_bytes(bytes[0..4].try_into()?);
            let h = u32::from_le_bytes(bytes[4..8].try_into()?);
            let expected_len = 8usize
                .checked_add(
                    (w as usize)
                        .checked_mul(h as usize)
                        .and_then(|n| n.checked_mul(4))
                        .context("frame size overflow")?,
                )
                .context("frame size overflow")?;
            anyhow::ensure!(
                bytes.len() == expected_len,
                "invalid frame buffer length {} (expected {})",
                bytes.len(),
                expected_len
            );
            let mut bgra = bytes[8..].to_vec();
            if let Some(strokes) = p.get("strokes").and_then(|v| v.as_array()) {
                if !strokes.is_empty() {
                    match gtk::cairo::ImageSurface::create_for_data(
                        bgra,
                        gtk::cairo::Format::ARgb32,
                        w as i32,
                        h as i32,
                        (w * 4) as i32,
                    ) {
                        Ok(surf) => {
                            {
                                if let Ok(cr) = gtk::cairo::Context::new(&surf) {
                                    cr.set_source_rgb(0.937, 0.267, 0.267);
                                    cr.set_line_width(4.0);
                                    cr.set_line_cap(gtk::cairo::LineCap::Round);
                                    cr.set_line_join(gtk::cairo::LineJoin::Round);
                                    let mut total_points = 0usize;
                                    for stroke in strokes.iter().take(500) {
                                        let Some(pts) = stroke.as_array() else { continue };
                                        let mut first = true;
                                        let mut first_xy = (0.0f64, 0.0f64);
                                        let mut stroke_points = 0usize;
                                        for pt in pts {
                                            if total_points >= 10000 { break; }
                                            total_points += 1;
                                            stroke_points += 1;
                                            let Some(nx) = pt.get("x").and_then(|v| v.as_f64()) else { continue };
                                            let Some(ny) = pt.get("y").and_then(|v| v.as_f64()) else { continue };
                                            let px = nx.clamp(0.0, 1.0) * (w as f64);
                                            let py = ny.clamp(0.0, 1.0) * (h as f64);
                                            if first {
                                                cr.move_to(px, py);
                                                first_xy = (px, py);
                                                first = false;
                                            } else {
                                                cr.line_to(px, py);
                                            }
                                        }
                                        if !first {
                                            if stroke_points == 1 {
                                                cr.line_to(first_xy.0, first_xy.1);
                                            }
                                            let _ = cr.stroke();
                                        }
                                    }
                                }
                            }
                            surf.flush();
                            match surf.take_data() {
                                Ok(d) => bgra = d.to_vec(),
                                Err(e) => anyhow::bail!("screenshot surface data unavailable: {e:?}"),
                            }
                        }
                        Err(_) => {
                            bgra = bytes[8..].to_vec();
                        }
                    }
                }
            }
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
        "page.capture_png" => {
            #[derive(serde::Deserialize)]
            #[serde(deny_unknown_fields)]
            struct CapturePngArgs { tab_id: String, url: String, document_generation: u64 }
            let args: CapturePngArgs = serde_json::from_value(p.clone()).context("invalid page.capture_png request")?;
            anyhow::ensure!(args.url.starts_with("file:///") && !args.url.contains('?') && !args.url.contains('#'), "only local fixture URLs are allowed");
            let tab = engine.list_tabs().into_iter().find(|tab| tab.id == args.tab_id).context("tab not found")?;
            anyhow::ensure!(tab.url == args.url, "browser_expected_url_mismatch: fixture URL changed");
            check_document_generation(Some(args.document_generation), tab.document_generation)?;
            let tab = if tab.frame_seq == 0 || !std::path::Path::new(&tab.shm_path).exists() {
                engine.ensure_frame_captured(&args.tab_id)?
            } else { tab };
            let mut frame = std::fs::File::open(&tab.shm_path).context("no frame captured yet")?;
            let mut header = [0u8; 8];
            frame.read_exact(&mut header).context("invalid frame buffer")?;
            let w = u32::from_le_bytes(header[0..4].try_into()?);
            let h = u32::from_le_bytes(header[4..8].try_into()?);
            anyhow::ensure!(w > 0 && w <= 1920 && h > 0 && h <= 1080, "screenshot dimensions exceed 1920x1080");
            let raw_len = (w as usize).checked_mul(h as usize).and_then(|n| n.checked_mul(4)).context("frame size overflow")?;
            anyhow::ensure!(raw_len <= 8_294_400, "frame exceeds byte limit");
            let mut bgra = vec![0u8; raw_len];
            frame.read_exact(&mut bgra).context("truncated frame buffer")?;
            let mut extra = [0u8; 1];
            anyhow::ensure!(frame.read(&mut extra)? == 0, "invalid frame buffer length");
            let mut rgba = Vec::with_capacity(raw_len);
            for px in bgra.chunks_exact(4) { rgba.extend_from_slice(&[px[2], px[1], px[0], px[3]]); }
            let pixbuf = gdk_pixbuf::Pixbuf::from_bytes(
                &gdk_pixbuf::glib::Bytes::from_owned(rgba), gdk_pixbuf::Colorspace::Rgb,
                true, 8, w as i32, h as i32, (w * 4) as i32,
            );
            let png = pixbuf.save_to_bufferv("png", &[]).context("PNG encoding failed")?;
            anyhow::ensure!(!png.is_empty() && png.len() <= 2_097_152, "encoded PNG exceeds 2097152 byte limit");
            anyhow::ensure!(png.starts_with(b"\x89PNG\r\n\x1a\n"), "PNG encoder returned invalid data");
            Ok(json!({
                "tab_id":args.tab_id,"url":args.url,"document_generation":args.document_generation,
                "mime_type":"image/png","width":w,"height":h,"byte_len":png.len(),
                "png_base64":herdr_browser::mcp::encode_base64(&png)
            }))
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
            if let Some(n) = p.get("netscape").and_then(|v| v.as_str()) {
                anyhow::ensure!(
                    n.len() <= herdr_browser::ipc::MAX_RPC_BYTES,
                    "cookies import exceeds 8MiB cap"
                );
            }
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
            let mut ext_error: Option<String> = None;
            match store.list_extensions(&ext.profile_id) {
                Ok(exts) => {
                    for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == ext.profile_id) {
                        if ext_error.is_none() {
                            if let Err(e) = engine.apply_extensions(&tab.id, &exts) {
                                eprintln!("herdr-browser: apply_extensions failed: {e:#}");
                                ext_error = Some(format!("{e:#}"));
                            }
                        }
                    }
                }
                Err(e) => {
                    eprintln!("herdr-browser: list_extensions failed: {e:#}");
                    ext_error = Some(format!("{e:#}"));
                }
            }
            Ok(json!({ "ok": true, "extensions_error": ext_error }))
        }
        "extensions.toggle" => {
            let id = p.get("id").and_then(|v| v.as_str()).context("id required")?;
            let enabled = p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            store.set_extension_enabled(id, enabled)?;
            let mut ext_error: Option<String> = None;
            match store.list_extensions(profile) {
                Ok(exts) => {
                    for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == profile) {
                        if ext_error.is_none() {
                            if let Err(e) = engine.apply_extensions(&tab.id, &exts) {
                                eprintln!("herdr-browser: apply_extensions failed: {e:#}");
                                ext_error = Some(format!("{e:#}"));
                            }
                        }
                    }
                }
                Err(e) => {
                    eprintln!("herdr-browser: list_extensions failed: {e:#}");
                    ext_error = Some(format!("{e:#}"));
                }
            }
            Ok(json!({ "ok": true, "extensions_error": ext_error }))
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
        "daemon.shutdown" => {
            anyhow::ensure!(
                herdr_browser::ipc::can_shutdown_daemon(
                    engine.list_tabs().is_empty(),
                    herdr_browser::ipc::live_consumers()
                ),
                "daemon_in_use: another browser consumer is active"
            );
            Ok(json!({ "ok": true }))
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
    println!("{}", agent_help_text());
}

fn agent_help_text() -> &'static str {
    concat!(
        "herdr-browser (Rust + WebKitGTK, zero Chromium)\n\
         Commands:\n\
         \x20 open <url> [--profile <id>] [--show] [--wait]\n\
         \x20 tabs | metrics [--reset] | switch <tab_id> | close <tab_id> | goto <url> [--wait] | back | forward | reload [--hard] | stop\n\
         \x20 wait [--tab <id>] [--load domcontentloaded|load] [--selector <css>] [--text <substr>] [--url <substr>] [--timeout-ms <ms>]\n\
         \x20 snapshot [--interactive] [--delta] [--full] [--selector <target>] [--depth <n>] [--urls] [--expect-url <substr>] [--json]\n\
         \x20 snapshot --json returns structured refs/lines plus tab_id and document_generation\n\
         \x20 text [--selector <target>] [--index <n>] [--expect-url <substr>]\n\
         \x20 query <target> [--attr <name>]... [--prop <name>]... [--all] [--text] [--index <n>]\n\
         \x20 click <target> [--index <n>] [--document-generation <n>] | fill <target> [--index <n>] [--document-generation <n>] [--value <v> | --value-stdin] | type <target> [--index <n>] [<text> | --value <v> | --value-stdin]\n\
         \x20 click/fill accept document_generation from a snapshot to reject stale refs with browser_document_changed.\n\
         \x20 select <target> <value> [--index <n>] | check <target> [--index <n>] | uncheck <target> [--index <n>] | hover <target> [--index <n>] | focus <target> [--index <n>]\n\
         \x20 Targets accept CSS, @eN, role=NAME, label=TEXT, or text=TEXT; --index is 0-based.\n\
         \x20 dialog accept [--text <v>] | dialog dismiss\n\
         \x20 eval <js> | console [--clear] | network [--clear] | screenshot <path.png> | find <query> [--prev]\n\
         \x20 zoom <level> | viewport <w> <h> [--scale <s>] [--mobile] | devtools | pick | events\n\
         \x20 Note: page actions support --tab <id> and --expect-url <substr>."
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_poll_sleep_caps_rpc_polling_and_avoids_zero_duration() {
        let now = Instant::now();

        assert_eq!(capture_poll_sleep(now, None), Duration::from_millis(4));
        assert_eq!(
            capture_poll_sleep(now, Some(now + Duration::from_millis(2))),
            Duration::from_millis(2)
        );
        assert_eq!(
            capture_poll_sleep(now, Some(now)),
            Duration::from_millis(1)
        );
        assert_eq!(
            capture_poll_sleep(now, Some(now + Duration::from_millis(10))),
            Duration::from_millis(4)
        );
    }

    #[test]
    fn capture_schedule_uses_start_to_start_cadence_and_recomputes_interval_changes() {
        let start = Instant::now();
        let mut schedule = CaptureSchedule::new(start);

        assert!(!schedule.is_due(start + Duration::from_millis(15), Duration::from_millis(16)));
        assert!(schedule.is_due(start + Duration::from_millis(16), Duration::from_millis(16)));

        schedule.record(start + Duration::from_millis(50), start + Duration::from_millis(55), Duration::from_millis(50));
        assert!(!schedule.is_due(start + Duration::from_millis(65), Duration::from_millis(16)));
        assert!(schedule.is_due(start + Duration::from_millis(66), Duration::from_millis(16)));
    }

    #[test]
    fn capture_schedule_waits_a_full_interval_after_an_overrun() {
        let start = Instant::now();
        let interval = Duration::from_millis(16);
        let mut schedule = CaptureSchedule::new(start);

        schedule.record(start, start + Duration::from_millis(20), interval);
        assert!(!schedule.is_due(start + Duration::from_millis(35), interval));
        assert!(schedule.is_due(start + Duration::from_millis(36), interval));
    }

    #[test]
    fn stale_document_generation_is_rejected() {
        assert!(check_document_generation(Some(3), 4).is_err());
        assert!(check_document_generation(Some(3), 3).is_ok());
        assert!(check_document_generation(None, 4).is_ok());
    }

    #[test]
    fn named_failure_codes() {
        assert_eq!(failure_code("browser_wait_timeout: timed out"), Some("condition_unmet"));
        assert_eq!(
            failure_code("browser_document_changed: generation changed"),
            Some("document_changed")
        );
        assert_eq!(failure_code("browser_stale_ref: element disconnected"), Some("stale_ref"));
        assert_eq!(failure_code("unclassified error"), None);
    }

    #[test]
    fn rpc_error_envelope_adds_failure_code_without_removing_legacy_fields() {
        let (reader, mut writer) = std::os::unix::net::UnixStream::pair().unwrap();
        write_resp(
            &mut writer,
            &RpcResponse {
                id: 7,
                ok: false,
                result: None,
                error: Some("browser_stale_ref: element disconnected".into()),
            },
        );
        let mut line = String::new();
        std::io::BufRead::read_line(&mut std::io::BufReader::new(reader), &mut line).unwrap();
        let value: serde_json::Value = serde_json::from_str(&line).unwrap();
        assert_eq!(value["id"], 7);
        assert_eq!(value["ok"], false);
        assert_eq!(value["error"], "browser_stale_ref: element disconnected");
        assert_eq!(value["failure_code"], "stale_ref");
    }

    #[test]
    fn rpc_wait_concurrency_classification() {
        assert!(!rpc_is_read_only("page.wait", &json!({"timeout_ms": 5000})));
        assert!(rpc_is_read_only("tab.list", &json!({})));
        assert!(rpc_is_read_only("page.snapshot", &json!({})));
    }

    #[test]
    fn visible_browser_frame_demand_keeps_capture_rpc_active_only_when_requested() {
        let no_demand = json!({});
        let demand = json!({"capture_demand": true});

        assert!(!rpc_is_active("tab.list", &no_demand));
        assert!(rpc_is_active("tab.list", &demand));
        assert!(!rpc_is_read_only("tab.list", &demand));
        assert!(rpc_is_read_only("tab.list", &no_demand));
        assert!(!rpc_is_active("page.poll_events", &no_demand));
        assert!(rpc_is_active("tab.activate", &no_demand));
    }

    #[test]
    fn metrics_capture_rpc_is_read_only_unless_resetting() {
        assert!(rpc_is_read_only("metrics.capture", &json!({"reset": false})));
        assert!(!rpc_is_read_only("metrics.capture", &json!({"reset": true})));
        assert!(!rpc_is_active("metrics.capture", &json!({"reset": false})));
        assert!(!rpc_is_active("metrics.capture", &json!({"reset": true})));
    }

    #[test]
    fn metrics_cli_accepts_optional_reset_flag() {
        let cli = Cli::try_parse_from(["herdr-browser", "metrics", "--reset"]).unwrap();
        assert!(matches!(cli.cmd, Cmd::Metrics { reset: true }));
        let cli = Cli::try_parse_from(["herdr-browser", "metrics"]).unwrap();
        assert!(matches!(cli.cmd, Cmd::Metrics { reset: false }));
    }

    #[test]
    fn agent_help_text_contains_current_contract() {
        let help = agent_help_text();
        for expected in [
            "query",
            "metrics [--reset]",
            "--index",
            "role=NAME",
            "snapshot --json",
            "--timeout-ms",
            "--tab <id>",
            "--expect-url",
            "document_generation",
            "browser_document_changed",
        ] {
            assert!(help.contains(expected), "agent help should contain {expected}");
        }
        assert!(!help.contains("snapshot --json --delta"));
    }

    #[test]
    fn snapshot_text_output_prints_only_content() {
        let res = json!({"content": "hello", "refs": [], "lines": []});
        assert_eq!(format_snapshot_output(&res, false), "hello");
    }

    #[test]
    fn snapshot_text_output_without_content_is_pretty_json() {
        let res = json!({"refs": [], "lines": []});
        assert_eq!(format_snapshot_output(&res, false), serde_json::to_string_pretty(&res).unwrap());
    }

    #[test]
    fn snapshot_json_output_keeps_complete_object() {
        let res = json!({"content": "hello", "refs": [{"id": "e1"}], "lines": ["hello"]});
        let output = format_snapshot_output(&res, true);
        assert_eq!(output, serde_json::to_string_pretty(&res).unwrap());
        assert!(output.contains("\"refs\""));
        assert!(output.contains("\"lines\""));
    }

    #[test]
    fn wait_params_support_load_only() {
        assert_eq!(
            wait_params(Some("tab-1"), Some("load"), None, None, None, 10000),
            json!({
                "tab_id": "tab-1", "load": "load", "selector": null,
                "text": null, "url": null, "timeout_ms": 10000
            })
        );
    }

    #[test]
    fn query_params_preserve_requested_options() {
        assert_eq!(
            query_params(Some("tab-2".into()), "text=save".into(), vec!["title".into()], vec!["value".into()], true, true, 3, Some("/account".into())),
            json!({"tab_id":"tab-2","target":"text=save","attrs":["title"],"props":["value"],"all":true,"text":true,"index":3,"expect_url":"/account"})
        );
    }

    #[test]
    fn target_params_send_action_index() {
        assert_eq!(
            target_params(
                Some("tab".into()),
                "text=Send".into(),
                2,
                Some("/form".into()),
                Some(17),
            ),
            json!({
                "tab_id":"tab", "target":"text=Send", "index":2,
                "expect_url":"/form", "document_generation":17
            })
        );
    }

    #[test]
    fn target_params_keep_generation_optional_for_legacy_calls() {
        assert_eq!(
            target_params(Some("tab".into()), "#submit".into(), 0, None, None),
            json!({
                "tab_id":"tab", "target":"#submit", "index":0,
                "expect_url":null, "document_generation":null
            })
        );
    }

    #[test]
    fn action_generation_from_before_navigation_is_rejected() {
        let params = target_params(
            Some("tab-1".into()),
            "@e1".into(),
            0,
            Some("file:///fixture.html".into()),
            Some(4),
        );
        let stale_generation = params["document_generation"].as_u64();

        let error = check_document_generation(stale_generation, 5).unwrap_err();
        assert!(format!("{error:#}").contains("browser_document_changed"));
    }

    #[test]
    fn wait_params_support_load_and_url() {
        assert_eq!(
            wait_params(Some("tab-1"), Some("load"), None, None, Some("/ready"), 2000),
            json!({
                "tab_id": "tab-1", "load": "load", "selector": null,
                "text": null, "url": "/ready", "timeout_ms": 2000
            })
        );
    }

    #[test]
    fn wait_params_without_criteria_match_existing_null_parameters() {
        assert_eq!(
            wait_params(None, None, None, None, None, 10000),
            json!({
                "tab_id": null, "load": null, "selector": null,
                "text": null, "url": null, "timeout_ms": 10000
            })
        );
    }

    #[test]
    fn normalize_url_handles_local_ipv6_zero_file_and_search() {
        assert_eq!(normalize_url("[::1]:3000"), "http://[::1]:3000");
        assert_eq!(normalize_url("[::1]:8080/api"), "http://[::1]:8080/api");
        assert_eq!(normalize_url("0.0.0.0:3000"), "http://0.0.0.0:3000");
        assert_eq!(normalize_url("Localhost:5173"), "http://Localhost:5173");
        assert_eq!(normalize_url("LOCALHOST/test"), "http://LOCALHOST/test");
        assert_eq!(normalize_url("file:///tmp/index.html"), "file:///tmp/index.html");
        assert_eq!(normalize_url("FILE:///tmp/index.html"), "file:///tmp/index.html");
        assert_eq!(normalize_url("about:blank"), "about:blank");
        assert_eq!(normalize_url("example.com"), "https://example.com");
        assert_eq!(
            normalize_url("rust webkit"),
            "https://www.google.com/search?q=rust+webkit"
        );
    }
}
