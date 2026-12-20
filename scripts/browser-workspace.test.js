import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { ViewportSyncQueue, PendingRpcDrain, canPollBrowser, withConsumerId } from "../defaults/mods/herdr-browser/frame-polling.js";
import {
  activeTabForProfile,
  isProfileForSpace,
  profileIdForSpace,
  tabsForProfile,
  workspaceResultIsCurrent,
} from "../defaults/mods/herdr-browser/workspace.js";

const browserSource = readFileSync(join(import.meta.dir, "../defaults/mods/herdr-browser/main.js"), "utf8")
  .replace(/^import \{[\s\S]*?\} from ["'][^"']+["'];\s*/gm, "")
  .replace("export default class HerdrBrowser extends View", "class HerdrBrowser extends View");

function makeBrowser(spaceId = "sp-a", initialShared = {}, commands = []) {
  let currentSpaces = [{ id: spaceId, active: true, tabs: [] }];
  const sharedValues = new Map(Object.entries(initialShared));
  const tasks = [];
  const timers = [];
  const commandQueue = [...commands];
  const windowState = { visible: true, active: false };
  let viewportFocused = false;
  let checkingValue = true;
  const noop = () => {};
  const View = class {};
  const input = () => ({ on: noop, value: () => "", set_value: noop, focus: noop });
  const InputState = { new: input };
  const HerdrBrowser = new Function(
    "View", "div", "svg", "shmSurface", "Button", "h_flex", "Input", "InputState", "v_flex",
    "checking", "exec", "focused", "nextCommand", "panes", "props", "run", "setShared", "shared", "spaces", "theme", "window",
    "PendingRpcDrain", "canPollBrowser", "withConsumerId", "shouldPollTabList", "frameCaptureParams", "shouldRequestFrameCapture", "shouldSyncActiveTab", "ViewportSyncQueue",
    "activeTabForProfile", "isProfileForSpace", "profileIdForSpace", "tabsForProfile", "workspaceResultIsCurrent",
    `${browserSource}\nreturn HerdrBrowser;`,
  )(
    View, noop, noop, noop, noop, noop, noop, InputState, noop,
    () => checkingValue, noop, () => null, async () => commandQueue.shift() ?? null, () => [], () => null, noop,
    (key, value) => sharedValues.set(key, value), (key) => sharedValues.get(key), () => currentSpaces,
    () => ({}), () => windowState,
    PendingRpcDrain, canPollBrowser, withConsumerId, () => false, () => ({}), () => false, () => false, ViewportSyncQueue,
    activeTabForProfile, isProfileForSpace, profileIdForSpace, tabsForProfile, workspaceResultIsCurrent,
  );
  const cx = {
    focus_handle: () => ({ focus: noop, is_focused: () => viewportFocused }),
    spawn(task) { tasks.push(task); },
    notify: noop,
    timer: { every: (_ms, callback) => timers.push(callback), after: noop },
  };
  const browser = new HerdrBrowser();
  browser.init({}, cx);
  return {
    browser,
    cx,
    tasks,
    timers,
    sharedValues,
    activate(id) { currentSpaces = [{ id, active: true, tabs: [] }]; },
    setWindowActive(active) { windowState.active = active; },
    setViewportFocused(focused) { viewportFocused = focused; },
    setChecking(checking) { checkingValue = checking; },
  };
}

