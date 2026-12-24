import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { createConnection } from "node:net";
import { createInterface } from "node:readline";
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
  connectCoreIpcAdapter,
  ensureCoreIpcDaemonBin,
  spawnSandboxCoreIpcDaemon,
} from "./agent-session-ipc-adapter.ts";

const TOKEN_A = "a".repeat(48);
const TOKEN_B = "b".repeat(48);
const BRIDGE_SECRET = "ephemeral-bridge-cap-secret-0123456789";

const bridges: LoopbackMobileBridge[] = [];
const tempDirs: string[] = [];
let latchDir = "";

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

beforeEach(() => {
  latchDir = makeTempDir("herdr-ipc-e2e-latch-");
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

describe("end-to-end local Unix-socket IPC + E2EE v2 bridge (sandbox only)", () => {
  test("authenticates bridge over 0600 unix socket, isolates prefixed IDs, handles concurrent revoke, and denies send/exec", async () => {
    const daemonBin = ensureCoreIpcDaemonBin();
    const ipcDir = makeTempDir("herdr-ipc-sock-");
    const socketPath = join(ipcDir, "agent-session.sock");
    const stateDir = makeTempDir("herdr-ipc-bridge-state-");

    const daemon = await spawnSandboxCoreIpcDaemon(daemonBin, socketPath, BRIDGE_SECRET);
    const ipcMode = statSync(socketPath).mode & 0o777;
    expect(ipcMode).toBe(0o600);

    const adapter = await connectCoreIpcAdapter(socketPath, BRIDGE_SECRET);

    let holdCall = false;
    let enteredHold!: () => void;
    let releaseHold!: () => void;
    const enteredHoldPromise = new Promise<void>((r) => {
      enteredHold = r;
    });
    const releaseHoldPromise = new Promise<void>((r) => {
      releaseHold = r;
    });

    const wrappedAdapter = {
      ...adapter,
      async call(callerDeviceId: string, method: any, params: unknown, subscriptionId?: string) {
        if (holdCall && method === "agentSession.history") {
          enteredHold();
          await releaseHoldPromise;
        }
        return await adapter.call(callerDeviceId, method, params, subscriptionId);
      },
    };

    const bridge = await startLoopbackMobileBridge({
      stateDir,
      ttlMs: 60_000,
      runHcReadOnly: async () => {
        throw new Error("hc must not be invoked");
      },
      agentSession: wrappedAdapter,
    });
    bridges.push(bridge);

    const conn = (deviceToken: string) => ({
      endpoint: bridge.endpoint,
      hostPublicKeyB64: bridge.publicKeyB64,
      credential: { kind: "token" as const, deviceToken },
    });

    try {
      // Direct unauthenticated Unix socket client must fail closed.
      const rawSock = createConnection({ path: socketPath });
      await new Promise<void>((resolve, reject) => {
        rawSock.once("connect", () => resolve());
        rawSock.once("error", reject);
      });
      const rawRl = createInterface({ input: rawSock });
      const unauthReply = await new Promise<any>((resolve) => {
        rawRl.once("line", (line) => resolve(JSON.parse(line)));
        rawSock.write(
          `${JSON.stringify({
            id: "u1",
            op: "rpc",
            caller_device_id: "spoofed",
            method: "agentSession.history",
            params: { session_id: "a", limit: 5 },
          })}\n`,
        );
      });
      rawRl.close();
      rawSock.destroy();
      expect(unauthReply.ok).toBe(false);
      expect(unauthReply.error.code).toBe("unauthorized_bridge");

      // Pair 2 E2EE v2 devices.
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

      const devA = conn(TOKEN_A);
      const devB = conn(TOKEN_B);

      // Default deny + grant for "a" only (prefix "ab" remains denied).
      const denied = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      expect(denied.ok).toBe(false);
      expect((denied as any).error.code).toBe("denied");

      await adapter.grant(devAId, "a", { readHistory: true, subscribe: true });
      await adapter.grant(devBId, "a", { readHistory: true, subscribe: true });

      const histA = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      expect(histA.ok).toBe(true);
      expect(((histA as any).result.messages as any[]).map((m) => m.text)).toEqual(["hello a", "reply a"]);

      const abDenied = await sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "ab", limit: 10 },
        5_000,
      );
      expect(abDenied.ok).toBe(false);
      expect((abDenied as any).error.code).toBe("denied");

      // Concurrent revoke of devA during in-flight IPC call without affecting devB.
      holdCall = true;
      const inFlight = sendRemoteRuntimeRequestOnSocket(
        devA,
        "agentSession.history",
        { session_id: "a", limit: 10 },
        5_000,
      );
      await enteredHoldPromise;
      expect(bridge.revokeDevice(devAId)).toBe(true);
      releaseHold();
      holdCall = false;
      await expect(inFlight).rejects.toThrow();

      const statusB = await sendRemoteRuntimeRequestOnSocket(
        devB,
        "agentSession.subscribeStatus",
        { session_id: "a" },
        5_000,
      );
      expect(statusB.ok).toBe(true);
      expect((statusB as any).result.status).toBe("working");

      // Send/exec/doc.* permanently denied.
      for (const method of ["agentSession.send", "machine.exec", "terminal.run", "doc.get"]) {
        const res = await sendRemoteRuntimeRequestOnSocket(devB, method, { session_id: "a" }, 5_000);
        expect(res.ok).toBe(false);
        expect((res as any).error.code).toBe("method_not_allowed");
      }
    } finally {
      releaseHold();
      await adapter.close();
      await daemon.stop();
    }
  });
});
