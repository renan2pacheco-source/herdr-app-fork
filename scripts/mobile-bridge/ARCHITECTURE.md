# Herdr Desktop → Mobile Bridge Architecture (QA Loopback → Future Phone Endpoint)

## Current Scope (QA Loopback Prototype)
- **Listener:** Dedicated Node/Bun process (`scripts/mobile-bridge/bridge.ts`) bound strictly to `127.0.0.1:0` (loopback only).
- **Protocol & Crypto:** Reuses the official Mobile fork E2EE v2 (`E2EEChannel` / Curve25519 + XSalsa20-Poly1305 / AES-256-GCM) and `PairingOffer` v2 (`orca://pair?code=<base64url>`). No custom crypto.
- **One-Time Invite & Isolation:**
  - Single-use pairing token (`oneTimeToken`) with bounded TTL (`<= 10m`), checked at both handshake and `pairing.exchangeTicket`.
  - Invite-only connections can call `status.get` and `pairing.exchangeTicket` only; `herdr.ls` is blocked until ticket exchange succeeds.
  - Exchanging the ticket rejects `nextToken === oneTimeToken`, registers a per-device token (`deviceId`), and closes all other invite-authenticated sockets.
  - `revokeDevice(deviceId)` invalidates that device's token and closes its active sockets without affecting other paired devices.
- **RPC Allowlist:** Only `status.get`, `pairing.exchangeTicket`, and read-only `herdr.ls` (fixed `["ls", "--json"]`, synthetic in QA) are exposed. Arbitrary CLI execution is rejected (`method_not_allowed`).

## Future Secure Phone Endpoint (Production Path)
1. **Transport Reachability (No Raw Unencrypted LAN):**
   - Expose the dedicated bridge over a private overlay (Tailscale / WireGuard IP) or TLS/WSS (`wss://`) with pinned server identity (`publicKeyB64`) — never bind `0.0.0.0` unauthenticated on untrusted LAN.
2. **Persistent Host Identity & Credential Store:**
   - Persist the host Curve25519 keypair and paired `deviceId` -> token-hash records in the user's private Herdr state (`0600` / OS keyring), never in logs or mod props.
3. **Scoped `hc` Bridge Adapter:**
   - Connect the dedicated bridge process to `hc connect` over the local Unix socket using a strict capability-checked RPC adapter (start read-only: `ls`, `get`, `read`; require explicit user opt-in/scope for `send` or `mailbox`).
4. **Desktop UI Lifecycle:**
   - Desktop renders the QR SVG only after the bridge confirms a bound reachable endpoint and active invite TTL, and automatically clears the QR on expiry, consumption, or bridge stop.
