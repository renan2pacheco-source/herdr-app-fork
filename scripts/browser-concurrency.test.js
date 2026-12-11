import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const browser = process.env.HERDR_BROWSER_BIN || "crates/herdr-browser/target/debug/herdr-browser";
const testRoot = mkdtempSync(join(tmpdir(), "herdr-browser-concurrency-"));
const env = {
  ...process.env,
  XDG_RUNTIME_DIR: join(testRoot, "runtime"),
  XDG_STATE_HOME: join(testRoot, "state"),
};
mkdirSync(env.XDG_RUNTIME_DIR, { recursive: true, mode: 0o700 });

function run(args, timeoutMs = 15000) {
  const start = performance.now();
  const result = spawnSync(browser, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    env,
  });
  return {
    ms: performance.now() - start,
    exit: result.status,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

function activeTabId() {
  const tabs = run(["tabs"]);
  if (tabs.exit !== 0) throw new Error(tabs.stderr);
  return JSON.parse(tabs.stdout).find((tab) => tab.active)?.id;
}

describe("browser daemon concurrency", () => {
  beforeAll(() => {
    const opened = run(["open", "data:text/html,%3Ctitle%3EConcurrency%3C/title%3E", "--wait"]);
    if (opened.exit !== 0) throw new Error(opened.stderr || opened.stdout);
  });

  afterAll(() => {
    run(["daemon", "shutdown"]);
    rmSync(testRoot, { recursive: true, force: true });
  });

  test("tabs and snapshot stay responsive during page.wait", () => {
    const tabId = activeTabId();
    expect(tabId).toBeTruthy();

    const waitOut = join(testRoot, "wait.out");
    const started = spawnSync("bash", ["-lc", `${browser} wait --tab ${tabId} --selector '#herdr-p0-never-present' --timeout-ms 4000 >${waitOut} 2>&1 & echo $!`], { encoding: "utf8", env });
    const pid = Number(started.stdout.trim());
    expect(pid).toBeGreaterThan(0);

    spawnSync("sleep", ["0.2"]);
    const tabs = run(["tabs"]);
    const snapshot = run(["snapshot", "--tab", tabId, "--json"]);

    spawnSync("bash", ["-lc", `for i in $(seq 1 100); do kill -0 ${pid} 2>/dev/null || exit 0; sleep 0.05; done; exit 1`], { timeout: 10000, env });
    const waitText = readFileSync(waitOut, "utf8");

    expect(waitText).toContain("timed out after 4000ms");
    expect(tabs.exit).toBe(0);
    expect(snapshot.exit).toBe(0);
    expect(tabs.ms).toBeLessThan(500);
    expect(snapshot.ms).toBeLessThan(500);
  });
});
