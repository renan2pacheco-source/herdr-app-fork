import { expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { processHookInput } from "../defaults/antigravity/herdr-session-hook.mjs";
import { encodeOsc7577Set } from "../defaults/shared/osc7577.mjs";

const TOKEN = "dummy-token-replace-me";
const TIME = 1795543200;

test("AGY hook emits OSC 7577 on SessionStart and PreInvocation(0) when owner, tty, token, ID, and cwd are valid, and always returns {}", () => {
  const ttyWrites: string[] = [];
  const dedupStore = new Map<number, string>();

  const startRes = processHookInput(
    JSON.stringify({
      hookEventName: "SessionStart",
      conversationId: "conv-123",
      cwd: "/work/agy-repo",
      transcriptPath: "/should/never/be/read",
    }),
    {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: (seq: string) => {
        ttyWrites.push(seq);
        return true;
      },
      dedupStore,
    },
  );
  expect(startRes).toEqual({ emitted: true, stdout: "{}\n" });
  expect(ttyWrites).toEqual([
    encodeOsc7577Set({
      pid: 55100,
      time: TIME,
      argv: ["agy", "--conversation", "conv-123"],
      cwd: "/work/agy-repo",
      token: TOKEN,
    })!,
  ]);
  expect(ttyWrites[0]).not.toContain(TOKEN);

  // Repeated PreInvocation(0) with same identity/owner is deduplicated.
  const pre0Dup = processHookInput(
    JSON.stringify({
      hookEventName: "PreInvocation",
      invocationNum: 0,
      conversationId: "conv-123",
      cwd: "/work/agy-repo",
    }),
    {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: (seq: string) => {
        ttyWrites.push(seq);
        return true;
      },
      dedupStore,
    },
  );
  expect(pre0Dup).toEqual({ emitted: false, stdout: "{}\n" });
  expect(ttyWrites).toHaveLength(1);

  // Non-zero invocationNum or other events are ignored.
  const pre1 = processHookInput(
    JSON.stringify({
      hookEventName: "PreInvocation",
      invocationNum: 1,
      conversationId: "conv-456",
      cwd: "/work/agy-repo",
    }),
    {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: (seq: string) => {
        ttyWrites.push(seq);
        return true;
      },
      dedupStore,
    },
  );
  expect(pre1).toEqual({ emitted: false, stdout: "{}\n" });
  expect(ttyWrites).toHaveLength(1);
});

test("AGY hook fails closed when token, owner, tty, ID, or cwd is missing/invalid and never uses hook PID", () => {
  const ttyWrites: string[] = [];
  const basePayload = JSON.stringify({
    hookEventName: "SessionStart",
    conversationId: "conv-123",
    cwd: "/work/agy-repo",
  });

  // Missing token
  expect(
    processHookInput(basePayload, {
      env: {},
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
    }),
  ).toEqual({ emitted: false, stdout: "{}\n" });

  // Missing owner / ephemeral hook PID rejected
  expect(
    processHookInput(basePayload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => null,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
    }),
  ).toEqual({ emitted: false, stdout: "{}\n" });
  expect(
    processHookInput(basePayload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => process.pid,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
    }),
  ).toEqual({ emitted: false, stdout: "{}\n" });

  // Unwritable /dev/tty
  expect(
    processHookInput(basePayload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: () => false,
    }),
  ).toEqual({ emitted: false, stdout: "{}\n" });

  // Invalid conversationId / relative cwd / invalid JSON
  expect(
    processHookInput(
      JSON.stringify({ hookEventName: "SessionStart", conversationId: "-bad", cwd: "/work/agy-repo" }),
      { env: { OSC7577_TOKEN: TOKEN }, now: TIME, findOwnerPid: () => 55100, writeTty: () => true },
    ),
  ).toEqual({ emitted: false, stdout: "{}\n" });
  expect(
    processHookInput(
      JSON.stringify({ hookEventName: "SessionStart", conversationId: "conv-1", cwd: "rel/dir" }),
      { env: { OSC7577_TOKEN: TOKEN }, now: TIME, findOwnerPid: () => 55100, writeTty: () => true },
    ),
  ).toEqual({ emitted: false, stdout: "{}\n" });
  expect(
    processHookInput("not-json", {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55100,
      writeTty: () => true,
    }),
  ).toEqual({ emitted: false, stdout: "{}\n" });

  expect(ttyWrites).toEqual([]);
});

test("AGY hook file-based dedup uses owner-only dir, avoids leaking token, and never follows symlinks", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-agy-hook-test-"));
  fs.chmodSync(dir, 0o700);
  const ttyWrites: string[] = [];
  const payload = JSON.stringify({
    hookEventName: "PreInvocation",
    invocationNum: 0,
    conversationId: "conv-file-1",
    cwd: "/work/agy-repo",
  });

  try {
    const first = processHookInput(payload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55200,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
      stateDir: dir,
    });
    const second = processHookInput(payload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55200,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
      stateDir: dir,
    });
    expect(first).toEqual({ emitted: true, stdout: "{}\n" });
    expect(second).toEqual({ emitted: false, stdout: "{}\n" });
    expect(ttyWrites).toHaveLength(1);
    const files = fs.readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toContain(TOKEN);

    // Symlinked stateDir must be rejected (no read/write through symlink).
    const victimDir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-agy-victim-"));
    fs.chmodSync(victimDir, 0o700);
    const symlinkDir = path.join(dir, "symlink-state");
    fs.symlinkSync(victimDir, symlinkDir);
    const symlinkRes = processHookInput(payload, {
      env: { OSC7577_TOKEN: TOKEN },
      now: TIME,
      findOwnerPid: () => 55201,
      writeTty: (s: string) => { ttyWrites.push(s); return true; },
      stateDir: symlinkDir,
    });
    expect(symlinkRes).toEqual({ emitted: true, stdout: "{}\n" });
    expect(fs.readdirSync(victimDir)).toEqual([]);
    fs.rmSync(victimDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
