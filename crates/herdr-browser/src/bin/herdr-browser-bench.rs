use anyhow::{Context, Result};
use clap::Parser;
use herdr_browser::engine::{BrowserEngine, webkit::{CaptureStageMetrics, WebKitEngine}};
use serde::Serialize;
use std::time::{Duration, Instant};

#[derive(Parser)]
#[command(about = "Measure the WebKitGTK frame-capture path used by herdr-browser")]
struct Args {
    /// Seconds to measure the animated page (after its first frame)
    #[arg(long, default_value_t = 10)]
    duration_secs: u64,
    /// Logical viewport width
    #[arg(long, default_value_t = 1280)]
    width: u32,
    /// Logical viewport height
    #[arg(long, default_value_t = 800)]
    height: u32,
    /// Run one-shot WebKit snapshot probes instead of the capture benchmark.
    #[arg(long, default_value_t = 0)]
    snapshot_probes: usize,
    /// Use snapshot -> BGRA copy/hash -> atomic SHM publication for the timed loop.
    #[arg(long, default_value_t = false)]
    snapshot_capture: bool,
}

#[derive(Serialize)]
struct Report {
    scope: String,
    duration_ms: u64,
    viewport: [u32; 2],
    captured_fps: f64,
    dropped_frame_percent: f64,
    frame_interval_ms: Distribution,
    capture_cost_ms: Distribution,
    input_to_next_captured_frame_ms: Distribution,
    capture_stages: CaptureStageMetrics,
    daemon_cpu_ms: Option<u64>,
}

#[derive(Serialize)]
struct Distribution {
    p50: f64,
    p95: f64,
    max: f64,
    samples: usize,
}

fn distribution(values: &mut [f64]) -> Distribution {
    if values.is_empty() {
        return Distribution {
            p50: 0.0,
            p95: 0.0,
            max: 0.0,
            samples: 0,
        };
    }
    values.sort_by(f64::total_cmp);
    let at = |p: f64| {
        values[((values.len() as f64 * p).ceil() as usize)
            .saturating_sub(1)
            .min(values.len() - 1)]
    };
    Distribution {
        p50: at(0.50),
        p95: at(0.95),
        max: *values.last().unwrap(),
        samples: values.len(),
    }
}

fn data_url(html: &str) -> String {
    let encoded: String = html
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect();
    format!("data:text/html;charset=utf-8,{encoded}")
}

#[cfg(target_os = "linux")]
fn cpu_ms() -> Option<u64> {
    let stat = std::fs::read_to_string("/proc/self/stat").ok()?;
    let fields = stat
        .rsplit_once(')')?
        .1
        .split_whitespace()
        .collect::<Vec<_>>();
    let ticks = fields
        .get(11)?
        .parse::<u64>()
        .ok()?
        .checked_add(fields.get(12)?.parse::<u64>().ok()?)?;
    let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
    (hz > 0).then(|| ticks.saturating_mul(1000) / hz as u64)
}

#[cfg(not(target_os = "linux"))]
fn cpu_ms() -> Option<u64> {
    None
}

