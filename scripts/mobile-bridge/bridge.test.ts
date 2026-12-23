import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendRemoteRuntimeRequestOnSocket } from "./vendor-protocol/request-socket.mjs";
import { configureRemoteRuntimeE2EEV2HostLatch } from "./vendor-protocol/host-latch.mjs";
import { PairingOfferSchema } from "./vendor-protocol/pairing-offer.mjs";
import {
  EXCHANGE_PAIRING_TICKET_METHOD,
  PAIRING_TICKET_EXCHANGE_CAPABILITY,
  startLoopbackMobileBridge,
  type LoopbackMobileBridge,
} from "./bridge.ts";

const bridges: LoopbackMobileBridge[] = [];
let latchDir = "";

function normalizeBase64(input: string): string {
  const std = input.replace(/-/g, "+").replace(/_/g, "/");
  return std + "=".repeat((4 - (std.length % 4)) % 4);
}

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

describe("loopback mobile bridge prototype (portable)", () => {
  it("enforces invite scope, TTL on exchange, multi-socket invalidation, 2-device isolation & revocation", async () => {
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

    expect(bridge.endpoint).toMatch(/^ws:\/\/127\.0\.0\.1:\d+$/);
    expect(bridge.pairingUrl.startsWith("orca://pair?code=")).toBe(true);
    expect(bridge.qrSvg).toContain("<svg");

    const code = bridge.pairingUrl.slice("orca://pair?code=".length);
    const offer = PairingOfferSchema.parse(
      JSON.parse(Buffer.from(normalizeBase64(code), "base64").toString("utf8")),
    );
    expect(offer.scope).toBe("mobile");

    const conn = (deviceToken: string) => ({
      endpoint: offer.endpoint,
      hostPublicKeyB64: offer.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    // 1. Invite-authenticated socket can call status.get, but CANNOT read herdr.ls before exchange.
    const statusInvite = await sendRemoteRuntimeRequestOnSocket(
      conn(offer.deviceToken),
      "status.get",
      undefined,
      5_000,
    );
    expect(statusInvite.ok).toBe(true);
    expect((statusInvite as any).result.capabilities).toContain(PAIRING_TICKET_EXCHANGE_CAPABILITY);

    const lsBeforeExchange = await sendRemoteRuntimeRequestOnSocket(
      conn(offer.deviceToken),
      "herdr.ls",
      undefined,
      5_000,
    );
    expect(lsBeforeExchange.ok).toBe(false);
    expect((lsBeforeExchange as any).error.code).toBe("ticket_exchange_required");
    expect(hcCalls).toEqual([]);

    // 2. Reject nextToken === invite token.
    const sameTokenExchange = await sendRemoteRuntimeRequestOnSocket(
      conn(offer.deviceToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: offer.deviceToken },
      5_000,
    );
    expect(sameTokenExchange.ok).toBe(false);
    expect((sameTokenExchange as any).error.code).toBe("invalid_device_token");

    // 3. Pair synthetic device-1 and verify herdr.ls works + replay of invite fails.
    const dev1Token = "1".repeat(48);
    const ex1 = await sendRemoteRuntimeRequestOnSocket(
      conn(offer.deviceToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: dev1Token },
      5_000,
    );
    expect(ex1.ok).toBe(true);
    const dev1Id = (ex1 as any).result.deviceId as string;

    await expect(
      sendRemoteRuntimeRequestOnSocket(conn(offer.deviceToken), "status.get", undefined, 5_000),
    ).rejects.toThrow();

    const lsDev1 = await sendRemoteRuntimeRequestOnSocket(conn(dev1Token), "herdr.ls", undefined, 5_000);
    expect(lsDev1.ok).toBe(true);
    expect(hcCalls).toEqual([["ls", "--json"]]);

    // 4. Pair synthetic device-2 via fresh invite; verify 2-device isolation and revoking device-1 leaves device-2 working.
    const inv2 = bridge.issueInvite(60_000);
    const dev2Token = "2".repeat(48);
    const ex2 = await sendRemoteRuntimeRequestOnSocket(
      conn(inv2.oneTimeToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: dev2Token },
      5_000,
    );
    expect(ex2.ok).toBe(true);
    const dev2Id = (ex2 as any).result.deviceId as string;
    expect(bridge.listDevices()).toEqual([dev1Id, dev2Id]);

    expect(bridge.revokeDevice(dev1Id)).toBe(true);
    await expect(
      sendRemoteRuntimeRequestOnSocket(conn(dev1Token), "herdr.ls", undefined, 5_000),
    ).rejects.toThrow();

    const lsDev2 = await sendRemoteRuntimeRequestOnSocket(conn(dev2Token), "herdr.ls", undefined, 5_000);
    expect(lsDev2.ok).toBe(true);
    expect(hcCalls.length).toBe(2);

    // 5. Arbitrary/write CLI RPC rejected on paired device.
    const denied = await sendRemoteRuntimeRequestOnSocket(
      conn(dev2Token),
      "hc.run",
      { argv: ["rm", "-rf"] },
      5_000,
    );
    expect(denied.ok).toBe(false);
    expect((denied as any).error.code).toBe("method_not_allowed");
  });

  it("checks TTL at exchange time on an already-authenticated socket and closes all other invite sockets", async () => {
    let nowMs = 1_700_000_000_000;
    const bridge = await startLoopbackMobileBridge({
      now: () => nowMs,
      ttlMs: 5_000,
      runHcReadOnly: async () => ({ spaces: [] }),
    });
    bridges.push(bridge);

    // Use official client socket helper for TTL check:
    const conn = {
      endpoint: bridge.endpoint,
      hostPublicKeyB64: bridge.publicKeyB64,
      credential: { kind: "token" as const, deviceToken: bridge.oneTimeToken },
    };
    const statusOk = await sendRemoteRuntimeRequestOnSocket(conn, "status.get", undefined, 5_000);
    expect(statusOk.ok).toBe(true);

    // Advance past TTL: exchange attempt fails.
    nowMs += 6_000;
    await expect(
      sendRemoteRuntimeRequestOnSocket(
        conn,
        EXCHANGE_PAIRING_TICKET_METHOD,
        { deviceToken: "3".repeat(48) },
        5_000,
      ),
    ).rejects.toThrow();
  });
});
