use super::{BrowserEngine, FindStatus, TabInfo, ViewportSpec};
use crate::cookies_import::{ImportedCookie, validate_cookie};
use crate::scripts::{CONSOLE_NETWORK_HOOK, ELEMENT_PICKER_START_JS, PASSWORD_DETECTOR};
use crate::storage::UserExtension;
use anyhow::{Context, Result, bail};
use gtk::prelude::*;
use std::cell::RefCell;
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use webkit2gtk::{
    CookieManagerExt, FindControllerExt, FindOptions, HardwareAccelerationPolicy, SettingsExt,
    UserContentInjectedFrames, UserContentManager, UserContentManagerExt, UserScript,
    UserScriptInjectionTime, WebContext, WebContextExt, WebInspectorExt, WebView, WebViewExt,
    WebsiteDataManager,
};

struct WebKitTab {
    id: String,
    profile_id: String,
    window: gtk::OffscreenWindow,
    webview: WebView,
    ucm: UserContentManager,
    width: u32,
    height: u32,
    mobile: bool,
    shm_path: PathBuf,
    frame_seq: u64,
    last_frame_sig: u64,
    last_find_query: String,
    find_total: u32,
    find_active: u32,
    bgra_buf: Vec<u8>,
}

pub struct WebKitEngine {
    base_dir: PathBuf,
    tabs: HashMap<String, WebKitTab>,
    active_tab_id: Option<String>,
    capture_tick: u64,
    next_id: u64,
    appearance: String,
    pending_passwords: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_picks: Rc<RefCell<Vec<serde_json::Value>>>,
}

impl WebKitEngine {
    pub fn new(base_dir: &Path) -> Result<Self> {
        // OffscreenWindow's GDK backend has no OpenGL support; disable WebKit's
        // GL/DMA-BUF compositor before GTK/WebKit initializes so it renders via Cairo.
        unsafe {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        gtk::init().context("initializing GTK for WebKitGTK")?;
        secure_private_dir(base_dir)?;
        Ok(Self {
            base_dir: base_dir.to_path_buf(),
            tabs: HashMap::new(),
            active_tab_id: None,
            capture_tick: 0,
            next_id: 1,
            appearance: "system".to_owned(),
            pending_passwords: Rc::new(RefCell::new(Vec::new())),
            pending_picks: Rc::new(RefCell::new(Vec::new())),
        })
    }

    pub fn take_pending_picks(&self) -> Vec<serde_json::Value> {
        std::mem::take(&mut *self.pending_picks.borrow_mut())
    }

    pub fn take_pending_passwords(&self) -> Vec<serde_json::Value> {
        self.pending_passwords.borrow().clone()
    }

    pub fn consume_pending_password(
        &self,
        tab_id: &str,
        origin: &str,
        page_url: &str,
        submitted_at: i64,
    ) -> bool {
        let mut events = self.pending_passwords.borrow_mut();
        let Some(index) = events.iter().position(|event| {
            event.get("tab_id").and_then(|v| v.as_str()) == Some(tab_id)
                && event.get("origin").and_then(|v| v.as_str()) == Some(origin)
                && event.get("page_url").and_then(|v| v.as_str()) == Some(page_url)
                && event.get("submitted_at").and_then(|v| v.as_i64()) == Some(submitted_at)
        }) else {
            return false;
        };
        events.remove(index);
        true
    }

    pub fn inject_cookies(&self, tab_id: &str, cookies: &[ImportedCookie]) -> Result<usize> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let Some(ctx) = tab.webview.context() else {
            bail!("webview has no context");
        };
        let Some(cm) = ctx.cookie_manager() else {
            bail!("cookie manager unavailable");
        };
        let mut count = 0usize;
        for c in cookies {
            anyhow::ensure!(validate_cookie(c), "invalid cookie host, path, or name");
            let mut cookie = soup::Cookie::new(
                &c.name,
                &c.value,
                &c.host,
                &c.path,
                if c.expires_unix > 0 { 3600 * 24 * 30 } else { -1 },
            );
            cookie.set_secure(c.secure);
            cookie.set_http_only(c.http_only);
            cm.add_cookie(&mut cookie, None::<&gio::Cancellable>, |_| {});
            count += 1;
        }
        Ok(count)
    }

