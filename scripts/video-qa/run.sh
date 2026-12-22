#!/usr/bin/env bash
# Isolated panel video probe. Args: app-dir movie out-dir helper-binary mode(0|1) core-binary
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
app=$(realpath "$1")
movie=$(realpath "$2")
mkdir -m700 "$3"
qa=$(realpath "$3")
mkdir -m700 "$qa"/{home,app,bin,runtime,data,cache,config,state}
cp -p "$app/herdr-app" "$qa/bin/"
cp -p "${6:?isolated Core executable}" "$qa/bin/hc"
cp -p "${4:?helper}" "$qa/bin/herdr-browser"
mode=${5:-0}
cp -a "$app/mods" "$qa/app/"
cp "$movie" "$qa/test.mp4"
cp "$here/probe.py" "$qa/"
printf '%s\n' '{"frame.welcomed":"skipped"}' > "$qa/app/shared.json"
(cd "$qa"; sha256sum test.mp4 bin/* app/mods/herdr-browser-startup/* > inputs.sha256)
timeout 70s bwrap --die-with-parent --unshare-all --ro-bind / / --dev /dev \
  --dev-bind /dev/dri /dev/dri --proc /proc --tmpfs /home --tmpfs /run --tmpfs /tmp \
  --bind "$qa" /tmp/qa --tmpfs /var/tmp --chdir /tmp/qa --clearenv \
  --setenv PATH /tmp/qa/bin:/usr/bin:/bin --setenv HOME /tmp/qa/home --setenv USER "$(id -un)" \
  --setenv SHELL /bin/bash --setenv LANG C.UTF-8 --setenv HC_SESSION test-video-qa \
  --setenv HERDR_APP_HOME /tmp/qa/app --setenv XDG_RUNTIME_DIR /tmp/qa/runtime \
  --setenv XDG_DATA_HOME /tmp/qa/data --setenv XDG_CONFIG_HOME /tmp/qa/config \
  --setenv XDG_CACHE_HOME /tmp/qa/cache --setenv XDG_STATE_HOME /tmp/qa/state \
  --setenv GDK_BACKEND x11 --setenv HERDR_BROWSER_QA_VIDEO "$mode" \
  --setenv HERDR_APP_NO_UPDATE 1 --setenv HERDR_TELEMETRY 0 --setenv HERDR_TRAY 0 \
  --setenv HERDR_APP_NO_SOUND 1 --setenv VK_DRIVER_FILES /usr/share/vulkan/icd.d/intel_icd.json \
  xvfb-run -a -s '-screen 0 1400x900x24' dbus-run-session -- python3 -u probe.py > "$qa/run.log" 2>&1
