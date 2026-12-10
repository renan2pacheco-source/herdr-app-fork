import { test, expect } from "bun:test";
import { readFile } from "node:fs/promises";

const source = (await readFile(new URL("../defaults/mods/spaces/main.js", import.meta.url), "utf8"))
  .replace(/^import .*;\n/gm, "")
  .replace("export default class Spaces", "class Spaces")
  .replace(/^export /gm, "");
const menuSource = await readFile(new URL("../defaults/mods/menu/main.js", import.meta.url), "utf8");
const menuSleepSource = menuSource.match(/function sleepSpace\(spaceId\) \{[\s\S]*?\n\}/)?.[0];
if (!menuSleepSource) throw new Error("Could not locate menu sleepSpace");

function setup(options: { delay?: number; publish?: boolean; holdTerminalOpenAt?: number; program?: { key: string; app?: string } } = {}) {
  const store = new Map<string, unknown>();
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let currentSpaces: any[] = [
    {
      id: "sp-1",
      name: "api",
      named: true,
      folder: "/tmp/api",
      machine: null,
      branch: "main",
      active: false,
      status: "idle",
      tabs: [
        { id: "t-1", name: "server", named: true },
        { id: "t-2", name: "tests", named: false },
      ],
    },
    {
      id: "sp-2",
      name: "web",
      named: false,
      folder: "/tmp/web",
      machine: null,
      branch: "feat/ui",
      active: true,
      status: "working",
      tabs: [{ id: "t-3", name: "1", named: false }],
    },
  ];
  let currentPanes: any[] = [
    { tab: "t-1", cwd: "/tmp/api", program: options.program ?? { key: "claude" }, app: options.program?.app ?? "claude-code" },
    { tab: "t-2", cwd: "/tmp/api/pkg", program: { key: "zsh" }, app: null },
  ];
  let tick = 0;
  let spaceNo = 0;
  let terminalOpenNo = 0;
  let released = false;
  const pending: Array<{ at: number; hold?: boolean; apply: () => void }> = [];
  const apply = (name: string, args: Record<string, unknown>) => {
    if (name === "space.close") currentSpaces = currentSpaces.filter((s) => s.id !== args.id);
    if (name === "space.sleep") {
      const space = currentSpaces.find((s) => s.id === args.id);
      if (space) space.sleeping = true;
    }
    if (name === "space.wake") {
      const space = currentSpaces.find((s) => s.id === args.id);
      if (space) space.sleeping = false;
    }
    if (name === "space.new") currentSpaces.push({
      id: `sp-new-${++spaceNo}`, name: (args.name as string) || "api", named: Boolean(args.name),
      folder: (args.folder as string) || "", machine: (args.machine as string) || null,
      active: true, status: null,
      tabs: [{ id: `t-new-${spaceNo}-1`, name: (args.tab as string) || "1", named: Boolean(args.tab) }],
    });
    if (name === "tab.new") {
      const space = currentSpaces.find((s) => s.id === args.space);
      const id = `t-${space.id}-${space.tabs.length + 1}`;
      space.tabs.push({ id, name: args.name || String(space.tabs.length + 1), named: Boolean(args.name) });
      currentPanes.push({ tab: id, pane: `p-${id}`, cwd: args.folder });
    }
    if (name === "space.new") {
      const space = currentSpaces[currentSpaces.length - 1];
      currentPanes.push({ tab: space.tabs[0].id, pane: `p-${space.tabs[0].id}`, cwd: args.folder });
    }
    if (name === "pane.focus") currentPanes.forEach((p) => { p.focused = p.pane === args.pane; });
    if (name === "tab.select") {
      const tab = currentSpaces.flatMap((s) => s.tabs).find((t) => t.id === args.id);
      if (tab) currentPanes.forEach((p) => { p.focused = p.tab === tab.id; });
    }
    if (name === "pane.split") {
      const anchor = currentPanes.find((p) => p.pane === args.pane);
      currentPanes.push({ tab: anchor?.tab, pane: `p-extra-${currentPanes.length}`, cwd: anchor?.cwd, mod: args.mod });
    }
    if (name === "terminal.open") {
      const anchor = currentPanes.find((p) => p.focused);
      currentPanes.push({ tab: anchor?.tab, pane: `p-terminal-${currentPanes.length}`, cwd: args.folder, argv: args.argv });
    }
    if (name === "pane.rename") {
      const pane = currentPanes.find((p) => p.pane === args.pane);
      if (pane) pane.name = args.name;
    }
  };
  store.set("space.colors", { "sp-1": "ansi4", "sp-2": "ansi2" });

  const env = new Function(
    "View", "hc", "localStorage", "spaces", "panes", "run", "v_flex", "h_flex", "div", "svg",
    "shared", "machines", "exec", "window", "watchFolder", "ScrollHandle", "theme", "layout", "setShared",
    `${source}; return { Spaces, sleepSpace, wakeSpace, discardSleepingSpace, getSleepingSpaces, setAutoSleepConfig, getAutoSleepConfig };`,
  )(
    class {},
    async () => ({ code: 0, stdout: "", stderr: "" }),
    { setItem() {}, getItem() { return null; } },
    () => currentSpaces,
    () => currentPanes,
    (name: string, args: Record<string, unknown> = {}) => {
      calls.push({ name, args });
      if (name === "space.close" || name === "space.sleep" || name === "space.wake") apply(name, args);
      else if (options.publish !== false) {
        const hold = name === "terminal.open" && ++terminalOpenNo === options.holdTerminalOpenAt;
        pending.push({ at: tick + (options.delay ?? 0), hold, apply: () => apply(name, args) });
      }
    },
    ...Array(4).fill(() => ({})),
    (k: string) => store.get(k),
    () => [{ name: null, layout: "ready" }],
    async () => ({ code: 0, stdout: "", stderr: "" }),
    () => ({ active: true }),
    () => Promise.resolve([]),
    { new: () => ({ scroll_to_item() {} }) },
    () => ({}),
    () => null,
    (k: string, v: unknown) => store.set(k, v),
  );

  const cx = { sleep: async (_ms: number) => {
    tick++;
    for (const item of [...pending]) if (item.at <= tick && (!item.hold || released)) {
      pending.splice(pending.indexOf(item), 1);
      item.apply();
    }
  }, release() { released = true; } };
  return { ...env, store, calls, cx, getSpaces: () => currentSpaces };
}

