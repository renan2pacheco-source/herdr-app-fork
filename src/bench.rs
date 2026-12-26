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
pub static SHM_SURFACE_PIXEL_COPIES: AtomicU64 = AtomicU64::new(0);

pub fn note_mods(m: &herdr_shell::metrics::RuntimeMetrics) {
    SCRIPT_RENDERS.store(m.script_renders(), Relaxed);
    SCRIPT_US.store(m.script_render_time().as_micros() as u64, Relaxed);
    MATERIALIZE.store(m.materializations(), Relaxed);
    MATERIALIZE_US.store(m.materialize_time().as_micros() as u64, Relaxed);
    SHM_SURFACE_READS.store(m.shm_surface_reads(), Relaxed);
    SHM_SURFACE_READ_US.store(m.shm_surface_read_time().as_micros() as u64, Relaxed);
    SHM_SURFACE_CACHE_HITS.store(m.shm_surface_cache_hits(), Relaxed);
    SHM_SURFACE_PIXEL_COPIES.store(m.shm_surface_pixel_copies(), Relaxed);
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
    #[cfg(target_os = "linux")]
    gpui_linux::set_presentation_feedback_enabled(true);
    std::thread::spawn(move || {
        use std::io::Write;
        let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) else { return };
        let mut last = [0u64; 8];
        let mut presentation_samples: std::collections::VecDeque<u64> = std::collections::VecDeque::new();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            let now = [SCRIPT_RENDERS.load(Relaxed), SCRIPT_US.load(Relaxed), MATERIALIZE.load(Relaxed), MATERIALIZE_US.load(Relaxed), SHM_SURFACE_READS.load(Relaxed), SHM_SURFACE_READ_US.load(Relaxed), SHM_SURFACE_CACHE_HITS.load(Relaxed), SHM_SURFACE_PIXEL_COPIES.load(Relaxed)];
            let d: Vec<u64> = now.iter().zip(last).map(|(n, l)| n.saturating_sub(l)).collect();
            last = now;
            #[cfg(target_os = "linux")]
            let (presentation_available, presentation_presented, presentation_discarded, percentiles) = {
                let mut presented = 0u64;
                let mut discarded = 0u64;
                for record in gpui_linux::drain_presentation_feedback() {
                    if record.presented {
                        presented += 1;
                        retain_presentation_sample(&mut presentation_samples, true, record.submit_to_present_ns);
                    } else {
                        discarded += 1;
                        retain_presentation_sample(&mut presentation_samples, false, record.submit_to_present_ns);
                    }
                }
                (
                    gpui_linux::presentation_feedback_available(),
                    presented,
                    discarded,
                    percentile_ms(&presentation_samples),
                )
            };
            #[cfg(not(target_os = "linux"))]
            let (presentation_available, presentation_presented, presentation_discarded, percentiles) =
                (false, 0u64, 0u64, [None; 3]);
            let _ = writeln!(
                f,
                r#"{{"t":{t},"scripts":{},"script_ms":{},"materialize":{},"materialize_ms":{},"shm_surface_reads":{},"shm_surface_read_ms":{},"shm_surface_cache_hits":{},"shm_surface_pixel_copies":{},"window":{},"terminal":{},"grid":{},"rows":{},"window_ms":{},"frame_ms":{},"publishes":{},"publish_ms":{},"panes_ms":{},"refreshes":{},"refresh_ms":{},"presentation_available":{},"presentation_presented":{},"presentation_discarded":{},"presentation_p50_ms":{},"presentation_p95_ms":{},"presentation_p99_ms":{}}}"#,
                d[0],
                d[1] as f64 / 1000.0,
                d[2],
                d[3] as f64 / 1000.0,
                d[4],
                d[5] as f64 / 1000.0,
                d[6],
                d[7],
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
                REFRESH_US.swap(0, Relaxed) as f64 / 1000.0,
                presentation_available,
                presentation_presented,
                presentation_discarded,
                json_number(percentiles[0]),
                json_number(percentiles[1]),
                json_number(percentiles[2])
            );
        }
    });
}

fn percentile_ms(samples: &std::collections::VecDeque<u64>) -> [Option<f64>; 3] {
    if samples.is_empty() {
        return [None; 3];
    }
    let mut sorted: Vec<u64> = samples.iter().copied().collect();
    sorted.sort_unstable();
    [50, 95, 99].map(|p| {
        let rank = (p * sorted.len()).div_ceil(100);
        Some(sorted[rank - 1] as f64 / 1_000_000.0)
    })
}

fn retain_presentation_sample(
    samples: &mut std::collections::VecDeque<u64>,
    presented: bool,
    latency_ns: Option<u64>,
) {
    if presented {
        if let Some(ns) = latency_ns {
            samples.push_back(ns);
            if samples.len() > 4096 {
                samples.pop_front();
            }
        }
    }
}

fn json_number(value: Option<f64>) -> String {
    value.map_or_else(|| "null".to_owned(), |n| n.to_string())
}

#[cfg(test)]
mod presentation_tests {
    use super::*;

    #[test]
    fn empty_percentiles_are_null() {
        assert_eq!(percentile_ms(&Default::default()), [None; 3]);
        assert_eq!(json_number(None), "null");
    }

    #[test]
    fn uses_nearest_rank_percentiles() {
        let samples = (1..=100).collect();
        assert_eq!(percentile_ms(&samples), [Some(0.00005), Some(0.000095), Some(0.000099)]);
    }

    #[test]
    fn discarded_and_missing_latency_are_not_samples() {
        let mut samples = std::collections::VecDeque::new();
        retain_presentation_sample(&mut samples, false, Some(5));
        retain_presentation_sample(&mut samples, true, None);
        retain_presentation_sample(&mut samples, true, Some(7));
        assert_eq!(percentile_ms(&samples), [Some(0.000007); 3]);
    }

    #[test]
    fn rolling_distribution_is_capped_at_4096() {
        let mut samples = std::collections::VecDeque::new();
        for sample in 0..4097 {
            samples.push_back(sample);
            if samples.len() > 4096 {
                samples.pop_front();
            }
        }
        assert_eq!(samples.len(), 4096);
        assert_eq!(samples.front(), Some(&1));
    }
}