fn html(width: u32, height: u32) -> String {
    format!(
        r#"<!doctype html><meta charset="utf-8"><style>
      * {{ box-sizing: border-box }} body {{ margin: 0; width: {width}px; height: {height}px; background: #111; overflow: hidden }}
      #marker {{ position: absolute; width: 72px; height: 72px; background: #20d090; will-change: transform; animation: move 1s linear infinite alternate }}
      @keyframes move {{ to {{ transform: translate({}px, {}px) }} }}
    </style><div id="marker"></div><script>
      let flip = false; addEventListener('click', () => {{ flip = !flip; document.body.style.background = flip ? '#163050' : '#111'; }});
    </script>"#,
        width.saturating_sub(72),
        height.saturating_sub(72)
    )
}

fn main() -> Result<()> {
    let args = Args::parse();
    anyhow::ensure!(args.duration_secs > 0, "duration-secs must be positive");
    let temp = tempfile::tempdir().context("create temporary browser profile")?;
    let mut engine = WebKitEngine::new(temp.path())?;
    let info = engine.create_tab("default", &data_url(&html(args.width, args.height)))?;
    let tab_id = info.id;

    let load_deadline = Instant::now() + Duration::from_secs(30);
    loop {
        engine.pump_events();
        engine.capture_frames();
        let tab = engine
            .list_tabs()
            .into_iter()
            .find(|t| t.id == tab_id)
            .context("benchmark tab disappeared")?;
        if !tab.is_loading && tab.frame_seq > 0 {
            break;
        }
        anyhow::ensure!(
            Instant::now() < load_deadline,
            "timed out loading benchmark page"
        );
        std::thread::sleep(Duration::from_millis(2));
    }

    if args.snapshot_probes > 0 {
        let mut latencies = Vec::with_capacity(args.snapshot_probes);
        for _ in 0..args.snapshot_probes {
            latencies.push(engine.benchmark_snapshot_probe(&tab_id, Duration::from_secs(5))?
                .as_secs_f64() * 1000.0);
        }
        let report = serde_json::json!({
            "scope": "one-shot WebKit Visible snapshot; excludes GPUI and SHM; pixel checked against deterministic #111 page background",
            "viewport": [args.width, args.height],
            "pixbuf_comparison": "not performed: independent Pixbuf pixel read is not exposed by this probe",
            "latency_ms": distribution(&mut latencies),
        });
        println!("{}", serde_json::to_string_pretty(&report)?);
        return Ok(());
    }

    if args.snapshot_capture {
        // Validate the deterministic page's #111 top-left before timing pipeline frames.
        engine.benchmark_snapshot_probe(&tab_id, Duration::from_secs(5))?;
    }

    // Exclude initial page-load capture work from the timed interval.
    engine.start_capture_stage_metrics();
    let frame_budget = Duration::from_nanos(1_000_000_000 / 60);
    let duration = Duration::from_secs(args.duration_secs);
    let stop_at = Instant::now() + duration;
    let mut previous_frame = engine.list_tabs()[0].frame_seq;
    let mut previous_frame_at = Instant::now();
    let mut previous_sample_at = Instant::now();
    let mut capture_costs = Vec::new();
    let mut frame_intervals = Vec::new();
    let mut input_latencies = Vec::new();
    let mut missed = 0u64;
    let mut captured = 0u64;
    let cpu_start = cpu_ms();
    let started = Instant::now();
    let mut next_click = started + Duration::from_millis(500);

    while Instant::now() < stop_at {
        engine.pump_events();
        let now = Instant::now();
        if now >= next_click {
            let before = engine.list_tabs()[0].frame_seq;
            let click_at = Instant::now();
            engine.mouse_event(
                &tab_id,
                "click",
                (args.width / 2) as f64,
                (args.height / 2) as f64,
                0,
            )?;
            let click_deadline = click_at + Duration::from_millis(500);
            loop {
                engine.pump_events();
                let capture_at = Instant::now();
                if args.snapshot_capture {
                    engine.benchmark_snapshot_capture(&tab_id, Duration::from_secs(5))?;
                    capture_costs.push(capture_at.elapsed().as_secs_f64() * 1000.0);
                } else {
                    engine.capture_frames();
                    capture_costs.push(capture_at.elapsed().as_secs_f64() * 1000.0);
                }
                let seq = engine.list_tabs()[0].frame_seq;
                if seq > before {
                    input_latencies.push(click_at.elapsed().as_secs_f64() * 1000.0);
                    break;
                }
                if Instant::now() >= click_deadline {
                    break;
                }
                std::thread::sleep(Duration::from_millis(1));
            }
            next_click += Duration::from_millis(500);
        }

        let frame_before = engine.list_tabs()[0].frame_seq;
        let capture_at = Instant::now();
        if args.snapshot_capture {
            engine.benchmark_snapshot_capture(&tab_id, Duration::from_secs(5))?;
        } else {
            engine.capture_frames();
        }
        capture_costs.push(capture_at.elapsed().as_secs_f64() * 1000.0);
        let seq = engine.list_tabs()[0].frame_seq;
        if seq > frame_before || seq > previous_frame {
            let frame_at = Instant::now();
            let interval = frame_at.duration_since(previous_frame_at);
            let interval_ms = interval.as_secs_f64() * 1000.0;
            frame_intervals.push(interval_ms);
            if interval > frame_budget {
                missed +=
                    ((interval.as_nanos() / frame_budget.as_nanos()).saturating_sub(1)) as u64;
            }
            captured += 1;
            previous_frame = seq;
            previous_frame_at = frame_at;
        }

        let target = previous_sample_at + frame_budget;
        if let Some(remaining) = target.checked_duration_since(Instant::now()) {
            std::thread::sleep(remaining);
        }
        previous_sample_at = target.max(Instant::now());
    }

    let elapsed = started.elapsed();
    let cpu_end = cpu_ms();
    let capture_stages = engine.take_capture_stage_metrics();
    let report = Report {
        scope: if args.snapshot_capture {
            "WebKitGTK WebView snapshot -> BGRA copy/hash -> atomic SHM publication; excludes GPUI and full RPC input path".to_owned()
        } else {
            "WebKitGTK engine loop only; excludes Herdr GPUI presentation and full RPC input path".to_owned()
        },
        duration_ms: elapsed.as_millis() as u64,
        viewport: [args.width, args.height],
        captured_fps: captured as f64 / elapsed.as_secs_f64(),
        dropped_frame_percent: if captured + missed == 0 {
            0.0
        } else {
            missed as f64 * 100.0 / (captured + missed) as f64
        },
        frame_interval_ms: distribution(&mut frame_intervals),
        capture_cost_ms: distribution(&mut capture_costs),
        input_to_next_captured_frame_ms: distribution(&mut input_latencies),
        capture_stages,
        daemon_cpu_ms: cpu_start.zip(cpu_end).map(|(a, b)| b.saturating_sub(a)),
    };
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distribution_reports_median_p95_and_max() {
        let mut values = (1..=20).map(|n| n as f64).collect::<Vec<_>>();
        let stats = distribution(&mut values);
        assert_eq!(stats.p50, 10.0);
        assert_eq!(stats.p95, 19.0);
        assert_eq!(stats.max, 20.0);
        assert_eq!(stats.samples, 20);
    }

    #[test]
    fn data_url_escapes_html_without_changing_ascii() {
        let url = data_url("<p>ok</p>");
        assert!(url.ends_with("%3Cp%3Eok%3C%2Fp%3E"));
    }
}
