#!/usr/bin/env bun
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, connect as netConnect } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_MOBILE_BRIDGE_CONFIG,
  startMobileBridge,
  validateBridgeConfig,
  type MobileBridgeConfig,
} from "./bridge.ts";
import { createHcReadOnlyAdapter } from "./hc-adapter.ts";

function argVal(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function resolveSettingsPath(args: string[]): string {
  const explicit = argVal(args, "--settings");
  if (explicit) return explicit;
  const appHome = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
  return join(appHome, "settings.json");
}

function resolveStateDir(args: string[]): string {
  const explicit = argVal(args, "--state-dir");
  if (explicit) return explicit;
  if (process.env.HERDR_MOBILE_BRIDGE_STATE_DIR) return process.env.HERDR_MOBILE_BRIDGE_STATE_DIR;
  const xdg = process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  return join(xdg, "herdr-mobile-bridge");
}

export function loadMobileBridgeConfig(settingsPath: string, stateDir: string): MobileBridgeConfig {
  if (!existsSync(settingsPath)) {
    return { ...DEFAULT_MOBILE_BRIDGE_CONFIG, stateDir };
  }
  const raw = JSON.parse(readFileSync(settingsPath, "utf8"));
  const mb = raw?.mobile_bridge;
  if (!mb || typeof mb !== "object") {
    return { ...DEFAULT_MOBILE_BRIDGE_CONFIG, stateDir };
  }
  return {
    enabled: mb.enabled === true,
    mode: mb.mode === "private_wss" ? "private_wss" : mb.mode === "loopback" ? "loopback" : mb.mode,
    privateEndpoint: typeof mb.private_endpoint === "string" ? mb.private_endpoint : undefined,
    stateDir,
  };
}

function sendControl(sockPath: string, payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const client = netConnect(sockPath, () => {
      client.write(JSON.stringify(payload) + "\n");
    });
    let buf = "";
    client.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl !== -1) {
        client.end();
        try {
          resolve(JSON.parse(buf.slice(0, nl)));
        } catch (err) {
          reject(err);
        }
      }
    });
    client.on("error", reject);
  });
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function ensureSingleInstance(stateDir: string, sockPath: string, pidPath: string): Promise<string> {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  chmodSync(stateDir, 0o700);

  if (existsSync(sockPath)) {
    const alive = await sendControl(sockPath, { cmd: "status" })
      .then((res) => res?.running === true)
      .catch(() => false);
    if (alive) {
      throw new Error("already_running: mobile bridge daemon is already active in this state directory");
    }
  }
  if (existsSync(pidPath)) {
    const pid = Number(readFileSync(pidPath, "utf8").trim());
    if (isPidAlive(pid)) {
      throw new Error("already_running: mobile bridge pid is still alive");
    }
  }

  const lockPath = join(stateDir, "daemon.lock");
  let lockFd: number;
  try {
    lockFd = openSync(lockPath, "wx", 0o600);
  } catch (err: any) {
    if (err?.code === "EEXIST") {
      // Check if lock holder pid is still alive.
      const holderPid = Number(readFileSync(lockPath, "utf8").trim());
      if (isPidAlive(holderPid)) {
        throw new Error("already_running: concurrent bridge start in progress");
      }
      rmSync(lockPath, { force: true });
      lockFd = openSync(lockPath, "wx", 0o600);
    } else {
      throw err;
    }
  }
  writeFileSync(lockFd, String(process.pid));
  closeSync(lockFd);
  chmodSync(lockPath, 0o600);
  return lockPath;
}

