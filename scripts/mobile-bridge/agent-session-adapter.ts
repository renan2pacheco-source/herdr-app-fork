/**
 * Local stdio fixture adapter invoking the isolated Rust `herdr_core::agent_session`
 * domain via `crates/herdr-core/examples/agent_session_fixture_harness.rs` without
 * duplicating domain/auth logic in TypeScript.
 *
 * Scope limit: live `herdr-core` `server.rs` does not yet expose `agentSession.*`
 * over the `hc` socket; this adapter is strictly for offline sandbox/loopback
 * contract verification with synthetic fixtures and grants.
 */
import { createInterface } from "node:readline";
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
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

/**
 * Resolves the fixture binary from `AGENT_SESSION_FIXTURE_BIN` or builds it from
 * `HERDR_CORE_DIR` (default `/var/tmp/herdr-core-agent-session`) via Cargo example.
 */
export function ensureRustFixtureHarnessBin(): string {
  const explicit = process.env.AGENT_SESSION_FIXTURE_BIN;
  if (explicit && existsSync(explicit)) return explicit;

  const coreDir = process.env.HERDR_CORE_DIR ?? "/var/tmp/herdr-core-agent-session";
  const built = join(coreDir, "target/debug/examples/agent_session_fixture_harness");
  if (!existsSync(built)) {
    const res = spawnSync(
      "cargo",
      ["build", "--locked", "--example", "agent_session_fixture_harness"],
      { cwd: coreDir, stdio: "inherit" },
    );
    if (res.status !== 0 || !existsSync(built)) {
      throw new Error(`failed to build agent_session_fixture_harness in ${coreDir}`);
    }
  }
  return built;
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
      proc.stdin.end();
      proc.kill();
    },
  };
}
