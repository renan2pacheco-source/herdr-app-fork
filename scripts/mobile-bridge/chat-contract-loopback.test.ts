import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendRemoteRuntimeRequestOnSocket } from "./vendor-protocol/request-socket.mjs";
import { configureRemoteRuntimeE2EEV2HostLatch } from "./vendor-protocol/host-latch.mjs";
import {
  EXCHANGE_PAIRING_TICKET_METHOD,
  startLoopbackMobileBridge,
  type LoopbackMobileBridge,
} from "./bridge.ts";

// Fake, disposable contract/authorization test for the Mobile chat gap.
// Loopback only: real E2EE v2 + one-time ticket against the real Bun bridge,
// but runHcReadOnly is an injected fake that must never run for chat methods.
// No send/exec is enabled, no network/Tailscale/QR file/real credential.

const DEV_TOKEN = "4".repeat(48);
const bridges: LoopbackMobileBridge[] = [];
const tempDirs: string[] = [];
let latchDir = "";

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

beforeEach(() => {
  latchDir = makeTempDir("herdr-chat-contract-latch-");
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

describe("mobile chat contract on the QA loopback bridge (deny-by-default)", () => {
  it("authorizes status for a paired device but denies every chat/send/exec method with no session grant", async () => {
    const hcCalls: string[][] = [];
    // Injected fake hc: records read-only calls. Chat/exec methods must never reach it.
    const runHcReadOnly = async (args: string[]): Promise<unknown> => {
      hcCalls.push(args);
      return { spaces: [{ id: "sp-synthetic", name: "synthetic" }] };
    };

    const bridge = await startLoopbackMobileBridge({
      ttlMs: 60_000,
      runHcReadOnly,
    });
    bridges.push(bridge);

    const conn = (deviceToken: string) => ({
      endpoint: bridge.endpoint,
      hostPublicKeyB64: bridge.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    // Pair the phone through the single-use invite ticket (real E2EE v2 handshake).
    const invite = conn(bridge.oneTimeToken);
    const exchange = await sendRemoteRuntimeRequestOnSocket(
      invite,
      EXCHANGE_PAIRING_TICKET_METHOD,
      { deviceToken: DEV_TOKEN },
      5_000,
    );
    expect(exchange.ok).toBe(true);
    expect((exchange as any).result.deviceId).toMatch(/^mobile-/);

    const device = conn(DEV_TOKEN);

    // Read-only status is part of the paired contract and must be authorized.
    const status = await sendRemoteRuntimeRequestOnSocket(device, "status.get", undefined, 5_000);
    expect(status.ok).toBe(true);

    // The real Mobile client is an agent-session chat client. None of these are
    // implemented/granted on the terminal-only hc bridge yet. Deny-by-default:
    // no agentSession handler, no send, no arbitrary exec, no session grant.
    const chatAndExecMethods = [
      "agentSession.send",
      "agentSession.history",
      "agentSession.subscribe",
      "agentSession.subscribeStatus",
      "herdr.send",
      "hc.exec",
      "system.run",
    ];

    for (const method of chatAndExecMethods) {
      const res = await sendRemoteRuntimeRequestOnSocket(
        device,
        method,
        { sessionId: "synthetic-session", envelope: { sessionId: "synthetic-session" } },
        5_000,
      );
      expect(res.ok).toBe(false);
      expect((res as any).error?.code).toBe("method_not_allowed");
    }

    // Chat/send/exec must never spawn or call the hc adapter.
    expect(hcCalls).toEqual([]);
  });
});
