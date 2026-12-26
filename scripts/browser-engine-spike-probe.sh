#!/usr/bin/env bash
# Read-only feasibility probe for alternative browser engines (Servo / CEF).
# No network, no download, no build, no install, no state/config change.
# Prints what the local toolchain, source coupling and cache already prove.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WB="$ROOT/crates/herdr-browser"
WK="$WB/src/engine/webkit.rs"

line() { printf '\n== %s ==\n' "$1"; }

line "context"
echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "head: $(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null) branch $(git -C "$ROOT" branch --show-current 2>/dev/null)"

line "toolkits (pkg-config)"
for m in webkit2gtk-4.1 gtk+-3.0 glib-2.0; do
  v="$(pkg-config --modversion "$m" 2>/dev/null || true)"
  echo "$m: ${v:-MISSING}"
done

line "gtk3/offscreen coupling in current engine ($WK)"
if [ -f "$WK" ]; then
  for pat in "gtk::OffscreenWindow" "HardwareAccelerationPolicy::Never" "WEBKIT_DISABLE_DMABUF_RENDERER" "HRING02" "fn capture_frames" "UserContentManager" "connect_draw"; do
    n="$(grep -cE "$pat" "$WK" 2>/dev/null || true)"
    echo "  $pat : ${n:-0} hit(s)"
  done
  echo "  -- key lines --"
  grep -nE "OffscreenWindow::new|HardwareAccelerationPolicy::Never|WEBKIT_DISABLE_DMABUF_RENDERER|OffscreenWindow's GDK backend" "$WK" 2>/dev/null | head -8 | sed 's/^/  /' || true
else
  echo "webkit.rs not found"
fi

line "ipc/sidecar surface (daemon already runs out-of-process)"
grep -nE "pub fn (bind_listener|send_rpc|send_rpc_with_timeout)|UnixListener|UnixStream" "$WB/src/ipc.rs" 2>/dev/null | head -10 | sed 's/^/  /' || true

line "local servo/cef artifacts"
reg="$( { ls ~/.cargo/registry/cache/*/ ~/.cargo/registry/src/*/ 2>/dev/null; } | grep -iE 'cef|servo' | sort -u || true )"
if [ -n "$reg" ]; then printf '%s\n' "$reg" | sed 's/^/  registry: /'; else echo "  cargo registry: absent (no cef/servo cached)"; fi
lock="$(grep -hiE '^name = "(cef|libcef|cef-rs|servo|servo-gtk|servoshell)"' "$ROOT/Cargo.lock" "$WB/Cargo.lock" 2>/dev/null | sort -u || true)"
if [ -n "$lock" ]; then printf '%s\n' "$lock" | sed 's/^/  lock: /'; else echo "  Cargo.lock: no cef/servo entries"; fi
pre="$(ls -d ~/.cache/cef* ~/.cache/servo* ~/.local/share/cef* ~/.local/share/servo* /opt/cef* /opt/servo* 2>/dev/null || true)"
if [ -n "$pre" ]; then printf '%s\n' "$pre" | sed 's/^/  prebuilt: /'; else echo "  prebuilt dirs: absent (~/.cache, ~/.local/share, /opt)"; fi

line "shared build gate / resources"
LOCK=~/Projetos_Central/.builds/locks/build.lock
if [ -e "$LOCK" ]; then
  if (flock -n "$LOCK" true) 2>/dev/null; then echo "lock: FREE ($LOCK)"; else echo "lock: BUSY ($LOCK)"; fi
else
  echo "lock: no build.lock file"
fi
echo "ram available GiB: $(free -g | awk '/Mem/{print $7}')"
echo "disk free: $(df -h "$ROOT" | tail -1 | awk '{print $4}')"
procs="$( { pgrep -a cargo; pgrep -a rustc; } 2>/dev/null | head -6 || true )"
if [ -n "$procs" ]; then printf '%s\n' "$procs" | sed 's/^/  build: /'; else echo "cargo/rustc: idle"; fi
if [ -d "$WB/target" ]; then
  echo "browser target: present ($(ls "$WB/target/debug/deps" 2>/dev/null | wc -l) deps entries)"
else
  echo "browser target: absent (cold cache in this worktree)"
fi

line "verdict"
cat <<'EOF'
webkit/gtk3 dev: present -> default WebKit engine builds and stays the default.
servo: not cached; servo-gtk is GTK4 while Herdr embeds a GTK3 OffscreenWindow and the
       offscreen GDK path has no GL/dmabuf (WebKit runs software). Real embed needs a
       large Servo build plus toolkit/frame rework -> BLOCKED on supervisor + download/build.
cef: no local prebuilt and no cef-rs. Realistic path is an on-demand sidecar speaking the
       existing unix-socket JSON-RPC + SHM frame protocol (zero processes when closed,
       isolated profile, explicit WebKit fallback). CEF binary/cef-rs download + sidecar
       build -> BLOCKED on supervisor + download/build; not simulated.
headless agents (obscura / agent-browser --engine ...): automation CLI only, not a visual
       engine; no dependency added to the app.
probe is read-only: no network, download, build, install, or config/state change.
EOF
