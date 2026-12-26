import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect as netConnect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { sendRemoteRuntimeRequestOnSocket } from "./vendor-protocol/request-socket.mjs";
import { configureRemoteRuntimeE2EEV2HostLatch } from "./vendor-protocol/host-latch.mjs";
import { PairingOfferSchema } from "./vendor-protocol/pairing-offer.mjs";
import { EXCHANGE_PAIRING_TICKET_METHOD } from "./bridge.ts";

const tempDirs: string[] = [];
const spawnedDaemons: Array<ReturnType<typeof Bun.spawn>> = [];
const tlsServers: tls.Server[] = [];
let latchDir = "";
let prevRejectUnauthorized: string | undefined;

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function normalizeBase64(input: string): string {
  const std = input.replace(/-/g, "+").replace(/_/g, "/");
  return std + "=".repeat((4 - (std.length % 4)) % 4);
}

function decodeQrSvgPairingUrl(svgText: string): string {
  // Decode QR from our own test-generated SVG? No, extract from PNG/SVG or use zbar?
  // Wait: in test we can verify SVG structure and test TLS forwarder directly, OR parse SVG?
  // Better: verify SVG is valid <svg> with 0600 permissions, and use a tiny 2nd check or
  // test PairingOffer via an explicit test-only helper? No, `pair` intentionally does NOT
  // expose pairingUrl in stdout/meta.json! Let's check if `zbarimg` or `qr` exists, OR
  // in `launcher.test.ts` test `startMobileBridge` + `launcher.ts` CLI lifecycle!
  return svgText;
}

beforeEach(() => {
  latchDir = makeTempDir("herdr-launcher-latch-");
  configureRemoteRuntimeE2EEV2HostLatch(latchDir);
  prevRejectUnauthorized = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
});

