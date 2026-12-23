import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startLoopbackMobileBridge } from "./bridge.ts";

const stateDir = process.argv[2];
if (!stateDir) {
  console.error("usage: bun run qa-daemon.ts <state-dir>");
  process.exit(2);
}

mkdirSync(stateDir, { recursive: true, mode: 0o700 });
const qrPath = join(stateDir, "qr.svg");
const metaPath = join(stateDir, "meta.json");
const pidPath = join(stateDir, "bridge.pid");

const bridge = await startLoopbackMobileBridge({
  ttlMs: 5 * 60_000,
  runHcReadOnly: async () => ({
    qaSynthetic: true,
    spaces: [{ id: "qa-synthetic-space", name: "QA Loopback (Synthetic)" }],
  }),
});

// Write QR SVG with 0600 permissions; never log pairingUrl or token to stdout/stderr.
writeFileSync(qrPath, bridge.qrSvg, { mode: 0o600 });
chmodSync(qrPath, 0o600);
writeFileSync(
  metaPath,
  JSON.stringify({
    qaLoopbackOnly: true,
    endpoint: bridge.endpoint,
    expiresAt: bridge.expiresAt,
    qrPath,
  }),
  { mode: 0o600 },
);
writeFileSync(pidPath, String(process.pid), { mode: 0o600 });

const shutdown = async () => {
  await bridge.close();
  rmSync(qrPath, { force: true });
  rmSync(metaPath, { force: true });
  rmSync(pidPath, { force: true });
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
setInterval(() => {}, 60_000);
