use super::{BrowserEngine, DialogInfo, FindStatus, LoadState, TabInfo, ViewportSpec};
use crate::cookies_import::{ImportedCookie, validate_cookie};
use crate::scripts::{
    CONSOLE_NETWORK_HOOK, ELEMENT_PICKER_START_JS, PASSWORD_DETECTOR, SELECT_HOOK_JS,
    select_option_by_id_js,
};
use crate::storage::UserExtension;
use anyhow::{Context, Result, bail};
use gdk::glib::translate::ToGlibPtr;
use gdk::prelude::SeatExt as _;
use gtk::prelude::*;
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, Instant};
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
    logical_width: u32,
    logical_height: u32,
    phys_width: u32,
    phys_height: u32,
    published_width: u32,
    published_height: u32,
    scale: f64,
    user_zoom: f64,
    mobile: bool,
    shm_path: PathBuf,
    frame_seq: u64,
    document_generation: Rc<Cell<u64>>,
    last_frame_sig: u64,
    dirty: Rc<Cell<bool>>,
    closed: Rc<Cell<bool>>,
    last_find_query: String,
    bgra_buf: Vec<u8>,
    picker_active: Rc<Cell<bool>>,
    pressed_buttons: gdk::ModifierType,
    snapshot_pending: bool,
    snapshot_started_at: Option<Instant>,
    snapshot_cancellable: Option<gio::Cancellable>,
    snapshot_result: Rc<RefCell<Option<std::result::Result<gtk::cairo::Surface, gdk::glib::Error>>>>,
    shm_ring: Option<ShmRingWriter>,
    publish_failed: bool,
}

const SHM_RING_MAGIC: &[u8; 8] = b"HRING02\0";
const SHM_RING_HEADER_BYTES: usize = 96;
const SHM_RING_SLOTS: usize = 3;
const SNAPSHOT_STALE_TIMEOUT: Duration = Duration::from_millis(500);

fn shm_ring_enabled() -> bool {
    std::env::var("HERDR_BROWSER_SHM_RING").as_deref() == Ok("1")
}

struct ShmRingWriter {
    ptr: *mut u8,
    len: usize,
    slot_capacity: usize,
    active_slot: usize,
    seq: u64,
}

impl Drop for ShmRingWriter {
    fn drop(&mut self) {
        if !self.ptr.is_null() && self.len > 0 {
            unsafe {
                libc::munmap(self.ptr as *mut libc::c_void, self.len);
            }
        }
    }
}

impl ShmRingWriter {
    fn create(path: &Path, width: u32, height: u32, bgra: &[u8]) -> Result<Self> {
        use std::os::fd::AsRawFd;
        use std::sync::atomic::{AtomicU64, Ordering};

        let needed = bgra.len();
        let min_slot = 1280 * 800 * 4;
        let slot_capacity = needed.max(min_slot).next_multiple_of(4096);
        let file_len = SHM_RING_HEADER_BYTES
            .checked_add(slot_capacity.checked_mul(SHM_RING_SLOTS).context("ring size overflow")?)
            .context("ring size overflow")?;
        let tmp = path.with_extension("bgra.tmp");
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(true)
            .open(&tmp)?;
        file.set_len(file_len as u64)?;
        let ptr = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                file_len,
                libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_SHARED,
                file.as_raw_fd(),
                0,
            )
        };
        if ptr == libc::MAP_FAILED || ptr.is_null() {
            let _ = std::fs::remove_file(&tmp);
            bail!("mmap failed for shm ring");
        }
        let ring = Self {
            ptr: ptr as *mut u8,
            len: file_len,
            slot_capacity,
            active_slot: 0,
            seq: 1,
        };
        unsafe {
            let hdr = std::slice::from_raw_parts_mut(ring.ptr, SHM_RING_HEADER_BYTES);
            hdr.fill(0);
            hdr[0..8].copy_from_slice(SHM_RING_MAGIC);
            hdr[16..20].copy_from_slice(&(slot_capacity as u32).to_le_bytes());
            hdr[20..24].copy_from_slice(&(SHM_RING_SLOTS as u32).to_le_bytes());
            // Slot 0 dims at offset 48, slot 0 gen at offset 24 (even = 2, stable).
            hdr[48..52].copy_from_slice(&width.to_le_bytes());
            hdr[52..56].copy_from_slice(&height.to_le_bytes());
            std::ptr::copy_nonoverlapping(
                bgra.as_ptr(),
                ring.ptr.add(SHM_RING_HEADER_BYTES),
                needed,
            );
            let gen0 = &*(ring.ptr.add(24) as *const AtomicU64);
            gen0.store(2, Ordering::Release);
            let published = &*(ring.ptr.add(8) as *const AtomicU64);
            published.store((ring.seq << 2) | 0, Ordering::Release);
        }
        std::fs::rename(&tmp, path)?;
        Ok(ring)
    }

    fn write_frame(&mut self, width: u32, height: u32, bgra: &[u8]) -> bool {
        use std::sync::atomic::{AtomicU64, Ordering};
        if bgra.len() > self.slot_capacity {
            return false;
        }
        let next_slot = (self.active_slot + 1) % SHM_RING_SLOTS;
        let offset = SHM_RING_HEADER_BYTES + next_slot * self.slot_capacity;
        let gen_off = 24 + next_slot * 8;
        let dim_off = 48 + next_slot * 8;
        unsafe {
            // Seqlock begin: increment slot generation to odd before touching payload/dims.
            let slot_gen = &*(self.ptr.add(gen_off) as *const AtomicU64);
            let prev_gen = slot_gen.load(Ordering::Relaxed);
            let odd_gen = (prev_gen & !1u64).wrapping_add(1);
            slot_gen.store(odd_gen, Ordering::Release);
            std::sync::atomic::fence(Ordering::SeqCst);

            let dims = std::slice::from_raw_parts_mut(self.ptr.add(dim_off), 8);
            dims[0..4].copy_from_slice(&width.to_le_bytes());
            dims[4..8].copy_from_slice(&height.to_le_bytes());
            std::ptr::copy_nonoverlapping(bgra.as_ptr(), self.ptr.add(offset), bgra.len());

            // Seqlock end: publish even generation, then single-word (seq << 2 | slot).
            slot_gen.store(odd_gen.wrapping_add(1), Ordering::Release);
            self.seq = self.seq.wrapping_add(1).max(1);
            let published = &*(self.ptr.add(8) as *const AtomicU64);
            published.store((self.seq << 2) | (next_slot as u64 & 3), Ordering::Release);
        }
        self.active_slot = next_slot;
        true
    }
}

fn publish_tab_frame(tab: &mut WebKitTab, width: u32, height: u32) -> Result<()> {
    if !shm_ring_enabled() {
        tab.shm_ring = None;
        write_shm_frame(&tab.shm_path, width, height, &tab.bgra_buf)?;
        tab.publish_failed = false;
        return Ok(());
    }
    if let Some(ring) = tab.shm_ring.as_mut() {
        if ring.write_frame(width, height, &tab.bgra_buf) {
            tab.publish_failed = false;
            return Ok(());
        }
        // Capacity grew: drop old mapping and recreate atomically.
        tab.shm_ring = None;
    }
    match ShmRingWriter::create(&tab.shm_path, width, height, &tab.bgra_buf) {
        Ok(ring) => {
            tab.shm_ring = Some(ring);
            tab.publish_failed = false;
            Ok(())
        }
        Err(_) => {
            // Automatic fallback to legacy atomic .bgra file if mmap is unavailable.
            write_shm_frame(&tab.shm_path, width, height, &tab.bgra_buf)?;
            tab.publish_failed = false;
            Ok(())
        }
    }
}

const CAPTURE_METRIC_SAMPLE_LIMIT: usize = 4096;

#[derive(Debug, Default, Clone, PartialEq, Eq)]
struct CaptureSampleWindow {
    values_ns: VecDeque<u64>,
    samples_seen: u64,
}

impl CaptureSampleWindow {
    fn record(&mut self, elapsed: Duration) {
        self.samples_seen = self.samples_seen.saturating_add(1);
        if self.values_ns.len() == CAPTURE_METRIC_SAMPLE_LIMIT {
            self.values_ns.pop_front();
        }
        self.values_ns.push_back(elapsed.as_nanos().min(u64::MAX as u128) as u64);
    }

    fn summary(&self, total_ns: u128, total_samples: u64) -> CaptureStageDistribution {
        let mut values = self.values_ns.iter().copied().collect::<Vec<_>>();
        values.sort_unstable();
        let percentile = |percent: usize| {
            if values.is_empty() {
                return None;
            }
            let rank = (values.len() * percent).div_ceil(100).max(1);
            values.get(rank - 1).copied()
        };
        CaptureStageDistribution {
            samples_seen: self.samples_seen,
            samples_retained: values.len(),
            min_ns: values.first().copied(),
            p50_ns: percentile(50),
            p95_ns: percentile(95),
            p99_ns: percentile(99),
            max_ns: values.last().copied(),
            mean_ns: (total_samples > 0)
                .then(|| total_ns as f64 / total_samples as f64),
        }
    }
}

#[derive(Debug, Default, Clone, PartialEq, serde::Serialize)]
pub struct CaptureStageDistribution {
    pub samples_seen: u64,
    pub samples_retained: usize,
    pub min_ns: Option<u64>,
    pub p50_ns: Option<u64>,
    pub p95_ns: Option<u64>,
    pub p99_ns: Option<u64>,
    pub max_ns: Option<u64>,
    pub mean_ns: Option<f64>,
}

#[derive(Debug, Default, Clone, PartialEq, serde::Serialize)]
pub struct CaptureStageDistributions {
    pub cairo_data: CaptureStageDistribution,
    pub snapshot_data: CaptureStageDistribution,
    pub pixbuf_data: CaptureStageDistribution,
    pub hash: CaptureStageDistribution,
    pub copy: CaptureStageDistribution,
    pub publish: CaptureStageDistribution,
}

#[derive(Debug, Default, Clone, PartialEq, serde::Serialize)]
pub struct CaptureStageReport {
    pub enabled: bool,
    pub sample_limit_per_stage: usize,
    pub totals: CaptureStageMetrics,
    pub distributions: CaptureStageDistributions,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct CaptureStageMetrics {
    pub cairo_data_ns: u128,
    pub cairo_data_samples: u64,
    pub snapshot_data_ns: u128,
    pub snapshot_data_samples: u64,
    pub pixbuf_data_ns: u128,
    pub pixbuf_data_samples: u64,
    pub hash_ns: u128,
    pub hash_samples: u64,
    pub copy_ns: u128,
    pub copy_samples: u64,
    pub publish_ns: u128,
    pub publish_samples: u64,
}

impl CaptureStageMetrics {
    fn record_cairo_data(&mut self, elapsed: Duration) {
        self.cairo_data_ns += elapsed.as_nanos();
        self.cairo_data_samples += 1;
    }

    fn record_pixbuf_data(&mut self, elapsed: Duration) {
        self.pixbuf_data_ns += elapsed.as_nanos();
        self.pixbuf_data_samples += 1;
    }

    fn record_snapshot_data(&mut self, elapsed: Duration) {
        self.snapshot_data_ns += elapsed.as_nanos();
        self.snapshot_data_samples += 1;
    }

    fn record_hash(&mut self, elapsed: Duration) {
        self.hash_ns += elapsed.as_nanos();
        self.hash_samples += 1;
    }

    fn record_copy(&mut self, elapsed: Duration) {
        self.copy_ns += elapsed.as_nanos();
        self.copy_samples += 1;
    }

    fn record_publish(&mut self, elapsed: Duration) {
        self.publish_ns += elapsed.as_nanos();
        self.publish_samples += 1;
    }

    fn drain(&mut self) -> Self {
        std::mem::take(self)
    }
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
struct CaptureStageSamples {
    cairo_data_window: CaptureSampleWindow,
    snapshot_data_window: CaptureSampleWindow,
    pixbuf_data_window: CaptureSampleWindow,
    hash_window: CaptureSampleWindow,
    copy_window: CaptureSampleWindow,
    publish_window: CaptureSampleWindow,
}

impl CaptureStageSamples {
    fn record_cairo_data(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_cairo_data(elapsed);
        self.cairo_data_window.record(elapsed);
    }

    fn record_pixbuf_data(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_pixbuf_data(elapsed);
        self.pixbuf_data_window.record(elapsed);
    }

    fn record_snapshot_data(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_snapshot_data(elapsed);
        self.snapshot_data_window.record(elapsed);
    }

    fn record_hash(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_hash(elapsed);
        self.hash_window.record(elapsed);
    }

    fn record_copy(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_copy(elapsed);
        self.copy_window.record(elapsed);
    }

    fn record_publish(&mut self, metrics: &mut CaptureStageMetrics, elapsed: Duration) {
        metrics.record_publish(elapsed);
        self.publish_window.record(elapsed);
    }

