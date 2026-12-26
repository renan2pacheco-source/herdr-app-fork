import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendRemoteRuntimeRequestOnSocket } from "./vendor-protocol/request-socket.mjs";
import { configureRemoteRuntimeE2EEV2HostLatch } from "./vendor-protocol/host-latch.mjs";
import { PairingOfferSchema } from "./vendor-protocol/pairing-offer.mjs";
import {
  DEFAULT_MOBILE_BRIDGE_CONFIG,
  EXCHANGE_PAIRING_TICKET_METHOD,
  PAIRING_TICKET_EXCHANGE_CAPABILITY,
  startLoopbackMobileBridge,
  startMobileBridge,
  validatePrivateWssEndpoint,
  type LoopbackMobileBridge,
} from "./bridge.ts";

const bridges: LoopbackMobileBridge[] = [];
const tempDirs: string[] = [];
let latchDir = "";

function normalizeBase64(input: string): string {
  const std = input.replace(/-/g, "+").replace(/_/g, "/");
  return std + "=".repeat((4 - (std.length % 4)) % 4);
}

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

beforeEach(() => {
  latchDir = makeTempDir("herdr-mobile-bridge-latch-");
  configureRemoteRuntimeE2EEV2HostLatch(latchDir);
});

afterEach(async () => {
  while (bridges.length > 0) {
    await bridges.pop()!.close();
  }
  configureRemoteRuntimeE2EEV2HostLatch(null);
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
  latchDir = "";
});

