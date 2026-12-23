# Mobile chat contract vs local bridge — gap and scoped plan

Status: read-only contract analysis + fake loopback test. **No runtime, Core (`src/hc.rs`),
launcher, Desktop install, profile or extension change.** Opt-in stays disabled by default;
no real send/exec, network, Tailscale, WSS endpoint or production QR.

## What the real Mobile client speaks

The paired app is an agent-session chat client. Over the E2EE v2 + device-token transport it
calls (see the Orca mobile worktree, `mobile/src/session/native-chat/agent-session/`):

- `agentSession.send` — mutation/envelope `{ sessionId, clientOperationId, expectedRuntimeFence, payloadFingerprint }`,
  result `accepted | refused | failed | unknown`.
- `agentSession.subscribe` / `agentSession.subscribeStatus` — streaming transcript/status.
- `agentSession.history`, `agentSession.sendRecorded`.

There are **no `herdr.ls` / `herdr.get` calls in the mobile app**; those are QA-only bridge methods.

## What the 9d03af5 bridge actually exposes

`scripts/mobile-bridge/bridge.ts` allowlist, after one-time invite + `pairing.exchangeTicket`:

- `status.get`, `pairing.exchangeTicket`.
- `herdr.ls` / `herdr.get` — fixed read-only `hc ls --json` / `hc get --json <terminalId>`
  (`hc-adapter.ts`); arbitrary CLI is rejected (`hc_adapter_forbidden_args`, `method_not_allowed`).
- One-time invite, per-device token hash persistence (`0600`), `revokeDevice` closing that
  device's sockets, loopback bind `127.0.0.1:0`, `enabled:false` default (`config.ts`).

`agentSession.*`, send and exec are unknown methods -> `method_not_allowed`. The `hc` Core is a
terminal/view/remote core (`ls`, `get`, events, relay); it has no agent-message/session domain.

## The concrete gap

1. No chat/`agentSession` handler or message source in the Bun bridge or in `hc`.
2. Authorization today is **paired-device + method allowlist**, not an explicit
   `deviceId + sessionId` grant. Any paired device can call the read-only `herdr.*` methods;
   there is no per-session grant table yet.
3. Real `send`/mailbox/exec are intentionally disabled; turning them on is a separate approval.

Closing chat therefore needs a scope decision. It is **not** a minimal local adapter without
either duplicating the Orca TypeScript host or changing the Rust Core.

## Scope options (decision required — do not implement without approval)

- **A. Thin read-only relay to an existing Orca TS runtime (preferred, no host duplication).**
  `vendor-protocol/` already vendors the Orca E2EE v2 / pairing / remote-runtime client
  (`sendRemoteRuntimeRequestOnSocket`, offer, host-latch). The Bun bridge would authorize and
  forward read-only `agentSession.subscribe/history` to an already-authorized Orca runtime, with
  explicit `deviceId + sessionId` grants, deny-by-default; `send` stays off. Requires the Orca
  host endpoint + auth, which are not provisioned here (no network/credentials in this task).
- **B. Add an agent/message domain to `hc` Core.** Rust/schema change (`src/hc.rs`,
  `hc.openrpc.json`, adapters). Explicitly out of scope for this task; needs its own approved plan.
- **C. Keep the QA terminal bridge only.** Mobile chat continues against the legacy Orca TS host,
  which is not the active Rust GPUI + Bun bridge product path.

## Target grant model (future, opt-in)

Key grants by `deviceId + sessionId` (and/or `terminalId`), default deny, persisted `0600`,
re-checked on every request and stream frame; revocation closes that device's sockets (the
`revokeDevice` path already does). `send`, mailbox and arbitrary exec require a separate explicit
opt-in/scope and remain disabled until approved.

## Evidence / limits

- Test: `bun test chat-contract-loopback.test.ts` — real E2EE v2 + ticket against the Bun bridge,
  injected fake `runHcReadOnly` (never spawned for chat), synthetic token/keys, in-memory state,
  loopback only. Proves `status.get` is authorized for a paired device while every chat/send/exec
  method is `method_not_allowed` with no `hc` call.
- Not real-device pairing: no Poco/phone, QR, relay/director, Tailscale, WSS, Desktop restart,
  install, publish or real credential/output. Core and installed Desktop are untouched.
