import { expect, test } from "bun:test";
import {
  createOsc7577Reporter,
  encodeOsc7577Clear,
  encodeOsc7577Set,
  isValidCwd,
  isValidSessionId,
} from "../defaults/shared/osc7577.mjs";
import { install as installCommandCode } from "../defaults/command-code/herdr-status.ts";
import { createHerdrOsc7577Plugin } from "../defaults/opencode/herdr-osc7577.js";

const RUST_TOKEN = "dummy-token-replace-me";
const RUST_TIME = 1795543200;

test("matches exact Core Rust protocol.rs test vectors and never leaks token", () => {
  const clearBel = encodeOsc7577Clear({
    pid: 74877,
    time: RUST_TIME,
    token: RUST_TOKEN,
    terminator: "\u0007",
  });
  expect(clearBel).toBe(
    "\u001b]7577;pid=74877:time=1795543200:clear=1:mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93\u0007",
  );

  const nvimSt = encodeOsc7577Set({
    pid: 74877,
    time: RUST_TIME,
    argv: ["nvim", "-S", "/home/user/.local/state/nvim/sessions/8f2c1d.vim"],
    token: RUST_TOKEN,
    terminator: "\u001b\\",
  });
  expect(nvimSt).toBe(
    "\u001b]7577;pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,L2hvbWUvdXNlci8ubG9jYWwvc3RhdGUvbnZpbS9zZXNzaW9ucy84ZjJjMWQudmlt:mac=9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b\u001b\\",
  );

  const lazygitSt = encodeOsc7577Set({
    pid: 74877,
    time: RUST_TIME,
    argv: ["lazygit"],
    cwd: "/home/user/src/project",
    token: RUST_TOKEN,
    terminator: "\u001b\\",
  });
  expect(lazygitSt).toBe(
    "\u001b]7577;pid=74877:time=1795543200:argv=bGF6eWdpdA==:cwd=L2hvbWUvdXNlci9zcmMvcHJvamVjdA==:mac=35cb909805c380336efd3689a125acc774a9dec8422a1d21492ebec06ca758e1\u001b\\",
  );

  const resumeWrap = encodeOsc7577Set({
    pid: 90412,
    time: RUST_TIME,
    argv: ["resume-wrap", "ssh", "devbox"],
    token: RUST_TOKEN,
    terminator: "\u001b\\",
  });
  expect(resumeWrap).toBe(
    "\u001b]7577;pid=90412:time=1795543200:argv=cmVzdW1lLXdyYXA=,c3No,ZGV2Ym94:mac=e76149d0ba54a83570ffab0583867dacdfa23928ba9d18604f0badea88b62b65\u001b\\",
  );

  for (const seq of [clearBel, nvimSt, lazygitSt, resumeWrap]) {
    expect(seq).not.toContain(RUST_TOKEN);
  }
});

test("osc7577 reporter is fail-closed, deduplicated by payload, and clears only active identity", () => {
  const emitted: string[] = [];
  const reporter = createOsc7577Reporter({
    sink: (seq: string) => emitted.push(seq),
    env: { OSC7577_TOKEN: RUST_TOKEN },
    pid: 4242,
    now: RUST_TIME,
  });

  expect(reporter.clear()).toBe(false);
  expect(emitted).toEqual([]);

  expect(reporter.report({ argv: ["opencode", "--session", "ses_1", "--model", "x"], cwd: "/repo" })).toBe(false);
  expect(reporter.report({ argv: ["opencode", "--session", "-bad"], cwd: "/repo" })).toBe(false);
  expect(reporter.report({ argv: ["opencode", "--session", "a..b"], cwd: "/repo" })).toBe(false);
  expect(reporter.report({ argv: ["opencode", "--session", "ses_1"], cwd: "relative/path" })).toBe(false);
  expect(reporter.report({ argv: ["opencode", "--session", "ses_1"], cwd: "/repo/../other" })).toBe(false);
  expect(emitted).toEqual([]);

  expect(reporter.report({ argv: ["opencode", "--session", "ses_1"], cwd: "/repo" })).toBe(true);
  expect(reporter.report({ argv: ["opencode", "--session", "ses_1"], cwd: "/repo" })).toBe(false);
  expect(emitted).toHaveLength(1);
  expect(emitted[0]).not.toContain(RUST_TOKEN);

  expect(reporter.report({ argv: ["opencode", "--session", "ses_2"], cwd: "/repo" })).toBe(true);
  expect(emitted).toHaveLength(2);

  expect(reporter.clear()).toBe(true);
  expect(reporter.clear()).toBe(false);
  expect(emitted).toHaveLength(3);
  expect(emitted[2]).toContain(":clear=1:mac=");
});