    fn distributions(&self, metrics: &CaptureStageMetrics) -> CaptureStageDistributions {
        CaptureStageDistributions {
            cairo_data: self.cairo_data_window.summary(metrics.cairo_data_ns, metrics.cairo_data_samples),
            snapshot_data: self.snapshot_data_window.summary(
                metrics.snapshot_data_ns,
                metrics.snapshot_data_samples,
            ),
            pixbuf_data: self.pixbuf_data_window.summary(metrics.pixbuf_data_ns, metrics.pixbuf_data_samples),
            hash: self.hash_window.summary(metrics.hash_ns, metrics.hash_samples),
            copy: self.copy_window.summary(metrics.copy_ns, metrics.copy_samples),
            publish: self.publish_window.summary(metrics.publish_ns, metrics.publish_samples),
        }
    }
}

fn capture_stage_report(
    metrics: &mut CaptureStageMetrics,
    samples: &mut CaptureStageSamples,
    enabled: bool,
    reset: bool,
) -> CaptureStageReport {
    let report = CaptureStageReport {
        enabled,
        sample_limit_per_stage: CAPTURE_METRIC_SAMPLE_LIMIT,
        totals: *metrics,
        distributions: samples.distributions(metrics),
    };
    if reset {
        *metrics = CaptureStageMetrics::default();
        *samples = CaptureStageSamples::default();
    }
    report
}

fn physical_size(logical_width: u32, logical_height: u32, scale: f64, gtk_scale: i32) -> (i32, i32) {
    let gs = gtk_scale.max(1) as f64;
    let pw = ((logical_width as f64) * scale / gs).round().clamp(120.0, 3840.0) as i32;
    let ph = ((logical_height as f64) * scale / gs).round().clamp(120.0, 2400.0) as i32;
    (pw, ph)
}

#[derive(Clone)]
struct SignalCtx {
    shm_dir: PathBuf,
    next_id: Rc<Cell<u64>>,
    appearance: Rc<RefCell<String>>,
    pending_passwords: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_picks: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_selects: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_dialogs: Rc<RefCell<Vec<PendingScriptDialog>>>,
    pending_new_tabs: Rc<RefCell<Vec<WebKitTab>>>,
    pending_history: Rc<RefCell<Vec<(String, String, String)>>>,
}

pub struct WebKitEngine {
    base_dir: PathBuf,
    shm_dir: PathBuf,
    tabs: HashMap<String, WebKitTab>,
    tab_order: Vec<String>,
    active_tab_id: Option<String>,
    capture_tick: u64,
    capture_timing_enabled: bool,
    capture_stage_metrics: CaptureStageMetrics,
    capture_stage_samples: CaptureStageSamples,
    next_id: Rc<Cell<u64>>,
    appearance: Rc<RefCell<String>>,
    pending_passwords: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_picks: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_selects: Rc<RefCell<Vec<serde_json::Value>>>,
    pending_dialogs: Rc<RefCell<Vec<PendingScriptDialog>>>,
    pending_new_tabs: Rc<RefCell<Vec<WebKitTab>>>,
    pending_history: Rc<RefCell<Vec<(String, String, String)>>>,
}

impl WebKitEngine {
    /// Benchmark-only one-shot WebKit snapshot probe; does not publish or mutate a frame.
    pub fn benchmark_snapshot_probe(&mut self, tab_id: &str, timeout: Duration) -> Result<Duration> {
        use webkit2gtk::{SnapshotOptions, SnapshotRegion};
        let tab = self.tabs.get(tab_id).context("benchmark tab missing")?;
        let expected_size = (tab.phys_width as i32, tab.phys_height as i32);
        let webview = tab.webview.clone();
        let result = Rc::new(RefCell::new(None));
        let callback_result = Rc::clone(&result);
        let started = Instant::now();
        webview.snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, None::<&gio::Cancellable>, move |r| {
            *callback_result.borrow_mut() = Some(r);
        });
        let context = gdk::glib::MainContext::default();
        loop {
            while context.pending() {
                context.iteration(false);
            }
            if result.borrow().is_some() {
                break;
            }
            self.pump_events();
            anyhow::ensure!(started.elapsed() < timeout, "WebKit snapshot timed out");
            std::thread::sleep(Duration::from_millis(1));
        }
        let surface = result.borrow_mut().take().context("snapshot callback returned no result")??;
        let mut image = gtk::cairo::ImageSurface::try_from(surface)
            .map_err(|_| anyhow::anyhow!("snapshot surface is not a Cairo image surface"))?;
        anyhow::ensure!(image.format() == gtk::cairo::Format::ARgb32, "unsupported snapshot format: {:?}", image.format());
        anyhow::ensure!(image.width() > 0 && image.height() > 0, "snapshot has empty dimensions");
        anyhow::ensure!((image.width(), image.height()) == expected_size, "snapshot dimensions {}x{} differ from expected {}x{}", image.width(), image.height(), expected_size.0, expected_size.1);
        image.flush();
        let stride = image.stride() as usize;
        let data = image.data().map_err(|e| anyhow::anyhow!("snapshot pixels unreadable: {e}"))?;
        anyhow::ensure!(data.len() >= stride, "snapshot pixel buffer is too short");
        // Benchmark page's top-left body background is #111; Cairo ARgb32 is native-endian.
        #[cfg(target_endian = "little")]
        let pixel = [data[0], data[1], data[2], data[3]]; // B,G,R,A
        #[cfg(target_endian = "big")]
        let pixel = [data[3], data[2], data[1], data[0]]; // A,R,G,B
        anyhow::ensure!(pixel == [17, 17, 17, 255], "unexpected snapshot top-left BGRA pixel: {pixel:?}");
        Ok(started.elapsed())
    }

    /// Benchmark-only snapshot-to-SHM pipeline. Production capture remains unchanged.
    pub fn benchmark_snapshot_capture(&mut self, tab_id: &str, timeout: Duration) -> Result<Duration> {
        use webkit2gtk::{SnapshotOptions, SnapshotRegion};
        let tab = self.tabs.get(tab_id).context("benchmark tab missing")?;
        let expected_size = (tab.phys_width as i32, tab.phys_height as i32);
        let webview = tab.webview.clone();
        let result = Rc::new(RefCell::new(None));
        let callback_result = Rc::clone(&result);
        let started = Instant::now();
        webview.snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, None::<&gio::Cancellable>, move |r| {
            *callback_result.borrow_mut() = Some(r);
        });
        let context = gdk::glib::MainContext::default();
        loop {
            while context.pending() { context.iteration(false); }
            if result.borrow().is_some() { break; }
            self.pump_events();
            anyhow::ensure!(started.elapsed() < timeout, "WebKit snapshot timed out");
            std::thread::sleep(Duration::from_millis(1));
        }
        let surface = result.borrow_mut().take().context("snapshot callback returned no result")??;
        let mut image = gtk::cairo::ImageSurface::try_from(surface)
            .map_err(|_| anyhow::anyhow!("snapshot surface is not a Cairo image surface"))?;
        anyhow::ensure!(image.format() == gtk::cairo::Format::ARgb32, "unsupported snapshot format: {:?}", image.format());
        anyhow::ensure!((image.width(), image.height()) == expected_size, "snapshot dimensions {}x{} differ from expected {}x{}", image.width(), image.height(), expected_size.0, expected_size.1);
        image.flush();
        let stride = image.stride() as usize;
        let width = image.width() as u32;
        let height = image.height() as u32;
        let data = image.data().map_err(|e| anyhow::anyhow!("snapshot pixels unreadable: {e}"))?;
        anyhow::ensure!(stride >= width as usize * 4 && data.len() >= stride * height as usize, "snapshot pixel buffer is too short");
        let src: &[u8] = &data;
        {
            let tab = self.tabs.get_mut(tab_id).context("benchmark tab missing")?;
            if frame_matches(src, width as usize, height as usize, stride, &tab.bgra_buf)
                && width == tab.phys_width
                && height == tab.phys_height
                && tab.frame_seq > 0
            {
                tab.dirty.set(false);
                return Ok(started.elapsed());
            }
        }
        let row_bytes = width as usize * 4;
        let tab = self.tabs.get_mut(tab_id).context("benchmark tab missing")?;
        tab.bgra_buf.resize(row_bytes * height as usize, 0);
        copy_cairo_rows(src, width as usize, height as usize, stride, &mut tab.bgra_buf);
        write_shm_frame(&tab.shm_path, width, height, &tab.bgra_buf)?;
        tab.phys_width = width;
        tab.phys_height = height;
        tab.last_frame_sig = 0;
        tab.frame_seq = tab.frame_seq.wrapping_add(1);
        tab.dirty.set(false);
        Ok(started.elapsed())
    }

    pub fn new(base_dir: &Path) -> Result<Self> {
        // OffscreenWindow's GDK backend has no OpenGL support; disable WebKit's
        // GL/DMA-BUF compositor before GTK/WebKit initializes so it renders via Cairo.
        // Force GDK_SCALE=1 / GDK_DPI_SCALE=1 so host DPI scaling never skews
        // innerWidth/devicePixelRatio against our explicit HiDPI viewport scale.
        unsafe {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
            std::env::set_var("LIBGL_ALWAYS_SOFTWARE", "1");
            std::env::set_var("GDK_SCALE", "1");
            std::env::set_var("GDK_DPI_SCALE", "1");
        }
        gtk::init().context("initializing GTK for WebKitGTK")?;
        secure_private_dir(base_dir)?;
        let shm_dir = resolve_shm_dir(base_dir);
        sweep_stale_frames(&shm_dir);
        Ok(Self {
            base_dir: base_dir.to_path_buf(),
            shm_dir,
            tabs: HashMap::new(),
            tab_order: Vec::new(),
            active_tab_id: None,
            capture_tick: 0,
            capture_timing_enabled: false,
            capture_stage_metrics: CaptureStageMetrics::default(),
            capture_stage_samples: CaptureStageSamples::default(),
            next_id: Rc::new(Cell::new(1)),
            appearance: Rc::new(RefCell::new("system".to_owned())),
            pending_passwords: Rc::new(RefCell::new(Vec::new())),
            pending_picks: Rc::new(RefCell::new(Vec::new())),
            pending_selects: Rc::new(RefCell::new(Vec::new())),
            pending_dialogs: Rc::new(RefCell::new(Vec::new())),
            pending_new_tabs: Rc::new(RefCell::new(Vec::new())),
            pending_history: Rc::new(RefCell::new(Vec::new())),
        })
    }

    fn signal_ctx(&self) -> SignalCtx {
        SignalCtx {
            shm_dir: self.shm_dir.clone(),
            next_id: self.next_id.clone(),
            appearance: self.appearance.clone(),
            pending_passwords: self.pending_passwords.clone(),
            pending_picks: self.pending_picks.clone(),
            pending_selects: self.pending_selects.clone(),
            pending_dialogs: self.pending_dialogs.clone(),
            pending_new_tabs: self.pending_new_tabs.clone(),
            pending_history: self.pending_history.clone(),
        }
    }

    pub fn active_tab_id(&self) -> Option<&str> {
        self.active_tab_id.as_deref()
    }

    pub fn has_tabs(&self) -> bool {
        !self.tabs.is_empty()
    }

    pub fn any_loading(&self) -> bool {
        self.tabs.values().any(|tab| tab.state.borrow().is_loading)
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

    pub fn take_pending_selects(&self) -> Vec<serde_json::Value> {
        let mut items = std::mem::take(&mut *self.pending_selects.borrow_mut());
        for item in &mut items {
            let zoom = item
                .get("tab_id")
                .and_then(|v| v.as_str())
                .and_then(|tid| self.tabs.get(tid))
                .map(|t| t.user_zoom.max(0.1))
                .unwrap_or(1.0);
            if (zoom - 1.0).abs() > f64::EPSILON
                && let Some(rect) = item.get_mut("rect").and_then(|v| v.as_object_mut())
            {
                for k in ["x", "y", "w", "h"] {
                    if let Some(val) = rect.get(k).and_then(|v| v.as_f64()) {
                        rect.insert(k.to_owned(), serde_json::json!(val * zoom));
                    }
                }
            }
        }
        items
    }

    pub fn select_option(&mut self, tab_id: &str, select_id: &str, index: i64) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        let js = select_option_by_id_js(select_id, index)?;
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        self.pending_selects
            .borrow_mut()
            .retain(|s| s.get("tab_id").and_then(|v| v.as_str()) != Some(tab_id));
        Ok(())
    }

