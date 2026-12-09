//! Counts for `scripts/bench.py`: how often the window and terminals are drawn.
//! With HERDR_APP_BENCH=<file>, one JSON line per second goes there.

use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

pub static WINDOW: AtomicU64 = AtomicU64::new(0);
pub static TERMINAL: AtomicU64 = AtomicU64::new(0);
pub static GRID: AtomicU64 = AtomicU64::new(0);
/// Terminal rows whose drawing was built again (the rest were kept).
pub static ROWS: AtomicU64 = AtomicU64::new(0);
/// Microseconds spent in the window's own render.
pub static WINDOW_US: AtomicU64 = AtomicU64::new(0);
/// `publish_model` calls and the microseconds they spend rebuilding,
/// cloning and comparing the snapshot (before any mod refresh runs).
pub static PUBLISH: AtomicU64 = AtomicU64::new(0);
pub static PUBLISH_US: AtomicU64 = AtomicU64::new(0);

/// Mod copies rebuilt (a full script render each) and the microseconds that
/// took, so a publish that skips off-screen copies shows up here.
pub static REFRESH: AtomicU64 = AtomicU64::new(0);
pub static REFRESH_US: AtomicU64 = AtomicU64::new(0);

/// Microseconds spent building one `panes()` payload in the host
/// (decorations plus the JSON->host conversion).
pub static PANES_READ_US: AtomicU64 = AtomicU64::new(0);
/// Microseconds from the window's render to the end of its paint: the
/// main thread's work for a frame, before the GPU.
pub static FRAME_US: AtomicU64 = AtomicU64::new(0);
static FRAME_START: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

pub fn frame_start() {
    *FRAME_START.lock().unwrap() = Some(std::time::Instant::now());
}

/// Put last in the window: painted last, it ends the frame's clock.
pub fn frame_end() -> impl gpui::IntoElement {
    gpui::canvas(|_, _, _| {}, |_, _, _, _| {
        if let Some(t) = FRAME_START.lock().unwrap().take() {
            FRAME_US.fetch_add(t.elapsed().as_micros() as u64, Relaxed);
        }
    })
}

/// The mods runtime's totals so far (scripts run, native rebuilds), copied
/// in by the window.
pub static SCRIPT_RENDERS: AtomicU64 = AtomicU64::new(0);
pub static SCRIPT_US: AtomicU64 = AtomicU64::new(0);
pub static MATERIALIZE: AtomicU64 = AtomicU64::new(0);
pub static MATERIALIZE_US: AtomicU64 = AtomicU64::new(0);
pub static SHM_SURFACE_READS: AtomicU64 = AtomicU64::new(0);
pub static SHM_SURFACE_READ_US: AtomicU64 = AtomicU64::new(0);
pub static SHM_SURFACE_CACHE_HITS: AtomicU64 = AtomicU64::new(0);

pub fn note_mods(m: &herdr_shell::metrics::RuntimeMetrics) {
    SCRIPT_RENDERS.store(m.script_renders(), Relaxed);
    SCRIPT_US.store(m.script_render_time().as_micros() as u64, Relaxed);
    MATERIALIZE.store(m.materializations(), Relaxed);
    MATERIALIZE_US.store(m.materialize_time().as_micros() as u64, Relaxed);
    SHM_SURFACE_READS.store(m.shm_surface_reads(), Relaxed);
    SHM_SURFACE_READ_US.store(m.shm_surface_read_time().as_micros() as u64, Relaxed);
    SHM_SURFACE_CACHE_HITS.store(m.shm_surface_cache_hits(), Relaxed);
}

/// Adds the time until it's dropped to a counter.
pub struct Timed(&'static AtomicU64, std::time::Instant);

pub fn timed(c: &'static AtomicU64) -> Timed {
    Timed(c, std::time::Instant::now())
}

impl Drop for Timed {
    fn drop(&mut self) {
        self.0.fetch_add(self.1.elapsed().as_micros() as u64, Relaxed);
    }
}

pub fn count(c: &AtomicU64) {
    c.fetch_add(1, Relaxed);
}

pub fn start() {
    let Some(path) = std::env::var_os("HERDR_APP_BENCH") else { return };
    std::thread::spawn(move || {
        use std::io::Write;
        let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) else { return };
        let mut last = [0u64; 7];
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            let now = [SCRIPT_RENDERS.load(Relaxed), SCRIPT_US.load(Relaxed), MATERIALIZE.load(Relaxed), MATERIALIZE_US.load(Relaxed), SHM_SURFACE_READS.load(Relaxed), SHM_SURFACE_READ_US.load(Relaxed), SHM_SURFACE_CACHE_HITS.load(Relaxed)];
            let d: Vec<u64> = now.iter().zip(last).map(|(n, l)| n.saturating_sub(l)).collect();
            last = now;
            let _ = writeln!(
                f,
                r#"{{"t":{t},"scripts":{},"script_ms":{},"materialize":{},"materialize_ms":{},"shm_surface_reads":{},"shm_surface_read_ms":{},"shm_surface_cache_hits":{},"window":{},"terminal":{},"grid":{},"rows":{},"window_ms":{},"frame_ms":{},"publishes":{},"publish_ms":{},"panes_ms":{},"refreshes":{},"refresh_ms":{}}}"#,
                d[0],
                d[1] as f64 / 1000.0,
                d[2],
                d[3] as f64 / 1000.0,
                d[4],
                d[5] as f64 / 1000.0,
                d[6],
                WINDOW.swap(0, Relaxed),
                TERMINAL.swap(0, Relaxed),
                GRID.swap(0, Relaxed),
                ROWS.swap(0, Relaxed),
                WINDOW_US.swap(0, Relaxed) as f64 / 1000.0,
                FRAME_US.swap(0, Relaxed) as f64 / 1000.0,
                PUBLISH.swap(0, Relaxed),
                PUBLISH_US.swap(0, Relaxed) as f64 / 1000.0,
                PANES_READ_US.swap(0, Relaxed) as f64 / 1000.0,
                REFRESH.swap(0, Relaxed),
                REFRESH_US.swap(0, Relaxed) as f64 / 1000.0
            );
        }
    });
}
