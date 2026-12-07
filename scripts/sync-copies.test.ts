// Several shipped mods carry byte-identical copies of the same helper
// (module resolution is scoped per mod, so they cannot import a shared copy).
// These tests fail when a copy drifts, which is how the copies stay honest
// until a host helper exists.
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const hash = (s: string) => createHash("sha256").update(s.trim()).digest("hex");

function extractFn(src: string, marker: string): string {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  const open = src.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unterminated function at ${marker}`);
}

function extractLine(src: string, marker: string): string {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  return src.slice(start, src.indexOf("\n", start));
}

function same(label: string, parts: string[]) {
  const hashes = parts.map(hash);
  if (!hashes.every((h) => h === hashes[0])) {
    throw new Error(`${label} copies diverged: ${hashes.join(", ")}`);
  }
}

describe("copied helpers stay in sync", () => {
  test("formatShortcut identical in 7 files", () => {
    const files = [
      "defaults/mods/help/main.js",
      "defaults/mods/menu/main.js",
      "defaults/mods/new-menu/main.js",
      "defaults/mods/workspace-status/main.js",
      "defaults/mods/sheet-side/menus.js",
      "defaults/frame/palette/main.js",
      "defaults/frame/welcome/main.js",
    ];
    same("formatShortcut", files.map((f) => extractFn(read(f), "function formatShortcut")));
  });

  test("sidebar.js identical in sheet-side and sheet-tabs", () => {
    expect(hash(read("defaults/mods/sheet-side/sidebar.js"))).toBe(
      hash(read("defaults/mods/sheet-tabs/sidebar.js")),
    );
  });

  test("folder() identical in 3 files", () => {
    const files = [
      "defaults/mods/pane/main.js",
      "defaults/mods/sheet-pane/main.js",
      "defaults/mods/terminals-bar/main.js",
    ];
    same("folder", files.map((f) => extractFn(read(f), "function folder")));
  });

  test("icon() identical in 4 files", () => {
    const files = [
      "defaults/mods/agents/main.js",
      "defaults/mods/pane/main.js",
      "defaults/mods/peek/main.js",
      "defaults/mods/sheet-pane/main.js",
    ];
    same("icon", files.map((f) => extractFn(read(f), "function icon")));
  });

  test("clean() identical in tabs, sheet-tabs, agents, sheet-side agents", () => {
    const files = [
      "defaults/mods/tabs/main.js",
      "defaults/mods/sheet-tabs/main.js",
      "defaults/mods/agents/main.js",
      "defaults/mods/sheet-side/agents.js",
    ];
    same("clean", files.map((f) => extractLine(read(f), "const clean =")));
  });

  test("taskActions identical in orchestrate and orchestrate-review", () => {
    const files = [
      "defaults/mods/orchestrate/actions.mjs",
      "defaults/mods/orchestrate-review/actions.mjs",
    ];
    same("taskActions", files.map((f) => extractFn(read(f), "function taskActions")));
  });
});