describe("mobile bridge opt-in, config, 0600 persistence & security", () => {
  it("exposes the current invite expiry after issuing an on-demand invite", async () => {
    const nowMs = 1_700_000_000_000;
    const bridge = await startLoopbackMobileBridge({
      issueOnStart: false,
      now: () => nowMs,
      ttlMs: 60_000,
      runHcReadOnly: async () => ({ spaces: [] }),
    });
    bridges.push(bridge);

    expect(bridge.expiresAt).toBe(0);
    const invite = await bridge.issueInvite();
    expect(invite.expiresAt).toBeGreaterThan(nowMs);
    expect(bridge.expiresAt).toBe(invite.expiresAt);
  });

  it("is disabled by default and validates private WSS/Tailscale endpoints strictly", async () => {
    expect(DEFAULT_MOBILE_BRIDGE_CONFIG.enabled).toBe(false);
    await expect(
      startMobileBridge(DEFAULT_MOBILE_BRIDGE_CONFIG, {
        runHcReadOnly: async () => ({ spaces: [] }),
      }),
    ).rejects.toThrow("bridge_disabled");

    // Valid private/Tailscale endpoints.
    expect(validatePrivateWssEndpoint("wss://desktop.tailnet.ts.net:8443/")).toBe(
      "wss://desktop.tailnet.ts.net:8443",
    );
    expect(validatePrivateWssEndpoint("wss://100.64.0.10:8443")).toBe("wss://100.64.0.10:8443");

    // Reject unencrypted ws://, wildcard bind, credentials, and public hosts.
    expect(() => validatePrivateWssEndpoint("ws://192.168.1.5:8443")).toThrow();
    expect(() => validatePrivateWssEndpoint("wss://0.0.0.0:8443")).toThrow();
    expect(() => validatePrivateWssEndpoint("wss://user:pass@desktop.ts.net:8443")).toThrow();
    expect(() => validatePrivateWssEndpoint("wss://example.com:8443")).toThrow();
  });

  it("persists 0600 identity/hashed devices across restart, clears QR on consume/expiry, and maps read-only RPC", async () => {
    let nowMs = 1_700_000_000_000;
    const stateDir = makeTempDir("herdr-mobile-state-");
    const qrSvgPath = join(stateDir, "qr.svg");
    const hcCalls: string[][] = [];
    const runHc = async (args: string[]) => {
      hcCalls.push(args);
      if (args[0] === "get") {
        return { address: args[2], state: "live" };
      }
      return { spaces: [{ id: "sp-synth-1", name: "synthetic" }] };
    };

    const bridge1 = await startMobileBridge(
      { enabled: true, mode: "loopback", stateDir },
      { now: () => nowMs, ttlMs: 60_000, qrSvgPath, runHcReadOnly: runHc },
    );
    bridges.push(bridge1);

    expect(existsSync(qrSvgPath)).toBe(true);
    expect(statSync(qrSvgPath).mode & 0o777).toBe(0o600);
    const stateFile = join(stateDir, "mobile-bridge-state.json");
    expect(statSync(stateFile).mode & 0o777).toBe(0o600);

    const code = bridge1.pairingUrl.slice("orca://pair?code=".length);
    const offer = PairingOfferSchema.parse(
      JSON.parse(Buffer.from(normalizeBase64(code), "base64").toString("utf8")),
    );

    const conn = (endpoint: string, deviceToken: string) => ({
      endpoint,
      hostPublicKeyB64: offer.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    // Invite-only socket cannot read herdr.ls or herdr.get before exchange.
    const lsBefore = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge1.endpoint, offer.deviceToken),
      "herdr.ls",
      undefined,
      5_000,
    );
    expect(lsBefore.ok).toBe(false);
    expect((lsBefore as any).error.code).toBe("ticket_exchange_required");

    // Exchange for dev1; QR file must be removed immediately and token never stored in plaintext.
    const dev1Token = "1".repeat(48);
    const ex1 = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge1.endpoint, offer.deviceToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: dev1Token },
      5_000,
    );
    expect(ex1.ok).toBe(true);
    const dev1Id = (ex1 as any).result.deviceId as string;
    expect(existsSync(qrSvgPath)).toBe(false);
    expect(readFileSync(stateFile, "utf8")).not.toContain(dev1Token);

    // Pair dev2 on second invite.
    const inv2 = await bridge1.issueInvite(60_000);
    expect(existsSync(qrSvgPath)).toBe(true);
    const dev2Token = "2".repeat(48);
    const ex2 = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge1.endpoint, inv2.oneTimeToken),
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: dev2Token },
      5_000,
    );
    expect(ex2.ok).toBe(true);
    const dev2Id = (ex2 as any).result.deviceId as string;
    expect(existsSync(qrSvgPath)).toBe(false);

    // Restart bridge on same stateDir: identity & both devices persist.
    await bridge1.close();
    bridges.pop();

    const bridge2 = await startMobileBridge(
      { enabled: true, mode: "loopback", stateDir },
      { now: () => nowMs, ttlMs: 60_000, qrSvgPath, runHcReadOnly: runHc },
    );
    bridges.push(bridge2);
    expect(bridge2.publicKeyB64).toBe(offer.publicKeyB64);
    expect(bridge2.listDevices()).toEqual([dev1Id, dev2Id]);

    const getRes = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge2.endpoint, dev1Token),
      "herdr.get",
      { terminal: "t-synth-1" },
      5_000,
    );
    expect(getRes.ok).toBe(true);
    expect((getRes as any).result.address).toBe("t-synth-1");
    expect(hcCalls).toEqual([["get", "--json", "t-synth-1"]]);

    // Invalid terminal id or non-allowlisted RPC rejected.
    const badGet = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge2.endpoint, dev1Token),
      "herdr.get",
      { terminal: "--help" },
      5_000,
    );
    expect(badGet.ok).toBe(false);
    expect((badGet as any).error.code).toBe("invalid_params");

    // Revoke dev1, restart again, verify dev1 stays rejected and dev2 still works.
    expect(bridge2.revokeDevice(dev1Id)).toBe(true);
    await bridge2.close();
    bridges.pop();

    const bridge3 = await startMobileBridge(
      { enabled: true, mode: "loopback", stateDir },
      { now: () => nowMs, ttlMs: 60_000, qrSvgPath, runHcReadOnly: runHc },
    );
    bridges.push(bridge3);
    await expect(
      sendRemoteRuntimeRequestOnSocket(conn(bridge3.endpoint, dev1Token), "herdr.ls", undefined, 5_000),
    ).rejects.toThrow();
    const lsDev2 = await sendRemoteRuntimeRequestOnSocket(
      conn(bridge3.endpoint, dev2Token),
      "herdr.ls",
      undefined,
      5_000,
    );
    expect(lsDev2.ok).toBe(true);

    // Expire invite and verify QR cleanup removes qr.svg.
    nowMs += 120_000;
    expect(bridge3.expireOrCleanupQrIfNeeded()).toBe(true);
    expect(existsSync(qrSvgPath)).toBe(false);
  });

  it("checks TTL at exchange time and rejects nextToken === invite", async () => {
    let nowMs = 1_700_000_000_000;
    const bridge = await startLoopbackMobileBridge({
      now: () => nowMs,
      ttlMs: 5_000,
      runHcReadOnly: async () => ({ spaces: [] }),
    });
    bridges.push(bridge);

    const conn = {
      endpoint: bridge.endpoint,
      hostPublicKeyB64: bridge.publicKeyB64,
      credential: { kind: "token" as const, deviceToken: bridge.oneTimeToken },
    };

    const status = await sendRemoteRuntimeRequestOnSocket(conn, "status.get", undefined, 5_000);
    expect(status.ok).toBe(true);
    expect((status as any).result.capabilities).toContain(PAIRING_TICKET_EXCHANGE_CAPABILITY);

    const same = await sendRemoteRuntimeRequestOnSocket(
      conn,
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: bridge.oneTimeToken },
      5_000,
    );
    expect(same.ok).toBe(false);
    expect((same as any).error.code).toBe("invalid_device_token");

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
