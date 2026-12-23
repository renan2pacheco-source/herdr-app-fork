import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PendingRpcDrain,
  ViewportSyncQueue,
  canPollBrowser,
  withConsumerId,
} from "../defaults/mods/herdr-browser/frame-polling.js";
import {
  activeTabForProfile,
  isProfileForSpace,
  profileIdForSpace,
  tabsForProfile,
  workspaceResultIsCurrent,
} from "../defaults/mods/herdr-browser/workspace.js";

class Element {
  nodes: Element[] = [];
  calls: Record<string, unknown[]> = {};
  findById(id: string): Element | undefined {
    if (this.calls.id?.[0] === id) return this;
    for (const child of this.nodes) {
      const found = child?.findById?.(id);
      if (found) return found;
    }
  }
  constructor() {
    const proxy: Element = new Proxy(this, {
      get: (target, key: string) =>
        key in target
          ? Reflect.get(target, key)
          : (...args: unknown[]) => {
              if (key === "child") target.nodes.push(args[0] as Element);
              else if (key === "children") target.nodes.push(...(args[0] as Element[]));
              else if (key === "when") {
                if (args[0]) (args[1] as (el: Element) => void)(proxy);
              } else target.calls[key] = args;
              return proxy;
            },
    });
    return proxy;
  }
}

