# Herdr Android video parity — design

## Intent

Bring the Herdr Android simulator's streaming response, motion fluency, and
image quality toward the Orca desktop emulator pane. Orca `1.4.287` is the
behavioral/performance reference; this Herdr Rust fork is the implementation
target. Do not copy or vendor the installed `herdr-sim` mod.

## Current evidence

- Orca `1.4.287` starts scrcpy server `2.4`, H.264, control enabled, 1280 px
  maximum size by default, and WebCodecs `VideoDecoder` with
  `optimizeForLatency`; its decoded frame is drawn directly to a canvas.
- Herdr fork accepts encoded PNG/JPEG `imageData` only. The QuickJS boundary
  copies the `Uint8Array`; GPUI then decodes encoded images. No H.264 frame
  decoder or live video-frame surface exists in the fork.
- The locally installed mod is not in the fork. It uses Emulator gRPC PNG for
  AVD and scrcpy → V4L2 → FFmpeg → JPEG for USB. It is diagnostic evidence
  only, not implementation source or a file template.
- Baseline `cargo test --workspace --no-fail-fast`: 749 passed, 1 ignored;
  existing vendored QuickJS warnings. Four unrelated untracked files remain
  in `defaults/mods/orchestrate*`; preserve them.
- AVD QA `Fokus_Student_QA_20261202` is `emulator-5554`; `Fokus_Lite` is
  `emulator-5556` and out of bounds. The QA AVD currently has a Herdr stream
  helper, so do not attach a second stream until its owner is established.
- Orca CLI version is `1.4.287`. Starting Orca yielded a reachable runtime
  once, then status became `stale_bootstrap`; no Orca performance numbers are
  yet available. Do not invent an A/B result.

## Approaches

1. **Copy/adapt the installed JavaScript mod.** Rejected: it is not the desired
   product architecture and user explicitly set Orca, not that mod, as the
   reference.
2. **Keep PNG/JPEG and tune caps.** Rejected as the destination: it retains
   image encode/decode and cannot match Orca's H.264 real-time path.
3. **Add a native Rust H.264 frame path in the fork (selected).** Parse a
   bounded scrcpy H.264 stream, decode off the UI thread using available
   host acceleration with a portable fallback, and present decoded frames
   through a GPUI-native image-frame API. Preserve the existing static image
   API and compatibility. Keep the implementation opt-in until A/B and
   fallback tests pass.

## Goals

- Bound queues and memory; favor the newest decodable frame without dropping
  H.264 reference frames; resynchronize on a keyframe after decoder overload.
- Keep decode and I/O off the GPUI render thread.
- Use Orca-equivalent initial capture constraints (1280-pixel maximum, 8 Mbps
  video, no imposed FPS cap) as a comparison point, then tune only from
  measurements.
- Reuse the same serial-scoped scrcpy session for video and live input where
  possible; never replay an uncertain gesture through a fallback.
- Add host capability reporting, frame-age/cadence/drop counters, first-frame
  readiness, and diagnosable fallback states.
- Test AVD QA with CLI, ADB, AX, logs and counters only; never capture or inspect
  screenshots. Keep `Fokus_Lite` untouched.
- Align `herdr-tooling` CLI/tools and the Android skill with the implemented
  capability and safe operation.

## Non-goals

- Copying the installed mod or importing Orca source files.
- Claiming exact pixel-perceptual or latency parity without paired measurements.
- Changing shared branches, publishing, or replacing/stopping the user's
  active Herdr or Orca installations.
- Replacing existing `imageData` behavior or raising its size limits globally.

## Technical decisions

- Rust remains the implementation language for the native path.
- H.264 protocol framing, metadata, timestamps, keyframes and configuration
  packets are handled in a bounded parser with unit tests.
- GPUI receives native decoded pixel frames, not one PNG/JPEG `Image` per
  video frame. Decoding and frame conversion are asynchronous; render only
  the newest ready frame.
- Start with Orca's 1280 px / 8 Mbps / uncapped FPS profile for comparable
  tests. Preserve device-reported FPS and resolution; do not upscale source.
- Hardware decode is capability-probed. If no supported decoder is present,
  report a clear fallback; retain the existing PNG path rather than making
  the application fail to launch.
- Public `gpui-kit` declarations remain compatibility-checked with
  `just api-update`; never bless/release or raise `api/released/` in this task.
- Existing commands and JSON outputs are backward compatible; extend only
  diagnostics/optional flags.

## Acceptance

1. Unit/integration tests cover split/coalesced H.264 packets, invalid/oversize
   metadata, keyframe resync, bounded decoder queues, rotation, disconnect,
   first-frame readiness, stale callbacks, and no duplicate touch delivery.
2. Existing `cargo test --workspace`, CLI tests, mod checks, and API
   compatibility checks pass.
3. A/B on the same QA AVD and identical pane dimensions compares Orca vs
   Herdr p50/p95 first-frame, touch-to-present, presented-frame intervals,
   frame age, drops, CPU/RSS/GPU and received bitrate. Run alternating blocks,
   at least 50 trials per scenario, and report missing presentation telemetry
   as unmeasured. No screenshots.
4. Do not claim full parity if presentation cannot be correlated in both
   applications or the QA runtime is unavailable.

## Implementation ordering

Prove GPUI's dynamic frame surface first, then protocol parsing/decoder,
native session lifecycle and control, thin source mod/tools, and finally
measured tuning. If the native decoder/surface cannot meet correctness or
performance gates, keep the code opt-in and report the exact blocker instead
of silently downgrading.
