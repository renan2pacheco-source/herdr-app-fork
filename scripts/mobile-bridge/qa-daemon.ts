import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startMobileBridge } from "./bridge.ts";
import { createHcReadOnlyAdapter } from "./hc-adapter.ts";

const stateDir = process.argv[2];
if (!stateDir) {
  console.error("usage: bun run qa-daemon.ts <state-dir>");
  process.exit(2);
}

mkdirSync(stateDir, { recursive: true, mode: 0o700 });
const qrPath = join(stateDir, "qr.svg");
const metaPath = join(stateDir, "meta.json");
const pidPath = join(stateDir, "bridge.pid");

const runHcReadOnly = process.env.HERDR_HC_BIN
  ? createHcReadOnlyAdapter(process.env.HERDR_HC_BIN)
  : async (args: string[]) => ({
      qaSynthetic: true,
      cmd: args[0],
      spaces: [{ id: "qa-synthetic-space", name: "QA Loopback (Synthetic)" }],
    });

const bridge = await startMobileBridge(
  {
    enabled: true,
    mode: "loopback",
    stateDir,
  },
  {
    qrSvgPath: qrPath,
    ttlMs: 5 * 60_000,
    runHcReadOnly,
  },
);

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

const timer = setInterval(() => {
  bridge.expireOrCleanupQrIfNeeded();
}, 5_000);

const shutdown = async () => {
  clearInterval(timer);
  await bridge.close();
  rmSync(qrPath, { force: true });
  rmSync(metaPath, { force: true });
  rmSync(pidPath, { force: true });
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
