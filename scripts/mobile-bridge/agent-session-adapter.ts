/**
 * Local stdio fixture adapter invoking the isolated Rust `herdr_core::agent_session`
 * domain (`b43c61b`) without duplicating domain/auth logic in TypeScript.
 *
 * Scope limit: live `herdr-core` `server.rs` does not yet expose `agentSession.*`
 * over the `hc` socket; this adapter is strictly for offline sandbox/loopback
 * contract verification with synthetic fixtures and grants.
 */
import { createInterface } from "node:readline";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentSessionReadOnlyMethod, AgentSessionRpcAdapter } from "./bridge.ts";

export interface RustAgentSessionFixtureClient extends AgentSessionRpcAdapter {
  grant: (deviceId: string, sessionId: string, scope: { readHistory: boolean; subscribe: boolean }) => Promise<void>;
  appendMessage: (
    sessionId: string,
    role: "user" | "assistant" | "system" | "tool",
    text: string,
    createdAtMs: number,
  ) => Promise<void>;
  close: () => Promise<void>;
}

export function createRustAgentSessionFixtureAdapter(harnessBin: string): RustAgentSessionFixtureClient {
  const proc: ChildProcessWithoutNullStreams = spawn(harnessBin, [], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const rl = createInterface({ input: proc.stdout });
  const pending: Array<(line: string) => void> = [];

  rl.on("line", (line) => {
    const next = pending.shift();
    if (next) next(line);
  });

  const sendCmd = (cmd: Record<string, unknown>): Promise<any> =>
    new Promise((resolve, reject) => {
      if (proc.killed || proc.exitCode !== null) {
        reject(new Error("rust agent_session fixture harness is not running"));
        return;
      }
      pending.push((line) => {
        try {
          resolve(JSON.parse(line));
        } catch (err) {
          reject(err);
        }
      });
      proc.stdin.write(`${JSON.stringify(cmd)}\n`);
    });

  return {
    async call(callerDeviceId: string, method: AgentSessionReadOnlyMethod, params: unknown) {
      return await sendCmd({ op: "rpc", caller_device_id: callerDeviceId, method, params });
    },
    async pollSubscription(callerDeviceId: string, sessionId: string) {
      return await sendCmd({ op: "poll", caller_device_id: callerDeviceId, session_id: sessionId });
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
      proc.stdin.end();
      proc.kill();
    },
  };
}