    pub fn dismiss_select(&mut self, tab_id: &str) -> Result<()> {
        if !self.tabs.contains_key(tab_id) {
            bail!("tab not found: {tab_id}");
        }
        self.pending_selects
            .borrow_mut()
            .retain(|s| s.get("tab_id").and_then(|v| v.as_str()) != Some(tab_id));
        Ok(())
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
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let pending: Vec<&ImportedCookie> = cookies
            .iter()
            .filter(|c| c.expires_unix <= 0 || c.expires_unix > now)
            .collect();
        anyhow::ensure!(
            pending.iter().all(|c| validate_cookie(c)),
            "invalid cookie host, path, or name"
        );
        let total = pending.len();
        let done = Rc::new(Cell::new(0usize));
        let ok_count = Rc::new(Cell::new(0usize));
        for c in &pending {
            let max_age = if c.expires_unix > 0 {
                (c.expires_unix - now) as i32
            } else {
                -1
            };
            let mut cookie = soup::Cookie::new(&c.name, &c.value, &c.host, &c.path, max_age);
            cookie.set_secure(c.secure);
            cookie.set_http_only(c.http_only);
            let done_cb = done.clone();
            let ok_cb = ok_count.clone();
            cm.add_cookie(&mut cookie, None::<&gio::Cancellable>, move |res| {
                if res.is_ok() {
                    ok_cb.set(ok_cb.get() + 1);
                }
                done_cb.set(done_cb.get() + 1);
            });
        }
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        let main_ctx = gtk::glib::MainContext::default();
        while done.get() < total && std::time::Instant::now() < deadline {
            while main_ctx.iteration(false) {}
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        Ok(ok_count.get())
    }

    pub fn apply_extensions(&self, tab_id: &str, exts: &[UserExtension]) -> Result<()> {
        let _ = self.apply_extensions_with_warnings(tab_id, exts)?;
        Ok(())
    }

    /// Injects enabled extensions into `tab_id`, skipping any whose script file is
    /// missing or unreadable so one orphaned entry never blocks other extensions
    /// or breaks tab creation. Returns `(extension_id, diagnostic)` for skipped items.
    pub fn apply_extensions_with_warnings(
        &self,
        tab_id: &str,
        exts: &[UserExtension],
    ) -> Result<Vec<(String, String)>> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        tab.ucm.remove_all_scripts();
        Self::install_builtin_scripts(&tab.ucm);
        let mut warnings = Vec::new();
        for ext in exts.iter().filter(|e| e.enabled) {
            let source = match std::fs::read_to_string(&ext.script_path) {
                Ok(src) => src,
                Err(err) => {
                    warnings.push((
                        ext.id.clone(),
                        format!(
                            "extension '{}' skipped: missing or unreadable script {} ({err})",
                            ext.id, ext.script_path
                        ),
                    ));
                    continue;
                }
            };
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
        Ok(warnings)
    }

    pub fn capture_frames(&mut self) {
        self.capture_tick = self.capture_tick.wrapping_add(1);
        let tick = self.capture_tick;
        let active_id = self.active_tab_id.clone();
        let capture_stage_metrics = &mut self.capture_stage_metrics;
        let capture_stage_samples = &mut self.capture_stage_samples;
        let capture_timing_enabled = self.capture_timing_enabled;
        for tab in self.tabs.values_mut() {
            let is_active = active_id.as_deref() == Some(tab.id.as_str());
            if !should_capture_tab(tab.dirty.get(), tab.frame_seq, is_active) {
                continue;
            }
            if !is_active && tab.frame_seq > 0 && tick % 25 != 0 {
                continue;
            }
            let mut captured = false;
            let cairo_started = capture_timing_enabled.then(Instant::now);
            if let Some(surface) = tab.window.surface() {
                if let Ok(mut img) = gtk::cairo::ImageSurface::try_from(surface) {
                    if img.format() == gtk::cairo::Format::ARgb32 {
                        let w = img.width().max(1) as u32;
                        let h = img.height().max(1) as u32;
                        let stride = img.stride() as usize;
                        if let Ok(data) = img.data() {
                            if let Some(started) = cairo_started {
                                capture_stage_samples
                                    .record_cairo_data(capture_stage_metrics, started.elapsed());
                            }
                            let src: &[u8] = &data;
                            let hash_started = capture_timing_enabled.then(Instant::now);
                            let unchanged = frame_matches(
                                src,
                                w as usize,
                                h as usize,
                                stride,
                                &tab.bgra_buf,
                            );
                            if let Some(started) = hash_started {
                                capture_stage_samples
                                    .record_hash(capture_stage_metrics, started.elapsed());
                            }
                            if unchanged && w == tab.published_width && h == tab.published_height && tab.frame_seq > 0 {
                                tab.dirty.set(false);
                                continue;
                            }
                            let row_bytes = (w as usize) * 4;
                            let needed = row_bytes * (h as usize);
                            let copy_started = capture_timing_enabled.then(Instant::now);
                            if tab.bgra_buf.len() != needed {
                                tab.bgra_buf.resize(needed, 0);
                            }
                            copy_cairo_rows(src, w as usize, h as usize, stride, &mut tab.bgra_buf);
                            if let Some(started) = copy_started {
                                capture_stage_samples
                                    .record_copy(capture_stage_metrics, started.elapsed());
                            }
                            let publish_started = capture_timing_enabled.then(Instant::now);
                            match publish_tab_frame(tab, w, h) {
                                Ok(()) => {
                                    tab.phys_width = w;
                                    tab.phys_height = h;
                                    tab.published_width = w;
                                    tab.published_height = h;
                                    tab.last_frame_sig = 0;
                                    tab.frame_seq = tab.frame_seq.wrapping_add(1);
                                    tab.dirty.set(false);
                                }
                                Err(e) => {
                                    tab.publish_failed = true;
                                    tab.bgra_buf.clear();
                                    tab.dirty.set(true);
                                    eprintln!("herdr-browser: frame write failed: {e}");
                                }
                            }
                            if let Some(started) = publish_started {
                                capture_stage_samples
                                    .record_publish(capture_stage_metrics, started.elapsed());
                            }
                            captured = true;
                        }
                    }
                }
            }
            if !captured {
                if capture_snapshot_frame(
                    tab,
                    capture_stage_metrics,
                    capture_stage_samples,
                    capture_timing_enabled,
                ) {
                    continue;
                }
                let pixbuf_started = capture_timing_enabled.then(Instant::now);
                if let Some(pixbuf) = tab.window.pixbuf() {
                    let w = pixbuf.width().max(1) as u32;
                    let h = pixbuf.height().max(1) as u32;
                    let channels = pixbuf.n_channels() as usize;
                    let rowstride = pixbuf.rowstride() as usize;
                    let src = unsafe { pixbuf.pixels() };
                    if let Some(started) = pixbuf_started {
                        capture_stage_samples
                            .record_pixbuf_data(capture_stage_metrics, started.elapsed());
                    }
                    let hash_started = capture_timing_enabled.then(Instant::now);
                    let sig = frame_signature(src, w, h);
                    if let Some(started) = hash_started {
                        capture_stage_samples
                            .record_hash(capture_stage_metrics, started.elapsed());
                    }
                    if sig == tab.last_frame_sig && w == tab.published_width && h == tab.published_height && tab.frame_seq > 0 {
                        tab.dirty.set(false);
                        continue;
                    }
                    let needed = (w as usize) * (h as usize) * 4;
                    let copy_started = capture_timing_enabled.then(Instant::now);
                    if tab.bgra_buf.len() != needed {
                        tab.bgra_buf.resize(needed, 0);
                    }
                    let row_bytes = w as usize * channels;
                    if channels == 4 {
                        for (y, dst_row) in tab.bgra_buf.chunks_exact_mut(w as usize * 4).enumerate() {
                            let src_row = &src[y * rowstride..y * rowstride + row_bytes];
                            for (px, dst) in src_row.chunks_exact(4).zip(dst_row.chunks_exact_mut(4)) {
                                dst.copy_from_slice(&[px[2], px[1], px[0], px[3]]);
                            }
                        }
                    } else {
                        for (y, dst_row) in tab.bgra_buf.chunks_exact_mut(w as usize * 4).enumerate() {
                            let src_row = &src[y * rowstride..y * rowstride + row_bytes];
                            for (px, dst) in src_row.chunks_exact(channels).zip(dst_row.chunks_exact_mut(4)) {
                                dst[0] = px[2];
                                dst[1] = px[1];
                                dst[2] = px[0];
                                dst[3] = 255;
                            }
                        }
                    }
                    if let Some(started) = copy_started {
                        capture_stage_samples
                            .record_copy(capture_stage_metrics, started.elapsed());
                    }
                    let publish_started = capture_timing_enabled.then(Instant::now);
                    match publish_tab_frame(tab, w, h) {
                        Ok(()) => {
                            tab.phys_width = w;
                            tab.phys_height = h;
                            tab.published_width = w;
                            tab.published_height = h;
                            tab.last_frame_sig = sig;
                            tab.frame_seq = tab.frame_seq.wrapping_add(1);
                            tab.dirty.set(false);
                        }
                        Err(e) => {
                            tab.publish_failed = true;
                            tab.bgra_buf.clear();
                            tab.dirty.set(true);
                            eprintln!("herdr-browser: frame write failed: {e}");
                        }
                    }
                    if let Some(started) = publish_started {
                        capture_stage_samples
                            .record_publish(capture_stage_metrics, started.elapsed());
                    }
                }
            }
        }
    }

    pub fn take_capture_stage_metrics(&mut self) -> CaptureStageMetrics {
        self.capture_timing_enabled = false;
        self.capture_stage_samples = CaptureStageSamples::default();
        self.capture_stage_metrics.drain()
    }

    pub fn capture_stage_report(&mut self, reset: bool) -> CaptureStageReport {
        capture_stage_report(
            &mut self.capture_stage_metrics,
            &mut self.capture_stage_samples,
            self.capture_timing_enabled,
            reset,
        )
    }

    pub fn start_capture_stage_metrics(&mut self) {
        self.capture_stage_metrics = CaptureStageMetrics::default();
        self.capture_stage_samples = CaptureStageSamples::default();
        self.capture_timing_enabled = true;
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
        for source in [CONSOLE_NETWORK_HOOK, PASSWORD_DETECTOR, SELECT_HOOK_JS] {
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

    fn setup_ucm(
        ucm: &UserContentManager,
        tab_id: &str,
        ctx: &SignalCtx,
        picker_active: &Rc<Cell<bool>>,
    ) {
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
        let picker_done = picker_active.clone();
        ucm.register_script_message_handler("herdrPicked");
        ucm.connect_script_message_received(Some("herdrPicked"), move |_, res| {
            picker_done.set(false);
            if let Some(val) = res.js_value() {
                let s = val.to_string();
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(s.as_str()) {
                    pick_queue.borrow_mut().push(parsed);
                }
            }
        });

        let sel_queue = ctx.pending_selects.clone();
        let tid_sel = tab_id.to_owned();
        ucm.register_script_message_handler("herdrSelect");
        ucm.connect_script_message_received(Some("herdrSelect"), move |_, res| {
            if let Some(val) = res.js_value() {
                let s = val.to_string();
                if let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(s.as_str()) {
                    if let Some(obj) = parsed.as_object_mut() {
                        obj.insert("tab_id".to_owned(), serde_json::json!(tid_sel));
                    }
                    let mut queue = sel_queue.borrow_mut();
                    queue.retain(|item| item.get("tab_id").and_then(|v| v.as_str()) != Some(&tid_sel));
                    queue.push(parsed);
                }
            }
        });
    }

    fn system_prefers_dark() -> bool {
        if let Some(settings) = gtk::Settings::default() {
            return settings.is_gtk_application_prefer_dark_theme();
        }
        std::env::var("GTK_THEME")
            .map(|v| v.to_lowercase().contains("dark"))
            .unwrap_or(true)
    }

    fn apply_webview_settings(webview: &WebView) {
        if let Some(settings) = WebViewExt::settings(webview) {
            settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
            settings.set_enable_developer_extras(true);
            settings.set_enable_javascript(true);
            settings.set_enable_webgl(true);
            settings.set_enable_media_stream(false);
            settings.set_javascript_can_access_clipboard(true);
        }
    }

    fn build_tab(
        id: String,
        profile_id: String,
        webview: WebView,
        ucm: UserContentManager,
        initial_url: &str,
        logical_width: u32,
        logical_height: u32,
        scale: f64,
        ctx: &SignalCtx,
        picker_active: Rc<Cell<bool>>,
    ) -> WebKitTab {
        Self::apply_webview_settings(&webview);
        let scale = if scale.is_finite() { scale.clamp(1.0, 3.0) } else { 1.0 };
        let user_zoom = 1.0_f64;
        let dirty = Rc::new(Cell::new(true));
        let closed = Rc::new(Cell::new(false));

        let window = gtk::OffscreenWindow::new();
        window.add(&webview);
        window.show_all();

        let gtk_scale = webview.scale_factor().max(1);
        let (pw, ph) = physical_size(logical_width, logical_height, scale, gtk_scale);
        webview.set_zoom_level(user_zoom * scale / (gtk_scale as f64));
        webview.set_size_request(pw, ph);
        window.set_default_size(pw, ph);
        window.set_size_request(pw, ph);
        window.resize(pw, ph);
        window.queue_resize();

        let dirty_draw = dirty.clone();
        webview.connect_draw(move |_, _| {
            dirty_draw.set(true);
            gtk::glib::Propagation::Proceed
        });

        let state = Rc::new(RefCell::new(TabRuntimeState::new(initial_url)));
        let document_generation = Rc::new(Cell::new(0u64));
        Self::wire_webview_signals(
            &id,
            &profile_id,
            &webview,
            &state,
            logical_width,
            logical_height,
            scale,
            ctx,
            &picker_active,
            &dirty,
            &closed,
            &document_generation,
        );

        let shm_path = ctx
            .shm_dir
            .join(format!("{}-{id}.bgra", std::process::id()));
        WebKitTab {
            id,
            profile_id,
            window,
            webview,
            ucm,
            state,
            logical_width,
            logical_height,
            phys_width: (pw * gtk_scale) as u32,
            phys_height: (ph * gtk_scale) as u32,
            published_width: 0,
            published_height: 0,
            scale,
            user_zoom,
            mobile: false,
            shm_path,
            frame_seq: 0,
            document_generation,
            last_frame_sig: 0,
            dirty,
            closed,
            last_find_query: String::new(),
            bgra_buf: Vec::new(),
            picker_active,
            pressed_buttons: gdk::ModifierType::empty(),
            snapshot_pending: false,
            snapshot_started_at: None,
            snapshot_cancellable: None,
            snapshot_result: Rc::new(RefCell::new(None)),
            shm_ring: None,
            publish_failed: false,
        }
    }

    fn wire_webview_signals(
        tab_id: &str,
        profile_id: &str,
        webview: &WebView,
        state: &Rc<RefCell<TabRuntimeState>>,
        logical_width: u32,
        logical_height: u32,
        scale: f64,
        ctx: &SignalCtx,
        picker_active: &Rc<Cell<bool>>,
        dirty: &Rc<Cell<bool>>,
        closed: &Rc<Cell<bool>>,
        document_generation: &Rc<Cell<u64>>,
    ) {
        // Track load lifecycle, URL/title, back/forward state, and history on Finished.
        let st_load = state.clone();
        let hist_queue = ctx.pending_history.clone();
        let prof_load = profile_id.to_owned();
        let picker_nav = picker_active.clone();
        let dirty_load = dirty.clone();
        let document_generation_load = document_generation.clone();
        let app_load = ctx.appearance.clone();
        let crash_attempts = Rc::new(Cell::new(0u32));
        let crash_attempts_load = crash_attempts.clone();
        let crash_closed = closed.clone();
        webview.connect_load_changed(move |wv, event| {
            let mut st = st_load.borrow_mut();
            st.sync_from_webview(wv);
            match event {
                LoadEvent::Started => {
                    st.load_state = LoadState::Started;
                    st.is_loading = true;
                    picker_nav.set(false);
                }
                LoadEvent::Redirected => {
                    st.load_state = LoadState::Redirected;
                    st.is_loading = true;
                }
                LoadEvent::Committed => {
                    document_generation_load.set(document_generation_load.get().wrapping_add(1));
                    st.load_state = LoadState::Committed;
                    st.is_loading = true;
                    picker_nav.set(false);
                    dirty_load.set(true);
                }
                LoadEvent::Finished => {
                    st.load_state = LoadState::Finished;
                    st.is_loading = false;
                    crash_attempts_load.set(0);
                    dirty_load.set(true);
                    let scheme = match app_load.borrow().as_str() {
                        "light" => "light",
                        "dark" => "dark",
                        _ => if Self::system_prefers_dark() { "dark" } else { "light" },
                    };
                    let js = format!("if (document.documentElement) document.documentElement.style.colorScheme = '{scheme}';");
                    wv.evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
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

        let st_crash = state.clone();
        let dirty_crash = dirty.clone();
        let crash_attempts_close = crash_attempts.clone();
        webview.connect_web_process_terminated(move |wv, reason| {
            let last_url = {
                let st = st_crash.borrow();
                st.url.clone()
            };
            let attempt = crash_attempts_close.get();
            let can_reload = attempt < 2 && !last_url.is_empty() && !last_url.starts_with("about:");
            if can_reload {
                crash_attempts_close.set(attempt + 1);
            }
            {
                let mut st = st_crash.borrow_mut();
                st.is_loading = false;
                st.load_state = LoadState::Failed(format!("WebKitWebProcess terminated: {reason:?}"));
                st.title = "Aba reiniciada após falha".to_owned();
            }
            dirty_crash.set(true);
            let wv_rec = wv.clone();
            let closed_crash = crash_closed.clone();
            if can_reload {
                let delay = if attempt == 0 {
                    std::time::Duration::from_secs(5)
                } else {
                    std::time::Duration::from_secs(15)
                };
                gtk::glib::timeout_add_local_once(delay, move || {
                    if !closed_crash.get() {
                        wv_rec.load_uri(&last_url);
                    }
                });
            } else {
                let html = format!(
                    "<!doctype html><html><body style='background:#111;color:#eee;font-family:sans-serif;padding:32px'><h2>A página falhou ({reason:?})</h2><p>URL: {}</p><button onclick='location.reload()' style='padding:8px 14px;cursor:pointer'>Recarregar</button></body></html>",
                    last_url.replace('<', "&lt;")
                );
                gtk::glib::idle_add_local_once(move || {
                    if !closed_crash.get() {
                        wv_rec.load_html(&html, None);
                    }
                });
            }
        });

        // Handle target="_blank" and window.open() by creating a managed related tab.
        let create_ctx = ctx.clone();
        let create_profile = profile_id.to_owned();
        webview.connect_create(move |parent_wv, nav_action| {
            let num = create_ctx.next_id.get();
            create_ctx.next_id.set(num + 1);
            let new_id = format!("tab-{num}");

            let child_ucm = UserContentManager::new();
            let child_picker = Rc::new(Cell::new(false));
            Self::setup_ucm(&child_ucm, &new_id, &create_ctx, &child_picker);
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
                logical_width,
                logical_height,
                scale,
                &create_ctx,
                child_picker,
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
            for old in queue.iter().filter(|d| d.info.tab_id == tid_dlg) {
                old.dialog.close();
            }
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
            zoom: tab.user_zoom,
            width: tab.logical_width,
            height: tab.logical_height,
            phys_width: tab.phys_width,
            phys_height: tab.phys_height,
            scale: tab.scale,
            shm_path: tab.shm_path.to_string_lossy().into_owned(),
            frame_seq: tab.frame_seq,
            document_generation: tab.document_generation.get(),
        }
    }
}

impl BrowserEngine for WebKitEngine {
    fn create_tab(&mut self, profile_id: &str, url: &str) -> Result<TabInfo> {
        anyhow::ensure!(crate::storage::is_valid_profile_id(profile_id), "invalid profile id");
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
        let picker_active = Rc::new(Cell::new(false));
        Self::setup_ucm(&ucm, &id, &sig_ctx, &picker_active);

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
            1.0,
            &sig_ctx,
            picker_active,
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
        if let Some(tab) = self.tabs.get(tab_id) {
            tab.closed.set(true);
        }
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
        self.pending_selects
            .borrow_mut()
            .retain(|s| s.get("tab_id").and_then(|v| v.as_str()) != Some(tab_id));
        self.pending_picks
            .borrow_mut()
            .retain(|v| v.get("tab_id").and_then(|x| x.as_str()) != Some(tab_id));
        self.pending_passwords
            .borrow_mut()
            .retain(|v| v.get("tab_id").and_then(|x| x.as_str()) != Some(tab_id));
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
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        tab.user_zoom = if zoom.is_finite() { zoom.clamp(0.25, 4.0) } else { 1.0 };
        let gtk_scale = tab.webview.scale_factor().max(1) as f64;
        tab.webview.set_zoom_level(tab.user_zoom * tab.scale / gtk_scale);
        tab.dirty.set(true);
        Ok(())
    }

    fn set_viewport(&mut self, tab_id: &str, spec: ViewportSpec) -> Result<()> {
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        tab.logical_width = spec.width.clamp(240, 3840);
        tab.logical_height = spec.height.clamp(240, 2400);
        tab.scale = if spec.scale.is_finite() {
            spec.scale.clamp(1.0, 3.0)
        } else {
            1.0
        };
        tab.mobile = spec.mobile;
        let gtk_scale = tab.webview.scale_factor().max(1);
        let (pw, ph) = physical_size(tab.logical_width, tab.logical_height, tab.scale, gtk_scale);
        tab.webview.set_size_request(pw, ph);
        tab.window.set_default_size(pw, ph);
        tab.window.set_size_request(pw, ph);
        tab.window.resize(pw, ph);
        tab.window.queue_resize();
        tab.phys_width = (pw * gtk_scale) as u32;
        tab.phys_height = (ph * gtk_scale) as u32;
        tab.webview.set_zoom_level(tab.user_zoom * tab.scale / (gtk_scale as f64));
        tab.last_frame_sig = 0;
        tab.dirty.set(true);
        if let Some(settings) = WebViewExt::settings(&tab.webview) {
            if spec.mobile {
                settings.set_user_agent(Some(
                    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36",
                ));
            } else {
                settings.set_user_agent(None);
            }
        }
        while gtk::events_pending() {
            gtk::main_iteration_do(false);
        }
        Ok(())
    }

    fn set_appearance(&mut self, appearance: &str) -> Result<()> {
        *self.appearance.borrow_mut() = appearance.to_owned();
        if let Some(gtk_settings) = gtk::Settings::default() {
            let prefer_dark = match appearance {
                "dark" => true,
                "light" => false,
                _ => Self::system_prefers_dark(),
            };
            if appearance == "dark" || appearance == "light" {
                gtk_settings.set_gtk_application_prefer_dark_theme(prefer_dark);
            }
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
            // Host window is a gtk::OffscreenWindow; detach both immediately and on next idle tick.
            inspector.detach();
            let insp = inspector.clone();
            gtk::glib::idle_add_local_once(move || {
                insp.detach();
            });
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
        if !x.is_finite() || !y.is_finite() {
            return Ok(());
        }
        let tab = self.tabs.get_mut(tab_id).context("tab not found")?;
        let picker_active = tab.picker_active.get();
        let gdk_win = if !picker_active {
            tab.webview.window().or_else(|| {
                tab.window.show_all();
                tab.webview.window()
            })
        } else {
            None
        };

        if let Some(gdk_win) = gdk_win {
            let alloc = tab.webview.allocation();
            let aw = alloc.width().max(1) as f64;
            let ah = alloc.height().max(1) as f64;
            let lw = tab.logical_width.max(1) as f64;
            let lh = tab.logical_height.max(1) as f64;
            let ev_x = (x / lw) * aw;
            let ev_y = (y / lh) * ah;
            match kind {
                "move" => {
                    dispatch_gdk_motion(&tab.webview, &gdk_win, ev_x, ev_y, tab.pressed_buttons);
                    return Ok(());
                }
                "down" => {
                    let (gdk_btn, mask) = gdk_button_and_mask(button);
                    dispatch_gdk_button(
                        &tab.webview,
                        &gdk_win,
                        gdk::EventType::ButtonPress,
                        ev_x,
                        ev_y,
                        gdk_btn,
                        tab.pressed_buttons,
                    );
                    tab.pressed_buttons.insert(mask);
                    return Ok(());
                }
                "up" => {
                    let (gdk_btn, mask) = gdk_button_and_mask(button);
                    let state = tab.pressed_buttons | mask;
                    dispatch_gdk_button(
                        &tab.webview,
                        &gdk_win,
                        gdk::EventType::ButtonRelease,
                        ev_x,
                        ev_y,
                        gdk_btn,
                        state,
                    );
                    tab.pressed_buttons.remove(mask);
                    return Ok(());
                }
                "click" => {
                    let (gdk_btn, mask) = gdk_button_and_mask(button);
                    let pressed = tab.pressed_buttons;
                    dispatch_gdk_motion(&tab.webview, &gdk_win, ev_x, ev_y, pressed);
                    dispatch_gdk_button(
                        &tab.webview,
                        &gdk_win,
                        gdk::EventType::ButtonPress,
                        ev_x,
                        ev_y,
                        gdk_btn,
                        pressed,
                    );
                    self.pump_events();
                    if let Some(tab) = self.tabs.get(tab_id) {
                        let release_win = tab.webview.window().unwrap_or(gdk_win);
                        dispatch_gdk_button(
                            &tab.webview,
                            &release_win,
                            gdk::EventType::ButtonRelease,
                            ev_x,
                            ev_y,
                            gdk_btn,
                            pressed | mask,
                        );
                        self.pump_events();
                    }
                    return Ok(());
                }
                _ => return Ok(()),
            }
        }

        let Some(js) = build_mouse_event_js(kind, x, y, tab.user_zoom, button) else {
            return Ok(());
        };
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        Ok(())
    }

    fn scroll_event(&mut self, tab_id: &str, x: f64, y: f64, dx: f64, dy: f64) -> Result<()> {
        self.active_tab_id = Some(tab_id.to_owned());
        if !x.is_finite() || !y.is_finite() || !dx.is_finite() || !dy.is_finite() {
            return Ok(());
        }
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        if let Some(gdk_win) = tab.webview.window() {
            let alloc = tab.webview.allocation();
            let aw = alloc.width().max(1) as f64;
            let ah = alloc.height().max(1) as f64;
            let lw = tab.logical_width.max(1) as f64;
            let lh = tab.logical_height.max(1) as f64;
            let ev_x = (x / lw) * aw;
            let ev_y = (y / lh) * ah;
            // WebKitGTK smooth scroll uses ~40 CSS px per scroll unit.
            let step_px = 40.0;
            dispatch_gdk_scroll(
                &tab.webview,
                &gdk_win,
                ev_x,
                ev_y,
                dx / step_px,
                dy / step_px,
                tab.pressed_buttons,
            );
            tab.dirty.set(true);
            return Ok(());
        }
        let Some(js) = build_scroll_event_js(x, y, dx, dy, tab.user_zoom) else {
            return Ok(());
        };
        tab.webview
            .evaluate_javascript(&js, None, None, None::<&gio::Cancellable>, |_| {});
        Ok(())
    }

    fn key_event(&mut self, tab_id: &str, kind: &str, key: &str, mods: u32) -> Result<()> {
        let tab = self.tabs.get(tab_id).context("tab not found")?;
        if matches!(kind, "down" | "press" | "up")
            && let Some(spec) = special_key_spec(key)
            && let Some(gdk_win) = tab.webview.window()
        {
            let state = gdk_modifiers_from_mask(mods);
            match kind {
                "down" => dispatch_gdk_key(&tab.webview, &gdk_win, gdk::EventType::KeyPress, spec, state),
                "up" => dispatch_gdk_key(&tab.webview, &gdk_win, gdk::EventType::KeyRelease, spec, state),
                "press" => {
                    dispatch_gdk_key(&tab.webview, &gdk_win, gdk::EventType::KeyPress, spec, state);
                    dispatch_gdk_key(&tab.webview, &gdk_win, gdk::EventType::KeyRelease, spec, state);
                }
                _ => {}
            }
            return Ok(());
        }
        let Some(js) = build_key_event_js(kind, key)? else {
            return Ok(());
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

const DEEP_ELEMENT_FROM_POINT_JS: &str = r#"
const deepElementFromPoint = (x, y) => {
  let doc = document;
  let cx = x;
  let cy = y;
  let el = doc.elementFromPoint(cx, cy);
  for (let i = 0; i < 32 && el; i++) {
    if (el.shadowRoot && typeof el.shadowRoot.elementFromPoint === 'function') {
      const sub = el.shadowRoot.elementFromPoint(cx, cy);
      if (sub && sub !== el) {
        el = sub;
        continue;
      }
    }
    if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
      try {
        const subDoc = el.contentDocument;
        if (subDoc && typeof subDoc.elementFromPoint === 'function') {
          const rect = el.getBoundingClientRect();
          const ix = cx - rect.left - (el.clientLeft || 0);
          const iy = cy - rect.top - (el.clientTop || 0);
          const sub = subDoc.elementFromPoint(ix, iy);
          if (sub) {
            doc = subDoc;
            cx = ix;
            cy = iy;
            el = sub;
            continue;
          }
        }
      } catch (_) {}
    }
    break;
  }
  return el ? { doc, el, x: cx, y: cy } : null;
};
"#;

const DEEP_ACTIVE_ELEMENT_JS: &str = r#"
const deepActiveElement = () => {
  let doc = document;
  let el = doc.activeElement;
  for (let i = 0; i < 32 && el; i++) {
    if (el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
      continue;
    }
    if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
      try {
        if (el.contentDocument && el.contentDocument.activeElement) {
          doc = el.contentDocument;
          el = doc.activeElement;
          continue;
        }
      } catch (_) {}
    }
    break;
  }
  return { doc, el };
};
const setNativeValue = (el, win, next) => {
  const prev = el.value;
  const proto = el instanceof win.HTMLTextAreaElement
    ? win.HTMLTextAreaElement.prototype
    : el instanceof win.HTMLInputElement
    ? win.HTMLInputElement.prototype
    : Object.getPrototypeOf(el);
  const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
  if (desc && desc.set) {
    desc.set.call(el, next);
  } else {
    el.value = next;
  }
  if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {
    el._valueTracker.setValue(prev === next ? '' : String(prev ?? ''));
  }
};
"#;

fn event_timestamp_ms() -> u32 {
    use std::sync::OnceLock;
    use std::time::Instant;
    static EPOCH: OnceLock<Instant> = OnceLock::new();
    let start = EPOCH.get_or_init(Instant::now);
    (start.elapsed().as_millis() as u32).saturating_add(1)
}

fn keyboard_device(gdk_win: &gdk::Window) -> Option<gdk::Device> {
    gdk_win
        .display()
        .default_seat()
        .and_then(|seat| seat.keyboard())
}

#[derive(Clone, Copy)]
struct SpecialKeySpec {
    name: &'static str,
    code: &'static str,
    js_key_code: u32,
    keyval: gdk::keys::Key,
    hardware_keycode: u16,
}

const SPECIAL_KEYS: &[SpecialKeySpec] = &[
    SpecialKeySpec { name: "Enter", code: "Enter", js_key_code: 13, keyval: gdk::keys::constants::Return, hardware_keycode: 36 },
    SpecialKeySpec { name: "Backspace", code: "Backspace", js_key_code: 8, keyval: gdk::keys::constants::BackSpace, hardware_keycode: 22 },
    SpecialKeySpec { name: "Delete", code: "Delete", js_key_code: 46, keyval: gdk::keys::constants::Delete, hardware_keycode: 119 },
    SpecialKeySpec { name: "Tab", code: "Tab", js_key_code: 9, keyval: gdk::keys::constants::Tab, hardware_keycode: 23 },
    SpecialKeySpec { name: "Escape", code: "Escape", js_key_code: 27, keyval: gdk::keys::constants::Escape, hardware_keycode: 9 },
    SpecialKeySpec { name: "ArrowUp", code: "ArrowUp", js_key_code: 38, keyval: gdk::keys::constants::Up, hardware_keycode: 111 },
    SpecialKeySpec { name: "ArrowDown", code: "ArrowDown", js_key_code: 40, keyval: gdk::keys::constants::Down, hardware_keycode: 116 },
    SpecialKeySpec { name: "ArrowLeft", code: "ArrowLeft", js_key_code: 37, keyval: gdk::keys::constants::Left, hardware_keycode: 113 },
    SpecialKeySpec { name: "ArrowRight", code: "ArrowRight", js_key_code: 39, keyval: gdk::keys::constants::Right, hardware_keycode: 114 },
    SpecialKeySpec { name: "Home", code: "Home", js_key_code: 36, keyval: gdk::keys::constants::Home, hardware_keycode: 110 },
    SpecialKeySpec { name: "End", code: "End", js_key_code: 35, keyval: gdk::keys::constants::End, hardware_keycode: 115 },
    SpecialKeySpec { name: "PageUp", code: "PageUp", js_key_code: 33, keyval: gdk::keys::constants::Page_Up, hardware_keycode: 112 },
    SpecialKeySpec { name: "PageDown", code: "PageDown", js_key_code: 34, keyval: gdk::keys::constants::Page_Down, hardware_keycode: 117 },
    SpecialKeySpec { name: " ", code: "Space", js_key_code: 32, keyval: gdk::keys::constants::space, hardware_keycode: 65 },
];

fn special_key_spec(key: &str) -> Option<SpecialKeySpec> {
    SPECIAL_KEYS.iter().copied().find(|spec| spec.name == key)
}

fn gdk_modifiers_from_mask(mods: u32) -> gdk::ModifierType {
    let mut state = gdk::ModifierType::empty();
    if mods & 1 != 0 {
        state |= gdk::ModifierType::SHIFT_MASK;
    }
    if mods & 4 != 0 {
        state |= gdk::ModifierType::CONTROL_MASK;
    }
    if mods & 8 != 0 {
        state |= gdk::ModifierType::MOD1_MASK;
    }
    state
}

fn dispatch_gdk_key(
    webview: &WebView,
    gdk_win: &gdk::Window,
    event_type: gdk::EventType,
    spec: SpecialKeySpec,
    state: gdk::ModifierType,
) {
    let mut ev = gdk::Event::new(event_type);
    let (hw_keycode, group) = gdk::Keymap::for_display(&gdk_win.display())
        .and_then(|km| km.entries_for_keyval(*spec.keyval).into_iter().next())
        .map(|entry| (entry.keycode() as u16, entry.group() as u8))
        .unwrap_or((spec.hardware_keycode, 0));
    if let Some(key_ev) = ev.downcast_mut::<gdk::EventKey>() {
        let raw = key_ev.as_mut();
        raw.window = ToGlibPtr::to_glib_full(gdk_win);
        raw.time = event_timestamp_ms();
        raw.state = state.bits();
        raw.keyval = *spec.keyval;
        raw.hardware_keycode = hw_keycode;
        raw.group = group;
    }
    if let Some(dev) = keyboard_device(gdk_win) {
        ev.set_device(Some(&dev));
    }
    webview.event(&ev);
}

fn pointer_device(gdk_win: &gdk::Window) -> Option<gdk::Device> {
    gdk_win
        .display()
        .default_seat()
        .and_then(|seat| seat.pointer())
}

fn gdk_button_and_mask(js_button: u32) -> (u32, gdk::ModifierType) {
    let gdk_btn = match js_button {
        0 => 1,
        1 => 2,
        2 => 3,
        other => other.saturating_add(1),
    };
    let mask = match gdk_btn {
        1 => gdk::ModifierType::BUTTON1_MASK,
        2 => gdk::ModifierType::BUTTON2_MASK,
        3 => gdk::ModifierType::BUTTON3_MASK,
        _ => gdk::ModifierType::empty(),
    };
    (gdk_btn, mask)
}

fn dispatch_gdk_motion(
    webview: &WebView,
    gdk_win: &gdk::Window,
    phys_x: f64,
    phys_y: f64,
    state: gdk::ModifierType,
) {
    let mut ev = gdk::Event::new(gdk::EventType::MotionNotify);
    if let Some(motion) = ev.downcast_mut::<gdk::EventMotion>() {
        let raw = motion.as_mut();
        raw.window = ToGlibPtr::to_glib_full(gdk_win);
        raw.time = event_timestamp_ms();
        raw.x = phys_x;
        raw.y = phys_y;
        raw.x_root = phys_x;
        raw.y_root = phys_y;
        raw.state = state.bits();
    }
    if let Some(dev) = pointer_device(gdk_win) {
        ev.set_device(Some(&dev));
    }
    webview.event(&ev);
}

fn dispatch_gdk_button(
    webview: &WebView,
    gdk_win: &gdk::Window,
    event_type: gdk::EventType,
    phys_x: f64,
    phys_y: f64,
    gdk_button: u32,
    state: gdk::ModifierType,
) {
    let mut ev = gdk::Event::new(event_type);
    if let Some(btn) = ev.downcast_mut::<gdk::EventButton>() {
        let raw = btn.as_mut();
        raw.window = ToGlibPtr::to_glib_full(gdk_win);
        raw.time = event_timestamp_ms();
        raw.x = phys_x;
        raw.y = phys_y;
        raw.x_root = phys_x;
        raw.y_root = phys_y;
        raw.button = gdk_button;
        raw.state = state.bits();
    }
    if let Some(dev) = pointer_device(gdk_win) {
        ev.set_device(Some(&dev));
    }
    webview.event(&ev);
}

fn dispatch_gdk_scroll(
    webview: &WebView,
    gdk_win: &gdk::Window,
    phys_x: f64,
    phys_y: f64,
    delta_x: f64,
    delta_y: f64,
    state: gdk::ModifierType,
) {
    let mut ev = gdk::Event::new(gdk::EventType::Scroll);
    if let Some(scroll) = ev.downcast_mut::<gdk::EventScroll>() {
        let raw = scroll.as_mut();
        raw.window = ToGlibPtr::to_glib_full(gdk_win);
        raw.time = event_timestamp_ms();
        raw.x = phys_x;
        raw.y = phys_y;
        raw.x_root = phys_x;
        raw.y_root = phys_y;
        raw.state = state.bits();
        raw.direction = gdk::ffi::GDK_SCROLL_SMOOTH;
        raw.delta_x = delta_x;
        raw.delta_y = delta_y;
    }
    if let Some(dev) = pointer_device(gdk_win) {
        ev.set_device(Some(&dev));
    }
    webview.event(&ev);
}

fn zoom_coords(x: f64, y: f64, zoom: f64) -> Option<(f64, f64, f64)> {
    let z = if zoom.is_finite() && zoom > 0.0 {
        zoom.max(0.1)
    } else {
        1.0
    };
    let cx = x / z;
    let cy = y / z;
    (cx.is_finite() && cy.is_finite()).then_some((cx, cy, z))
}

fn build_mouse_event_js(kind: &str, x: f64, y: f64, zoom: f64, button: u32) -> Option<String> {
    let (cx, cy, _) = zoom_coords(x, y, zoom)?;
    let js = match kind {
        "click" => format!(
            "(() => {{ {DEEP_ELEMENT_FROM_POINT_JS} if (window.__herdrPickerActive) {{ const pe = document.elementFromPoint({cx}, {cy}); if (pe) pe.dispatchEvent(new MouseEvent('click', {{ clientX: {cx}, clientY: {cy}, button: {button}, buttons: 0, bubbles: true, cancelable: true, composed: true, view: window }})); return; }} const hit = deepElementFromPoint({cx}, {cy}); if (!hit) return; const doc = hit.doc; const win = doc.defaultView || window; const hx = hit.x; const hy = hit.y; const target = hit.el.closest?.('a,button,input,select,textarea,label,summary,[role=\"button\"],[role=\"link\"],[role=\"tab\"],[role=\"menuitem\"],[role=\"checkbox\"],[role=\"radio\"],[onclick]') || hit.el; const downButtons = {button} === 2 ? 2 : {button} === 1 ? 4 : 1; const common = {{ bubbles: true, cancelable: true, composed: true, view: win, clientX: hx, clientY: hy, button: {button} }}; if (typeof win.PointerEvent === 'function') {{ target.dispatchEvent(new win.PointerEvent('pointerover', {{ ...common, buttons: downButtons }})); }} target.dispatchEvent(new win.MouseEvent('mouseover', {{ ...common, buttons: downButtons }})); if (typeof win.PointerEvent === 'function') {{ target.dispatchEvent(new win.PointerEvent('pointerdown', {{ ...common, buttons: downButtons }})); }} const mdOk = target.dispatchEvent(new win.MouseEvent('mousedown', {{ ...common, buttons: downButtons }})); if (mdOk && doc.activeElement !== target) {{ try {{ target.focus?.({{ preventScroll: true }}); }} catch (_) {{}} }} if (target.isContentEditable && doc.caretRangeFromPoint) {{ try {{ const range = doc.caretRangeFromPoint(hx, hy); if (range) {{ const sel = win.getSelection?.(); sel?.removeAllRanges(); sel?.addRange(range); }} }} catch (_) {{}} }} if (typeof win.PointerEvent === 'function') {{ target.dispatchEvent(new win.PointerEvent('pointerup', {{ ...common, buttons: 0 }})); }} target.dispatchEvent(new win.MouseEvent('mouseup', {{ ...common, buttons: 0 }})); if ({button} === 2) {{ target.dispatchEvent(new win.MouseEvent('contextmenu', {{ ...common, buttons: 0 }})); }} else if ({button} === 1) {{ target.dispatchEvent(new win.MouseEvent('auxclick', {{ ...common, buttons: 0 }})); }} else if (typeof target.click === 'function') {{ target.click(); }} else {{ target.dispatchEvent(new win.MouseEvent('click', {{ ...common, buttons: 0 }})); }} }})()"
        ),
        "move" => format!(
            "(() => {{ {DEEP_ELEMENT_FROM_POINT_JS} if (window.__herdrPickerActive) {{ const pe = document.elementFromPoint({cx}, {cy}); if (pe) pe.dispatchEvent(new MouseEvent('mousemove', {{ clientX: {cx}, clientY: {cy}, bubbles: true, cancelable: true, composed: true, view: window }})); return; }} const hit = deepElementFromPoint({cx}, {cy}); const prev = window.__herdrLastHoverEl; const next = hit ? hit.el : null; if (prev && prev !== next && prev.isConnected) {{ const pWin = prev.ownerDocument?.defaultView || window; const outCommon = {{ bubbles: true, cancelable: true, composed: true, view: pWin, clientX: hit ? hit.x : {cx}, clientY: hit ? hit.y : {cy}, button: 0, buttons: 0, relatedTarget: next }}; if (typeof pWin.PointerEvent === 'function') {{ prev.dispatchEvent(new pWin.PointerEvent('pointerout', outCommon)); }} prev.dispatchEvent(new pWin.MouseEvent('mouseout', outCommon)); }} window.__herdrLastHoverEl = next; if (!hit) return; const win = hit.doc.defaultView || window; const common = {{ bubbles: true, cancelable: true, composed: true, view: win, clientX: hit.x, clientY: hit.y, button: 0, buttons: 0 }}; if (prev !== next) {{ const overCommon = {{ ...common, relatedTarget: prev && prev.isConnected ? prev : null }}; if (typeof win.PointerEvent === 'function') {{ next.dispatchEvent(new win.PointerEvent('pointerover', overCommon)); }} next.dispatchEvent(new win.MouseEvent('mouseover', overCommon)); }} if (typeof win.PointerEvent === 'function') {{ next.dispatchEvent(new win.PointerEvent('pointermove', common)); }} next.dispatchEvent(new win.MouseEvent('mousemove', common)); }})()"
        ),
        "down" => format!(
            "(() => {{ {DEEP_ELEMENT_FROM_POINT_JS} const hit = deepElementFromPoint({cx}, {cy}); if (!hit) return; const doc = hit.doc; const win = doc.defaultView || window; const downButtons = {button} === 2 ? 2 : {button} === 1 ? 4 : 1; const common = {{ bubbles: true, cancelable: true, composed: true, view: win, clientX: hit.x, clientY: hit.y, button: {button}, buttons: downButtons }}; if (typeof win.PointerEvent === 'function') {{ hit.el.dispatchEvent(new win.PointerEvent('pointerdown', common)); }} const mdOk = hit.el.dispatchEvent(new win.MouseEvent('mousedown', common)); if (mdOk) {{ const focusTarget = hit.el.closest?.('a,button,input,select,textarea,label,summary,[tabindex],[contenteditable]') || hit.el; if (doc.activeElement !== focusTarget) {{ try {{ focusTarget.focus?.({{ preventScroll: true }}); }} catch (_) {{}} }} }} if ({button} === 2) {{ hit.el.dispatchEvent(new win.MouseEvent('contextmenu', {{ ...common, buttons: 0 }})); }} }})()"
        ),
        "up" => format!(
            "(() => {{ {DEEP_ELEMENT_FROM_POINT_JS} const hit = deepElementFromPoint({cx}, {cy}); if (!hit) return; const win = hit.doc.defaultView || window; const common = {{ bubbles: true, cancelable: true, composed: true, view: win, clientX: hit.x, clientY: hit.y, button: {button}, buttons: 0 }}; if (typeof win.PointerEvent === 'function') {{ hit.el.dispatchEvent(new win.PointerEvent('pointerup', common)); }} hit.el.dispatchEvent(new win.MouseEvent('mouseup', common)); }})()"
        ),
        _ => return None,
    };
    Some(js)
}

fn build_scroll_event_js(x: f64, y: f64, dx: f64, dy: f64, zoom: f64) -> Option<String> {
    let (cx, cy, z) = zoom_coords(x, y, zoom)?;
    let sdx = dx / z;
    let sdy = dy / z;
    if !sdx.is_finite() || !sdy.is_finite() {
        return None;
    }
    Some(format!(
        "(() => {{ {DEEP_ELEMENT_FROM_POINT_JS} const hit = deepElementFromPoint({cx}, {cy}); if (!hit) {{ window.scrollBy({sdx}, {sdy}); return; }} let cur = hit.el; let curDoc = hit.doc; while (cur) {{ if (cur !== curDoc.documentElement && cur !== curDoc.scrollingElement) {{ const cs = (curDoc.defaultView || window).getComputedStyle?.(cur); const ox = cs?.overflowX; const oy = cs?.overflowY; const canX = (ox === 'auto' || ox === 'scroll' || ox === 'overlay') && cur.scrollWidth > cur.clientWidth + 1; const canY = (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 1; if (canX || canY) {{ const prevX = cur.scrollLeft; const prevY = cur.scrollTop; cur.scrollBy(canX ? {sdx} : 0, canY ? {sdy} : 0); if (cur.scrollLeft !== prevX || cur.scrollTop !== prevY) return; }} }} if (cur.parentElement) {{ cur = cur.parentElement; continue; }} const root = cur.getRootNode?.(); if (root && root.host) {{ cur = root.host; continue; }} const curWin = curDoc.defaultView; if (curWin) {{ const prevWX = curWin.scrollX; const prevWY = curWin.scrollY; curWin.scrollBy({sdx}, {sdy}); if (curWin.scrollX !== prevWX || curWin.scrollY !== prevWY) return; const frame = curWin.frameElement; if (frame) {{ curDoc = frame.ownerDocument; cur = frame; continue; }} }} break; }} window.scrollBy({sdx}, {sdy}); }})()"
    ))
}

fn build_key_event_js(kind: &str, key: &str) -> Result<Option<String>> {
    let escaped = serde_json::to_string(key)?;
    let (code_str, key_code) = special_key_spec(key)
        .map(|spec| (spec.code, spec.js_key_code))
        .unwrap_or(("", 0));
    let escaped_code = serde_json::to_string(code_str)?;
    let key_init = if code_str.is_empty() && key_code == 0 {
        format!("key: k, bubbles: true, cancelable: true, composed: true, view: win")
    } else {
        format!(
            "key: k, code: {escaped_code}, keyCode: {key_code}, which: {key_code}, bubbles: true, cancelable: true, composed: true, view: win"
        )
    };
    let js = match kind {
        "text" => format!(
            "(() => {{ {DEEP_ACTIVE_ELEMENT_JS} const {{ doc, el }} = deepActiveElement(); if (!el) return; const win = doc.defaultView || window; const text = {escaped}; const InputEv = typeof win.InputEvent === 'function' ? win.InputEvent : win.Event; if ('value' in el && !el.isContentEditable && !el.readOnly && !el.disabled) {{ const s = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length; const e = typeof el.selectionEnd === 'number' ? el.selectionEnd : s; const next = el.value.slice(0, s) + text + el.value.slice(e); setNativeValue(el, win, next); try {{ el.selectionStart = el.selectionEnd = s + text.length; }} catch (_) {{}} el.dispatchEvent(new InputEv('input', {{ bubbles: true, composed: true, inputType: 'insertText', data: text }})); }} else if (el.isContentEditable) {{ if (!doc.execCommand?.('insertText', false, text)) {{ const sel = win.getSelection?.(); if (sel && sel.rangeCount > 0) {{ const range = sel.getRangeAt(0); range.deleteContents(); const node = doc.createTextNode(text); range.insertNode(node); range.setStartAfter(node); range.collapse(true); sel.removeAllRanges(); sel.addRange(range); }} else {{ el.textContent = (el.textContent || '') + text; }} el.dispatchEvent(new InputEv('input', {{ bubbles: true, composed: true, inputType: 'insertText', data: text }})); }} }} }})()"
        ),
        "down" | "press" => {
            let keyup = if kind == "press" {
                format!(
                    "target.dispatchEvent(new win.KeyboardEvent('keyup', {{ {key_init} }}));"
                )
            } else {
                String::new()
            };
            format!(
                "(() => {{ {DEEP_ACTIVE_ELEMENT_JS} const {{ doc, el }} = deepActiveElement(); const target = el || document.body || document.documentElement; if (!target) return; const win = doc.defaultView || window; const k = {escaped}; const InputEv = typeof win.InputEvent === 'function' ? win.InputEvent : win.Event; const notCancelled = target.dispatchEvent(new win.KeyboardEvent('keydown', {{ {key_init} }})); if (notCancelled) {{ const editableVal = 'value' in target && !target.isContentEditable && !target.readOnly && !target.disabled; if (k === 'Backspace') {{ if (editableVal) {{ const s = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length; const e = typeof target.selectionEnd === 'number' ? target.selectionEnd : s; if (s !== e) {{ setNativeValue(target, win, target.value.slice(0, s) + target.value.slice(e)); try {{ target.selectionStart = target.selectionEnd = s; }} catch (_) {{}} }} else if (s > 0) {{ setNativeValue(target, win, target.value.slice(0, s - 1) + target.value.slice(s)); try {{ target.selectionStart = target.selectionEnd = s - 1; }} catch (_) {{}} }} target.dispatchEvent(new InputEv('input', {{ bubbles: true, composed: true, inputType: 'deleteContentBackward', data: null }})); }} else if (target.isContentEditable) {{ doc.execCommand?.('delete'); }} }} else if (k === 'Delete') {{ if (editableVal) {{ const s = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length; const e = typeof target.selectionEnd === 'number' ? target.selectionEnd : s; if (s !== e) {{ setNativeValue(target, win, target.value.slice(0, s) + target.value.slice(e)); try {{ target.selectionStart = target.selectionEnd = s; }} catch (_) {{}} }} else if (s < target.value.length) {{ setNativeValue(target, win, target.value.slice(0, s) + target.value.slice(s + 1)); try {{ target.selectionStart = target.selectionEnd = s; }} catch (_) {{}} }} target.dispatchEvent(new InputEv('input', {{ bubbles: true, composed: true, inputType: 'deleteContentForward', data: null }})); }} else if (target.isContentEditable) {{ doc.execCommand?.('forwardDelete'); }} }} else if (k === 'Enter') {{ if (target.tagName === 'TEXTAREA' && !target.readOnly && !target.disabled) {{ const s = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length; const e = typeof target.selectionEnd === 'number' ? target.selectionEnd : s; setNativeValue(target, win, target.value.slice(0, s) + '\\n' + target.value.slice(e)); try {{ target.selectionStart = target.selectionEnd = s + 1; }} catch (_) {{}} target.dispatchEvent(new InputEv('input', {{ bubbles: true, composed: true, inputType: 'insertLineBreak', data: null }})); }} else if (target.isContentEditable) {{ doc.execCommand?.('insertLineBreak'); }} else if (target.form) {{ target.form.requestSubmit ? target.form.requestSubmit() : target.form.submit(); }} }} }} {keyup} }})()"
            )
        }
        "up" => format!(
            "(() => {{ {DEEP_ACTIVE_ELEMENT_JS} const {{ doc, el }} = deepActiveElement(); const target = el || document.body || document.documentElement; if (!target) return; const win = doc.defaultView || window; const k = {escaped}; target.dispatchEvent(new win.KeyboardEvent('keyup', {{ {key_init} }})); }})()"
        ),
        _ => return Ok(None),
    };
    Ok(Some(js))
}

#[cfg(unix)]
fn resolve_shm_dir(fallback_base_dir: &Path) -> PathBuf {
    resolve_shm_dir_with_root(Path::new("/dev/shm"), unsafe { libc::geteuid() }, fallback_base_dir)
}

#[cfg(unix)]
fn sweep_stale_frames(shm_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(shm_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(pid) = name.split('-').next().and_then(|s| s.parse::<i32>().ok()) else {
            continue;
        };
        if pid <= 0 || pid == std::process::id() as i32 {
            continue;
        }
        let dead = unsafe {
            libc::kill(pid, 0) == -1
                && std::io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH)
        };
        if dead {
            let _ = std::fs::remove_file(entry.path());
            let tmp = entry.path().with_extension("bgra.tmp");
            let _ = std::fs::remove_file(tmp);
        }
    }
}

fn resolve_shm_dir_with_root(shm_root: &Path, uid: u32, fallback_base_dir: &Path) -> PathBuf {
    if !shm_root.is_dir() {
        return fallback_base_dir.to_path_buf();
    }
    let candidate = shm_root.join(format!("herdr-browser-{uid}"));
    if secure_private_dir(&candidate).is_err() {
        return fallback_base_dir.to_path_buf();
    }
    if tempfile::Builder::new()
        .prefix(".probe-")
        .tempfile_in(&candidate)
        .is_err()
    {
        return fallback_base_dir.to_path_buf();
    }
    candidate
}

#[cfg(not(unix))]
fn resolve_shm_dir(fallback_base_dir: &Path) -> PathBuf {
    fallback_base_dir.to_path_buf()
}

pub fn start_picker_script(engine: &mut WebKitEngine, tab_id: &str) -> Result<()> {
    let tab = engine.tabs.get(tab_id).context("tab not found")?;
    tab.picker_active.set(true);
    tab.webview.evaluate_javascript(
        ELEMENT_PICKER_START_JS,
        None,
        None,
        None::<&gio::Cancellable>,
        |_| {},
    );
    Ok(())
}

fn should_capture_tab(dirty: bool, frame_seq: u64, is_active: bool) -> bool {
    dirty || frame_seq == 0 || is_active
}

fn capture_snapshot_frame(
    tab: &mut WebKitTab,
    metrics: &mut CaptureStageMetrics,
    samples: &mut CaptureStageSamples,
    timing: bool,
) -> bool {
    use webkit2gtk::{SnapshotOptions, SnapshotRegion};
    use gio::prelude::CancellableExt as _;
    let started = timing.then(Instant::now);
    if tab.snapshot_pending
        && tab.snapshot_result.borrow().is_none()
        && tab
            .snapshot_started_at
            .is_some_and(|t| t.elapsed() >= SNAPSHOT_STALE_TIMEOUT)
    {
        if let Some(cancel) = tab.snapshot_cancellable.take() {
            cancel.cancel();
        }
        tab.snapshot_pending = false;
        tab.snapshot_started_at = None;
        *tab.snapshot_result.borrow_mut() = None;
        tab.dirty.set(true);
    }
    if !tab.snapshot_pending {
        *tab.snapshot_result.borrow_mut() = None;
        let result = Rc::clone(&tab.snapshot_result);
        let cancel = gio::Cancellable::new();
        tab.webview.snapshot(
            SnapshotRegion::Visible,
            SnapshotOptions::NONE,
            Some(&cancel),
            move |snapshot| *result.borrow_mut() = Some(snapshot),
        );
        tab.snapshot_cancellable = Some(cancel);
        tab.snapshot_started_at = Some(Instant::now());
        tab.snapshot_pending = true;
    }

    // Block on GLib MainContext with a bounded timeout so we wake the microsecond
    // WebKit's IPC delivers the snapshot instead of polling with 1ms sleeps.
    let context = gdk::glib::MainContext::default();
    if tab.snapshot_result.borrow().is_none() {
        let timed_out = Rc::new(Cell::new(false));
        let timed_out_cb = Rc::clone(&timed_out);
        let timeout_id = gdk::glib::timeout_add_local_once(Duration::from_millis(12), move || {
            timed_out_cb.set(true);
        });
        while tab.snapshot_result.borrow().is_none() && !timed_out.get() {
            context.iteration(true);
        }
        if !timed_out.get() {
            timeout_id.remove();
        }
    }
    let Some(result) = tab.snapshot_result.borrow_mut().take() else {
        // Keep pending true; avoid slow X11 pixbuf fallback if a frame already exists.
        return tab.frame_seq > 0;
    };
    tab.snapshot_pending = false;
    tab.snapshot_started_at = None;
    tab.snapshot_cancellable = None;
    let Ok(surface) = result else { return false };
    let Ok(mut image) = gtk::cairo::ImageSurface::try_from(surface) else {
        return false;
    };
    if image.format() != gtk::cairo::Format::ARgb32
        || image.width() <= 0
        || image.height() <= 0
    {
        return false;
    }
    if image.width() as u32 != tab.phys_width || image.height() as u32 != tab.phys_height {
        // Resize still settling in WebKit; keep dirty so the next tick grabs the new size
        // without paying the 5ms+ X11 pixbuf fallback cost.
        tab.dirty.set(true);
        return tab.frame_seq > 0;
    }
    image.flush();
    let width = image.width() as u32;
    let height = image.height() as u32;
    let stride = image.stride() as usize;
    let Ok(data) = image.data() else { return false };
    if stride < width as usize * 4 || data.len() < stride * height as usize {
        return false;
    }
    if let Some(started) = started {
        samples.record_snapshot_data(metrics, started.elapsed());
    }
    let hash_started = timing.then(Instant::now);
    let src: &[u8] = &data;
    let changed_row = first_changed_row(
        src,
        width as usize,
        height as usize,
        stride,
        &tab.bgra_buf,
    );
    if let Some(started) = hash_started {
        samples.record_hash(metrics, started.elapsed());
    }
    let Some(start_row) = changed_row else {
        if !tab.publish_failed && width == tab.published_width && height == tab.published_height && tab.frame_seq > 0 {
            tab.dirty.set(false);
            return true;
        }
        let row_bytes = width as usize * 4;
        tab.bgra_buf.resize(row_bytes * height as usize, 0);
        let copy_started = timing.then(Instant::now);
        copy_cairo_rows(src, width as usize, height as usize, stride, &mut tab.bgra_buf);
        if let Some(started) = copy_started {
            samples.record_copy(metrics, started.elapsed());
        }
        let publish_started = timing.then(Instant::now);
        let published = publish_tab_frame(tab, width, height);
        if let Some(started) = publish_started {
            samples.record_publish(metrics, started.elapsed());
        }
        if let Err(e) = published {
            tab.publish_failed = true;
            tab.bgra_buf.clear();
            tab.dirty.set(true);
            eprintln!("herdr-browser: frame write failed: {e}");
            return true;
        }
        tab.published_width = width;
        tab.published_height = height;
        tab.last_frame_sig = 0;
        tab.frame_seq = tab.frame_seq.wrapping_add(1);
        tab.dirty.set(false);
        return true;
    };
    let row_bytes = width as usize * 4;
    let needed = row_bytes * height as usize;
    let copy_started = timing.then(Instant::now);
    if tab.bgra_buf.len() != needed {
        tab.bgra_buf.resize(needed, 0);
        copy_cairo_rows(src, width as usize, height as usize, stride, &mut tab.bgra_buf);
    } else {
        copy_cairo_rows_from(src, width as usize, height as usize, stride, start_row, &mut tab.bgra_buf);
    }
    if let Some(started) = copy_started {
        samples.record_copy(metrics, started.elapsed());
    }
    let publish_started = timing.then(Instant::now);
    let published = publish_tab_frame(tab, width, height);
    if let Some(started) = publish_started {
        samples.record_publish(metrics, started.elapsed());
    }
    if let Err(e) = published {
        tab.publish_failed = true;
        tab.bgra_buf.clear();
        tab.dirty.set(true);
        eprintln!("herdr-browser: frame write failed: {e}");
        return true;
    }
    tab.published_width = width;
    tab.published_height = height;
    tab.last_frame_sig = 0;
    tab.frame_seq = tab.frame_seq.wrapping_add(1);
    tab.dirty.set(false);
    true
}

fn first_changed_row(src: &[u8], width: usize, height: usize, stride: usize, previous: &[u8]) -> Option<usize> {
    let row_bytes = width * 4;
    if stride < row_bytes || src.len() < stride * height || previous.len() != row_bytes * height {
        return Some(0);
    }
    (0..height).find(|&row| {
        let source = &src[row * stride..row * stride + row_bytes];
        let cached = &previous[row * row_bytes..(row + 1) * row_bytes];
        source != cached
    })
}

fn frame_matches(src: &[u8], width: usize, height: usize, stride: usize, previous: &[u8]) -> bool {
    first_changed_row(src, width, height, stride, previous).is_none()
}

fn frame_signature(src: &[u8], width: u32, height: u32) -> u64 {
    use std::hash::Hasher;

    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    hasher.write_u32(width);
    hasher.write_u32(height);
    hasher.write(src);
    hasher.finish()
}

fn copy_cairo_rows(src: &[u8], width: usize, height: usize, stride: usize, dst: &mut [u8]) {
    copy_cairo_rows_from(src, width, height, stride, 0, dst);
}

fn copy_cairo_rows_from(
    src: &[u8],
    width: usize,
    height: usize,
    stride: usize,
    start_row: usize,
    dst: &mut [u8],
) {
    let row_bytes = width * 4;
    let byte_len = row_bytes * height;
    debug_assert!(stride >= row_bytes);
    debug_assert!(src.len() >= stride * height);
    debug_assert!(dst.len() >= byte_len);
    if start_row >= height {
        return;
    }

    if stride == row_bytes {
        let offset = start_row * row_bytes;
        dst[offset..byte_len].copy_from_slice(&src[offset..byte_len]);
        return;
    }

    for y in start_row..height {
        let src_row = &src[y * stride..y * stride + row_bytes];
        let dst_row = &mut dst[y * row_bytes..(y + 1) * row_bytes];
        dst_row.copy_from_slice(src_row);
    }
}

fn write_shm_frame(path: &Path, width: u32, height: u32, bgra: &[u8]) -> Result<()> {
    let tmp = path.with_extension("bgra.tmp");
    let mut f = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&tmp)?;
    let mut header = [0u8; 8];
    header[0..4].copy_from_slice(&width.to_le_bytes());
    header[4..8].copy_from_slice(&height.to_le_bytes());
    let mut slices = [std::io::IoSlice::new(&header), std::io::IoSlice::new(bgra)];
    let mut remaining = &mut slices[..];
    while !remaining.is_empty() {
        let n = f.write_vectored(remaining)?;
        if n == 0 {
            bail!("short write to shm frame");
        }
        let mut left = n;
        while !remaining.is_empty() && left >= remaining[0].len() {
            left -= remaining[0].len();
            remaining = &mut remaining[1..];
        }
        if !remaining.is_empty() && left > 0 {
            let tail = &remaining[0][left..];
            // Safe because IoSlice borrows from `header` or `bgra` which outlive the loop.
            let slice_ptr = tail.as_ptr();
            let slice_len = tail.len();
            remaining[0] = std::io::IoSlice::new(unsafe { std::slice::from_raw_parts(slice_ptr, slice_len) });
        }
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_hash_detects_change_outside_sampled_byte() {
        let mut frame = vec![0u8; 1920 * 1080 * 4];
        let base = frame_signature(&frame, 1920, 1080);
        for offset in [1usize, 4096, 100_003, frame.len() / 2 + 17, frame.len() - 2] {
            frame[offset] = 7;
            assert_ne!(frame_signature(&frame, 1920, 1080), base, "change at byte {offset} was missed");
            frame[offset] = 0;
        }
        assert_eq!(frame_signature(&frame, 1920, 1080), base);
        assert_ne!(frame_signature(&frame, 1280, 1080), base);
        assert_ne!(frame_signature(&frame, 1920, 720), base);
    }

    #[test]
    fn frame_hash_detects_two_changes_in_the_same_lane() {
        let frame = vec![0u8; 1920 * 1080 * 4];
        let mut changed = frame.clone();
        changed[5] = 1;
        changed[261] = 1;
        assert_ne!(
            frame_signature(&changed, 1920, 1080),
            frame_signature(&frame, 1920, 1080)
        );
    }

    #[test]
    fn frame_matches_compares_every_pixel_row() {
        let original = vec![0u8; 512];
        let mut changed = original.clone();
        changed[5] = 1;
        changed[261] = 1;
        assert!(!frame_matches(&changed, 32, 4, 128, &original));
        assert!(frame_matches(&original, 32, 4, 128, &original));
    }

    #[test]
    fn frame_hash_covers_tiny_buffers_exactly() {
        let a = [1u8, 2, 3, 4];
        let mut b = a;
        assert_eq!(frame_signature(&a, 1, 1), frame_signature(&b, 1, 1));
        b[3] = 9;
        assert_ne!(frame_signature(&a, 1, 1), frame_signature(&b, 1, 1));
    }

    #[test]
    fn active_tab_is_polled_for_snapshots_even_when_not_dirty() {
        assert!(should_capture_tab(false, 1, true));
        assert!(!should_capture_tab(false, 1, false));
        assert!(should_capture_tab(false, 0, false));
        assert!(should_capture_tab(true, 1, false));
    }

    #[test]
    fn capture_stage_metrics_accumulate_samples_and_drain() {
        let mut metrics = CaptureStageMetrics::default();
        metrics.record_cairo_data(std::time::Duration::from_millis(2));
        metrics.record_cairo_data(std::time::Duration::from_millis(3));
        metrics.record_pixbuf_data(std::time::Duration::from_millis(1));
        metrics.record_hash(std::time::Duration::from_micros(500));
        metrics.record_copy(std::time::Duration::from_micros(200));
        metrics.record_publish(std::time::Duration::from_millis(4));

        assert_eq!(metrics.cairo_data_samples, 2);
        assert_eq!(metrics.cairo_data_ns, 5_000_000);
        assert_eq!(metrics.pixbuf_data_samples, 1);
        assert_eq!(metrics.pixbuf_data_ns, 1_000_000);
        assert_eq!(metrics.hash_samples, 1);
        assert_eq!(metrics.hash_ns, 500_000);
        assert_eq!(metrics.copy_samples, 1);
        assert_eq!(metrics.copy_ns, 200_000);
        assert_eq!(metrics.publish_samples, 1);
        assert_eq!(metrics.publish_ns, 4_000_000);

        let expected = metrics.clone();
        let drained = metrics.drain();
        assert_eq!(drained, expected);
        assert_eq!(metrics, CaptureStageMetrics::default());
    }

    #[test]
    fn capture_sample_window_reports_nearest_rank_percentiles_and_bounds_memory() {
        let mut window = CaptureSampleWindow::default();
        for ns in [10, 20, 30, 40, 50, 60] {
            window.record(Duration::from_nanos(ns));
        }
        let summary = window.summary(210, 6);
        assert_eq!(summary.samples_seen, 6);
        assert_eq!(summary.samples_retained, 6);
        assert_eq!(summary.min_ns, Some(10));
        assert_eq!(summary.p50_ns, Some(30));
        assert_eq!(summary.p95_ns, Some(60));
        assert_eq!(summary.p99_ns, Some(60));
        assert_eq!(summary.max_ns, Some(60));
        assert_eq!(summary.mean_ns, Some(35.0));

        for ns in 0..(CAPTURE_METRIC_SAMPLE_LIMIT as u64 + 904) {
            window.record(Duration::from_nanos(ns));
        }
        let summary = window.summary(0, 0);
        assert_eq!(summary.samples_seen, CAPTURE_METRIC_SAMPLE_LIMIT as u64 + 910);
        assert_eq!(summary.samples_retained, CAPTURE_METRIC_SAMPLE_LIMIT);
        assert_eq!(summary.min_ns, Some(904));
        assert_eq!(summary.max_ns, Some(4999));
    }

    #[test]
    fn empty_capture_sample_window_has_null_percentiles() {
        let summary = CaptureSampleWindow::default().summary(0, 0);
        assert_eq!(summary.samples_seen, 0);
        assert_eq!(summary.samples_retained, 0);
        assert_eq!(summary.p50_ns, None);
        assert_eq!(summary.p95_ns, None);
        assert_eq!(summary.p99_ns, None);
        assert_eq!(summary.mean_ns, None);
    }

    #[test]
    fn capture_report_reset_drains_values_without_disabling_timing() {
        let mut metrics = CaptureStageMetrics::default();
        let mut samples = CaptureStageSamples::default();
        samples.record_hash(&mut metrics, Duration::from_nanos(120));

        let first = capture_stage_report(&mut metrics, &mut samples, true, true);
        assert!(first.enabled);
        assert_eq!(first.totals.hash_samples, 1);
        assert_eq!(first.distributions.hash.p50_ns, Some(120));
        assert_eq!(metrics, CaptureStageMetrics::default());

        let next = capture_stage_report(&mut metrics, &mut samples, true, false);
        assert!(next.enabled);
        assert_eq!(next.totals.hash_samples, 0);
        assert_eq!(next.distributions.hash.p50_ns, None);
    }

    #[test]
    fn copies_cairo_rows_with_and_without_stride_padding() {
        let src = [1, 2, 3, 4, 5, 6, 7, 8, 99, 99, 9, 10, 11, 12, 13, 14, 15, 16, 99, 99];
        let mut dst = [0; 16];
        copy_cairo_rows(&src, 2, 2, 10, &mut dst);
        assert_eq!(dst, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

        let mut contiguous = [0; 16];
        let tight_src = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
        copy_cairo_rows(&tight_src, 2, 2, 8, &mut contiguous);
        assert_eq!(contiguous, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

        let mut partial = [0u8; 16];
        partial[0..8].copy_from_slice(&[1, 2, 3, 4, 5, 6, 7, 8]);
        assert_eq!(first_changed_row(&tight_src, 2, 2, 8, &partial), Some(1));
        copy_cairo_rows_from(&tight_src, 2, 2, 8, 1, &mut partial);
        assert_eq!(partial, tight_src);
        assert_eq!(first_changed_row(&tight_src, 2, 2, 8, &partial), None);
    }

    #[test]
    fn gdk_scroll_event_scrolls_page_and_fires_trusted_wheel() {
        run_on_gtk_thread(|| {
        let tmp = tempfile::tempdir().unwrap();
        let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
            return;
        };
        let html = r#"<!doctype html><html><body style="margin:0;height:4000px">
          <div id="top">top</div>
          <script>
            window.__wheelTrusted = false;
            window.__wheelDeltaY = 0;
            addEventListener('wheel', (e) => {
              if (e.isTrusted) window.__wheelTrusted = true;
              window.__wheelDeltaY += e.deltaY;
            }, { passive: true });
          </script>
        </body></html>"#;
        let encoded: String = html
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
                _ => format!("%{b:02X}"),
            })
            .collect();
        let tab_info = engine.create_tab("default", &format!("data:text/html;charset=utf-8,{encoded}")).unwrap();
        let tid = tab_info.id;
        for _ in 0..200 {
            engine.pump_events();
            if let Some(tab) = engine.tabs.get(&tid) {
                let st = tab.state.borrow();
                if !st.is_loading && st.load_state == LoadState::Finished {
                    break;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }

        engine.scroll_event(&tid, 400.0, 300.0, 0.0, 120.0).unwrap();
        for _ in 0..20 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let res = engine
            .eval_js(&tid, "({ y: window.scrollY, trusted: window.__wheelTrusted, dy: window.__wheelDeltaY })")
            .unwrap();
        assert!(res["value"]["y"].as_f64().unwrap_or(0.0) > 0.0, "expected scrollY > 0, got {res}");
        assert_eq!(res["value"]["trusted"], serde_json::json!(true), "res={res}");
        });
    }

    fn run_on_gtk_thread<F: FnOnce() + Send + 'static>(f: F) {
        use std::sync::{OnceLock, mpsc};
        type Job = Box<dyn FnOnce() + Send + 'static>;
        static TX: OnceLock<mpsc::Sender<(Job, mpsc::Sender<std::thread::Result<()>>)>> =
            OnceLock::new();
        let tx = TX.get_or_init(|| {
            let (tx, rx) = mpsc::channel::<(Job, mpsc::Sender<std::thread::Result<()>>)>();
            std::thread::Builder::new()
                .name("webkit-test-gtk".to_string())
                .spawn(move || {
                    while let Ok((job, done)) = rx.recv() {
                        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
                        let _ = done.send(res);
                    }
                })
                .expect("spawn gtk test thread");
            tx
        });
        let (done_tx, done_rx) = mpsc::channel();
        tx.send((Box::new(f), done_tx)).expect("send gtk test job");
        if let Err(payload) = done_rx.recv().expect("recv gtk test result") {
            std::panic::resume_unwind(payload);
        }
    }

    #[cfg(unix)]
    #[test]
    fn shm_dir_uses_private_dir_when_writable_and_falls_back_otherwise() {
        use std::os::unix::fs::PermissionsExt;

        let tmp = tempfile::tempdir().unwrap();
        let shm_root = tmp.path().join("shm");
        let fallback = tmp.path().join("fallback");
        std::fs::create_dir_all(&shm_root).unwrap();
        std::fs::create_dir_all(&fallback).unwrap();

        let uid = unsafe { libc::geteuid() };
        let resolved = resolve_shm_dir_with_root(&shm_root, uid, &fallback);
        assert_eq!(resolved, shm_root.join(format!("herdr-browser-{uid}")));
        let mode = std::fs::metadata(&resolved).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o700);

        // Missing shm_root falls back to fallback_base_dir without creating it.
        let missing = tmp.path().join("does-not-exist");
        assert_eq!(resolve_shm_dir_with_root(&missing, uid, &fallback), fallback);
        assert!(!missing.exists());

        // Symlinked target inside shm_root is rejected and falls back.
        let sym_root = tmp.path().join("sym-shm");
        std::fs::create_dir_all(&sym_root).unwrap();
        std::os::unix::fs::symlink(&fallback, sym_root.join(format!("herdr-browser-{uid}"))).unwrap();
        assert_eq!(resolve_shm_dir_with_root(&sym_root, uid, &fallback), fallback);

        // Unwritable shm_root falls back (skip when running as root).
        if uid != 0 {
            let ro_root = tmp.path().join("ro-shm");
            std::fs::create_dir_all(&ro_root).unwrap();
            std::fs::set_permissions(&ro_root, std::fs::Permissions::from_mode(0o555)).unwrap();
            let got = resolve_shm_dir_with_root(&ro_root, uid, &fallback);
            std::fs::set_permissions(&ro_root, std::fs::Permissions::from_mode(0o755)).unwrap();
            assert_eq!(got, fallback);
        }
    }

    #[test]
    fn mouse_scroll_and_key_js_cover_zoom_deep_hit_and_native_setters() {
        let click = build_mouse_event_js("click", 300.0, 150.0, 1.5, 0).unwrap();
        assert!(click.contains("deepElementFromPoint(200, 100)"));
        assert!(click.contains("el.shadowRoot"));
        assert!(click.contains("el.contentDocument"));
        assert!(click.contains("pointerover"));
        assert!(click.contains("pointerdown"));
        assert!(click.contains("pointerup"));
        assert!(click.contains("composed: true"));
        assert!(click.contains("target.click()"));
        assert!(!click.contains("new win.MouseEvent('click'") || click.contains("typeof target.click === 'function'"));

        let move_js = build_mouse_event_js("move", 100.0, 50.0, 2.0, 0).unwrap();
        assert!(move_js.contains("deepElementFromPoint(50, 25)"));
        assert!(move_js.contains("__herdrLastHoverEl"));
        assert!(move_js.contains("pointerout"));
        assert!(move_js.contains("mouseout"));
        assert!(move_js.contains("pointerover"));
        assert!(move_js.contains("mouseover"));
        assert!(move_js.contains("relatedTarget"));
        assert!(move_js.contains("pointermove"));

        let (pw, ph) = physical_size(1280, 800, 2.0, 1);
        assert_eq!((pw, ph), (2560, 1600));
        let (cw, ch) = physical_size(2560, 1600, 2.0, 1);
        assert_eq!((cw, ch), (3840, 2400));

        let scroll = build_scroll_event_js(200.0, 100.0, 0.0, 120.0, 2.0).unwrap();
        assert!(scroll.contains("deepElementFromPoint(100, 50)"));
        assert!(scroll.contains("scrollBy"));
        assert!(scroll.contains("root.host"));
        assert!(scroll.contains("curWin.frameElement"));
        assert!(scroll.contains("60"));

        let text = build_key_event_js("text", "hi").unwrap().unwrap();
        assert!(text.contains("HTMLInputElement.prototype"));
        assert!(text.contains("HTMLTextAreaElement.prototype"));
        assert!(text.contains("_valueTracker"));
        assert!(text.contains("inputType: 'insertText'"));
        assert!(text.contains("execCommand?.('insertText'"));
        assert!(text.contains("deepActiveElement"));
    }

    #[test]
    fn gdk_mouse_events_trigger_hover_click_select_and_selection() {
        run_on_gtk_thread(|| {
        let tmp = tempfile::tempdir().unwrap();
        let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
            // Headless environment without X11/Wayland display.
            return;
        };
        let html = r#"<!doctype html>
<html><head><style>
  body { margin: 0; padding: 0; }
  #btn { position: absolute; left: 20px; top: 20px; width: 120px; height: 40px; background: rgb(10, 20, 30); }
  #btn:hover { background: rgb(200, 10, 10); }
  #sel { position: absolute; left: 20px; top: 80px; width: 140px; height: 32px; }
  #txt { position: absolute; left: 20px; top: 140px; font-size: 20px; line-height: 24px; }
</style></head>
<body>
  <button id="btn">Hover</button>
  <select id="sel"><option value="a">A</option><option value="b">B</option></select>
  <div id="txt">Hello WebKitGTK Selection</div>
  <script>
    window.__clickedTrusted = false;
    window.__movedTrusted = false;
    document.getElementById('btn').addEventListener('mousemove', (e) => {
      if (e.isTrusted) window.__movedTrusted = true;
    });
    document.getElementById('btn').addEventListener('click', (e) => {
      if (e.isTrusted) window.__clickedTrusted = true;
    });
  </script>
</body></html>"#;
        let encoded: String = html
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    (b as char).to_string()
                }
                _ => format!("%{b:02X}"),
            })
            .collect();
        let data_url = format!("data:text/html;charset=utf-8,{encoded}");
        let tab_info = engine.create_tab("default", &data_url).unwrap();
        let tab_id = tab_info.id;

        // Wait for page load to finish.
        for _ in 0..200 {
            engine.pump_events();
            if let Some(tab) = engine.tabs.get(&tab_id) {
                let st = tab.state.borrow();
                if !st.is_loading && st.load_state == LoadState::Finished {
                    break;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }

        // 1. Move onto #btn -> native :hover + trusted mousemove.
        engine.mouse_event(&tab_id, "move", 60.0, 40.0, 0).unwrap();
        for _ in 0..10 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let hover_res = engine
            .eval_js(
                &tab_id,
                "(() => ({ bg: getComputedStyle(document.getElementById('btn')).backgroundColor, hover: document.getElementById('btn').matches(':hover'), moved: window.__movedTrusted }))()",
            )
            .unwrap();
        assert_eq!(hover_res["value"]["hover"], serde_json::json!(true), "hover_res={hover_res}");
        assert_eq!(hover_res["value"]["moved"], serde_json::json!(true), "hover_res={hover_res}");
        assert_eq!(
            hover_res["value"]["bg"],
            serde_json::json!("rgb(200, 10, 10)"),
            "hover_res={hover_res}"
        );

        // 2. Click #btn -> trusted click.
        engine.mouse_event(&tab_id, "click", 60.0, 40.0, 0).unwrap();
        for _ in 0..10 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let click_res = engine
            .eval_js(&tab_id, "window.__clickedTrusted")
            .unwrap();
        assert_eq!(click_res["value"], serde_json::json!(true), "click_res={click_res}");

        // 3. Click #sel -> triggers SELECT_HOOK_JS.
        engine.mouse_event(&tab_id, "click", 60.0, 96.0, 0).unwrap();
        for _ in 0..10 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let selects = engine.take_pending_selects();
        assert!(!selects.is_empty(), "expected SELECT_HOOK_JS to fire on real GDK click");

        // 4. Drag across #txt -> native text selection.
        engine.mouse_event(&tab_id, "move", 30.0, 160.0, 0).unwrap();
        engine.pump_events();
        engine.mouse_event(&tab_id, "down", 30.0, 160.0, 0).unwrap();
        engine.pump_events();
        engine.mouse_event(&tab_id, "move", 110.0, 160.0, 0).unwrap();
        engine.pump_events();
        engine.mouse_event(&tab_id, "move", 190.0, 160.0, 0).unwrap();
        engine.pump_events();
        engine.mouse_event(&tab_id, "up", 190.0, 160.0, 0).unwrap();
        for _ in 0..10 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let sel_text = engine
            .eval_js(&tab_id, "window.getSelection().toString()")
            .unwrap();
        assert!(
            !sel_text["value"].as_str().unwrap_or("").is_empty(),
            "expected non-empty text selection, got {sel_text}"
        );
        });
    }

    #[test]
    fn gdk_key_event_enter_fires_trusted_keydown_and_submits_form() {
        run_on_gtk_thread(|| {
        let enter_js = build_key_event_js("press", "Enter").unwrap().unwrap();
        assert!(enter_js.contains("code: \"Enter\""));
        assert!(enter_js.contains("keyCode: 13"));
        assert!(enter_js.contains("which: 13"));

        let tmp = tempfile::tempdir().unwrap();
        let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
            // Headless environment without X11/Wayland display.
            return;
        };
        let html = r#"<!doctype html>
<html><head><style>
  body { margin: 0; padding: 0; }
  #q { position: absolute; left: 20px; top: 20px; width: 160px; height: 32px; }
</style></head>
<body>
  <form id="f">
    <input id="q" type="text" value="hello" />
  </form>
  <script>
    window.__keydown = null;
    window.__submitted = false;
    const q = document.getElementById('q');
    q.addEventListener('keydown', (e) => {
      window.__keydown = { trusted: e.isTrusted, key: e.key, keyCode: e.keyCode };
    });
    document.getElementById('f').addEventListener('submit', (e) => {
      e.preventDefault();
      window.__submitted = true;
    });
  </script>
</body></html>"#;
        let encoded: String = html
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                    (b as char).to_string()
                }
                _ => format!("%{b:02X}"),
            })
            .collect();
        let data_url = format!("data:text/html;charset=utf-8,{encoded}");
        let tab_info = engine.create_tab("default", &data_url).unwrap();
        let tab_id = tab_info.id;

        for _ in 0..200 {
            engine.pump_events();
            if let Some(tab) = engine.tabs.get(&tab_id) {
                let st = tab.state.borrow();
                if !st.is_loading && st.load_state == LoadState::Finished {
                    break;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }

        // Focus #q via real GDK click, then press Enter.
        engine.mouse_event(&tab_id, "click", 80.0, 36.0, 0).unwrap();
        for _ in 0..10 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        engine.key_event(&tab_id, "press", "Enter", 0).unwrap();
        for _ in 0..15 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }

        let res = engine
            .eval_js(
                &tab_id,
                "(() => ({ keydown: window.__keydown, submitted: window.__submitted }))()",
            )
            .unwrap();
        assert_eq!(res["value"]["keydown"]["trusted"], serde_json::json!(true), "res={res}");
        assert_eq!(res["value"]["keydown"]["key"], serde_json::json!("Enter"), "res={res}");
        assert_eq!(res["value"]["keydown"]["keyCode"], serde_json::json!(13), "res={res}");
        assert_eq!(res["value"]["submitted"], serde_json::json!(true), "res={res}");
        });
    }

    #[test]
    fn set_viewport_resizes_offscreen_window_and_inner_width() {
        run_on_gtk_thread(|| {
        let tmp = tempfile::tempdir().unwrap();
        let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
            // Headless environment without X11/Wayland display.
            return;
        };
        let html = "<!doctype html><html><body style=\"margin:0\">ok</body></html>";
        let data_url = format!("data:text/html;charset=utf-8,{html}");
        let tab_info = engine.create_tab("default", &data_url).unwrap();
        let tid = tab_info.id;

        for _ in 0..200 {
            engine.pump_events();
            if let Some(tab) = engine.tabs.get(&tid) {
                let st = tab.state.borrow();
                if !st.is_loading && st.load_state == LoadState::Finished {
                    break;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }

        engine
            .set_viewport(
                &tid,
                ViewportSpec {
                    width: 460,
                    height: 287,
                    mobile: false,
                    scale: 1.0,
                },
            )
            .unwrap();

        for _ in 0..20 {
            engine.pump_events();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }

        let res = engine
            .eval_js(&tid, "({ w: window.innerWidth, h: window.innerHeight })")
            .unwrap();
        let inner_w = res["value"]["w"].as_f64().unwrap_or(0.0);
        let inner_h = res["value"]["h"].as_f64().unwrap_or(0.0);
        assert!(
            (400.0..=470.0).contains(&inner_w),
            "expected window.innerWidth ~460 (not 1280/1188), got {inner_w} (res={res})"
        );
        assert!(
            (250.0..=295.0).contains(&inner_h),
            "expected window.innerHeight ~287, got {inner_h} (res={res})"
        );

        let info = engine.ensure_frame_captured(&tid).unwrap();
        assert_eq!(info.width, 460);
        assert_eq!(info.height, 287);
        assert!(info.phys_width >= 458 && info.phys_width <= 462, "phys_width={}", info.phys_width);
        assert!(info.phys_height >= 285 && info.phys_height <= 289, "phys_height={}", info.phys_height);
        });
    }

    #[test]
    fn shm_ring_writer_ping_pongs_slots_and_grows_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("tab-1.bgra");
        let frame1 = vec![0x11u8; 4 * 4 * 4];
        let mut ring = ShmRingWriter::create(&path, 4, 4, &frame1).unwrap();
        assert_eq!(ring.active_slot, 0);
        assert_eq!(ring.seq, 1);

        let frame2 = vec![0x22u8; 8 * 8 * 4];
        assert!(ring.write_frame(8, 8, &frame2));
        assert_eq!(ring.active_slot, 1);
        assert_eq!(ring.seq, 2);

        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(&bytes[0..8], SHM_RING_MAGIC);
        let pub_word = u64::from_le_bytes(bytes[8..16].try_into().unwrap());
        assert_eq!(pub_word >> 2, 2);
        assert_eq!(pub_word & 3, 1);
        let cap = u32::from_le_bytes(bytes[16..20].try_into().unwrap()) as usize;
        let slots = u32::from_le_bytes(bytes[20..24].try_into().unwrap()) as usize;
        assert_eq!(slots, SHM_RING_SLOTS);
        let gen1 = u64::from_le_bytes(bytes[32..40].try_into().unwrap());
        assert_eq!(gen1 & 1, 0, "stable slot generation must be even");
        let w = u32::from_le_bytes(bytes[56..60].try_into().unwrap());
        let h = u32::from_le_bytes(bytes[60..64].try_into().unwrap());
        assert_eq!((w, h), (8, 8));
        assert_eq!(&bytes[SHM_RING_HEADER_BYTES + cap..SHM_RING_HEADER_BYTES + cap + frame2.len()], &frame2[..]);

        // Oversized frame returns false so caller recreates atomically.
        let oversized = vec![0x33u8; cap + 4096];
        assert!(!ring.write_frame(2048, 2048, &oversized));
    }

    #[test]
    fn set_viewport_same_area_solid_page_advances_frame_and_updates_shm_header() {
        run_on_gtk_thread(|| {
            let tmp = tempfile::tempdir().unwrap();
            let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
                return;
            };
            let html = "<!doctype html><html><body style=\"margin:0;background:#fff\"></body></html>";
            let data_url = format!("data:text/html;charset=utf-8,{html}");
            let tab_info = engine.create_tab("default", &data_url).unwrap();
            let tid = tab_info.id;

            for _ in 0..200 {
                engine.pump_events();
                if let Some(tab) = engine.tabs.get(&tid) {
                    let st = tab.state.borrow();
                    if !st.is_loading && st.load_state == LoadState::Finished {
                        break;
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }

            engine
                .set_viewport(&tid, ViewportSpec { width: 800, height: 600, mobile: false, scale: 1.0 })
                .unwrap();
            for _ in 0..20 {
                engine.pump_events();
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
            let first = engine.ensure_frame_captured(&tid).unwrap();
            assert_eq!((first.width, first.height), (800, 600));

            // Resize to 600x800 (identical pixel count/area on solid-white page).
            engine
                .set_viewport(&tid, ViewportSpec { width: 600, height: 800, mobile: false, scale: 1.0 })
                .unwrap();
            for _ in 0..20 {
                engine.pump_events();
                std::thread::sleep(std::time::Duration::from_millis(5));
            }
            let second = engine.ensure_frame_captured(&tid).unwrap();
            assert_eq!((second.width, second.height), (600, 800));
            assert!(second.frame_seq > first.frame_seq, "expected frame_seq to advance: {} -> {}", first.frame_seq, second.frame_seq);
            let shm_bytes = std::fs::read(&second.shm_path).unwrap();
            let (hdr_w, hdr_h) = if &shm_bytes[0..8] == SHM_RING_MAGIC {
                let pub_word = u64::from_le_bytes(shm_bytes[8..16].try_into().unwrap());
                let slot = (pub_word & 3) as usize;
                let off = 48 + slot * 8;
                (
                    u32::from_le_bytes(shm_bytes[off..off + 4].try_into().unwrap()),
                    u32::from_le_bytes(shm_bytes[off + 4..off + 8].try_into().unwrap()),
                )
            } else {
                (
                    u32::from_le_bytes(shm_bytes[0..4].try_into().unwrap()),
                    u32::from_le_bytes(shm_bytes[4..8].try_into().unwrap()),
                )
            };
            assert_eq!((hdr_w, hdr_h), (600, 800));
        });
    }

    #[test]
    fn apply_extensions_skips_missing_script_without_blocking_valid_extensions() {
        run_on_gtk_thread(|| {
            let tmp = tempfile::tempdir().unwrap();
            let Ok(mut engine) = WebKitEngine::new(tmp.path()) else {
                return;
            };
            let valid_script = tmp.path().join("valid.js");
            std::fs::write(&valid_script, "window.__herdrExtOk = true;").unwrap();
            let missing_script = tmp.path().join("deleted-testext.js");

            let exts = vec![
                UserExtension {
                    id: "testext".into(),
                    profile_id: "default".into(),
                    name: "Alpha Missing".into(),
                    version: "1.0".into(),
                    description: String::new(),
                    enabled: true,
                    script_path: missing_script.to_string_lossy().into_owned(),
                    run_at: "document_start".into(),
                    matches: vec!["https://*/*".into()],
                },
                UserExtension {
                    id: "validext".into(),
                    profile_id: "default".into(),
                    name: "Beta Valid".into(),
                    version: "1.0".into(),
                    description: String::new(),
                    enabled: true,
                    script_path: valid_script.to_string_lossy().into_owned(),
                    run_at: "document_start".into(),
                    matches: vec!["https://*/*".into()],
                },
            ];

            let tab = engine.create_tab("default", "about:blank").unwrap();
            let warnings = engine.apply_extensions_with_warnings(&tab.id, &exts).unwrap();
            assert_eq!(warnings.len(), 1);
            assert_eq!(warnings[0].0, "testext");
            assert!(warnings[0].1.contains("deleted-testext.js"));
        });
    }
}