async function runDaemon(stateDir: string, config: MobileBridgeConfig, localPort: number) {
  validateBridgeConfig(config);
  const qrPath = join(stateDir, "qr.svg");
  const metaPath = join(stateDir, "meta.json");
  const pidPath = join(stateDir, "bridge.pid");
  const sockPath = join(stateDir, "control.sock");

  const lockPath = await ensureSingleInstance(stateDir, sockPath, pidPath);
  rmSync(sockPath, { force: true });
  rmSync(qrPath, { force: true });

  const bridge = await startMobileBridge(config, {
    stateDir,
    qrSvgPath: qrPath,
    listenPort: localPort,
    issueOnStart: false,
    ttlMs: 5 * 60_000,
    runHcReadOnly: createHcReadOnlyAdapter(),
  });

  const writeMeta = () => {
    const active = bridge.hasActiveInvite();
    const meta: Record<string, unknown> = {
      running: true,
      mode: config.mode,
      qaLoopbackOnly: config.mode === "loopback",
      endpoint: bridge.endpoint,
      advertisedEndpoint: bridge.advertisedEndpoint,
      hasActiveInvite: active,
      inviteExpiresAt: active ? bridge.expiresAt : null,
      devicesCount: bridge.listDevices().length,
    };
    if (active && existsSync(qrPath)) {
      meta.qrPath = qrPath;
    }
    writeFileSync(metaPath, JSON.stringify(meta), { mode: 0o600 });
    chmodSync(metaPath, 0o600);
  };

  writeMeta();
  writeFileSync(pidPath, String(process.pid), { mode: 0o600 });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(timer);
    ctlServer.close();
    await bridge.close();
    rmSync(qrPath, { force: true });
    rmSync(metaPath, { force: true });
    rmSync(pidPath, { force: true });
    rmSync(sockPath, { force: true });
    rmSync(lockPath, { force: true });
    process.exit(0);
  };

  const ctlServer = createServer((socket) => {
    let buf = "";
    socket.on("data", async (chunk) => {
      buf += chunk.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl === -1) return;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      try {
        const req = JSON.parse(line);
        if (req.cmd === "status") {
          bridge.expireOrCleanupQrIfNeeded();
          writeMeta();
          socket.write(
            JSON.stringify({
              ok: true,
              running: true,
              mode: config.mode,
              endpoint: bridge.endpoint,
              advertisedEndpoint: bridge.advertisedEndpoint,
              hasActiveInvite: bridge.hasActiveInvite(),
              inviteExpiresAt: bridge.hasActiveInvite() ? bridge.expiresAt : null,
              devices: bridge.listDevices(),
            }) + "\n",
          );
        } else if (req.cmd === "pair") {
          const ttlMs = typeof req.ttlMs === "number" ? req.ttlMs : undefined;
          const inv = await bridge.issueInvite(ttlMs);
          writeMeta();
          // Never log or return oneTimeToken / pairingUrl over control socket; QR SVG is 0600 on disk.
          socket.write(
            JSON.stringify({
              ok: true,
              hasActiveInvite: true,
              inviteExpiresAt: inv.expiresAt,
              qrPath,
            }) + "\n",
          );
        } else if (req.cmd === "revoke") {
          const deviceId = typeof req.deviceId === "string" ? req.deviceId : "";
          const removed = bridge.revokeDevice(deviceId);
          writeMeta();
          socket.write(JSON.stringify({ ok: removed, deviceId }) + "\n");
        } else if (req.cmd === "stop") {
          socket.write(JSON.stringify({ ok: true }) + "\n");
          socket.end();
          await shutdown();
        } else {
          socket.write(JSON.stringify({ ok: false, error: "unknown_command" }) + "\n");
        }
      } catch (err) {
        socket.write(
          JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }) + "\n",
        );
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    ctlServer.once("error", reject);
    ctlServer.listen(sockPath, () => {
      chmodSync(sockPath, 0o600);
      resolve();
    });
  });

  const timer = setInterval(() => {
    if (bridge.expireOrCleanupQrIfNeeded()) {
      writeMeta();
    }
  }, 2_000);

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const cmd = args[0] || "status";
  const stateDir = resolveStateDir(args);
  const sockPath = join(stateDir, "control.sock");

  if (cmd === "start") {
    const settingsPath = resolveSettingsPath(args);
    const config = loadMobileBridgeConfig(settingsPath, stateDir);
    const portRaw = argVal(args, "--local-port");
    const localPort = portRaw ? Number(portRaw) : 0;
    if (!Number.isInteger(localPort) || localPort < 0 || localPort > 65535) {
      console.error(JSON.stringify({ ok: false, error: "invalid --local-port" }));
      process.exit(2);
    }
    try {
      await runDaemon(stateDir, config, localPort);
    } catch (err) {
      console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
      process.exit(1);
    }
  } else if (cmd === "pair") {
    const ttlRaw = argVal(args, "--ttl-ms");
    const ttlMs = ttlRaw ? Number(ttlRaw) : undefined;
    const res = await sendControl(sockPath, { cmd: "pair", ttlMs });
    console.log(JSON.stringify(res));
    process.exit(res.ok ? 0 : 1);
  } else if (cmd === "status") {
    if (!existsSync(sockPath)) {
      console.log(JSON.stringify({ ok: true, running: false }));
      process.exit(0);
    }
    const res = await sendControl(sockPath, { cmd: "status" });
    console.log(JSON.stringify(res));
    process.exit(res.ok ? 0 : 1);
  } else if (cmd === "revoke") {
    const deviceId = argVal(args, "--device");
    if (!deviceId) {
      console.error(JSON.stringify({ ok: false, error: "missing --device <id>" }));
      process.exit(2);
    }
    const res = await sendControl(sockPath, { cmd: "revoke", deviceId });
    console.log(JSON.stringify(res));
    process.exit(res.ok ? 0 : 1);
  } else if (cmd === "stop") {
    if (!existsSync(sockPath)) {
      console.log(JSON.stringify({ ok: true, running: false }));
      process.exit(0);
    }
    const res = await sendControl(sockPath, { cmd: "stop" });
    console.log(JSON.stringify(res));
    process.exit(res.ok ? 0 : 1);
  } else if (cmd === "check-tailscale") {
    const proc = Bun.spawnSync(["tailscale", "status", "--json"], {
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
    });
    if (proc.exitCode !== 0) {
      console.log(JSON.stringify({ ok: true, available: false }));
      process.exit(0);
    }
    const st = JSON.parse(new TextDecoder().decode(proc.stdout));
    console.log(
      JSON.stringify({
        ok: true,
        available: true,
        backendState: st.BackendState ?? null,
        hasDnsName: Boolean(st?.Self?.DNSName),
      }),
    );
  } else {
    console.error("usage: launcher.ts <start|pair|status|revoke|stop|check-tailscale> [options]");
    process.exit(2);
  }
}
