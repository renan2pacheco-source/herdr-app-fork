import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendRemoteRuntimeRequestOnSocket } from "./vendor-protocol/request-socket.mjs";
import { configureRemoteRuntimeE2EEV2HostLatch } from "./vendor-protocol/host-latch.mjs";
import {
  EXCHANGE_PAIRING_TICKET_METHOD,
  startLoopbackMobileBridge,
  type LoopbackMobileBridge,
} from "./bridge.ts";
import { createRustAgentSessionFixtureAdapter } from "./agent-session-adapter.ts";

const DEFAULT_HARNESS_BIN = "/var/tmp/herdr-core-agent-session/target/debug/agent-session-fixture-harness";
const TOKEN_A = "a".repeat(48);
const TOKEN_B = "b".repeat(48);

const bridges: LoopbackMobileBridge[] = [];
const tempDirs: string[] = [];
let latchDir = "";

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

beforeEach(() => {
  latchDir = makeTempDir("herdr-phase3-latch-");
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

describe("phase 3 mobile-bridge read-only agentSession (loopback + Rust b43c61b harness)", () => {
  test("enforces default-deny, exact ID isolation, authenticated identity, active revocation, and denies send/exec", async () => {
    const harnessBin = process.env.AGENT_SESSION_FIXTURE_BIN ?? DEFAULT_HARNESS_BIN;
    expect(existsSync(harnessBin)).toBe(true);

    const stateDir = makeTempDir("herdr-phase3-state-");
    const adapter = createRustAgentSessionFixtureAdapter(harnessBin);
    let releaseHold!: () => void;
    let enteredHold!: () => void;
    const holdPromise = new Promise<void>((resolve) => {
      releaseHold = resolve;
    });
    const enteredHoldPromise = new Promise<void>((resolve) => {
      enteredHold = resolve;
    });

    const bridge = await startLoopbackMobileBridge({
      stateDir,
      ttlMs: 60_000,
      runHcReadOnly: async () => {
        enteredHold();
        await holdPromise;
        return { spaces: [] };
      },
      agentSession: adapter,
    });
    bridges.push(bridge);

    const conn = (deviceToken: string) => ({
      endpoint: bridge.endpoint,
      hostPublicKeyB64: bridge.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    try {
      // Pair devA and devB through one-time invites over real E2EE v2.
      const exA = await sendRemoteRuntimeRequestOnSocket(
        conn(bridge.oneTimeToken),
        EXCHANGE_PAIRING_TICKET_METHOD,
        { deviceToken: TOKEN_A },
        5_000,
      );
      expect(exA.ok).toBe(true);
      const devAId = (exA as any).result.deviceId as string;

      const invB = await bridge.issueInvite(60_000);
      const exB = await sendRemoteRuntimeRequestOnSocket(
        conn(invB.oneTimeToken),
        EXCHANGE_PAIRING_TICKET_METHOD,
        { deviceToken: TOKEN_B },
        5_000,
      );
      expect(exB.ok).toBe(true);
      const devBId = (exB as any).result.deviceId as string;
      expect(devAId).not.toBe(devBId);

      const devA = conn(TOKEN_A);
      const devB = conn(TOKEN_B);

      // 1. Default deny before explicit (deviceId, sessionId) grant.
      const deniedInitial = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      expect(deniedInitial.ok).toBe(false);
      expect((deniedInitial as any).error.code).toBe("denied");

      // 2. Grant (devA, "a") and (devB, "a"); prefix session "ab" stays denied.
      await adapter.grant(devAId, "a", { readHistory: true, subscribe: true });
      await adapter.grant(devBId, "a", { readHistory: true, subscribe: true });

      const histA = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      expect(histA.ok).toBe(true);
      const msgsA = (histA as any).result.messages;
      expect(msgsA.map((m: any) => m.text)).toEqual(["hello a", "reply a"]);
      expect(msgsA.every((m: any) => m.role === "user" || m.role === "assistant")).toBe(true);

      const prefixDenied = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "ab", limit: 10 },
        5_000,
      );
      expect(prefixDenied.ok).toBe(false);
      expect((prefixDenied as any).error.code).toBe("denied");

      // 3. Spoofed device_id in client JSON params is rejected by Rust deny_unknown_fields.
      const spoof = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10, device_id: devBId },
        5_000,
      );
      expect(spoof.ok).toBe(false);
      expect((spoof as any).error.code).toBe("invalid_params");

      // 4. Open subscription on "a": delivers only public events for "a", never "ab" or tool/system.
      const sub = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.subscribe",
        { session_id: "a", after_seq: 4 },
        5_000,
      );
      expect(sub.ok).toBe(true);

      await adapter.appendMessage("ab", "assistant", "only ab", 2000);
      await adapter.appendMessage("a", "tool", "private tool", 2001);
      await adapter.appendMessage("a", "assistant", "live turn a", 2002);

      const polled = await adapter.pollSubscription!(devAId, "a");
      expect(polled.ok).toBe(true);
      if (polled.ok) {
        expect(polled.events.length).toBe(1);
        expect((polled.events[0] as any).session_id).toBe("a");
        expect((polled.events[0] as any).message.text).toBe("live turn a");
      }

      // 5. Revoke devA while an E2EE v2 connection & Rust subscription are open -> fails closed, devB unaffected.
      const inFlight = sendRemoteRuntimeRequestOnSocket(devA, "herdr.ls", undefined, 5_000);
      await enteredHoldPromise;
      expect(bridge.revokeDevice(devAId)).toBe(true);
      releaseHold();
      await expect(inFlight).rejects.toThrow();

      const polledAfterRevoke = await adapter.pollSubscription!(devAId, "a");
      expect(polledAfterRevoke.ok).toBe(false);
      if (!polledAfterRevoke.ok) {
        expect(polledAfterRevoke.error.code).toBe("revoked");
      }

      await expect(
        sendRemoteRuntimeRequestOnSocket(
          devA,
          "agentSession.history",
          { session_id: "a", limit: 10 },
          2_000,
        ),
      ).rejects.toThrow();

      const statusB = await sendRemoteRuntimeRequestOnSocket(
        devB,
        "agentSession.subscribeStatus",
        { session_id: "a" },
        5_000,
      );
      expect(statusB.ok).toBe(true);
      expect((statusB as any).result.status).toBe("working");

      // 6. Send/exec/doc.* permanently denied.
      for (const method of [
        "agentSession.send",
        "agentSession.sendRecorded",
        "machine.exec",
        "terminal.run",
        "doc.get",
        "doc.set",
      ]) {
        const res = await sendRemoteRuntimeRequestOnSocket(
          devB,
          method,
          { session_id: "a" },
          5_000,
        );
        expect(res.ok).toBe(false);
        expect((res as any).error.code).toBe("method_not_allowed");
      }
    } finally {
      releaseHold();
      await adapter.close();
    }
  });
});
