use anyhow::{Context, Result, bail};
use clap::{Parser, Subcommand};
use herdr_browser::cookies_import::{find_firefox_cookie_dbs, parse_netscape_cookies, read_firefox_cookies};
use herdr_browser::engine::webkit::{WebKitEngine, start_picker_script};
use herdr_browser::engine::{BrowserEngine, DeltaTracker, LoadState, ViewportSpec};
use herdr_browser::ipc::{
    RpcRequest, RpcResponse, bind_listener, send_rpc, send_rpc_with_timeout,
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
    /// Run background WebKitGTK browser daemon (used by herdr-app & CLI)
    Daemon {
        #[command(subcommand)]
        action: Option<DaemonCmd>,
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
    /// Manage consumer leases
    Consumer {
        action: String,
        consumer_id: Option<String>,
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

fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.cmd {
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
        Cmd::Click { target, index, tab, expect_url } => {
            let res = send_rpc("page.click", target_params(tab, target, index, expect_url))?;
            println!("{}", serde_json::to_string_pretty(&res)?);
            Ok(())
        }
        Cmd::Fill { target, index, value, value_stdin, tab, expect_url } => {
            let text = read_text_arg(None, value, value_stdin)?;
            let mut params = target_params(tab, target, index, expect_url);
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
        Cmd::Consumer { action, consumer_id } => {
            let res = match action.as_str() {
                "acquire" => send_rpc("consumer.acquire", json!({}))?,
                "renew" => send_rpc("consumer.renew", json!({
                    "consumer_id": consumer_id.context("consumer_id required")?
                }))?,
                "release" => send_rpc("consumer.release", json!({
                    "consumer_id": consumer_id.context("consumer_id required")?
                }))?,
                _ => bail!("consumer action must be acquire, renew, or release"),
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
) -> serde_json::Value {
    json!({"tab_id":tab,"target":target,"index":index,"expect_url":expect_url})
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
            let is_shutdown = req.method == "daemon.shutdown";
            (
                handle_rpc(&req, engine, store, deltas, listener, pending),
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
        "tab.list" | "page.poll_events" | "settings.get" | "profile.list" | "consumer.renew"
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
    let mut keepalive_clients: Vec<UnixStream> = Vec::new();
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
        let mut input_rpc = false;

        // First drain ready requests on existing keep-alive client connections.
        let mut ready_streams: Vec<UnixStream> = Vec::new();
        let mut retained_clients: Vec<UnixStream> = Vec::new();
        for stream in keepalive_clients.drain(..) {
            if stream_has_readable_data(&stream) {
                ready_streams.push(stream);
            } else {
                retained_clients.push(stream);
            }
        }
        keepalive_clients = retained_clients;
        while let Ok((stream, _)) = listener.accept() {
            if !herdr_browser::ipc::peer_is_same_user(&stream) {
                continue;
            }
            ready_streams.push(stream);
        }

        for mut stream in ready_streams {
            if let Some(line) = read_request_line(&stream, &mut engine, &store) {
                handled = true;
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
                    if matches!(req.method.as_str(), "page.mouse" | "page.scroll" | "page.key" | "tab.viewport") {
                        input_rpc = true;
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
                if keepalive_clients.len() < 16 {
                    keepalive_clients.push(stream);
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
        let mut next_capture_deadline = None;
        if engine.has_tabs() {
            let any_loading = engine.any_loading();
            if any_loading {
                last_activity_at = Instant::now();
            }
            let capture_interval = if any_loading || last_activity_at.elapsed() < Duration::from_millis(2500) {
                Duration::from_millis(16)
            } else {
                Duration::from_millis(50)
            };
            next_capture_deadline = Some(capture_schedule.deadline(capture_interval));
            let now = Instant::now();
            let expedite_input = input_rpc && now.duration_since(capture_schedule.last_start) >= Duration::from_millis(4);
            if expedite_input || capture_schedule.is_due(now, capture_interval) {
                let capture_started = Instant::now();
                engine.capture_frames();
                capture_schedule.record(capture_started, Instant::now(), capture_interval);
                next_capture_deadline = Some(capture_schedule.deadline(capture_interval));
            }
        }
        wait_for_rpc_or_timeout(&listener, &keepalive_clients, capture_poll_sleep(Instant::now(), next_capture_deadline));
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

fn stream_has_readable_data(stream: &UnixStream) -> bool {
    use std::os::fd::AsRawFd;
    let mut pfd = libc::pollfd {
        fd: stream.as_raw_fd(),
        events: libc::POLLIN,
        revents: 0,
    };
    unsafe { libc::poll(&mut pfd, 1, 0) > 0 && (pfd.revents & (libc::POLLIN | libc::POLLHUP | libc::POLLERR)) != 0 }
}

fn wait_for_rpc_or_timeout(listener: &UnixListener, clients: &[UnixStream], timeout: Duration) {
    use std::os::fd::AsRawFd;
    let mut pfds = Vec::with_capacity(1 + clients.len());
    pfds.push(libc::pollfd {
        fd: listener.as_raw_fd(),
        events: libc::POLLIN,
        revents: 0,
    });
    for client in clients {
        pfds.push(libc::pollfd {
            fd: client.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        });
    }
    let ms = timeout.as_millis().clamp(1, i32::MAX as u128) as libc::c_int;
    unsafe {
        let _ = libc::poll(pfds.as_mut_ptr(), pfds.len() as libc::nfds_t, ms);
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
    let res = dispatch_rpc(&req.method, &req.params, engine, store, deltas, listener, pending);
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
        "tab.create" => {
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            anyhow::ensure!(
                herdr_browser::storage::is_valid_profile_id(profile),
                "invalid profile id"
            );
            anyhow::ensure!(store.profile_exists(profile)?, "profile not found: {profile}");
            let url = p.get("url").and_then(|v| v.as_str()).unwrap_or("https://www.google.com");
            let tab = engine.create_tab(profile, url)?;
            let ext_error = apply_tab_extensions(engine, store, &tab.id, profile);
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
        "consumer.acquire" => Ok(json!({ "consumer_id": acquire_consumer_lease() })),
        "consumer.renew" => {
            let id = p.get("consumer_id").and_then(|v| v.as_str()).context("consumer_id required")?;
            Ok(json!({ "renewed": renew_consumer_lease(id) }))
        }
        "consumer.release" => {
            let id = p.get("consumer_id").and_then(|v| v.as_str()).context("consumer_id required")?;
            Ok(json!({ "released": release_consumer_lease(id) }))
        }
        "tab.activate" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str()).context("tab_id required")?;
            let tab = engine.activate_tab(tab_id)?;
            Ok(serde_json::to_value(tab)?)
        }
        "tab.focus" => {
            let tab_id = p.get("tab_id").and_then(|v| v.as_str()).context("tab_id required")?;
            let focused = p.get("focused").and_then(|v| v.as_bool()).unwrap_or(true);
            let consumer_id = p.get("consumer_id").and_then(|v| v.as_str()).unwrap_or("");
            if focused {
                let _ = engine.activate_tab(tab_id)?;
            }
            update_tab_focus_state(tab_id, consumer_id, focused);
            Ok(json!({ "ok": true, "tab_id": tab_id, "focused": focused }))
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
            let (w, h, mut bgra) = read_shm_frame_bytes(std::path::Path::new(&tab.shm_path))?;
            let orig_bgra = bgra.clone();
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
                            bgra = orig_bgra;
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
            clear_reported_missing_extension(&ext.id);
            let mut ext_error: Option<String> = None;
            for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == ext.profile_id) {
                if let Some(err) = apply_tab_extensions(engine, store, &tab.id, &ext.profile_id) {
                    if ext_error.is_none() {
                        ext_error = Some(err);
                    }
                }
            }
            Ok(json!({ "ok": true, "extensions_error": ext_error }))
        }
        "extensions.toggle" => {
            let id = p.get("id").and_then(|v| v.as_str()).context("id required")?;
            let enabled = p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            let profile = p.get("profile_id").and_then(|v| v.as_str()).unwrap_or("default");
            store.set_extension_enabled(id, enabled)?;
            clear_reported_missing_extension(id);
            let mut ext_error: Option<String> = None;
            for tab in engine.list_tabs().into_iter().filter(|t| t.profile_id == profile) {
                if let Some(err) = apply_tab_extensions(engine, store, &tab.id, profile) {
                    if ext_error.is_none() {
                        ext_error = Some(err);
                    }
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
        "daemon.shutdown" => Ok(json!({ "ok": true })),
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

fn read_shm_frame_bytes(path: &std::path::Path) -> Result<(u32, u32, Vec<u8>)> {
    let bytes = std::fs::read(path).context("no frame captured yet")?;
    anyhow::ensure!(bytes.len() >= 8, "invalid frame buffer");
    if &bytes[0..8] == b"HRING02\0" {
        use std::os::fd::AsRawFd;
        use std::sync::atomic::{AtomicU64, Ordering};
        let file = std::fs::File::open(path).context("open shm ring")?;
        let file_len = usize::try_from(file.metadata()?.len()).context("ring length overflow")?;
        anyhow::ensure!(file_len >= 96, "invalid shm ring header");
        let ptr = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                file_len,
                libc::PROT_READ,
                libc::MAP_SHARED,
                file.as_raw_fd(),
                0,
            )
        };
        anyhow::ensure!(ptr != libc::MAP_FAILED && !ptr.is_null(), "mmap shm ring failed");
        let result = (|| -> Result<(u32, u32, Vec<u8>)> {
            let base = ptr as *const u8;
            let slot_cap = u32::from_le_bytes(unsafe { std::slice::from_raw_parts(base.add(16), 4) }.try_into()?) as usize;
            let slot_count = u32::from_le_bytes(unsafe { std::slice::from_raw_parts(base.add(20), 4) }.try_into()?) as usize;
            anyhow::ensure!(slot_cap > 0 && slot_count > 0 && slot_count <= 3, "invalid ring geometry");
            for _ in 0..3 {
                let pub_word = unsafe { (*(base.add(8) as *const AtomicU64)).load(Ordering::Acquire) };
                let seq = pub_word >> 2;
                let slot = (pub_word & 3) as usize;
                if seq == 0 || slot >= slot_count {
                    continue;
                }
                let gen_ptr = unsafe { base.add(24 + slot * 8) as *const AtomicU64 };
                let g1 = unsafe { (*gen_ptr).load(Ordering::Acquire) };
                if g1 == 0 || (g1 & 1) != 0 {
                    continue;
                }
                let dim_off = 48 + slot * 8;
                let w = u32::from_le_bytes(unsafe { std::slice::from_raw_parts(base.add(dim_off), 4) }.try_into()?);
                let h = u32::from_le_bytes(unsafe { std::slice::from_raw_parts(base.add(dim_off + 4), 4) }.try_into()?);
                let expected = (w as usize)
                    .checked_mul(h as usize)
                    .and_then(|n| n.checked_mul(4))
                    .context("frame size overflow")?;
                anyhow::ensure!(expected <= slot_cap, "ring frame exceeds slot capacity");
                let offset = 96usize
                    .checked_add(slot.checked_mul(slot_cap).context("ring offset overflow")?)
                    .context("ring offset overflow")?;
                anyhow::ensure!(offset.checked_add(expected).context("ring end overflow")? <= file_len, "ring frame truncated");
                let mut out = Vec::with_capacity(expected);
                out.extend_from_slice(unsafe { std::slice::from_raw_parts(base.add(offset), expected) });
                std::sync::atomic::fence(Ordering::Acquire);
                let g2 = unsafe { (*gen_ptr).load(Ordering::Acquire) };
                if g1 == g2 && (g2 & 1) == 0 {
                    return Ok((w, h, out));
                }
            }
            bail!("shm ring frame changed during screenshot read")
        })();
        unsafe {
            libc::munmap(ptr, file_len);
        }
        return result;
    }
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
    Ok((w, h, bytes[8..].to_vec()))
}

fn consumer_leases() -> &'static std::sync::Mutex<std::collections::HashSet<String>> {
    static LEASES: std::sync::OnceLock<std::sync::Mutex<std::collections::HashSet<String>>> =
        std::sync::OnceLock::new();
    LEASES.get_or_init(|| std::sync::Mutex::new(std::collections::HashSet::new()))
}

fn acquire_consumer_lease() -> String {
    static NEXT_ID: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let id = format!(
        "consumer-{}",
        NEXT_ID.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    );
    if let Ok(mut set) = consumer_leases().lock() {
        set.insert(id.clone());
    }
    id
}

fn renew_consumer_lease(id: &str) -> bool {
    consumer_leases()
        .lock()
        .is_ok_and(|set| set.contains(id))
}

fn release_consumer_lease(id: &str) -> bool {
    consumer_leases()
        .lock()
        .is_ok_and(|mut set| set.remove(id))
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
         \x20 click <target> [--index <n>] | fill <target> [--index <n>] [--value <v> | --value-stdin] | type <target> [--index <n>] [<text> | --value <v> | --value-stdin]\n\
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
    fn consumer_lease_lifecycle_acquire_renew_release() {
        let id = acquire_consumer_lease();
        assert!(id.starts_with("consumer-"));
        assert!(renew_consumer_lease(&id));
        assert!(release_consumer_lease(&id));
        assert!(!renew_consumer_lease(&id));
        assert!(!release_consumer_lease(&id));
    }

    #[test]
    fn read_shm_frame_bytes_reads_ring_and_legacy_formats() {
        let dir = tempfile::tempdir().unwrap();
        let legacy = dir.path().join("legacy.bgra");
        let mut legacy_bytes = Vec::new();
        legacy_bytes.extend_from_slice(&2u32.to_le_bytes());
        legacy_bytes.extend_from_slice(&1u32.to_le_bytes());
        legacy_bytes.extend_from_slice(&[1, 2, 3, 4, 5, 6, 7, 8]);
        std::fs::write(&legacy, &legacy_bytes).unwrap();
        assert_eq!(read_shm_frame_bytes(&legacy).unwrap(), (2, 1, vec![1, 2, 3, 4, 5, 6, 7, 8]));

        let ring = dir.path().join("ring.bgra");
        let mut ring_bytes = vec![0u8; 96 + 64 * 3];
        ring_bytes[0..8].copy_from_slice(b"HRING02\0");
        ring_bytes[8..16].copy_from_slice(&((2u64 << 2) | 1).to_le_bytes());
        ring_bytes[16..20].copy_from_slice(&64u32.to_le_bytes());
        ring_bytes[20..24].copy_from_slice(&3u32.to_le_bytes());
        ring_bytes[32..40].copy_from_slice(&2u64.to_le_bytes()); // slot 1 even gen = stable
        ring_bytes[56..60].copy_from_slice(&2u32.to_le_bytes());
        ring_bytes[60..64].copy_from_slice(&1u32.to_le_bytes());
        ring_bytes[96 + 64..96 + 64 + 8].copy_from_slice(&[9, 8, 7, 6, 5, 4, 3, 2]);
        std::fs::write(&ring, &ring_bytes).unwrap();
        assert_eq!(read_shm_frame_bytes(&ring).unwrap(), (2, 1, vec![9, 8, 7, 6, 5, 4, 3, 2]));
    }

    #[test]
    fn wait_for_rpc_or_timeout_wakes_immediately_on_connection() {
        let dir = tempfile::tempdir().unwrap();
        let sock = dir.path().join("wake.sock");
        let listener = UnixListener::bind(&sock).unwrap();
        listener.set_nonblocking(true).unwrap();

        let sock_clone = sock.clone();
        let client = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(5));
            let _ = UnixStream::connect(&sock_clone);
        });

        let started = Instant::now();
        wait_for_rpc_or_timeout(&listener, &[], Duration::from_millis(200));
        let elapsed = started.elapsed();
        client.join().unwrap();
        assert!(elapsed < Duration::from_millis(100), "poll did not wake on RPC: {elapsed:?}");
    }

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
            target_params(Some("tab".into()), "text=Send".into(), 2, Some("/form".into())),
            json!({"tab_id":"tab","target":"text=Send","index":2,"expect_url":"/form"})
        );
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

    #[test]
    fn missing_extension_diagnostic_reports_once_until_reset() {
        let mut reported = std::collections::HashSet::new();
        let exts = vec![herdr_browser::storage::UserExtension {
            id: "testext".into(),
            profile_id: "default".into(),
            name: "Test".into(),
            version: "1.0".into(),
            description: String::new(),
            enabled: true,
            script_path: "/tmp/nonexistent-testext-12345.js".into(),
            run_at: "document_start".into(),
            matches: vec!["https://*/*".into()],
        }];
        let (filtered1, pre1) = filter_unreported_extensions(&exts, &reported);
        assert_eq!(filtered1.len(), 1);
        assert!(pre1.is_none());
        let first = record_extension_warnings(
            vec![("testext".into(), "extension 'testext' skipped".into())],
            &mut reported,
        );
        assert!(first.is_some());

        // Subsequent tab skips already-reported missing extension without re-reading or spamming.
        let (filtered2, _) = filter_unreported_extensions(&exts, &reported);
        assert!(filtered2.is_empty());

        // Resetting on upsert/toggle allows reporting again.
        reported.remove("testext");
        let (filtered3, _) = filter_unreported_extensions(&exts, &reported);
        assert_eq!(filtered3.len(), 1);
    }

    #[test]
    fn consumer_lease_lifecycle_acquire_renew_release() {
        let now = std::time::Instant::now();
        let mut state = ConsumerLeaseState::default();
        let id = state.acquire(now);
        assert!(id.starts_with("consumer-"));
        assert!(state.renew(&id, now + std::time::Duration::from_secs(5)));
        // Expired lease is pruned and renew returns false.
        assert!(!state.renew(&id, now + std::time::Duration::from_secs(25)));
        assert!(!state.release(&id, now + std::time::Duration::from_secs(25)));

        let id2 = state.acquire(now);
        assert!(state.release(&id2, now));
        assert!(!state.renew(&id2, now));

        // Tab focus state tracks focus=true and clears on focus=false.
        let mut focus = std::collections::HashMap::<String, std::collections::HashSet<String>>::new();
        set_tab_focus(&mut focus, "tab-1", "c1", true);
        assert!(focus.get("tab-1").is_some_and(|s| s.contains("c1")));
        set_tab_focus(&mut focus, "tab-1", "c1", false);
        assert!(!focus.contains_key("tab-1"));
    }
}

const CONSUMER_LEASE_TTL: std::time::Duration = std::time::Duration::from_secs(15);
const MAX_CONSUMER_LEASES: usize = 64;

#[derive(Default)]
struct ConsumerLeaseState {
    leases: std::collections::HashMap<String, std::time::Instant>,
    next_id: u64,
}

impl ConsumerLeaseState {
    fn prune_expired(&mut self, now: std::time::Instant) {
        self.leases
            .retain(|_, last| now.saturating_duration_since(*last) <= CONSUMER_LEASE_TTL);
    }

    fn acquire(&mut self, now: std::time::Instant) -> String {
        self.prune_expired(now);
        while self.leases.len() >= MAX_CONSUMER_LEASES {
            if let Some(oldest) = self
                .leases
                .iter()
                .min_by_key(|(_, ts)| *ts)
                .map(|(k, _)| k.clone())
            {
                self.leases.remove(&oldest);
            } else {
                break;
            }
        }
        self.next_id = self.next_id.wrapping_add(1);
        let id = format!("consumer-{}", self.next_id);
        self.leases.insert(id.clone(), now);
        id
    }

    fn renew(&mut self, id: &str, now: std::time::Instant) -> bool {
        self.prune_expired(now);
        if let Some(ts) = self.leases.get_mut(id) {
            *ts = now;
            true
        } else {
            false
        }
    }

    fn release(&mut self, id: &str, now: std::time::Instant) -> bool {
        self.prune_expired(now);
        self.leases.remove(id).is_some()
    }
}

fn consumer_leases() -> &'static std::sync::Mutex<ConsumerLeaseState> {
    static LEASES: std::sync::OnceLock<std::sync::Mutex<ConsumerLeaseState>> =
        std::sync::OnceLock::new();
    LEASES.get_or_init(|| std::sync::Mutex::new(ConsumerLeaseState::default()))
}

fn tab_focus_map(
) -> &'static std::sync::Mutex<std::collections::HashMap<String, std::collections::HashSet<String>>> {
    static FOCUS: std::sync::OnceLock<
        std::sync::Mutex<std::collections::HashMap<String, std::collections::HashSet<String>>>,
    > = std::sync::OnceLock::new();
    FOCUS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

fn set_tab_focus(
    map: &mut std::collections::HashMap<String, std::collections::HashSet<String>>,
    tab_id: &str,
    consumer_id: &str,
    focused: bool,
) {
    let key = if consumer_id.is_empty() { "_" } else { consumer_id };
    if focused {
        map.entry(tab_id.to_owned()).or_default().insert(key.to_owned());
    } else if let Some(set) = map.get_mut(tab_id) {
        set.remove(key);
        if set.is_empty() {
            map.remove(tab_id);
        }
    }
}

fn update_tab_focus_state(tab_id: &str, consumer_id: &str, focused: bool) {
    if let Ok(mut map) = tab_focus_map().lock() {
        set_tab_focus(&mut map, tab_id, consumer_id, focused);
    }
}

fn acquire_consumer_lease() -> String {
    consumer_leases()
        .lock()
        .map(|mut s| s.acquire(std::time::Instant::now()))
        .unwrap_or_else(|_| "consumer-fallback".to_owned())
}

fn renew_consumer_lease(id: &str) -> bool {
    consumer_leases()
        .lock()
        .is_ok_and(|mut s| s.renew(id, std::time::Instant::now()))
}

fn release_consumer_lease(id: &str) -> bool {
    let removed = consumer_leases()
        .lock()
        .is_ok_and(|mut s| s.release(id, std::time::Instant::now()));
    if !id.is_empty() && let Ok(mut map) = tab_focus_map().lock() {
        map.retain(|_, set| {
            set.remove(id);
            !set.is_empty()
        });
    }
    removed
}

fn reported_missing_extensions() -> &'static std::sync::Mutex<std::collections::HashSet<String>> {
    static REPORTED: std::sync::OnceLock<std::sync::Mutex<std::collections::HashSet<String>>> =
        std::sync::OnceLock::new();
    REPORTED.get_or_init(|| std::sync::Mutex::new(std::collections::HashSet::new()))
}

fn clear_reported_missing_extension(id: &str) {
    if let Ok(mut set) = reported_missing_extensions().lock() {
        set.remove(id);
    }
}

fn filter_unreported_extensions(
    exts: &[UserExtension],
    reported: &std::collections::HashSet<String>,
) -> (Vec<UserExtension>, Option<String>) {
    let mut filtered = Vec::with_capacity(exts.len());
    for ext in exts {
        if ext.enabled && reported.contains(&ext.id) && !std::path::Path::new(&ext.script_path).is_file() {
            continue;
        }
        filtered.push(ext.clone());
    }
    (filtered, None)
}

fn record_extension_warnings(
    warnings: Vec<(String, String)>,
    reported: &mut std::collections::HashSet<String>,
) -> Option<String> {
    let mut fresh = Vec::new();
    for (id, diag) in warnings {
        if reported.insert(id) {
            fresh.push(diag);
        }
    }
    if fresh.is_empty() {
        None
    } else {
        Some(fresh.join("; "))
    }
}

fn apply_tab_extensions(
    engine: &WebKitEngine,
    store: &BrowserStore,
    tab_id: &str,
    profile: &str,
) -> Option<String> {
    let exts = match store.list_extensions(profile) {
        Ok(exts) => exts,
        Err(e) => {
            let err = format!("{e:#}");
            eprintln!("herdr-browser: list_extensions failed: {err}");
            return Some(err);
        }
    };
    let filtered = {
        let reported = reported_missing_extensions().lock().ok()?;
        filter_unreported_extensions(&exts, &reported).0
    };
    match engine.apply_extensions_with_warnings(tab_id, &filtered) {
        Ok(warnings) => {
            let diag = if let Ok(mut reported) = reported_missing_extensions().lock() {
                record_extension_warnings(warnings, &mut reported)
            } else {
                None
            };
            if let Some(err) = &diag {
                eprintln!("herdr-browser: {err}");
            }
            diag
        }
        Err(e) => {
            let err = format!("{e:#}");
            eprintln!("herdr-browser: apply_extensions failed: {err}");
            Some(err)
        }
    }
}