test("osc7577 reporter no-ops when token or pid is invalid", () => {
  const emitted: string[] = [];
  const noToken = createOsc7577Reporter({
    sink: (seq: string) => emitted.push(seq),
    env: {},
    pid: 100,
    now: RUST_TIME,
  });
  expect(noToken.report({ argv: ["commandcode", "--session", "cc-1"], cwd: "/repo" })).toBe(false);

  const badPid = createOsc7577Reporter({
    sink: (seq: string) => emitted.push(seq),
    env: { OSC7577_TOKEN: RUST_TOKEN },
    pid: 0,
    now: RUST_TIME,
  });
  expect(badPid.report({ argv: ["commandcode", "--session", "cc-1"], cwd: "/repo" })).toBe(false);
  expect(emitted).toEqual([]);

  expect(isValidSessionId("a".repeat(129))).toBe(false);
  expect(isValidSessionId("ok_id-1.2")).toBe(true);
  expect(isValidCwd("/abs/dir")).toBe(true);
  expect(isValidCwd("/abs/\ndir")).toBe(false);
});

test("Command Code adapter uses run_start payload.sessionId + cmd.cwd, preserves on reload/session_shutdown/shutdown, and clears only on onSessionEnd replaced", () => {
  const handlers = new Map<string, (payload?: any) => void>();
  let sessionEndHook: ((payload: { reason?: string }) => void) | undefined;
  const emitted: string[] = [];

  const cmd = {
    cwd: "/work/cc-repo",
    sessionId: "ignored_cmd_session",
    on: (event: string, handler: (payload?: any) => void) => handlers.set(event, handler),
    hooks: (h: { onSessionEnd?: (payload: { reason?: string }) => void }) => {
      sessionEndHook = h.onSessionEnd;
    },
  };

  installCommandCode(cmd, (seq) => emitted.push(seq), {
    env: { OSC7577_TOKEN: RUST_TOKEN },
    pid: 74877,
    now: RUST_TIME,
  });

  // Undocumented payload.session_id and cmd.sessionId must NOT emit OSC 7577.
  handlers.get("session_start")?.();
  handlers.get("run_start")?.({ session_id: "cc_wrong" });
  sessionEndHook?.({ reason: "shutdown" });
  expect(emitted).toEqual([
    "\u001b]7501;state=idle:app=command-code\u001b\\",
    "\u001b]7501;state=working:app=command-code\u001b\\",
  ]);

  emitted.length = 0;

  // Valid run_start payload.sessionId emits OSC 7501 + OSC 7577 using cmd.cwd.
  handlers.get("run_start")?.({ sessionId: "cc_01" });
  expect(emitted).toHaveLength(2);
  expect(emitted[0]).toBe("\u001b]7501;state=working:app=command-code\u001b\\");
  expect(emitted[1]).toBe(
    encodeOsc7577Set({
      pid: 74877,
      time: RUST_TIME,
      argv: ["commandcode", "--session", "cc_01"],
      cwd: "/work/cc-repo",
      token: RUST_TOKEN,
    })!,
  );

  // Duplicate run_start dedups OSC 7577.
  handlers.get("run_start")?.({ sessionId: "cc_01" });
  expect(emitted).toHaveLength(3);

  // session_shutdown (no reason), reload, and ambiguous shutdown preserve identity.
  handlers.get("run_end")?.();
  handlers.get("interrupted")?.();
  handlers.get("session_shutdown")?.();
  sessionEndHook?.({ reason: "reload" });
  sessionEndHook?.({ reason: "shutdown" });
  expect(emitted.some((s) => s.includes(":clear=1:"))).toBe(false);

  // Identity change emits new OSC 7577.
  cmd.cwd = "/work/cc-repo-2";
  handlers.get("run_start")?.({ sessionId: "cc_02" });
  const setReports = emitted.filter((s) => s.startsWith("\u001b]7577;") && !s.includes(":clear=1:"));
  expect(setReports).toHaveLength(2);
  expect(setReports[1]).not.toBe(setReports[0]);

  // Only `replaced` clears active identity (once).
  sessionEndHook?.({ reason: "replaced" });
  sessionEndHook?.({ reason: "replaced" });
  expect(emitted.filter((s) => s.includes(":clear=1:"))).toHaveLength(1);
});

test("Command Code adapter without cmd.hooks preserves identity on session_shutdown", () => {
  const handlers = new Map<string, (payload?: any) => void>();
  const emitted: string[] = [];

  installCommandCode(
    {
      cwd: "/work/cc-nohooks",
      on: (event: string, handler: (payload?: any) => void) => handlers.set(event, handler),
    },
    (seq) => emitted.push(seq),
    { env: { OSC7577_TOKEN: RUST_TOKEN }, pid: 74877, now: RUST_TIME },
  );

  handlers.get("run_start")?.({ sessionId: "cc_nohook" });
  handlers.get("session_shutdown")?.();
  expect(emitted.filter((s) => s.includes(":clear=1:"))).toHaveLength(0);
});