    pub fn apply_extensions(&self, tab_id: &str, exts: &[UserExtension]) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.ucm.remove_all_scripts();
        Self::install_builtin_scripts(&tab.ucm);
        for ext in exts.iter().filter(|e| e.enabled) {
            if let Ok(source) = std::fs::read_to_string(&ext.script_path) {
                let time = if ext.run_at == "document_start" {
                    UserScriptInjectionTime::Start
                } else {
                    UserScriptInjectionTime::End
                };
                let allow: Vec<&str> = ext.matches.iter().map(String::as_str).collect();
                let script = UserScript::new(
                    &source,
                    UserContentInjectedFrames::TopFrame,
                    time,
                    &allow,
                    &[],
                );
                tab.ucm.add_script(&script);
            }
        }
        Ok(())
    }

    pub fn capture_frames(&mut self) {
        self.capture_tick = self.capture_tick.wrapping_add(1);
        let tick = self.capture_tick;
        let active_id = self.active_tab_id.clone();
        for tab in self.tabs.values_mut() {
            let is_active = active_id.as_deref() == Some(tab.id.as_str());
            if !is_active && tab.frame_seq > 0 && tick % 25 != 0 {
                continue;
            }
            if let Some(pixbuf) = tab.window.pixbuf() {
                let w = pixbuf.width().max(1) as u32;
                let h = pixbuf.height().max(1) as u32;
                let channels = pixbuf.n_channels() as usize;
                let rowstride = pixbuf.rowstride() as usize;
                let src = unsafe { pixbuf.pixels() };
                let mut sig: u64 = ((w as u64) << 32) ^ (h as u64) ^ 0xcbf29ce484222325;
                let step = (src.len() / 4096).max(1);
                for &b in src.iter().step_by(step) {
                    sig ^= b as u64;
                    sig = sig.wrapping_mul(0x100000001b3);
                }
                if sig == tab.last_frame_sig && w == tab.width && h == tab.height && tab.frame_seq > 0 {
                    continue;
                }
                let needed = (w as usize) * (h as usize) * 4;
                if tab.bgra_buf.len() != needed {
                    tab.bgra_buf.resize(needed, 0);
                }
                let row_bytes = w as usize * channels;
                for (y, dst_row) in tab.bgra_buf.chunks_exact_mut(w as usize * 4).enumerate() {
                    let src_row = &src[y * rowstride..y * rowstride + row_bytes];
                    for (px, dst) in src_row.chunks_exact(channels).zip(dst_row.chunks_exact_mut(4)) {
                        dst[0] = px[2];
                        dst[1] = px[1];
                        dst[2] = px[0];
                        dst[3] = if channels >= 4 { px[3] } else { 255 };
                    }
                }
                if write_shm_frame(&tab.shm_path, w, h, &tab.bgra_buf).is_ok() {
                    tab.width = w;
                    tab.height = h;
                    tab.last_frame_sig = sig;
                    tab.frame_seq = tab.frame_seq.wrapping_add(1);
                }
            }
        }
    }

    fn install_builtin_scripts(ucm: &UserContentManager) {
        for source in [CONSOLE_NETWORK_HOOK, PASSWORD_DETECTOR] {
            let script = UserScript::new(
                source,
                UserContentInjectedFrames::AllFrames,
                UserScriptInjectionTime::Start,
                &[],
                &[],
            );
            ucm.add_script(&script);
        }
    }

    fn tab_info(&self, tab: &WebKitTab) -> TabInfo {
        TabInfo {
            id: tab.id.clone(),
            profile_id: tab.profile_id.clone(),
            url: tab.webview.uri().map(|s| s.to_string()).unwrap_or_default(),
            title: tab.webview.title().map(|s| s.to_string()).unwrap_or_default(),
            can_go_back: tab.webview.can_go_back(),
            can_go_forward: tab.webview.can_go_forward(),
            is_loading: tab.webview.is_loading(),
            zoom: tab.webview.zoom_level(),
            width: tab.width,
            height: tab.height,
            shm_path: tab.shm_path.to_string_lossy().into_owned(),
            frame_seq: tab.frame_seq,
        }
    }
}

