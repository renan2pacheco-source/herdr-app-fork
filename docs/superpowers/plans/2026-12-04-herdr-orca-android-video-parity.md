# Herdr Orca Android video parity implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a native Rust H.264 Android video path that approaches Orca's frame quality and responsiveness, with measured fallbacks and aligned CLI/skill support.

**Architecture:** Bounded scrcpy H.264 session and parser feed an asynchronous host decoder; GPUI receives decoded pixel frames through a native frame surface, not repeated compressed-image decoding. Keep current static image compatibility and gate optimized streaming behind host capability. Integrate tool/skill changes only after the native contract is verified.

**Tech Stack:** Rust, GPUI/QuickJS host APIs, existing Android SDK/ADB, scrcpy server protocol, FFmpeg host decoder capability where present, Python `herdr-android`, Markdown skills.

**Spec:** `docs/superpowers/specs/2026-12-04-herdr-orca-android-video-parity.md`

## Global Constraints

- Orca `1.4.287` is the behavior/performance reference; do not copy its source.
- Do not copy the installed `~/.config/herdr-app/mods/herdr-sim` into the fork.
- Keep decode, stream reads and frame conversion off GPUI's render thread.
- Bound encoded/decoded queues; never discard H.264 reference deltas without keyframe resynchronization.
- Start with Orca-equivalent 1280 px, 8 Mbps, no FPS cap; tune from A/B evidence.
- Preserve `imageData`, existing callers, released API compatibility and static image fallback.
- Test only `Fokus_Student_QA_20261202` (`emulator-5554`); never touch `Fokus_Lite` (`emulator-5556`).
- No screenshots or screenshot inspection; use CLI, ADB, AX, logs and structured metrics.
- Preserve the four pre-existing untracked `defaults/mods/orchestrate*` files.
- Do not install a host package, replace/restart active Herdr, merge, push or publish.

## Review Focus

- Fragmented or malicious scrcpy packets: reject invalid lengths before allocation and recover/fail the session cleanly.
- Decode queue saturation: bound latency and memory, preserve reference frames, resync from an IDR.
- Disconnect, rotation, stale callback, device switch: old session must not update the new pane or send duplicate input.
- GPU/decoder unavailable: explain capability and use the supported fallback without breaking app startup.
- Missing presentation telemetry: mark A/B inconclusive; never treat ACK, AX or decode completion as displayed-frame proof.

---

### Task 1: Add a native dynamic pixel-frame surface

**Files:**
- Modify: `crates/herdr-shell/src/spec.rs`
- Modify: `crates/herdr-shell/src/engine/quickjs/mod.rs`
- Modify: `crates/herdr-shell/src/materialize.rs`
- Modify: `crates/herdr-shell/src/typings.rs`
- Modify/generated: `api/gpui-kit.d.ts`, `api/released/` unchanged
- Test: `crates/herdr-shell/src/tests/render.rs`

**Interfaces:**
- Consumes: explicit width, height and bounded RGBA `Uint8Array`.
- Produces: `videoFrame(width, height, rgba): NativeElement`, materialized to GPUI `RenderImage` with one native pixel-frame construction; existing `imageData` unchanged.

- [ ] Write a failing render test proving a valid RGBA frame is materialized as an image without PNG/JPEG encoding.
- [ ] Run that focused test and observe failure because `videoFrame` is unavailable.
- [ ] Implement minimal validated `videoFrame`; require exact `width*height*4`, positive bounded dimensions and a documented byte cap; construct frame from raw RGBA in Rust.
- [ ] Add tests for wrong type, dimensions, multiplication overflow, byte-length mismatch and cap.
- [ ] Run focused tests, `just api-update`, and API compatibility check; verify released declarations did not change.
- [ ] Commit: `feat: add native video frame surface`.

### Task 2: Parse and bound scrcpy H.264 packets

**Files:**
- Create: `crates/herdr-shell/src/android_video.rs`
- Modify: `crates/herdr-shell/src/lib.rs`
- Test: module unit tests in `android_video.rs`

**Interfaces:**
- Consumes: arbitrary byte chunks from the scrcpy video socket.
- Produces: `ScrcpyPacket { kind, pts_us, payload }` for codec configuration, keyframe and delta packets; parser state retains incomplete tails and enforces the spec's 16 MiB packet bound.

- [ ] Write failing tests for split header, split payload, multiple packets, config/key/delta flags and retained tail.
- [ ] Verify RED.
- [ ] Implement parser from protocol specification, with checked arithmetic and a bounded pending buffer.
- [ ] Test invalid/oversized lengths, invalid metadata and reset after desync.
- [ ] Run module tests and `cargo test -p herdr-shell android_video`; commit: `feat: parse bounded scrcpy video packets`.

### Task 3: Add asynchronous H.264 decoder worker

**Files:**
- Modify: `crates/herdr-shell/src/android_video.rs`
- Modify: `crates/herdr-shell/Cargo.toml` only if the chosen implementation requires a reviewed dependency
- Test: decoder-worker and frame-queue unit tests

**Interfaces:**
- Consumes: validated config/key/delta packets from Task 2.
- Produces: owned `DecodedVideoFrame { width, height, rgba, pts_us, decoded_at }`, newest-frame receiver, and bounded `DecoderCapabilities`.

- [ ] Add failing tests for capability-unavailable fallback, max-one pending decoded frame, format/rotation change and decoder error resync.
- [ ] Verify RED.
- [ ] Implement Linux FFmpeg decoder capability probing and off-thread decode; prefer supported hardware decoder, use explicit software fallback only if measured acceptable. Keep process I/O bounded and cancellable.
- [ ] Re-sync after overload only from a fresh config + keyframe; keep decoder work off UI thread.
- [ ] Run worker/parser tests; `cargo test --workspace`; commit: `feat: decode android video off the ui thread`.