describe("browser workspace isolation", () => {
  test("A and B map to stable, valid, distinct persistent profile ids", () => {
    const a = profileIdForSpace("sp-a");
    const b = profileIdForSpace("sp-b");
    expect(a).toBe(profileIdForSpace("sp-a"));
    expect(a).not.toBe("default");
    expect(a).not.toBe(b);
    expect(a.length).toBeLessThanOrEqual(64);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(isProfileForSpace(a, a)).toBe(true);
    expect(isProfileForSpace(b, a)).toBe(false);
  });

  test("A→B→A keeps the existing pane on A's profile and tab without reload or new navigation", async () => {
    const profileA = profileIdForSpace("sp-a");
    const profileB = profileIdForSpace("sp-b");
    const { browser, cx, tasks, activate, sharedValues } = makeBrowser("sp-a", {
      [`browser.active-tab:sp-a:${profileA}`]: "tab-a",
    });
    const operations = [];
    const tabs = [
      { id: "default-tab", profile_id: "default", active: false, url: "https://default.example" },
      { id: "tab-a", profile_id: profileA, active: false, url: "https://a.example" },
      { id: "tab-b", profile_id: profileB, active: true, url: "https://b.example" },
    ];
    browser.fastRpc = async (method, params) => {
      operations.push([method, params]);
      if (method === "consumer.acquire") return { consumer_id: "test-lease" };
      if (method === "consumer.release") return { released: true };
      if (method === "settings.get") return { home_page: "https://home.example", appearance: "system" };
      if (method === "profile.list") return [{ id: "default", name: "Padrão" }, { id: profileA, name: "Herdr workspace sp-a" }];
      if (method === "tab.list") return tabs;
      throw new Error(`unexpected RPC ${method}`);
    };
    browser.syncViewportToPane = () => {};
    const boot = tasks.shift();
    await boot(cx);

    expect(browser.profileId).toBe(profileA);
    expect(browser.profileId).not.toBe("default");
    expect(browser.tabs.map((tab) => tab.id)).toEqual(["tab-a"]);
    expect(browser.activeTabId).toBe("tab-a");

    const originalTabs = browser.tabs;
    activate("sp-b"); // B has no browser copy, so A's view remains hidden and alive.
    expect(browser.tabs).toBe(originalTabs);
    activate("sp-a");
    expect(browser.workspaceId).toBe("sp-a");
    expect(browser.profileId).toBe(profileA);
    expect(browser.tabs).toBe(originalTabs);
    expect(browser.activeTabId).toBe("tab-a");
    expect(operations.map(([method]) => method)).toEqual(["consumer.acquire", "settings.get", "profile.list", "tab.list"]);
    expect(sharedValues.get(`browser.active-tab:sp-a:${profileA}`)).toBe("tab-a");
  });

  test("tabs and active focus stay inside the selected profile", () => {
    const profileA = profileIdForSpace("sp-a");
    const profileB = profileIdForSpace("sp-b");
    const allTabs = [
      { id: "a-1", profile_id: profileA, active: false },
      { id: "b-1", profile_id: profileB, active: true },
      { id: "a-2", profile_id: profileA, active: false },
    ];
    expect(tabsForProfile(allTabs, profileA).map((tab) => tab.id)).toEqual(["a-1", "a-2"]);
    expect(activeTabForProfile(allTabs, profileA, "a-2")).toBe("a-2");
    expect(activeTabForProfile(allTabs, profileA, "b-1")).toBe("a-1");
  });

  test("focus command cannot select or navigate a tab from default or workspace B", async () => {
    const profileA = profileIdForSpace("sp-a");
    const profileB = profileIdForSpace("sp-b");
    const allTabs = [
      { id: "default-tab", profile_id: "default", active: false, url: "https://default.example" },
      { id: "tab-a", profile_id: profileA, active: false, url: "https://a.example" },
      { id: "tab-b", profile_id: profileB, active: true, url: "https://b.example" },
    ];
    const { browser, cx, tasks, setChecking } = makeBrowser("sp-a", {
      [`browser.active-tab:sp-a:${profileA}`]: "tab-a",
    }, ["focus", null]);
    const operations = [];
    browser.fastRpc = async (method, params) => {
      operations.push([method, params]);
      if (method === "consumer.acquire") return { consumer_id: "lease-a" };
      if (method === "settings.get") return { home_page: "https://home.example" };
      if (method === "profile.list") return [{ id: "default", name: "Padrão" }, { id: profileA, name: "Herdr workspace sp-a" }];
      if (method === "tab.list") return allTabs;
      if (method === "tab.goto") return {};
      throw new Error(`unexpected RPC ${method}`);
    };
    browser.syncViewportToPane = () => {};
    await tasks.shift()(cx);
    setChecking(false);
    browser.listenCommands(cx);
    await tasks.shift()(cx);

    expect(browser.tabs.map((tab) => tab.id)).toEqual(["tab-a"]);
    expect(browser.activeTabId).toBe("tab-a");
    browser.navigate("https://safe-a.example", cx);
    await tasks.shift()(cx);
    expect(operations.find(([method]) => method === "tab.goto")?.[1].tab_id).toBe("tab-a");
  });

  test("a delayed focus command for hidden workspace A does not refresh tabs while B is active", async () => {
    const profileA = profileIdForSpace("sp-a");
    const { browser, cx, tasks, activate, setChecking } = makeBrowser("sp-a", {}, ["focus", null]);
    const operations = [];
    browser.fastRpc = async (method) => {
      operations.push(method);
      if (method === "consumer.acquire") return { consumer_id: "lease-a" };
      if (method === "settings.get") return { home_page: "https://home.example" };
      if (method === "profile.list") return [{ id: profileA, name: "Herdr workspace sp-a" }];
      if (method === "tab.list") return [{ id: "tab-a", profile_id: profileA, active: true }];
      throw new Error(`unexpected RPC ${method}`);
    };
    browser.syncViewportToPane = () => {};
    await tasks.shift()(cx);
    operations.length = 0;
    setChecking(false);
    activate("sp-b");
    browser.listenCommands(cx);
    await tasks.shift()(cx);
    expect(operations).toEqual([]);
  });

  test("blurs the previous tab before focusing the newly active tab", async () => {
    const { browser, setWindowActive, setViewportFocused, setChecking } = makeBrowser();
    const operations = [];
    const lease = "lease-a";
    const previousRpc = globalThis.__herdrBrowserRpc;
    globalThis.__herdrBrowserRpc = async (method, params) => {
      operations.push([method, params]);
      return {};
    };
    browser.consumerId = lease;
    browser.desiredFocus = { tabId: "tab-old", consumerId: lease, focused: true, generation: 1 };
    browser.syncedFocus = { ...browser.desiredFocus };
    setWindowActive(true);
    setViewportFocused(true);
    setChecking(false);

    try {
      browser.syncFocusState({ id: "tab-new" }, null);
      await browser.inputChain;
    } finally {
      if (previousRpc === undefined) delete globalThis.__herdrBrowserRpc;
      else globalThis.__herdrBrowserRpc = previousRpc;
    }

    expect(operations.map(([method, params]) => [method, params.tab_id, params.focused])).toEqual([
      ["tab.focus", "tab-old", false],
      ["tab.focus", "tab-new", true],
    ]);
  });

  test("sends final blur before close and keeps closed-operation guard", async () => {
    const { browser } = makeBrowser();
    const operations = [];
    const lease = "lease-close";
    const previousRpc = globalThis.__herdrBrowserRpc;
    globalThis.__herdrBrowserRpc = async (method, params) => {
      operations.push([method, params]);
      return {};
    };
    browser.consumerId = lease;
    browser.syncedFocus = { tabId: "tab-a", consumerId: lease, focused: true, generation: 1 };

    try {
      await browser.close();
      await expect(browser.fastRpc("tab.list", {}, ["tabs"])).rejects.toThrow("browser pane is closed");
    } finally {
      if (previousRpc === undefined) delete globalThis.__herdrBrowserRpc;
      else globalThis.__herdrBrowserRpc = previousRpc;
    }

    expect(operations.map(([method]) => method)).toEqual(["tab.focus", "consumer.release"]);
    expect(operations[0][1]).toMatchObject({ tab_id: "tab-a", focused: false });
  });

  test("lease RPCs fail closed instead of invoking unsupported CLI subcommands", async () => {
    const { browser } = makeBrowser();
    const cliCalls = [];
    browser.rpc = async (args) => { cliCalls.push(args); return {}; };

    await expect(browser.fastRpc("consumer.acquire", {}, ["consumer", "acquire"])).rejects.toThrow("daemon_not_running");
    expect(cliCalls).toEqual([]);
  });

  test("late callbacks apply only to their workspace generation", () => {
    expect(workspaceResultIsCurrent("sp-a", 4, "sp-a", 4)).toBe(true);
    expect(workspaceResultIsCurrent("sp-a", 4, "sp-b", 4)).toBe(false);
    expect(workspaceResultIsCurrent("sp-a", 4, "sp-a", 5)).toBe(false);
  });

  test("a boot result arriving after close cannot populate the closed workspace copy", async () => {
    const profileA = profileIdForSpace("sp-a");
    const { browser, cx, tasks } = makeBrowser("sp-a");
    let finishTabs;
    const operations = [];
    browser.fastRpc = async (method) => {
      operations.push(method);
      if (method === "consumer.acquire") return { consumer_id: "test-lease" };
      if (method === "consumer.release") return { released: true };
      if (method === "settings.get") return { home_page: "https://home.example" };
      if (method === "profile.list") return [{ id: profileA, name: "Herdr workspace sp-a" }];
      if (method === "tab.list") return new Promise((resolve) => { finishTabs = resolve; });
      throw new Error(`unexpected RPC ${method}`);
    };
    browser.syncViewportToPane = () => {};
    const boot = tasks.shift();
    const pending = boot(cx);
    while (!finishTabs) await Promise.resolve();
    await browser.close();
    finishTabs([{ id: "tab-a", profile_id: profileA, active: true, url: "https://a.example" }]);
    await pending;
    expect(browser.tabs).toEqual([]);
    expect(operations).toEqual(["consumer.acquire", "settings.get", "profile.list", "tab.list", "consumer.release"]);
  });
  test("hidden workspace can renew its consumer without polling another workspace or capturing frames", async () => {
    const { browser, cx, timers, tasks, activate } = makeBrowser("sp-a");
    browser.consumerId = "test-lease";
    browser.lastConsumerRenewAt = 0;
    const operations = [];
    browser.fastRpc = async (name, params) => { operations.push([name, params]); return {renewed:true}; };
    browser.startPolling(cx);
    const before = tasks.length;
    activate("sp-b");
    timers.at(-1)(cx);
    await Promise.resolve();
    expect(operations).toEqual([["consumer.renew", {consumer_id:"test-lease"}]]);
    expect(tasks.length).toBe(before);
  });

});

