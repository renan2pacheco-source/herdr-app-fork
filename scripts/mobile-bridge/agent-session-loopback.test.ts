import { afterEach, beforeEach, describe, expect, test } from "bun:test";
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
import {
  createRustAgentSessionFixtureAdapter,
  ensureRustFixtureHarnessBin,
} from "./agent-session-adapter.ts";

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

describe("phase 3 mobile-bridge read-only agentSession (loopback + Rust fixture harness)", () => {
  test("enforces default-deny, exact ID isolation, authenticated identity, per-socket cursors, in-flight revocation races, and denies send/exec", async () => {
    const harnessBin = ensureRustFixtureHarnessBin();
    const stateDir = makeTempDir("herdr-phase3-state-");
    const baseAdapter = createRustAgentSessionFixtureAdapter(harnessBin);

    let holdCall = false;
    let enteredCallHold!: () => void;
    let releaseCallHold!: () => void;
    const enteredCallHoldPromise = new Promise<void>((r) => {
      enteredCallHold = r;
    });
    const releaseCallHoldPromise = new Promise<void>((r) => {
      releaseCallHold = r;
    });

    const adapter = {
      ...baseAdapter,
      async call(callerDeviceId: string, method: any, params: unknown, subscriptionId?: string) {
        if (holdCall && method === "agentSession.history") {
          enteredCallHold();
          await releaseCallHoldPromise;
        }
        return await baseAdapter.call(callerDeviceId, method, params, subscriptionId);
      },
    };

    const bridge = await startLoopbackMobileBridge({
      stateDir,
      ttlMs: 60_000,
      runHcReadOnly: async () => {
        throw new Error("hc must not be invoked for agentSession");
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
      await baseAdapter.grant(devAId, "a", { readHistory: true, subscribe: true });
      await baseAdapter.grant(devBId, "a", { readHistory: true, subscribe: true });

      const histA = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      expect(histA.ok).toBe(true);
      expect(((histA as any).result.messages as any[]).map((m) => m.text)).toEqual(["hello a", "reply a"]);

      const prefixDenied = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "ab", limit: 10 },
        5_000,
      );
      expect(prefixDenied.ok).toBe(false);
      expect((prefixDenied as any).error.code).toBe("denied");

      // 3. Spoofed device_id in client JSON params is rejected.
      const spoof = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10, device_id: devBId },
        5_000,
      );
      expect(spoof.ok).toBe(false);
      expect((spoof as any).error.code).toBe("invalid_params");

      // 4. Multiple per-socket subscriptions on devB have independent cursors & per-socket cleanup.
      const subB1 = await baseAdapter.call(devBId, "agentSession.subscribe", { session_id: "a", after_seq: 4 }, "sock1:a");
      const subB2 = await baseAdapter.call(devBId, "agentSession.subscribe", { session_id: "a", after_seq: 4 }, "sock2:a");
      expect(subB1.ok && subB2.ok).toBe(true);

      await baseAdapter.appendMessage("ab", "assistant", "only ab", 2000);
      await baseAdapter.appendMessage("a", "tool", "private tool", 2001);
      await baseAdapter.appendMessage("a", "assistant", "live turn a", 2002);

      const pollB1 = await baseAdapter.pollSubscription!(devBId, "a", "sock1:a");
      expect(pollB1.ok).toBe(true);
      if (pollB1.ok) {
        expect(pollB1.events.length).toBe(1);
        expect((pollB1.events[0] as any).message.text).toBe("live turn a");
      }
      // Closing sock1 must not affect sock2's independent cursor.
      await baseAdapter.unsubscribe!("sock1:a");
      const pollB2 = await baseAdapter.pollSubscription!(devBId, "a", "sock2:a");
      expect(pollB2.ok).toBe(true);
      if (pollB2.ok) {
        expect(pollB2.events.length).toBe(1);
        expect((pollB2.events[0] as any).message.text).toBe("live turn a");
      }

      // 5. Revoke devA while `await agentSession.call` is in-flight -> no late reply, socket closes 4003.
      holdCall = true;
      const inFlightCall = sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      await enteredCallHoldPromise;
      expect(bridge.revokeDevice(devAId)).toBe(true);
      releaseCallHold();
      holdCall = false;
      await expect(inFlightCall).rejects.toThrow();

      // Reconnect attempt for revoked devA fails closed.
      await expect(
        sendRemoteRuntimeRequestOnSocket(
          devA,
          "agentSession.history",
          { session_id: "a", limit: 10 },
          2_000,
        ),
      ).rejects.toThrow();

      // 6. devB reconnect/status continues unaffected + serialized pushAgentSessionEvents works.
      await bridge.pushAgentSessionEvents();
      const statusB = await sendRemoteRuntimeRequestOnSocket(
        devB,
        "agentSession.subscribeStatus",
        { session_id: "a" },
        5_000,
      );
      expect(statusB.ok).toBe(true);
      expect((statusB as any).result.status).toBe("working");

      // 7. Send/exec/doc.* permanently denied.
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
      releaseCallHold();
      await baseAdapter.close();
    }
  });
});