test("OpenCode adapter rejects run/serve/web/attach and --attach flags even after other options, and no-ops without token", async () => {
  for (const modeArgv of [
    ["run", "fix bug"],
    ["--model", "x", "serve"],
    ["--port", "3000", "web"],
    ["--dir", "/x", "attach", "http://localhost:4096"],
    ["--model", "x", "--attach", "http://localhost:4096"],
    ["--attach=http://localhost:4096"],
  ]) {
    const emitted: string[] = [];
    const hooks = await createHerdrOsc7577Plugin({
      sink: (s: string) => emitted.push(s),
      env: { OSC7577_TOKEN: RUST_TOKEN },
      pid: 9001,
      now: RUST_TIME,
      argv: modeArgv,
      getCwd: () => "/work/oc",
    })({ directory: "/work/oc" });
    expect(hooks).toEqual({});
    expect(emitted).toEqual([]);
  }

  const emitted: string[] = [];
  const plugin = await createHerdrOsc7577Plugin({
    sink: (s: string) => emitted.push(s),
    env: {},
    pid: 9001,
    now: RUST_TIME,
    argv: [],
    getCwd: () => "/work/oc",
  })({ directory: "/work/oc" });
  await plugin.event?.({
    event: { type: "tui.session.select", properties: { sessionID: "ses_root", directory: "/work/oc" } },
  });
  plugin.onDispose?.({ reason: "shutdown" });
  expect(emitted).toEqual([]);
});

test("OpenCode adapter fails closed until explicit root selection, blocks unselected root/orphan/cycle/child-cwd, and preserves on generic reload", async () => {
  const emitted: string[] = [];
  const plugin = await createHerdrOsc7577Plugin({
    sink: (s: string) => emitted.push(s),
    env: { OSC7577_TOKEN: RUST_TOKEN },
    pid: 9001,
    now: RUST_TIME,
    argv: [],
    getCwd: () => "/work/oc",
  })({ directory: "/work/oc" });

  // Unselected session.created / updated must NOT emit.
  await plugin.event?.({
    event: { type: "session.created", properties: { info: { id: "ses_root_1", directory: "/work/root1" } } },
  });
  await plugin.event?.({
    event: { type: "session.created", properties: { info: { id: "ses_root_2", directory: "/work/root2" } } },
  });
  expect(emitted).toEqual([]);

  // Orphan child and cyclic parent chain must fail closed on tui.session.select.
  await plugin.event?.({
    event: {
      type: "session.created",
      properties: { info: { id: "ses_orphan", parentID: "ses_missing", directory: "/work/orphan" } },
    },
  });
  await plugin.event?.({
    event: { type: "tui.session.select", properties: { sessionID: "ses_orphan" } },
  });
  await plugin.event?.({
    event: { type: "session.created", properties: { info: { id: "ses_cyc_a", parentID: "ses_cyc_b" } } },
  });
  await plugin.event?.({
    event: { type: "session.created", properties: { info: { id: "ses_cyc_b", parentID: "ses_cyc_a" } } },
  });
  await plugin.event?.({
    event: { type: "tui.session.select", properties: { sessionID: "ses_cyc_a" } },
  });
  expect(emitted).toEqual([]);

  // Explicit root selection emits ses_root_1 with its own directory.
  await plugin.event?.({
    event: { type: "tui.session.select", properties: { sessionID: "ses_root_1" } },
  });
  expect(emitted).toEqual([
    encodeOsc7577Set({
      pid: 9001,
      time: RUST_TIME,
      argv: ["opencode", "--session", "ses_root_1"],
      cwd: "/work/root1",
      token: RUST_TOKEN,
    })!,
  ]);

  // Unselected second root created/updated does NOT overwrite ses_root_1.
  await plugin.event?.({
    event: { type: "session.updated", properties: { info: { id: "ses_root_2", directory: "/work/root2" } } },
  });
  expect(emitted).toHaveLength(1);

  // Child of ses_root_1 with different cwd does NOT change cwd or overwrite root.
  await plugin.event?.({
    event: {
      type: "session.created",
      properties: { info: { id: "ses_child_1", parentID: "ses_root_1", directory: "/work/child-dir" } },
    },
  });
  await plugin.event?.({
    event: { type: "tui.session.select", properties: { sessionID: "ses_child_1" } },
  });
  expect(emitted).toHaveLength(1);

  // Generic dispose, reload, and ambiguous shutdown do NOT clear active identity.
  plugin.dispose?.();
  plugin.onDispose?.({ reason: "reload" });
  plugin.onDispose?.({ reason: "shutdown" });
  expect(emitted).toHaveLength(1);

  // Explicit delete of child does NOT clear; explicit delete of root clears once.
  await plugin.event?.({
    event: { type: "session.deleted", properties: { info: { id: "ses_child_1" } } },
  });
  expect(emitted).toHaveLength(1);

  await plugin.event?.({
    event: { type: "session.deleted", properties: { info: { id: "ses_root_1" } } },
  });
  expect(emitted).toHaveLength(2);
  expect(emitted[1]).toContain(":clear=1:");
});
