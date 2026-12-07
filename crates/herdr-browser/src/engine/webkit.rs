use super::{BrowserEngine, DialogInfo, FindStatus, LoadState, TabInfo, ViewportSpec};
use crate::cookies_import::{ImportedCookie, validate_cookie};
use crate::scripts::{CONSOLE_NETWORK_HOOK, ELEMENT_PICKER_START_JS, PASSWORD_DETECTOR};
use crate::storage::UserExtension;
use anyhow::{Context, Result, bail};
use gtk::prelude::*;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use webkit2gtk::{
    CookieManagerExt, FindControllerExt, FindOptions, HardwareAccelerationPolicy, LoadEvent,
    ScriptDialog, ScriptDialogType, SettingsExt, URIRequestExt, UserContentInjectedFrames,
    UserContentManager, UserContentManagerExt, UserScript, UserScriptInjectionTime, WebContext,
    WebContextExt, WebInspectorExt, WebView, WebViewExt, WebsiteDataManager,
};

struct TabRuntimeState {
    load_state: LoadState,
    url: String,
    title: String,
    can_go_back: bool,
    can_go_forward: bool,
    is_loading: bool,
    find_total: u32,
    find_active: u32,
    find_counted: bool,
    find_failed: bool,
}

impl TabRuntimeState {
    fn new(url: &str) -> Self {
        Self {
            load_state: LoadState::Idle,
            url: url.to_owned(),
            title: String::new(),
            can_go_back: false,
            can_go_forward: false,
            is_loading: false,
            find_total: 0,
            find_active: 0,
            find_counted: false,
            find_failed: false,
        }
    }

    fn sync_from_webview(&mut self, webview: &WebView) {
        if let Some(u) = webview.uri() {
            self.url = u.to_string();
        }
        if let Some(t) = webview.title() {
            self.title = t.to_string();
        }
        self.can_go_back = webview.can_go_back();
        self.can_go_forward = webview.can_go_forward();
        self.is_loading = webview.is_loading();
    }
}

struct PendingScriptDialog {
    info: DialogInfo,
    dialog: ScriptDialog,
}

struct WebKitTab {
    id: String,
    profile_id: String,
    window: gtk::OffscreenWindow,
    webview: WebView,
    ucm: UserContentManager,
    state: Rc<RefCell<TabRuntimeState>>,
    width: u32,
    height: u32,
    mobile: bool,
    shm_path: PathBuf,
    frame_seq: u64,
    last_frame_sig: u64,
    last_find_query: String,
    bgra_buf: Vec<u8>,
}

#[derive(Clone)]
struct SignalCtx {
    base_dir: PathBuf,
    next_id: Rc<Cell<u64>>,
    pending_passwords: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_picks: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_dialogs: Rc<RefCell<Vec<PendingScriptDialog>>>,
    pending_new_tabs: Rc<RefCell<Vec<WebKitTab>>>,
    pending_history: Rc<RefCell<Vec<(String, String, String)>>>,
}