impl BrowserEngine for WebKitEngine {
    fn create_tab(&mut self, profile_id: &str, url: &str) -> Result<TabInfo> {
        let id = format!("tab-{}", self.next_id);
        self.next_id += 1;

        let profile_dir = self.base_dir.join("profiles").join(profile_id);
        std::fs::create_dir_all(&profile_dir)?;
        let data_dir = profile_dir.join("data");
        let cache_dir = profile_dir.join("cache");
        let wdm = WebsiteDataManager::builder()
            .base_data_directory(data_dir.to_string_lossy().as_ref())
            .base_cache_directory(cache_dir.to_string_lossy().as_ref())
            .build();
        let ctx = WebContext::builder()
            .website_data_manager(&wdm)
            .build();
        let ucm = UserContentManager::new();
        Self::install_builtin_scripts(&ucm);

        let pw_queue = self.pending_passwords.clone();
        let tab_id = id.clone();
        ucm.register_script_message_handler("herdrPassword");
        ucm.connect_script_message_received(Some("herdrPassword"), move |_, res| {
            if let Some(val) = res.js_value() {
                if let Ok(meta) = serde_json::from_str::<serde_json::Value>(&val.to_string()) {
                    if meta.get("password_present").and_then(|v| v.as_bool()) == Some(true)
                        && let Some(origin) = meta.get("origin").and_then(|v| v.as_str())
                        && let Some(page_url) = meta.get("page_url").and_then(|v| v.as_str())
                        && let Some(submitted_at) = meta.get("submitted_at").and_then(|v| v.as_i64())
                    {
                        let mut queue = pw_queue.borrow_mut();
                        queue.retain(|p| p.get("tab_id").and_then(|v| v.as_str()) != Some(&tab_id));
                        queue.push(serde_json::json!({
                            "tab_id": tab_id,
                            "origin": origin,
                            "page_url": page_url,
                            "submitted_at": submitted_at
                        }));
                    }
                }
            }
        });

        let pick_queue = self.pending_picks.clone();
        ucm.register_script_message_handler("herdrPicked");
        ucm.connect_script_message_received(Some("herdrPicked"), move |_, res| {
            if let Some(val) = res.js_value() {
                let s = val.to_string();
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(s.as_str()) {
                    pick_queue.borrow_mut().push(parsed);
                }
            }
        });

        let webview = WebView::builder()
            .web_context(&ctx)
            .user_content_manager(&ucm)
            .build();
        if let Some(settings) = WebViewExt::settings(&webview) {
            settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
            settings.set_enable_developer_extras(true);
            settings.set_enable_javascript(true);
            settings.set_enable_webgl(true);
            settings.set_enable_media_stream(true);
            settings.set_javascript_can_access_clipboard(true);
        }

        let width = 1280u32;
        let height = 800u32;
        let window = gtk::OffscreenWindow::new();
        window.set_default_size(width as i32, height as i32);
        window.add(&webview);
        window.show_all();

        if !url.is_empty() {
            webview.load_uri(url);
        }

        let shm_path = self.base_dir.join(format!("{id}.bgra"));
        let tab = WebKitTab {
            id: id.clone(),
            profile_id: profile_id.to_owned(),
            window,
            webview,
            ucm,
            width,
            height,
            mobile: false,
            shm_path,
            frame_seq: 0,
            last_frame_sig: 0,
            last_find_query: String::new(),
            find_total: 0,
            find_active: 0,
            bgra_buf: Vec::new(),
        };
        let info = self.tab_info(&tab);
        self.active_tab_id = Some(id.clone());
        self.tabs.insert(id, tab);
        Ok(info)
    }

    fn close_tab(&mut self, tab_id: &str) -> Result<()> {
        if let Some(tab) = self.tabs.remove(tab_id) {
            let _ = std::fs::remove_file(&tab.shm_path);
            unsafe { tab.window.destroy(); }
        }
        Ok(())
    }

    fn list_tabs(&self) -> Vec<TabInfo> {
        self.tabs.values().map(|t| self.tab_info(t)).collect()
    }