function legacySnap() {
  return {
    id: "sp-1:1", name: "api", named: true, folder: "/tmp/api", machine: null,
    branch: "main", color: "ansi4", sleptAt: 1,
    tabs: [
      { name: "server", panes: [{ cwd: "/tmp/api", mod: null, name: null, argv: ["claude", "--continue"] }] },
      { name: "", panes: [{ cwd: "/tmp/api/pkg", mod: null, name: null, argv: null }] },
    ],
  };
}

test("sleepSpace asks the app to sleep and the space stays in the list", () => {
  const h = setup();
  expect(h.sleepSpace("sp-1")).toBe(true);
  expect(h.calls).toContainEqual({ name: "space.sleep", args: { id: "sp-1" } });
  expect(h.calls.some((c: any) => c.name === "space.close")).toBe(false);
  expect(h.getSpaces().map((s: any) => s.id)).toEqual(["sp-1", "sp-2"]);
  expect(h.getSpaces()[0].sleeping).toBe(true);
  expect(h.getSleepingSpaces()).toHaveLength(0);
  // Already sleeping: a second sleep is a no-op.
  expect(h.sleepSpace("sp-1")).toBe(false);
});

test("context-menu sleep toggles space.sleep / space.wake", () => {
  const runSleep = (space: any) => {
    const calls: any[] = [];
    const menuSleep = new Function(
      "spaces", "panes", "shared", "setShared", "run", "place",
      `${menuSleepSource}; return sleepSpace;`,
    )(
      () => [space],
      () => [{ tab: "t-menu", cwd: "/tmp/menu", program: { key: "zsh" } }],
      () => ({}),
      () => {},
      (name: string, args: any) => calls.push({ name, args }),
      () => "/tmp/menu",
    );
    menuSleep(space.id);
    return calls;
  };
  expect(runSleep({ id: "sp-menu", name: "menu", tabs: [{ id: "t-menu", named: false, name: "1" }] }))
    .toContainEqual({ name: "space.sleep", args: { id: "sp-menu" } });
  expect(runSleep({ id: "sp-menu", name: "menu", sleeping: true, tabs: [{ id: "t-menu", named: false, name: "1" }] }))
    .toContainEqual({ name: "space.wake", args: { id: "sp-menu" } });
});

test("legacy snapshot wakeSpace restores it as a new space", async () => {
  const h = setup();
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();

  expect(await h.wakeSpace(snap.id, h.cx)).toBe(true);
  expect(h.calls.some((c: any) => c.name === "space.new" && c.args.name === "api" && c.args.tab === "server")).toBe(true);
  expect(h.calls.some((c: any) => c.name === "tab.new" && c.args.space === "sp-new-1" && c.args.folder === "/tmp/api/pkg")).toBe(true);
  expect(h.store.get("space.colors")["sp-new-1"]).toBe("ansi4");
  expect(h.getSleepingSpaces()).toHaveLength(0);
});

