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
      if (name === "space.close") apply(name, args);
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

test("sleepSpace saves snapshot and closes space, wakeSpace restores it", async () => {
  const h = setup();
  expect(h.sleepSpace("sp-1")).toBe(true);
  expect(h.calls).toContainEqual({ name: "space.close", args: { id: "sp-1", confirmed: true } });

  const sleeping = h.getSleepingSpaces();
  expect(sleeping).toHaveLength(1);
  expect(sleeping[0].name).toBe("api");
  expect(sleeping[0].color).toBe("ansi4");
  expect(sleeping[0].tabs).toHaveLength(2);
  expect(sleeping[0].tabs[0].panes[0].argv).toEqual(["claude", "--continue"]);

  expect(await h.wakeSpace(sleeping[0].id, h.cx)).toBe(true);
  expect(h.calls.some((c: any) => c.name === "space.new" && c.args.name === "api" && c.args.tab === "server")).toBe(true);
  expect(h.calls.some((c: any) => c.name === "tab.new" && c.args.space === "sp-new-1" && c.args.folder === "/tmp/api/pkg")).toBe(true);
  expect(h.store.get("space.colors")["sp-new-1"]).toBe("ansi4");
  expect(h.getSleepingSpaces()).toHaveLength(0);
});

test("context-menu sleep closes the space with confirmation", () => {
  const calls: any[] = [];
  const space = { id: "sp-menu", name: "menu", tabs: [{ id: "t-menu", named: false, name: "1" }] };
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
  menuSleep("sp-menu");
  expect(calls).toContainEqual({ name: "space.close", args: { id: "sp-menu", confirmed: true } });
});

test("sidebar and context-menu snapshots resume cursor, Command Code, and Vibe", () => {
  const cases = [
    { key: "cursor", app: "cursor", argv: ["cursor-agent", "--continue"] },
    { key: "command-code", app: "command-code", argv: ["commandcode", "--continue"] },
    { key: "vibe", app: "vibe", argv: ["vibe", "--continue"] },
  ];
  for (const agent of cases) {
    const h = setup({ program: { key: agent.key, app: agent.app } });
    h.sleepSpace("sp-1");
    const sidebarArgv = h.getSleepingSpaces()[0].tabs[0].panes[0].argv;

    const menuCalls: any[] = [];
    const menuStore = new Map<string, unknown>();
    const menuSleep = new Function(
      "spaces", "panes", "shared", "setShared", "run", "place",
      `${menuSleepSource}; return sleepSpace;`,
    )(
      () => [{ id: "sp-menu", name: "menu", tabs: [{ id: "t-menu", named: false, name: "1" }] }],
      () => [{ tab: "t-menu", cwd: "/tmp/menu", program: { key: agent.key }, app: agent.app }],
      (key: string) => menuStore.get(key),
      (key: string, value: unknown) => menuStore.set(key, value),
      (name: string, args: any) => menuCalls.push({ name, args }),
      () => "/tmp/menu",
    );
    menuSleep("sp-menu");
    const menuArgv = (menuStore.get("spaces.sleeping") as any[])[0].tabs[0].panes[0].argv;
    expect(sidebarArgv).toEqual(agent.argv);
    expect(menuArgv).toEqual(sidebarArgv);
  }
});

test("wakeSpace restores each extra pane name after publication", async () => {
  const h = setup();
  h.sleepSpace("sp-1");
  const [snap] = h.getSleepingSpaces();
  snap.tabs[0].panes.push({ cwd: "/tmp/api/src", mod: "files", name: "extra", argv: null });
  await h.wakeSpace(snap.id, h.cx);
  expect(h.calls.filter((c: any) => c.name === "pane.split")).toHaveLength(1);
  expect(h.calls.some((c: any) => c.name === "pane.rename" && c.args.name === "extra")).toBe(true);
});

test("wakeSpace restores terminal panes with saved cwd across tabs", async () => {
  const h = setup({ delay: 2 });
  h.sleepSpace("sp-1");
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
  h.sleepSpace("sp-1");
  const [snap] = h.getSleepingSpaces();
  const failed = setup({ publish: false });
  failed.sleepSpace("sp-1");
  const [failedSnap] = failed.getSleepingSpaces();
  let waits = 0;
  await failed.wakeSpace(failedSnap.id, { sleep: async () => { waits++; await failed.cx.sleep(50); } });
  expect(waits).toBeGreaterThan(0);
  expect(failed.getSleepingSpaces()).toHaveLength(1);
});

test("wake retry resumes the same partially restored space without duplicate commands", async () => {
  const h = setup({ holdTerminalOpenAt: 2 });
  h.sleepSpace("sp-1");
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

  expect(h.getSleepingSpaces().map((s: any) => s.name)).toEqual(["api"]);
  expect(h.getSpaces().map((s: any) => s.id)).toEqual(["sp-2"]);
});

test("discardSleepingSpace removes snapshot without waking", () => {
  const h = setup();
  h.sleepSpace("sp-1");
  const [snap] = h.getSleepingSpaces();
  h.discardSleepingSpace(snap.id);
  expect(h.getSleepingSpaces()).toHaveLength(0);
});