    fn goto(&mut self, tab_id: &str, url: &str) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.webview.load_uri(url);
        Ok(())
    }

    fn back(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.webview.go_back();
        Ok(())
    }

    fn forward(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.webview.go_forward();
        Ok(())
    }

    fn reload(&mut self, tab_id: &str, bypass_cache: bool) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        if bypass_cache {
            tab.webview.reload_bypass_cache();
        } else {
            tab.webview.reload();
        }
        Ok(())
    }

    fn set_zoom(&mut self, tab_id: &str, zoom: f64) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.webview.set_zoom_level(zoom.clamp(0.25, 4.0));
        Ok(())
    }

    fn set_viewport(&mut self, tab_id: &str, spec: ViewportSpec) -> Result<()> {
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        tab.width = spec.width.clamp(240, 3840);
        tab.height = spec.height.clamp(240, 2160);
        tab.mobile = spec.mobile;
        tab.window.resize(tab.width as i32, tab.height as i32);
        if let Some(settings) = WebViewExt::settings(&tab.webview) {
            if spec.mobile {
                settings.set_user_agent(Some(
                    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36",
                ));
            } else {
                settings.set_user_agent(None);
            }
        }
        Ok(())
    }

    fn set_appearance(&mut self, appearance: &str) -> Result<()> {
        self.appearance = appearance.to_owned();
        if let Some(gtk_settings) = gtk::Settings::default() {
            let prefer_dark = match appearance {
                "dark" => true,
                "light" => false,
                _ => std::env::var("GTK_THEME")
                    .map(|v| v.to_lowercase().contains("dark"))
                    .unwrap_or(true),
            };
            gtk_settings.set_gtk_application_prefer_dark_theme(prefer_dark);
            let scheme = if prefer_dark { "dark" } else { "light" };
            let js = format!("if (document.documentElement) document.documentElement.style.colorScheme = '{scheme}';");
            for tab in self.tabs.values() {
                tab.webview.evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
            }
        }
        Ok(())
    }

    fn open_devtools(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        if let Some(inspector) = tab.webview.inspector() {
            inspector.show();
            // Host window is a gtk::OffscreenWindow; detaching opens a visible window.
            inspector.detach();
        }
        Ok(())
    }

    fn find(&mut self, tab_id: &str, query: &str, forward: bool) -> Result<FindStatus> {
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        let Some(fc) = tab.webview.find_controller() else {
            bail!("find controller unavailable");
        };
        let opts = (FindOptions::CASE_INSENSITIVE | FindOptions::WRAP_AROUND).bits();
        if tab.last_find_query != query {
            tab.last_find_query = query.to_owned();
            fc.search(query, opts, 1000);
        } else if forward {
            fc.search_next();
        } else {
            fc.search_previous();
        }
        Ok(FindStatus {
            query: query.to_owned(),
            active_match: tab.find_active,
            total_matches: tab.find_total,
        })
    }

    fn clear_find(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        tab.last_find_query.clear();
        if let Some(fc) = tab.webview.find_controller() {
            fc.search_finish();
        }
        Ok(())
    }

    fn eval_js(&mut self, tab_id: &str, expr: &str) -> Result<serde_json::Value> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let wrapped = format!(
            "(() => {{ try {{ const r = ({expr}); return JSON.stringify({{ ok: true, value: r === undefined ? null : r }}); }} catch (e) {{ return JSON.stringify({{ ok: false, error: String(e) }}); }} }})()"
        );
        let done = Rc::new(RefCell::new(None::<Result<serde_json::Value, String>>));
        let done_cb = done.clone();
        tab.webview.evaluate_javascript(&wrapped, None, None, None::<&gio::Cancellable>, move |res| {
            let parsed = match res {
                Ok(js_val) => {
                    let s = js_val.to_string();
                    serde_json::from_str::<serde_json::Value>(&s)
                        .map_err(|e| format!("invalid json from page: {e}"))
                }
                Err(e) => Err(format!("js eval failed: {e}")),
            };
            *done_cb.borrow_mut() = Some(parsed);
        });
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        while done.borrow().is_none() {
            if std::time::Instant::now() >= deadline {
                bail!("js evaluation timed out");
            }
            while gtk::events_pending() {
                gtk::main_iteration_do(false);
            }
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        match done.borrow_mut().take().unwrap() {
            Ok(v) => Ok(v),
            Err(e) => bail!(e),
        }
    }

    fn mouse_event(&mut self, tab_id: &str, kind: &str, x: f64, y: f64, button: u32) -> Result<()> {
        self.active_tab_id = Some(tab_id.to_owned());
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let js = match kind {
            "click" => format!(
                "(() => {{ const el = document.elementFromPoint({x}, {y}); if (!el) return; if (window.__herdrPickerActive) {{ el.dispatchEvent(new MouseEvent('click', {{ clientX: {x}, clientY: {y}, button: {button}, bubbles: true, cancelable: true }})); }} else {{ el.focus?.(); el.click(); }} }})()"
            ),
            "move" => format!(
                "document.elementFromPoint({x}, {y})?.dispatchEvent(new MouseEvent('mousemove', {{ clientX: {x}, clientY: {y}, bubbles: true }}))"
            ),
            "down" => format!(
                "(() => {{ const el = document.elementFromPoint({x}, {y}); if (el) {{ el.focus?.(); el.dispatchEvent(new MouseEvent('mousedown', {{ clientX: {x}, clientY: {y}, button: {button}, bubbles: true }})); }} }})()"
            ),
            "up" => format!(
                "document.elementFromPoint({x}, {y})?.dispatchEvent(new MouseEvent('mouseup', {{ clientX: {x}, clientY: {y}, button: {button}, bubbles: true }}))"
            ),
            _ => return Ok(()),
        };
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        Ok(())
    }

    fn scroll_event(&mut self, tab_id: &str, x: f64, y: f64, dx: f64, dy: f64) -> Result<()> {
        self.active_tab_id = Some(tab_id.to_owned());
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let js = format!(
            "(() => {{ let el = document.elementFromPoint({x}, {y}); while (el && el !== document.body && el !== document.documentElement) {{ if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {{ const prevY = el.scrollTop, prevX = el.scrollLeft; el.scrollBy({dx}, {dy}); if (el.scrollTop !== prevY || el.scrollLeft !== prevX) return; }} el = el.parentElement; }} window.scrollBy({dx}, {dy}); }})()"
        );
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        Ok(())
    }

    fn key_event(&mut self, tab_id: &str, kind: &str, key: &str, _mods: u32) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let escaped = serde_json::to_string(key)?;
        let js = match kind {
            "text" => format!(
                "(() => {{ const el = document.activeElement; if (el && 'value' in el) {{ const s = el.selectionStart ?? el.value.length; const e = el.selectionEnd ?? s; el.value = el.value.slice(0, s) + {escaped} + el.value.slice(e); el.selectionStart = el.selectionEnd = s + {escaped}.length; el.dispatchEvent(new Event('input', {{ bubbles: true }})); }} else if (el?.isContentEditable) {{ document.execCommand('insertText', false, {escaped}); }} }})()"
            ),
            "down" | "press" => format!(
                "(() => {{ const el = document.activeElement || document.body; el.dispatchEvent(new KeyboardEvent('keydown', {{ key: {escaped}, bubbles: true, cancelable: true }})); if ({escaped} === 'Backspace' && el && 'value' in el) {{ const s = el.selectionStart ?? el.value.length; const e = el.selectionEnd ?? s; if (s !== e) {{ el.value = el.value.slice(0, s) + el.value.slice(e); el.selectionStart = el.selectionEnd = s; }} else if (s > 0) {{ el.value = el.value.slice(0, s - 1) + el.value.slice(s); el.selectionStart = el.selectionEnd = s - 1; }} el.dispatchEvent(new Event('input', {{ bubbles: true }})); }} else if ({escaped} === 'Delete' && el && 'value' in el) {{ const s = el.selectionStart ?? el.value.length; const e = el.selectionEnd ?? s; if (s !== e) {{ el.value = el.value.slice(0, s) + el.value.slice(e); el.selectionStart = el.selectionEnd = s; }} else if (s < el.value.length) {{ el.value = el.value.slice(0, s) + el.value.slice(s + 1); el.selectionStart = el.selectionEnd = s; }} el.dispatchEvent(new Event('input', {{ bubbles: true }})); }} else if ({escaped} === 'Enter' && el?.form) {{ el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }} }})()"
            ),
            _ => return Ok(()),
        };
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        Ok(())
    }

    fn pump_events(&mut self) {
        while gtk::events_pending() {
            gtk::main_iteration_do(false);
        }
    }
}