### Task 4: Own scrcpy AVD session and stream lifecycle

**Files:**
- Modify: `crates/herdr-shell/src/android_video.rs`
- Modify: `crates/herdr-shell/src/engine/quickjs/standard/` host registration and generated declarations
- Test: lifecycle/host API tests

**Interfaces:**
- Consumes: explicit AVD serial, existing SDK/ADB discovery, decoder worker.
- Produces: a session handle with readiness only after first decoded frame, metadata, frame receiver, stop/cancel, live scrcpy control socket and structured state.

- [ ] Write failing tests for attach/start/reuse, first-frame readiness, disconnect, cancellation, rotation and serial-scoped ownership.
- [ ] Verify RED.
- [ ] Implement a single serial-owned scrcpy 2.4 session using 1280 px/8 Mbps/no imposed FPS cap, control enabled, bounded startup timeout; do not use the old mod or issue anonymous shell commands.
- [ ] Ensure stop and failed startup release socket forwarding/process handles exactly once; no automatic device shutdown.
- [ ] Run host API tests and workspace suite; commit: `feat: manage serial scoped scrcpy sessions`.

### Task 5: Present live frames in a built-in simulator mod

**Files:**
- Create: `defaults/mods/herdr-sim/` thin source mod (from scratch; no copy of installed mod)
- Modify: `defaults/AGENTS.md`
- Modify: `src/SKILL.md` only if the user-facing command/agent contract changes
- Test: default mod/check tests

**Interfaces:**
- Consumes: Task 1 `videoFrame` and Task 4 session API.
- Produces: selected serial's live frame, size/orientation, safe touch forwarding, frame state and fallback reason.

- [ ] Test module contract and lifecycle without connecting to a device; tests must fail before source mod exists.
- [ ] Implement thin UI adapter only; keep ADB/protocol/decode in Rust, never in JavaScript; do not vendor or port the user's installed mod.
- [ ] Add the mod to agent guidance and keep command/mod maps consistent.
- [ ] Run mod check and relevant Rust tests; commit: `feat: add native android simulator pane`.

### Task 6: Add measurable frame/input diagnostics

**Files:**
- Modify: `crates/herdr-shell/src/android_video.rs`
- Modify: source mod from Task 5
- Modify: `/home/renan/.local/share/herdr-tooling/herdr_android.py` only for read-only Android diagnostics
- Test: module metrics and CLI tests

**Interfaces:**
- Produces: session serial (redacted where appropriate), codec/dimensions/FPS, frames received/decoded/presented where observable, queue drops/resyncs, frame age, first-frame time, decoder capabilities and last error; no payload/frame pixels.

- [ ] Add failing tests for monotonic bounded counters, absent display-confirmation, reset on new session and JSON compatibility.
- [ ] Verify RED.
- [ ] Implement bounded structured diagnostics; distinguish received, decoded, handed-to-GPUI and compositor-presented states. Never label an unobservable state as presented.
- [ ] Add CLI read-only `diagnose` reporting when available without changing existing fields or requiring a running app.
- [ ] Run CLI tests and workspace tests; commit: `feat: report android stream performance`.

### Task 7: Align tools and skill with implemented API

**Files:**
- Modify: `/home/renan/.agents/skills/herdr-android/SKILL.md`
- Modify: `/home/renan/.local/share/herdr-tooling/skills/herdr-cli/SKILL.md` only if command/tool routing changes
- Test: `/home/renan/.local/share/herdr-tooling/tests/test_herdr_skills.py`

- [ ] Add failing doc-contract checks for source command names, serial targeting, no screenshot verification, session lifecycle and diagnostic names.
- [ ] Verify RED.
- [ ] Update only verified commands and safe flows; retain Orca versus Herdr distinction.
- [ ] Run skill and CLI tests; commit in the tooling repository only scoped files.

### Task 8: A/B tune and verify on QA AVD

**Files:**
- Read-only test harness and source mods; no user data or screenshots.
- Test: repeatable A/B results in the task report.

- [ ] Confirm exact serial and existing helper owner; do not attach a second viewer if an active Herdr owner cannot be safely paused.
- [ ] Recover Orca only through its supported CLI when runtime is available; attach the same QA AVD serial; never touch `emulator-5556`.
- [ ] Alternate Orca and Herdr blocks with same resolution, density, pane geometry, refresh and foreground workload; warm up, then run at least 50 trials per tap/swipe scenario.
- [ ] Report p50/p95 first-frame and touch-to-present only if both sides expose calibrated timestamps. Also report presented-frame interval, stale age, drops, CPU/RSS/GPU and bitrate; otherwise mark the exact metric inconclusive.
- [ ] Tune one variable at a time around 1280 px / 8 Mbps / source FPS. Keep only changes that improve p95/fluency without unacceptable image or resource regression; document any remaining parity gap.
- [ ] Run `cargo test --workspace`, `herdr-tooling` tests, `herdr-app check` for the source mod and `just api-update` compatibility; commit: `perf: tune android stream for low latency`.

## Review Focus

- Parser allocation boundary: prove no invalid size can allocate before validation in Task 2.
- H.264 reorder/backlog: prove no reference delta is silently dropped and resync reaches first decodable keyframe in Task 3.
- Process lifetime and serial ownership: prove disconnect, cancellation and restart cannot leak a process/forward or cross devices in Task 4.
- API conversion: prove RGBA byte-size overflow, malformed dimensions and absent host features fail explicitly in Tasks 1 and 3.
- Measurement validity: separate action ACK, decoded frame and actually presented frame in Task 6 and Task 8; claim only observed evidence.
