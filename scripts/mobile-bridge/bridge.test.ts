import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendRemoteRuntimeRequestOnSocket } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-socket.ts";
import { configureRemoteRuntimeE2EEV2HostLatch } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts";
import { PairingOfferSchema } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-relay-pairing-offer.ts";
import {
  EXCHANGE_PAIRING_TICKET_METHOD,
  PAIRING_TICKET_EXCHANGE_RUNTIME_CAPABILITY,
} from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/ticket-exchange-capability.ts";
import { normalizePairingBase64 } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-pairing-base64.ts";
import { startLoopbackMobileBridge, type LoopbackMobileBridge } from "./bridge.ts";

const bridges: LoopbackMobileBridge[] = [];
let latchDir = "";

beforeEach(() => {
  latchDir = mkdtempSync(join(tmpdir(), "herdr-mobile-bridge-latch-"));
  configureRemoteRuntimeE2EEV2HostLatch(latchDir);
});

afterEach(async () => {
  while (bridges.length > 0) {
    await bridges.pop()!.close();
  }
  configureRemoteRuntimeE2EEV2HostLatch(null);
  if (latchDir) {
    rmSync(latchDir, { recursive: true, force: true });
    latchDir = "";
  }
});

describe("loopback mobile bridge prototype", () => {
  it("issues valid PairingOffer v2 QR, enforces one-time exchange, rejects replay/expiry, and maps only read-only RPC", async () => {
    let nowMs = 1_700_000_000_000;
    const hcCalls: string[][] = [];
    const bridge = await startLoopbackMobileBridge({
      now: () => nowMs,
      ttlMs: 60_000,
      runHcReadOnly: async (args) => {
        hcCalls.push(args);
        return { spaces: [{ id: "sp-synth-1", name: "synthetic" }] };
      },
    });
    bridges.push(bridge);

    // QR is rendered only after loopback listener is bound.
    expect(bridge.endpoint).toMatch(/^ws:\/\/127\.0\.0\.1:\d+$/);
    expect(bridge.pairingUrl.startsWith("orca://pair?code=")).toBe(true);
    expect(bridge.qrSvg).toContain("<svg");

    const code = bridge.pairingUrl.slice("orca://pair?code=".length);
    const decoded = JSON.parse(Buffer.from(normalizePairingBase64(code), "base64").toString("utf8"));
    const offer = PairingOfferSchema.parse(decoded);
    expect(offer.scope).toBe("mobile");
    expect(offer.endpoint).toBe(bridge.endpoint);

    const connWithToken = (deviceToken: string) => ({
      endpoint: offer.endpoint,
      hostPublicKeyB64: offer.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    // Wrong token rejected.
    await expect(
      sendRemoteRuntimeRequestOnSocket(connWithToken("wrong-token"), "status.get", undefined, 5_000),
    ).rejects.toThrow();

    // Valid one-time token connects and reads status.get + read-only herdr.ls.
    const status = await sendRemoteRuntimeRequestOnSocket(
      connWithToken(offer.deviceToken),
      "status.get",
      undefined,
      5_000,
    );
    expect(status.ok).toBe(true);
    expect((status as any).result.deviceScope).toBe("mobile");
    expect((status as any).result.capabilities).toContain(PAIRING_TICKET_EXCHANGE_RUNTIME_CAPABILITY);

    const lsRes = await sendRemoteRuntimeRequestOnSocket(
      connWithToken(offer.deviceToken),
      "herdr.ls",
      undefined,
      5_000,
    );
    expect(lsRes.ok).toBe(true);
    expect((lsRes as any).result.spaces[0].id).toBe("sp-synth-1");
    expect(hcCalls).toEqual([["ls", "--json"]]);

    // Arbitrary/write CLI RPC must be rejected.
    const denied = await sendRemoteRuntimeRequestOnSocket(
      connWithToken(offer.deviceToken),
      "hc.run",
      { argv: ["rm", "-rf"] },
      5_000,
    );
    expect(denied.ok).toBe(false);
    expect((denied as any).error.code).toBe("method_not_allowed");

    // Exchange one-time ticket for per-device token; replay of original token must fail.
    const exchanged = await sendRemoteRuntimeRequestOnSocket(
      connWithToken(offer.deviceToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: "a".repeat(48) },
      5_000,
    );
    expect(exchanged.ok).toBe(true);
    expect((exchanged as any).result.variant).toBe("ticket-exchanged");

    // Replay with original one-time pairing token must fail.
    await expect(
      sendRemoteRuntimeRequestOnSocket(connWithToken(offer.deviceToken), "status.get", undefined, 5_000),
    ).rejects.toThrow();

    // Exchanged per-device token works.
    const status2 = await sendRemoteRuntimeRequestOnSocket(
      connWithToken("a".repeat(48)),
      "status.get",
      undefined,
      5_000,
    );
    expect(status2.ok).toBe(true);

    // Expired pairing token on a fresh bridge is rejected.
    const bridgeExp = await startLoopbackMobileBridge({
      now: () => nowMs,
      ttlMs: 1_000,
      runHcReadOnly: async () => ({ spaces: [] }),
    });
    bridges.push(bridgeExp);
    nowMs += 2_000;
    await expect(
      sendRemoteRuntimeRequestOnSocket(
        {
          endpoint: bridgeExp.endpoint,
          hostPublicKeyB64: bridgeExp.publicKeyB64,
          credential: { kind: "token", deviceToken: bridgeExp.oneTimeToken },
        },
        "status.get",
        undefined,
        5_000,
      ),
    ).rejects.toThrow();
  });
});
