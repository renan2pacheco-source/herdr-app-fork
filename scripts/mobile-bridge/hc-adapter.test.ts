import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHcReadOnlyAdapter } from "./hc-adapter.ts";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop()!, { recursive: true, force: true });
  }
});

describe("hc read-only adapter", () => {
  it("allows only fixed ls/get with safe terminal IDs and rejects arbitrary CLI", async () => {
    const dir = mkdtempSync(join(tmpdir(), "herdr-fake-hc-"));
    dirs.push(dir);
    const fakeHc = join(dir, "hc");
    writeFileSync(
      fakeHc,
      `#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = "ls" ] && [ "$2" = "--json" ]; then
  echo '{"terminals":[{"address":"t-fake-1","state":"live"}]}'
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

    const adapter = createHcReadOnlyAdapter(fakeHc);
    expect(await adapter(["ls", "--json"])).toEqual({
      terminals: [{ address: "t-fake-1", state: "live" }],
    });
    expect(await adapter(["get", "--json", "t-fake-1"])).toEqual({
      address: "t-fake-1",
      state: "live",
    });

    await expect(adapter(["kill", "t-fake-1"])).rejects.toThrow("hc_adapter_forbidden_args");
    await expect(adapter(["get", "--json", "--help"])).rejects.toThrow("hc_adapter_forbidden_args");
    await expect(adapter(["run", "sh", "-c", "id"])).rejects.toThrow("hc_adapter_forbidden_args");
  });
});