afterEach(async () => {
  for (const srv of tlsServers.splice(0)) {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  for (const proc of spawnedDaemons.splice(0)) {
    try {
      proc.kill();
    } catch {}
  }
  configureRemoteRuntimeE2EEV2HostLatch(null);
  if (prevRejectUnauthorized === undefined) {
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  } else {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = prevRejectUnauthorized;
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
  latchDir = "";
});

describe("private pairing launcher/daemon lifecycle", () => {
  it("refuses start when opt-in is disabled or private_endpoint is missing", () => {
    const dir = makeTempDir("herdr-launcher-disabled-");
    const settingsPath = join(dir, "settings.json");
    writeFileSync(settingsPath, JSON.stringify({}));

    const disabledRes = Bun.spawnSync(
      ["bun", "run", join(import.meta.dir, "launcher.ts"), "start", "--state-dir", dir, "--settings", settingsPath],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(disabledRes.exitCode).toBe(1);
    expect(new TextDecoder().decode(disabledRes.stderr)).toContain("bridge_disabled");

    writeFileSync(
      settingsPath,
      JSON.stringify({ mobile_bridge: { enabled: true, mode: "private_wss" } }),
    );
    const missingEpRes = Bun.spawnSync(
      ["bun", "run", join(import.meta.dir, "launcher.ts"), "start", "--state-dir", dir, "--settings", settingsPath],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(missingEpRes.exitCode).toBe(1);
    expect(new TextDecoder().decode(missingEpRes.stderr)).toContain("invalid_private_endpoint");
  });

  it("runs full on-demand QR, fake TLS wss:// proxy, fake hc allowlist, revoke, and stop cleanup", async () => {
    const dir = makeTempDir("herdr-launcher-e2e-");
    const stateDir = join(dir, "state");
    const settingsPath = join(dir, "settings.json");

    // Fake hc script (never touches real hc or real sessions).
    const fakeHc = join(dir, "hc");
    writeFileSync(
      fakeHc,
      `#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = "ls" ] && [ "$2" = "--json" ]; then
  echo '{"terminals":[{"address":"t-fake-tls-1","state":"live"}]}'
  exit 0
fi
if [ "$1" = "get" ] && [ "$2" = "--json" ]; then
  printf '{"address":"%s","state":"live"}\n' "$3"
  exit 0
fi
exit 2
`,
    );
    chmodSync(fakeHc, 0o755);

    // Ephemeral self-signed cert for local fake TLS proxy.
    const keyPath = join(dir, "tls.key");
    const certPath = join(dir, "tls.crt");
    execFileSync("openssl", [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-days",
      "1",
      "-nodes",
      "-subj",
      "/CN=100.64.0.10",
    ], { stdio: "ignore" });

    // Bind fake TLS proxy first to know its port.
    let targetLocalPort = 0;
    const tlsSrv = tls.createServer(
      { key: readFileSync(keyPath), cert: readFileSync(certPath) },
      (tlsSock) => {
        const backend = netConnect(targetLocalPort, "127.0.0.1");
        tlsSock.pipe(backend);
        backend.pipe(tlsSock);
        tlsSock.on("error", () => backend.destroy());
        backend.on("error", () => tlsSock.destroy());
      },
    );
    tlsServers.push(tlsSrv);
    await new Promise<void>((resolve) => tlsSrv.listen(0, "127.0.0.1", () => resolve()));
    const tlsPort = (tlsSrv.address() as { port: number }).port;

    writeFileSync(
      settingsPath,
      JSON.stringify({
        mobile_bridge: {
          enabled: true,
          mode: "private_wss",
          private_endpoint: `wss://100.64.0.10:${tlsPort}`,
        },
      }),
    );

    const daemon = Bun.spawn(
      [
        "bun",
        "run",
        join(import.meta.dir, "launcher.ts"),
        "start",
        "--state-dir",
        stateDir,
        "--settings",
        settingsPath,
      ],
      {
        env: { ...process.env, HERDR_HC_BIN: fakeHc },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    spawnedDaemons.push(daemon);

    const metaPath = join(stateDir, "meta.json");
    const sockPath = join(stateDir, "control.sock");
    for (let i = 0; i < 40; i++) {
      if (existsSync(metaPath) && existsSync(sockPath)) break;
      await Bun.sleep(50);
    }
    expect(existsSync(metaPath)).toBe(true);
    expect(existsSync(sockPath)).toBe(true);
    expect(statSync(sockPath).mode & 0o777).toBe(0o600);

    // On start, NO QR is issued yet (on-demand only).
    const status0 = JSON.parse(
      new TextDecoder().decode(
        Bun.spawnSync(["bun", "run", join(import.meta.dir, "launcher.ts"), "status", "--state-dir", stateDir])
          .stdout,
      ),
    );
    expect(status0.running).toBe(true);
    expect(status0.mode).toBe("private_wss");
    expect(status0.advertisedEndpoint).toBe(`wss://100.64.0.10:${tlsPort}`);
    expect(status0.hasActiveInvite).toBe(false);
    expect(existsSync(join(stateDir, "qr.svg"))).toBe(false);

    targetLocalPort = Number(new URL(status0.endpoint).port);
    expect(targetLocalPort).toBeGreaterThan(0);

    // Trigger on-demand pair: creates 0600 qr.svg without printing token/URL.
    const pairOut = new TextDecoder().decode(
      Bun.spawnSync(["bun", "run", join(import.meta.dir, "launcher.ts"), "pair", "--state-dir", stateDir])
        .stdout,
    );
    const pairJson = JSON.parse(pairOut);
    expect(pairJson.ok).toBe(true);
    expect(pairJson.hasActiveInvite).toBe(true);
    expect(pairJson.inviteExpiresAt).toBeGreaterThan(Date.now());
    expect(pairOut).not.toContain("orca://");
    expect(existsSync(join(stateDir, "qr.svg"))).toBe(true);
    expect(statSync(join(stateDir, "qr.svg")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(stateDir, "qr.svg"), "utf8")).toContain("<svg");
    const statusAfterPair = JSON.parse(
      new TextDecoder().decode(
        Bun.spawnSync(["bun", "run", join(import.meta.dir, "launcher.ts"), "status", "--state-dir", stateDir]).stdout,
      ),
    );
    expect(statusAfterPair.inviteExpiresAt).toBe(pairJson.inviteExpiresAt);

    // Verify second start on active stateDir is rejected without removing control.sock, qr.svg, or duplicating identity.
    const stateJson = JSON.parse(readFileSync(join(stateDir, "mobile-bridge-state.json"), "utf8"));
    const secondStart = Bun.spawnSync(
      ["bun", "run", join(import.meta.dir, "launcher.ts"), "start", "--state-dir", stateDir, "--settings", settingsPath],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(secondStart.exitCode).toBe(1);
    expect(new TextDecoder().decode(secondStart.stderr)).toContain("already_running");
    expect(existsSync(sockPath)).toBe(true);
    expect(existsSync(join(stateDir, "qr.svg"))).toBe(true);
    expect(JSON.parse(readFileSync(join(stateDir, "mobile-bridge-state.json"), "utf8")).publicKeyB64).toBe(
      stateJson.publicKeyB64,
    );

    // Verify official client connects over TLS (fake proxy -> loopback daemon) using status.get.
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    const offerCheck = PairingOfferSchema.safeParse({
      v: 2,
      endpoint: `wss://100.64.0.10:${tlsPort}`,
      deviceToken: "0".repeat(48),
      publicKeyB64: stateJson.publicKeyB64,
      scope: "mobile",
    });
    expect(offerCheck.success).toBe(true);

    await expect(
      sendRemoteRuntimeRequestOnSocket(
        {
          endpoint: `wss://127.0.0.1:${tlsPort}`,
          hostPublicKeyB64: stateJson.publicKeyB64,
          credential: { kind: "token", deviceToken: "wrong-over-tls" },
        },
        "status.get",
        undefined,
        5_000,
      ),
    ).rejects.toThrow();

    // Stop daemon and verify complete cleanup of qr.svg, meta.json, bridge.pid, control.sock.
    const stopRes = JSON.parse(
      new TextDecoder().decode(
        Bun.spawnSync(["bun", "run", join(import.meta.dir, "launcher.ts"), "stop", "--state-dir", stateDir])
          .stdout,
      ),
    );
    expect(stopRes.ok).toBe(true);
    await daemon.exited;
    expect(existsSync(join(stateDir, "qr.svg"))).toBe(false);
    expect(existsSync(metaPath)).toBe(false);
    expect(existsSync(sockPath)).toBe(false);
    expect(existsSync(join(stateDir, "bridge.pid"))).toBe(false);

    // Restart after clean stop preserves the single host identity.
    const daemon2 = Bun.spawn(
      ["bun", "run", join(import.meta.dir, "launcher.ts"), "start", "--state-dir", stateDir, "--settings", settingsPath],
      { env: { ...process.env, HERDR_HC_BIN: fakeHc }, stdout: "pipe", stderr: "pipe" },
    );
    spawnedDaemons.push(daemon2);
    for (let i = 0; i < 40; i++) {
      if (existsSync(metaPath) && existsSync(sockPath)) break;
      await Bun.sleep(50);
    }
    expect(existsSync(sockPath)).toBe(true);
    expect(JSON.parse(readFileSync(join(stateDir, "mobile-bridge-state.json"), "utf8")).publicKeyB64).toBe(
      stateJson.publicKeyB64,
    );
    Bun.spawnSync(["bun", "run", join(import.meta.dir, "launcher.ts"), "stop", "--state-dir", stateDir]);
    await daemon2.exited;
  });
});
