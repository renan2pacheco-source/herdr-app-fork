import { test, expect } from "bun:test";
import { readFile } from "node:fs/promises";

const source = (await readFile(new URL("../defaults/mods/spaces/main.js", import.meta.url), "utf8"))
  .replace(/^import .*;\n/gm, "")
  .replace("export default class Spaces", "class Spaces")
  .replace(/^export /gm, "");

function setup(createSpace = true) {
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
  const currentPanes = [
    { tab: "t-1", cwd: "/tmp/api", program: { key: "claude" }, app: "claude-code" },
    { tab: "t-2", cwd: "/tmp/api/pkg", program: { key: "zsh" }, app: null },
  ];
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
      if (name === "space.close") {
        currentSpaces = currentSpaces.filter((s) => s.id !== args.id);
      } else if (name === "space.new" && createSpace) {
        currentSpaces.push({
          id: "sp-new",
          name: (args.name as string) || "api",
          named: Boolean(args.name),
          folder: (args.folder as string) || "",
          machine: (args.machine as string) || null,
          active: true,
          status: null,
          tabs: [{ id: "t-new-1", name: (args.tab as string) || "1", named: Boolean(args.tab) }],
        });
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

  return { ...env, store, calls, getSpaces: () => currentSpaces };
}

test("sleepSpace saves snapshot and closes space, wakeSpace restores it", () => {
  const h = setup();
  expect(h.sleepSpace("sp-1")).toBe(true);
  expect(h.calls).toContainEqual({ name: "space.close", args: { id: "sp-1" } });

  const sleeping = h.getSleepingSpaces();
  expect(sleeping).toHaveLength(1);
  expect(sleeping[0].name).toBe("api");
  expect(sleeping[0].color).toBe("ansi4");
  expect(sleeping[0].tabs).toHaveLength(2);
  expect(sleeping[0].tabs[0].panes[0].argv).toEqual(["claude", "--continue"]);

  expect(h.wakeSpace(sleeping[0].id)).toBe(true);
  expect(h.calls.some((c: any) => c.name === "space.new" && c.args.name === "api" && c.args.tab === "server")).toBe(true);
  expect(h.calls.some((c: any) => c.name === "tab.new" && c.args.space === "sp-new" && c.args.folder === "/tmp/api/pkg")).toBe(true);
  expect(h.store.get("space.colors")["sp-new"]).toBe("ansi4");
  expect(h.getSleepingSpaces()).toHaveLength(0);
});

test("wakeSpace splits every extra pane in each restored tab", () => {
  const h = setup();
  h.sleepSpace("sp-1");
  const [snap] = h.getSleepingSpaces();
  snap.tabs[0].panes.push({ cwd: "/tmp/api/src", mod: null, name: "extra", argv: null });
  h.wakeSpace(snap.id);
  expect(h.calls.filter((c: any) => c.name === "pane.split")).toHaveLength(1);
});

test("wakeSpace retains snapshot when space.new does not create a space", () => {
  const h = setup();
  h.sleepSpace("sp-1");
  const [snap] = h.getSleepingSpaces();
  const failed = setup(false);
  failed.sleepSpace("sp-1");
  const [failedSnap] = failed.getSleepingSpaces();
  failed.wakeSpace(failedSnap.id);
  expect(failed.getSleepingSpaces()).toHaveLength(1);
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
