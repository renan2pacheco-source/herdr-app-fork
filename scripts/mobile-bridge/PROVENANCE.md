# Mobile Bridge Dependencies & Protocol Provenance

## Pinned NPM Dependencies (`package.json` / `bun.lock`)
- `tweetnacl@1.0.3` — Unlicense (Curve25519 / XSalsa20-Poly1305)
- `ws@8.23.1` — MIT (WebSocket server/client)
- `qrcode@1.5.4` — MIT (Local SVG QR code generation)
- `zod@4.6.7` — MIT (Schema validation for `PairingOffer` v2)

## Bundled Official Protocol Modules (`vendor-protocol/*.mjs`)
Generated with `bun build --target=node --minify --external=tweetnacl --external=ws --external=zod --external=node:*` from the read-only Herdr Mobile integration reference (`stablyai/orca` / `herdr-mobile-integration-review`, Apache-2.0):
- `e2ee-channel.mjs`: `src/main/runtime/rpc/mobile/e2ee/e2ee-channel.ts` (official E2EE v2 server handshake & framing)
- `request-socket.mjs`: `src/shared/remote-runtime/requests/remote-runtime-request-socket.ts` (official client socket for verification)
- `pairing-offer.mjs`: `src/shared/remote-runtime/pairing/mobile-relay-pairing-offer.ts` (`PairingOfferSchema` v2)
- `host-latch.mjs`: `src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts` (v2 host latch store)