pub fn start_picker_script(engine: &mut WebKitEngine, tab_id: &str) -> Result<()> {
    let tab = engine.tabs.get(tab_id).context("tab not found")?;
    tab.webview.evaluate_javascript(
        ELEMENT_PICKER_START_JS,
        None,
        None,
        None::<&gio::Cancellable>,
        |_| {},
    );
    Ok(())
}

fn write_shm_frame(path: &Path, width: u32, height: u32, bgra: &[u8]) -> Result<()> {
    let tmp = path.with_extension("bgra.tmp");
    let mut f = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&tmp)?;
    f.write_all(&width.to_le_bytes())?;
    f.write_all(&height.to_le_bytes())?;
    f.write_all(bgra)?;
    f.flush()?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(unix)]
fn secure_private_dir(path: &Path) -> Result<()> {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    std::fs::create_dir_all(path)?;
    let meta = std::fs::symlink_metadata(path)?;
    anyhow::ensure!(meta.is_dir() && !meta.file_type().is_symlink(), "browser state path must be a real directory");
    anyhow::ensure!(meta.uid() == unsafe { libc::geteuid() }, "browser state directory owned by another user");
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))?;
    Ok(())
}

#[cfg(not(unix))]
fn secure_private_dir(path: &Path) -> Result<()> {
    std::fs::create_dir_all(path)?;
    Ok(())
}