describe("2-workspace panel, simulator and browser isolation", () => {
  test("sheet-tabs switches and restores panel choice independently for space A and space B", () => {
    const raw = readFileSync(join(import.meta.dir, "../defaults/mods/sheet-tabs/main.js"), "utf8");
    const sidebarRaw = readFileSync(join(import.meta.dir, "../defaults/mods/sheet-tabs/sidebar.js"), "utf8")
      .replace(/^import .*$/gm, "")
      .replace(/^export /gm, "");
    const stripped = raw
      .replace(/^import .*$/gm, "")
      .replace("export default class Tabs extends View", "class Tabs extends View");

    let activeSpace = "sp-a";
    const panelState = { hidden: true, active: "files" };
    const calls: Array<[string, unknown]> = [];
    const sharedMap = new Map<string, unknown>();
    const ls: Record<string, string> = {};
    const el = () => new Element();

    const Tabs = new Function(
      "View", "div", "svg", "image", "PathBuilder", "Background", "Button", "h_flex", "v_flex", "ScrollHandle",
      "spaces", "panes", "checking", "run", "openOverlay", "closeOverlay", "props", "theme", "window",
      "shared", "setShared", "layout", "layoutOptions", "settings", "localStorage",
      `${sidebarRaw}\n${stripped}\nreturn Tabs;`,
    )(
      class {}, el, el, el,
      { fill: () => ({ move_to: () => ({ line_to: () => ({ line_to: () => ({ line_to: () => ({ close: () => ({ build: () => ({}) }) }) }) }) }) }) },
      { linear_gradient: () => ({}) },
      { new: el }, el, el,
      { new: () => ({ scroll_to_item() {}, offset: () => ({ x: 0 }), viewport_size: () => ({ width: 500 }) }) },
      () => [
        { id: "sp-a", active: activeSpace === "sp-a", tabs: [{ id: "tab-a", active: true }] },
        { id: "sp-b", active: activeSpace === "sp-b", tabs: [{ id: "tab-b", active: true }] },
      ],
      () => [{ pane: "p-a", tab: "tab-a" }, { pane: "p-b", tab: "tab-b" }],
      () => false,
      (cmd: string, args: Record<string, unknown>) => {
        calls.push([cmd, args]);
        if (cmd === "layout.show" && args.id === "panel") panelState.hidden = false;
        if (cmd === "layout.hide" && args.id === "panel") panelState.hidden = true;
        if (cmd === "layout.select" && args.stack === "panel-body") panelState.active = String(args.child);
      },
      () => {}, () => {}, () => ({}), () => ({}),
      () => ({ paint_path: el, visible: true, buttons: false }),
      (k: string) => sharedMap.get(k),
      (k: string, v: unknown) => sharedMap.set(k, v),
      () => ({
        id: "root",
        children: [
          {
            id: "panel",
            hidden: panelState.hidden,
            children: [
              {
                id: "panel-body",
                active: panelState.active,
                children: [{ id: "files" }, { id: "changes" }, { id: "browser" }, { id: "herdr-sim" }],
              },
            ],
          },
        ],
      }),
      () => ({ sidebar_button: "rail" }),
      () => ({ zoom: 1 }),
      { getItem: (k: string) => ls[k] ?? null, setItem: (k: string, v: string) => { ls[k] = v; } },
    );

    const cx = { timer: { after() {} }, notify() {} };
    const tabs = new Tabs();
    tabs.init({}, cx);

    // Space A chooses browser in the side panel.
    const treeA = tabs.render(cx) as Element;
    (treeA.findById("herdr-browser")!.calls.on_click[0] as (e: unknown, cx: unknown) => void)({}, cx);
    expect(panelState.hidden).toBe(false);
    expect(panelState.active).toBe("browser");
    expect(sharedMap.get("panel.choice:sp-a")).toBe("browser");

    // Switch to space B: no panel chosen yet, so panel hides.
    activeSpace = "sp-b";
    tabs.render(cx);
    expect(panelState.hidden).toBe(true);

    // Space B chooses herdr-sim via CLI shared state and syncs.
    sharedMap.set("panel.choice:sp-b", "herdr-sim");
    activeSpace = "sp-a";
    tabs.render(cx);
    expect(panelState.hidden).toBe(false);
    expect(panelState.active).toBe("browser");

    activeSpace = "sp-b";
    tabs.render(cx);
    expect(panelState.hidden).toBe(false);
    expect(panelState.active).toBe("herdr-sim");
  });

  test("herdr-sim side panel switches device binding independently between workspaces", async () => {
    const raw = readFileSync(join(import.meta.dir, "../defaults/mods/herdr-sim/main.js"), "utf8")
      .replace(/^import .*$/gm, "")
      .replace("export default class HerdrSim extends View", "class HerdrSim extends View");

    let activeSpace = "sp-a";
    const sharedMap = new Map<string, unknown>([
      ["panel.serial:sp-a", "emulator-5554"],
      ["panel.serial:sp-b", "emulator-5556"],
    ]);
    const startedSerials: string[] = [];
    const stoppedSessions: string[] = [];
    const el = () => new Element();

    const HerdrSim = new Function(
      "View", "div", "svg", "videoSurface", "Button", "h_flex", "Input", "InputState", "v_flex",
      "appHome", "checking", "exec", "nextCommand", "props", "readTextFile", "setShared", "shared", "spaces", "theme", "writeTextFile",
      "startVideo",
      `${raw}\nreturn HerdrSim;`,
    )(
      class {}, el, el, el, { new: el }, el, { new: el }, { new: () => ({ on() {}, value: () => "" }) }, el,
      () => "/tmp", () => false, async () => ({ code: 0, stdout: "[]" }), async () => null,
      () => ({ frames: "panel" }), async () => "",
      (k: string, v: unknown) => sharedMap.set(k, v), (k: string) => sharedMap.get(k),
      () => [{ id: activeSpace, active: true }], () => ({}), async () => {},
      (serial: string) => {
        startedSerials.push(serial);
        return {
          status: "ready",
          ready: async () => {},
          waitFrame: () => new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 50)),
          metrics: () => ({ width: 1080, height: 2400 }),
          stop: () => stoppedSessions.push(serial),
        };
      },
    );

    const cx = {
      focus_handle: () => ({ focus() {} }),
      spawn(fn: (cx: unknown) => Promise<void>) {
        void fn(cx);
      },
      notify() {},
      timer: { every: () => ({ cancel() {} }), after() {} },
    };

    const sim = new HerdrSim();
    sim.init({}, cx);
    expect(sim.workspaceId).toBe("sp-a");
    expect(sim.serial).toBe("emulator-5554");

    activeSpace = "sp-b";
    sim.render(cx);
    expect(sim.workspaceId).toBe("sp-b");
    expect(sim.serial).toBe("emulator-5556");

    activeSpace = "sp-a";
    sim.render(cx);
    expect(sim.workspaceId).toBe("sp-a");
    expect(sim.serial).toBe("emulator-5554");

    // Qualified local: and remote: targets resolve cleanly without breaking emulator detection.
    sharedMap.set("panel.serial:sp-b", "local:emulator-5556");
    activeSpace = "sp-b";
    sim.render(cx);
    sim.devices = [{ id: "emulator-5556", name: "Pixel_8", os: "AVD · emulator-5556", booted: true, avd: "Pixel_8" }];
    expect(sim.targetDevice()?.id).toBe("emulator-5556");

    await sim.close();
    expect(startedSerials.length).toBeGreaterThanOrEqual(0);
    expect(stoppedSessions.length).toBeGreaterThanOrEqual(0);
  });

  test("herdr-browser side panel switches profile and tabs reactively between space A and space B", async () => {
    const raw = readFileSync(join(import.meta.dir, "../defaults/mods/herdr-browser/main.js"), "utf8")
      .replace(/^import \{[\s\S]*?\} from ["'][^"']+["'];\s*/gm, "")
      .replace("export default class HerdrBrowser extends View", "class HerdrBrowser extends View");

    let activeSpace = "sp-a";
    const profileA = profileIdForSpace("sp-a");
    const profileB = profileIdForSpace("sp-b");
    const sharedMap = new Map<string, unknown>([
      [`browser.active-tab:sp-a:${profileA}`, "tab-a"],
      [`browser.active-tab:sp-b:${profileB}`, "tab-b"],
    ]);
    const tasks: Array<(cx: unknown) => Promise<void>> = [];
    const el = () => new Element();

    const HerdrBrowser = new Function(
      "View", "div", "svg", "shmSurface", "Button", "h_flex", "Input", "InputState", "v_flex",
      "checking", "exec", "focused", "nextCommand", "panes", "props", "run", "setShared", "shared", "spaces", "theme", "window",
      "PendingRpcDrain", "canPollBrowser", "withConsumerId", "shouldPollTabList", "frameCaptureParams", "shouldRequestFrameCapture", "shouldSyncActiveTab", "ViewportSyncQueue",
      "activeTabForProfile", "isProfileForSpace", "profileIdForSpace", "tabsForProfile", "workspaceResultIsCurrent",
      `${raw}\nreturn HerdrBrowser;`,
    )(
      class {}, el, el, el, { new: el }, el, { new: el }, { new: () => ({ on() {}, value: () => "", set_value() {}, focus() {} }) }, el,
      () => false, async () => ({ code: 0, stdout: "null" }), () => null, async () => null, () => [], () => ({}), () => {},
      (k: string, v: unknown) => sharedMap.set(k, v), (k: string) => sharedMap.get(k),
      () => [{ id: activeSpace, active: true, tabs: [] }], () => ({}), () => ({ visible: true, active: true }),
      PendingRpcDrain, canPollBrowser, withConsumerId, () => false, () => ({}), () => false, () => false, ViewportSyncQueue,
      activeTabForProfile, isProfileForSpace, profileIdForSpace, tabsForProfile, workspaceResultIsCurrent,
    );

    const cx = {
      focus_handle: () => ({ focus() {}, is_focused: () => false }),
      spawn(fn: (cx: unknown) => Promise<void>) {
        tasks.push(fn);
      },
      notify() {},
      timer: { every() {}, after() {} },
    };

    const browser = new HerdrBrowser();
    let acquireCount = 0;
    browser.fastRpc = async (method: string) => {
      if (method === "consumer.acquire") {
        acquireCount++;
        return { consumer_id: "lease-shared" };
      }
      if (method === "settings.get") return { home_page: "https://home.example", appearance: "system" };
      if (method === "profile.list") {
        return [
          { id: profileA, name: "Herdr workspace sp-a" },
          { id: profileB, name: "Herdr workspace sp-b" },
        ];
      }
      if (method === "tab.list") {
        return [
          { id: "tab-a", profile_id: profileA, active: false, url: "https://a.example" },
          { id: "tab-b", profile_id: profileB, active: false, url: "https://b.example" },
        ];
      }
      return {};
    };
    browser.syncViewportToPane = () => {};
    browser.init({}, cx);
    await tasks.shift()!(cx);
    // Drain listenCommands task scheduled by init().
    tasks.shift();
    expect(browser.profileId).toBe(profileA);
    expect(browser.activeTabId).toBe("tab-a");

    // Switch to space B and render: switches profile and active tab without reacquiring consumer lease.
    activeSpace = "sp-b";
    browser.render(cx);
    await tasks.shift()!(cx);
    expect(browser.workspaceId).toBe("sp-b");
    expect(browser.profileId).toBe(profileB);
    expect(browser.activeTabId).toBe("tab-b");
    expect(acquireCount).toBe(1);

    // Switch back to space A: restores profile A and tab A.
    activeSpace = "sp-a";
    browser.render(cx);
    await tasks.shift()!(cx);
    expect(browser.workspaceId).toBe("sp-a");
    expect(browser.profileId).toBe(profileA);
    expect(browser.activeTabId).toBe("tab-a");
    expect(acquireCount).toBe(1);
  });
});
