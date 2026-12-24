/**
 * Restricted-access local Unix-socket IPC client for the isolated Core
 * `agent_session_ipc_daemon` example.
 *
 * Authenticates via `bridge_hello` using an ephemeral `bridge_secret` and maps
 * E2EE v2 `activeDeviceId` to `caller_device_id` in the trusted bridge envelope.
 * Never opens TCP ports, never reads real logs or live `Core`.
 */
import { createConnection, type Socket } from "node:net";
import { createInterface } from "node:readline";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AgentSessionReadOnlyMethod, AgentSessionRpcAdapter } from "./bridge.ts";

export interface CoreIpcSandboxClient extends AgentSessionRpcAdapter {
  grant: (deviceId: string, sessionId: string, scope: { readHistory: boolean; subscribe: boolean }) => Promise<void>;
  appendMessage: (
    sessionId: string,
    role: "user" | "assistant" | "system" | "tool",
    text: string,
    createdAtMs: number,
  ) => Promise<void>;
  close: () => Promise<void>;
}

export function ensureCoreIpcDaemonBin(): string {
  const explicit = process.env.AGENT_SESSION_IPC_DAEMON_BIN;
  if (explicit && existsSync(explicit)) return explicit;

  const coreDir = process.env.HERDR_CORE_DIR ?? "/var/tmp/herdr-core-agent-session";
  const built = join(coreDir, "target/debug/examples/agent_session_ipc_daemon");
  if (!existsSync(built)) {
    const res = spawnSync(
      "cargo",
      ["build", "--locked", "--example", "agent_session_ipc_daemon"],
      { cwd: coreDir, stdio: "inherit" },
    );
    if (res.status !== 0 || !existsSync(built)) {
      throw new Error(`failed to build agent_session_ipc_daemon in ${coreDir}`);
    }
  }
  return built;
}

export async function spawnSandboxCoreIpcDaemon(
  daemonBin: string,
  socketPath: string,
  bridgeSecret: string,
): Promise<{ proc: ChildProcess; stop: () => Promise<void> }> {
  const proc = spawn(daemonBin, ["--socket", socketPath, "--secret-env", "HERDR_AGENT_SESSION_IPC_SECRET"], {
    env: { ...process.env, HERDR_AGENT_SESSION_IPC_SECRET: bridgeSecret },
    stdio: ["ignore", "pipe", "inherit"],
  });

  await new Promise<void>((resolve, reject) => {
    const rl = createInterface({ input: proc.stdout! });
    const timer = setTimeout(() => {
      rl.close();
      reject(new Error("timeout waiting for agent_session_ipc_daemon readiness"));
    }, 5_000);
    rl.once("line", (line) => {
      clearTimeout(timer);
      rl.close();
      try {
        const msg = JSON.parse(line);
        if (msg.ready) resolve();
        else reject(new Error(`unexpected daemon line: ${line}`));
      } catch (err) {
        reject(err);
      }
    });
    proc.once("exit", (code) => {
      clearTimeout(timer);
      rl.close();
      reject(new Error(`agent_session_ipc_daemon exited early (${code})`));
    });
  });

  return {
    proc,
    async stop() {
      proc.kill("SIGINT");
      await new Promise<void>((resolve) => {
        if (proc.exitCode !== null) resolve();
        else proc.once("exit", () => resolve());
        setTimeout(() => {
          proc.kill("SIGKILL");
          resolve();
        }, 1_000);
      });
    },
  };
}

export async function connectCoreIpcAdapter(
  socketPath: string,
  bridgeSecret: string,
): Promise<CoreIpcSandboxClient> {
  const sock: Socket = createConnection({ path: socketPath });
  await new Promise<void>((resolve, reject) => {
    sock.once("connect", () => resolve());
    sock.once("error", reject);
  });

  const rl = createInterface({ input: sock });
  const pending = new Map<string, (msg: any) => void>();
  let seq = 0;

  rl.on("line", (line) => {
    if (!line.trim()) return;
    try {
      const msg = JSON.parse(line);
      const id = typeof msg.id === "string" ? msg.id : "";
      const fn = pending.get(id);
      if (fn) {
        pending.delete(id);
        fn(msg);
      }
    } catch {
      // ignore malformed lines
    }
  });

  const sendCmd = (cmd: Record<string, unknown>): Promise<any> =>
    new Promise((resolve, reject) => {
      if (sock.destroyed) {
        reject(new Error("unix ipc socket closed"));
        return;
      }
      const id = `ipc-${++seq}`;
      pending.set(id, resolve);
      sock.write(`${JSON.stringify({ id, ...cmd })}\n`);
    });

  const hello = await sendCmd({ op: "bridge_hello", bridge_secret: bridgeSecret });
  if (!hello.ok) {
    sock.destroy();
    throw new Error(`bridge_hello failed: ${hello.error?.code ?? "unknown"}`);
  }

  return {
    async call(callerDeviceId: string, method: AgentSessionReadOnlyMethod, params: unknown, subscriptionId?: string) {
      return await sendCmd({
        op: "rpc",
        caller_device_id: callerDeviceId,
        subscription_id: subscriptionId,
        method,
        params,
      });
    },
    async pollSubscription(callerDeviceId: string, sessionId: string, subscriptionId: string) {
      return await sendCmd({
        op: "poll",
        caller_device_id: callerDeviceId,
        subscription_id: subscriptionId,
        session_id: sessionId,
      });
    },
    async unsubscribe(subscriptionId: string) {
      await sendCmd({ op: "unsubscribe", subscription_id: subscriptionId });
    },
    async onDeviceRevoked(deviceId: string) {
      await sendCmd({ op: "revoke_device", device_id: deviceId });
    },
    async grant(deviceId, sessionId, scope) {
      const res = await sendCmd({
        op: "grant",
        device_id: deviceId,
        session_id: sessionId,
        read_history: scope.readHistory,
        subscribe: scope.subscribe,
      });
      if (!res.ok) throw new Error(res.error?.message ?? "grant failed");
    },
    async appendMessage(sessionId, role, text, createdAtMs) {
      const res = await sendCmd({
        op: "append_message",
        session_id: sessionId,
        role,
        text,
        created_at_ms: createdAtMs,
      });
      if (!res.ok) throw new Error(res.error?.message ?? "append failed");
    },
    async close() {
      rl.close();
      sock.end();
      sock.destroy();
    },
  };
}