pub struct WebKitEngine {
    base_dir: PathBuf,
    tabs: HashMap<String, WebKitTab>,
    tab_order: Vec<String>,
    active_tab_id: Option<String>,
    capture_tick: u64,
    next_id: Rc<Cell<u64>>,
    appearance: String,
    pending_passwords: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_picks: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_dialogs: Rc<RefCell<Vec<PendingScriptDialog>>>,
    pending_new_tabs: Rc<RefCell<Vec<WebKitTab>>>,
    pending_history: Rc<RefCell<Vec<(String, String, String)>>>,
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
            tab_order: Vec::new(),
            active_tab_id: None,
            capture_tick: 0,
            next_id: Rc::new(Cell::new(1)),
            appearance: "system".to_owned(),
            pending_passwords: Rc::new(RefCell::new(Vec::new())),
            pending_picks: Rc::new(RefCell::new(Vec::new())),
            pending_dialogs: Rc::new(RefCell::new(Vec::new())),
            pending_new_tabs: Rc::new(RefCell::new(Vec::new())),
            pending_history: Rc::new(RefCell::new(Vec::new())),
        })
    }

    fn signal_ctx(&self) -> SignalCtx {
        SignalCtx {
            base_dir: self.base_dir.clone(),
            next_id: self.next_id.clone(),
            pending_passwords: self.pending_passwords.clone(),
            pending_picks: self.pending_picks.clone(),
            pending_dialogs: self.pending_dialogs.clone(),
            pending_new_tabs: self.pending_new_tabs.clone(),
            pending_history: self.pending_history.clone(),
        }
    }

    pub fn active_tab_id(&self) -> Option<&str> {
        self.active_tab_id.as_deref()
    }

    pub fn load_state(&self, tab_id: &str) -> Result<LoadState> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let state = tab.state.borrow();
        Ok(state.load_state.clone())
    }

    pub fn take_finished_history(&self) -> Vec<(String, String, String)> {
        std::mem::take(&mut *self.pending_history.borrow_mut())
    }

    pub fn pending_dialogs(&self) -> Vec<DialogInfo> {
        self.pending_dialogs
            .borrow()
            .iter()
            .map(|d| d.info.clone())
            .collect()
    }

    pub fn accept_dialog(&mut self, tab_id: Option<&str>, text: Option<&str>) -> Result<DialogInfo> {
        let idx = self.find_pending_dialog_index(tab_id)?;
        let entry = self.pending_dialogs.borrow_mut().remove(idx);
        match entry.dialog.dialog_type() {
            ScriptDialogType::Confirm | ScriptDialogType::BeforeUnloadConfirm => {
                entry.dialog.confirm_set_confirmed(true);
            }
            ScriptDialogType::Prompt => {
                let reply = text
                    .or(entry.info.default_text.as_deref())
                    .unwrap_or("");
                entry.dialog.prompt_set_text(reply);
            }
            ScriptDialogType::Alert | _ => {}
        }
        entry.dialog.close();
        self.pump_events();
        Ok(entry.info)
    }

    pub fn dismiss_dialog(&mut self, tab_id: Option<&str>) -> Result<DialogInfo> {
        let idx = self.find_pending_dialog_index(tab_id)?;
        let entry = self.pending_dialogs.borrow_mut().remove(idx);
        match entry.dialog.dialog_type() {
            ScriptDialogType::Confirm | ScriptDialogType::BeforeUnloadConfirm => {
                entry.dialog.confirm_set_confirmed(false);
            }
            ScriptDialogType::Prompt | ScriptDialogType::Alert | _ => {}
        }
        entry.dialog.close();
        self.pump_events();
        Ok(entry.info)
    }

    fn find_pending_dialog_index(&self, tab_id: Option<&str>) -> Result<usize> {
        let dialogs = self.pending_dialogs.borrow();
        if let Some(tid) = tab_id {
            dialogs
                .iter()
                .position(|d| d.info.tab_id == tid)
                .with_context(|| format!("no pending dialog on {tid}"))
        } else if let Some(active) = self.active_tab_id.as_deref() {
            dialogs
                .iter()
                .position(|d| d.info.tab_id == active)
                .or_else(|| (!dialogs.is_empty()).then_some(0))
                .context("no pending JavaScript dialog")
        } else if !dialogs.is_empty() {
            Ok(0)
        } else {
            bail!("no pending JavaScript dialog")
        }
    }

    pub fn flush_pending_tabs(&mut self) {
        let new_tabs = std::mem::take(&mut *self.pending_new_tabs.borrow_mut());
        for tab in new_tabs {
            let id = tab.id.clone();
            self.tabs.insert(id.clone(), tab);
            self.tab_order.push(id.clone());
            self.active_tab_id = Some(id);
        }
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

    /// Forces GTK pumping and frame capture if the target tab has not produced a frame yet.
    pub fn ensure_frame_captured(&mut self, tab_id: &str) -> Result<TabInfo> {
        for _ in 0..50 {
            self.pump_events();
            self.capture_frames();
            if let Some(tab) = self.tabs.get(tab_id) {
                if tab.frame_seq > 0 && tab.shm_path.exists() {
                    return Ok(self.tab_info(tab));
                }
            } else {
                bail!("tab not found");
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        Ok(self.tab_info(tab))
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

    fn setup_ucm(ucm: &UserContentManager, tab_id: &str, ctx: &SignalCtx) {
        Self::install_builtin_scripts(ucm);

        let pw_queue = ctx.pending_passwords.clone();
        let tid = tab_id.to_owned();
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
                        queue.retain(|p| p.get("tab_id").and_then(|v| v.as_str()) != Some(&tid));
                        queue.push(serde_json::json!({
                            "tab_id": tid,
                            "origin": origin,
                            "page_url": page_url,
                            "submitted_at": submitted_at
                        }));
                    }
                }
            }
        });

        let pick_queue = ctx.pending_picks.clone();
        ucm.register_script_message_handler("herdrPicked");
        ucm.connect_script_message_received(Some("herdrPicked"), move |_, res| {
            if let Some(val) = res.js_value() {
                let s = val.to_string();
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(s.as_str()) {
                    pick_queue.borrow_mut().push(parsed);
                }
            }
        });
    }

    fn apply_webview_settings(webview: &WebView) {
        if let Some(settings) = WebViewExt::settings(webview) {
            settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
            settings.set_enable_developer_extras(true);
            settings.set_enable_javascript(true);
            settings.set_enable_webgl(true);
            settings.set_enable_media_stream(true);
            settings.set_javascript_can_access_clipboard(true);
        }
    }

    fn build_tab(
        id: String,
        profile_id: String,
        webview: WebView,
        ucm: UserContentManager,
        initial_url: &str,
        width: u32,
        height: u32,
        ctx: &SignalCtx,
    ) -> WebKitTab {
        Self::apply_webview_settings(&webview);

        let window = gtk::OffscreenWindow::new();
        window.set_default_size(width as i32, height as i32);
        window.add(&webview);
        window.show_all();

        let state = Rc::new(RefCell::new(TabRuntimeState::new(initial_url)));
        Self::wire_webview_signals(&id, &profile_id, &webview, &state, width, height, ctx);

        let shm_path = ctx.base_dir.join(format!("{id}.bgra"));
        WebKitTab {
            id,
            profile_id,
            window,
            webview,
            ucm,
            state,
            width,
            height,
            mobile: false,
            shm_path,
            frame_seq: 0,
            last_frame_sig: 0,
            last_find_query: String::new(),
            bgra_buf: Vec::new(),
        }
    }

    fn wire_webview_signals(
        tab_id: &str,
        profile_id: &str,
        webview: &WebView,
        state: &Rc<RefCell<TabRuntimeState>>,
        width: u32,
        height: u32,
        ctx: &SignalCtx,
    ) {
        // Track load lifecycle, URL/title, back/forward state, and history on Finished.
        let st_load = state.clone();
        let hist_queue = ctx.pending_history.clone();
        let prof_load = profile_id.to_owned();
        webview.connect_load_changed(move |wv, event| {
            let mut st = st_load.borrow_mut();
            st.sync_from_webview(wv);
            match event {
                LoadEvent::Started => {
                    st.load_state = LoadState::Started;
                    st.is_loading = true;
                }
                LoadEvent::Redirected => {
                    st.load_state = LoadState::Redirected;
                    st.is_loading = true;
                }
                LoadEvent::Committed => {
                    st.load_state = LoadState::Committed;
                    st.is_loading = true;
                }
                LoadEvent::Finished => {
                    st.load_state = LoadState::Finished;
                    st.is_loading = false;
                    let url = st.url.clone();
                    if !url.is_empty() && !url.starts_with("about:") && !url.starts_with("data:") {
                        let title = if st.title.trim().is_empty() {
                            url.clone()
                        } else {
                            st.title.clone()
                        };
                        hist_queue.borrow_mut().push((prof_load.clone(), url, title));
                    }
                }
                _ => {}
            }
        });

        let st_fail = state.clone();
        webview.connect_load_failed(move |wv, _event, failing_uri, err| {
            let mut st = st_fail.borrow_mut();
            st.sync_from_webview(wv);
            if st.url.is_empty() {
                st.url = failing_uri.to_owned();
            }
            st.load_state = LoadState::Failed(err.message().to_string());
            st.is_loading = false;
            false
        });

        // Handle target="_blank" and window.open() by creating a managed related tab.
        let create_ctx = ctx.clone();
        let create_profile = profile_id.to_owned();
        webview.connect_create(move |parent_wv, nav_action| {
            let num = create_ctx.next_id.get();
            create_ctx.next_id.set(num + 1);
            let new_id = format!("tab-{num}");

            let child_ucm = UserContentManager::new();
            Self::setup_ucm(&child_ucm, &new_id, &create_ctx);
            let child_wv = WebView::builder()
                .related_view(parent_wv)
                .user_content_manager(&child_ucm)
                .build();
            let req_url = nav_action
                .request()
                .and_then(|r| r.uri())
                .map(|s| s.to_string())
                .unwrap_or_default();
            let widget: gtk::Widget = child_wv.clone().upcast();
            let child_tab = Self::build_tab(
                new_id,
                create_profile.clone(),
                child_wv,
                child_ucm,
                &req_url,
                width,
                height,
                &create_ctx,
            );
            create_ctx.pending_new_tabs.borrow_mut().push(child_tab);
            Some(widget)
        });

        // Handle JS alert/confirm/prompt without hanging OffscreenWindow.
        let dlg_queue = ctx.pending_dialogs.clone();
        let tid_dlg = tab_id.to_owned();
        webview.connect_script_dialog(move |_wv, dialog| {
            let kind = match dialog.dialog_type() {
                ScriptDialogType::Alert => "alert",
                ScriptDialogType::Confirm => "confirm",
                ScriptDialogType::Prompt => "prompt",
                ScriptDialogType::BeforeUnloadConfirm => "beforeunload",
                _ => "alert",
            }
            .to_owned();
            let message = dialog.message().map(|s| s.to_string()).unwrap_or_default();
            let default_text = if dialog.dialog_type() == ScriptDialogType::Prompt {
                dialog.prompt_get_default_text().map(|s| s.to_string())
            } else {
                None
            };
            let mut queue = dlg_queue.borrow_mut();
            queue.retain(|d| d.info.tab_id != tid_dlg);
            queue.push(PendingScriptDialog {
                info: DialogInfo {
                    tab_id: tid_dlg.clone(),
                    kind,
                    message,
                    default_text,
                },
                dialog: dialog.clone(),
            });
            true
        });

        // Connect FindController signals so find_total and find_active report real counts.
        if let Some(fc) = webview.find_controller() {
            let st_count = state.clone();
            fc.connect_counted_matches(move |_fc, count| {
                let mut st = st_count.borrow_mut();
                st.find_total = count;
                st.find_counted = true;
                if count == 0 {
                    st.find_active = 0;
                } else if st.find_active == 0 || st.find_active > count {
                    st.find_active = 1;
                }
            });
            let st_fail_find = state.clone();
            fc.connect_failed_to_find_text(move |_fc| {
                let mut st = st_fail_find.borrow_mut();
                st.find_total = 0;
                st.find_active = 0;
                st.find_failed = true;
            });
            let st_found = state.clone();
            fc.connect_found_text(move |_fc, _count| {
                let mut st = st_found.borrow_mut();
                st.find_failed = false;
                if st.find_active == 0 {
                    st.find_active = 1;
                }
            });
        }
    }

    fn tab_info(&self, tab: &WebKitTab) -> TabInfo {
        let mut st = tab.state.borrow_mut();
        st.sync_from_webview(&tab.webview);
        TabInfo {
            id: tab.id.clone(),
            profile_id: tab.profile_id.clone(),
            url: st.url.clone(),
            title: st.title.clone(),
            can_go_back: st.can_go_back,
            can_go_forward: st.can_go_forward,
            is_loading: st.is_loading,
            active: self.active_tab_id.as_deref() == Some(tab.id.as_str()),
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
        let num = self.next_id.get();
        self.next_id.set(num + 1);
        let id = format!("tab-{num}");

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
        let sig_ctx = self.signal_ctx();
        Self::setup_ucm(&ucm, &id, &sig_ctx);

        let webview = WebView::builder()
            .web_context(&ctx)
            .user_content_manager(&ucm)
            .build();

        let tab = Self::build_tab(
            id.clone(),
            profile_id.to_owned(),
            webview,
            ucm,
            url,
            1280,
            800,
            &sig_ctx,
        );

        if !url.is_empty() {
            tab.webview.load_uri(url);
        }

        self.active_tab_id = Some(id.clone());
        self.tab_order.push(id.clone());
        let info = self.tab_info(&tab);
        self.tabs.insert(id, tab);
        Ok(info)
    }

    fn close_tab(&mut self, tab_id: &str) -> Result<()> {
        {
            let mut dialogs = self.pending_dialogs.borrow_mut();
            let mut i = 0;
            while i < dialogs.len() {
                if dialogs[i].info.tab_id == tab_id {
                    let entry = dialogs.remove(i);
                    entry.dialog.close();
                } else {
                    i += 1;
                }
            }
        }
        self.tab_order.retain(|id| id != tab_id);
        if let Some(tab) = self.tabs.remove(tab_id) {
            let _ = std::fs::remove_file(&tab.shm_path);
            unsafe { tab.window.destroy(); }
        }
        if self.active_tab_id.as_deref() == Some(tab_id) {
            self.active_tab_id = self.tab_order.last().cloned();
        }
        Ok(())
    }

    fn activate_tab(&mut self, tab_id: &str) -> Result<TabInfo> {
        self.flush_pending_tabs();
        if !self.tabs.contains_key(tab_id) {
            bail!("tab not found: {tab_id}");
        }
        self.active_tab_id = Some(tab_id.to_owned());
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        Ok(self.tab_info(tab))
    }

    fn list_tabs(&self) -> Vec<TabInfo> {
        self.tab_order
            .iter()
            .filter_map(|id| self.tabs.get(id))
            .map(|t| self.tab_info(t))
            .collect()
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

    fn stop_loading(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.webview.stop_loading();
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
        let is_new = tab.last_find_query != query;
        if is_new {
            tab.last_find_query = query.to_owned();
            {
                let mut st = tab.state.borrow_mut();
                st.find_total = 0;
                st.find_active = 0;
                st.find_counted = false;
                st.find_failed = false;
            }
            fc.count_matches(query, opts, 1000);
            fc.search(query, opts, 1000);
            let deadline = std::time::Instant::now() + std::time::Duration::from_millis(120);
            while std::time::Instant::now() < deadline {
                while gtk::events_pending() {
                    gtk::main_iteration_do(false);
                }
                let st = tab.state.borrow();
                if st.find_counted || st.find_failed {
                    break;
                }
                drop(st);
                std::thread::sleep(std::time::Duration::from_millis(2));
            }
        } else {
            if forward {
                fc.search_next();
            } else {
                fc.search_previous();
            }
            for _ in 0..10 {
                while gtk::events_pending() {
                    gtk::main_iteration_do(false);
                }
                std::thread::sleep(std::time::Duration::from_millis(2));
            }
            let mut st = tab.state.borrow_mut();
            if st.find_total > 0 {
                if forward {
                    st.find_active = (st.find_active % st.find_total) + 1;
                } else if st.find_active <= 1 {
                    st.find_active = st.find_total;
                } else {
                    st.find_active -= 1;
                }
            }
        }
        let st = tab.state.borrow();
        Ok(FindStatus {
            query: query.to_owned(),
            active_match: st.find_active,
            total_matches: st.find_total,
        })
    }

    fn clear_find(&mut self, tab_id: &str) -> Result<()> {
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        tab.last_find_query.clear();
        {
            let mut st = tab.state.borrow_mut();
            st.find_total = 0;
            st.find_active = 0;
            st.find_counted = false;
            st.find_failed = false;
        }
        if let Some(fc) = tab.webview.find_controller() {
            fc.search_finish();
        }
        Ok(())
    }

    fn eval_js(&mut self, tab_id: &str, expr: &str) -> Result<serde_json::Value> {
        if let Some(existing) = self
            .pending_dialogs
            .borrow()
            .iter()
            .find(|d| d.info.tab_id == tab_id)
            .map(|d| d.info.clone())
        {
            bail!(
                "browser_dialog_open: a JavaScript {} dialog is open on {tab_id} ({:?}); handle it with `herdr-browser dialog accept|dismiss`",
                existing.kind,
                existing.message
            );
        }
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
            let dlg_info = self
                .pending_dialogs
                .borrow()
                .iter()
                .find(|d| d.info.tab_id == tab_id)
                .map(|d| d.info.clone());
            if let Some(dlg) = dlg_info {
                self.flush_pending_tabs();
                return Ok(serde_json::json!({
                    "ok": true,
                    "value": null,
                    "dialog": dlg,
                }));
            }
            if std::time::Instant::now() >= deadline {
                self.flush_pending_tabs();
                bail!("js evaluation timed out");
            }
            while gtk::events_pending() {
                gtk::main_iteration_do(false);
            }
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        self.flush_pending_tabs();
        match done.borrow_mut().take().unwrap() {
            Ok(v) => {
                if v.get("ok").and_then(|ok| ok.as_bool()) == Some(false) {
                    let msg = v
                        .get("error")
                        .and_then(|e| e.as_str())
                        .unwrap_or("js evaluation returned ok: false");
                    bail!("{msg}");
                }
                Ok(v)
            }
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
        self.flush_pending_tabs();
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