test("sidebar and context menu both sleep through the app command", () => {
  const h = setup();
  h.sleepSpace("sp-1");
  expect(h.calls).toContainEqual({ name: "space.sleep", args: { id: "sp-1" } });

  const menuCalls: any[] = [];
  const menuSleep = new Function(
    "spaces", "panes", "shared", "setShared", "run", "place",
    `${menuSleepSource}; return sleepSpace;`,
  )(
    () => [{ id: "sp-menu", name: "menu", tabs: [{ id: "t-menu", named: false, name: "1" }] }],
    () => [{ tab: "t-menu", cwd: "/tmp/menu", program: { key: "cursor" }, app: "cursor" }],
    () => ({}),
    () => {},
    (name: string, args: any) => menuCalls.push({ name, args }),
    () => "/tmp/menu",
  );
  menuSleep("sp-menu");
  expect(menuCalls).toContainEqual({ name: "space.sleep", args: { id: "sp-menu" } });
});

test("wakeSpace restores each extra pane name after publication", async () => {
  const h = setup();
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();
  snap.tabs[0].panes.push({ cwd: "/tmp/api/src", mod: "files", name: "extra", argv: null });
  await h.wakeSpace(snap.id, h.cx);
  expect(h.calls.filter((c: any) => c.name === "pane.split")).toHaveLength(1);
  expect(h.calls.some((c: any) => c.name === "pane.rename" && c.args.name === "extra")).toBe(true);
});

test("wakeSpace restores terminal panes with saved cwd across tabs", async () => {
  const h = setup({ delay: 2 });
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();
  snap.tabs[0].panes.push({ cwd: "/tmp/api/src", mod: null, name: "first-extra", argv: null });
  snap.tabs[1].panes.push({ cwd: "/tmp/api/pkg/tests", mod: null, name: "second-extra", argv: ["codex", "resume", "--last"] });
  await h.wakeSpace(snap.id, h.cx);
  expect(h.calls.some((c: any) => c.name === "terminal.open" && c.args.folder === "/tmp/api/src")).toBe(true);
  expect(h.calls.some((c: any) => c.name === "terminal.open" && c.args.folder === "/tmp/api/pkg/tests" && c.args.argv[0] === "codex")).toBe(true);
  expect(h.calls.filter((c: any) => c.name === "tab.new")).toHaveLength(1);
});

test("wakeSpace waits for publication and retains snapshot on timeout", async () => {
  const h = setup();
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();
  const failed = setup({ publish: false });
  failed.store.set("spaces.sleeping", [legacySnap()]);
  const [failedSnap] = failed.getSleepingSpaces();
  let waits = 0;
  await failed.wakeSpace(failedSnap.id, { sleep: async () => { waits++; await failed.cx.sleep(50); } });
  expect(waits).toBeGreaterThan(0);
  expect(failed.getSleepingSpaces()).toHaveLength(1);
});

test("wake retry resumes the same partially restored space without duplicate commands", async () => {
  const h = setup({ holdTerminalOpenAt: 2 });
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();
  snap.tabs[0].panes.push(
    { cwd: "/tmp/api/src", mod: null, name: "first-extra", argv: null },
    { cwd: "/tmp/api/test", mod: null, name: "second-extra", argv: null },
  );
  expect(await h.wakeSpace(snap.id, h.cx)).toBe(false);
  expect(h.calls.filter((c: any) => c.name === "space.new")).toHaveLength(1);
  expect(h.calls.filter((c: any) => c.name === "terminal.open")).toHaveLength(2);

  h.cx.release();
  expect(await h.wakeSpace(snap.id, h.cx)).toBe(true);
  expect(h.calls.filter((c: any) => c.name === "space.new")).toHaveLength(1);
  expect(h.calls.filter((c: any) => c.name === "terminal.open")).toHaveLength(2);
  expect(h.getSpaces().filter((s: any) => s.id.startsWith("sp-new-")).map((s: any) => s.id)).toEqual(["sp-new-1"]);
});

test("checkAutoSleep only sleeps idle non-active non-working spaces", () => {
  const h = setup();
  h.setAutoSleepConfig({ enabled: true, idleMinutes: 15 });
  const view = new h.Spaces();
  view.lastActivity = { "sp-1": 1000, "sp-2": 1000 };
  view.checkAutoSleep(1000 + 16 * 60000, h.getSpaces());

  expect(h.calls.filter((c: any) => c.name === "space.sleep").map((c: any) => c.args.id)).toEqual(["sp-1"]);
  expect(h.getSpaces().map((s: any) => s.id)).toEqual(["sp-1", "sp-2"]);
});

test("discardSleepingSpace removes snapshot without waking", () => {
  const h = setup();
  h.store.set("spaces.sleeping", [legacySnap()]);
  const [snap] = h.getSleepingSpaces();
  h.discardSleepingSpace(snap.id);
  expect(h.getSleepingSpaces()).toHaveLength(0);
});