describe("browser input", () => {
  test("60 distinct drag samples per second reach an idle transport", async () => {
    const { browser, cx } = makeBrowser();
    const handler = browserSource.split(".on_window_mouse_move(")[1].split(")\n        .on_window_mouse_up")[0];
    let now = 1000;
    const move = new Function("tab", "Date", `return ${handler}`).call(browser, { id: "a" }, { now: () => now });
    browser.pointerDownInViewport = browser.pointerDragged = true;
    browser.mapPointer = e => e.local_position;
    let count = 0;
    browser.fastRpc = async () => { count++; };
    for (let x = 1; x <= 60; x++) {
      now += 1000 / 60;
      move({ local_position: { x, y: 0 } }, cx);
      await browser.inputChain;
    }
    expect(count).toBe(60);
  });

  test("slow move preserves up, key and next tab boundaries", async () => {
    const { browser } = makeBrowser();
    const events = [];
    let release;
    browser.fastRpc = async (_, p) => {
      events.push([p.tab_id, p.kind, p.x]);
      if (events.length === 1) await new Promise(resolve => { release = resolve; });
    };
    browser.sendMouseMove({ x: 1, y: 0 }, "a");
    await Promise.resolve();
    for (const x of [2, 3]) browser.sendMouseMove({ x, y: 0 }, "a");
    browser.sendMouse("up", { x: 4, y: 0 }, 0, "a");
    browser.sendKey("press", "Enter", "a");
    browser.sendMouseMove({ x: 5, y: 0 }, "a");
    browser.sendMouseMove({ x: 6, y: 0 }, "b");
    release();
    await browser.inputChain;
    expect(events).toEqual([["a","move",1], ["a","move",3], ["a","up",4],
      ["a","press",undefined], ["a","move",5], ["b","move",6]]);
  });

  test("scroll starts immediately and drains deltas per tab after failure", async () => {
    const { browser, cx } = makeBrowser();
    const events = [];
    browser.fastRpc = async (_, p) => {
      events.push([p.tab_id, p.dy]);
      if (events.length === 1) throw Error("offline");
    };
    for (const [tab, dy] of [["a",1], ["a",2], ["a",3], ["b",4]]) browser.queueScroll(0,0,0,dy,tab,cx);
    expect(events).toEqual([["a",1]]);
    await new Promise(resolve => setImmediate(resolve));
    expect(events).toEqual([["a",1], ["a",5], ["b",4]]);
  });
});

test("reopening after lease expiry restores the workspace tab without another create", async () => {
  const profile = profileIdForSpace("sp-a");
  const tabs = [];
  let leases = 0;
  for (const attempt of [1, 2]) {
    const { browser, cx, tasks, timers, activate } = makeBrowser();
    browser.syncViewportToPane = () => {};
    browser.fastRpc = async (method, params) => {
      if (method === "consumer.acquire") return { consumer_id: String(++leases) };
      if (method === "consumer.renew") return { renewed: false };
      if (method === "profile.list") return [{ id: profile, name: "Herdr workspace sp-a" }];
      if (method === "tab.list") return [...tabs];
      if (method === "tab.create") {
        const tab = { ...params, id: "tab-a", active: true };
        tabs.push(tab);
        return tab;
      }
    };
    await tasks.shift()(cx);
    expect(browser.error || null).toBeNull();
    expect(browser.consumerId).toBe(String(attempt));
    expect(browser.activeTabId).toBe("tab-a");
    expect(tabs.map(t => t.profile_id)).toEqual([profile]);
    if (attempt === 1) {
      activate("sp-b");
      timers[0](cx);
      await Promise.resolve();
      expect(browser.consumerId).toBeNull();
    }
  }
});
