import { test, expect } from "bun:test";
import { readFile } from "node:fs/promises";
import { validatePrivateWssEndpoint } from "./mobile-bridge/config.ts";

// What a click in the Settings window writes to settings.json, without a window or a core.
const source = await readFile(new URL("../defaults/frame/settings/main.js", import.meta.url), "utf8");
// settings.json as the mod sees it through readTextFile / writeTextFile.
const disk: {
  raw: string | null;
  writes: number;
  fail?: string;
  readFail?: string;
  race?: string;
  beforeWrite?: () => Promise<void>;
  toasts: any[];
} = { raw: null, writes: 0, toasts: [] };

function resetDisk(raw: string | null, { fail, readFail, race }: Pick<typeof disk, "fail" | "readFail" | "race"> = {}) {
  Object.assign(disk, { raw, writes: 0, fail, readFail, race, beforeWrite: undefined, toasts: [] });
  shown.name = "example";
}

function delayNextWrite() {
  let signalStarted!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => { signalStarted = resolve; });
  const released = new Promise<void>((resolve) => { release = resolve; });
  disk.beforeWrite = () => {
    disk.beforeWrite = undefined;
    signalStarted();
    return released;
  };
  return { started, release };
}
const shown = {
  name: "example",
  options: {
    zebra: { kind: "switch", label: "Zebra", default: false },
    apple: { kind: "switch", label: "Apple", default: true },
    mode: { kind: "choice", label: "Sidebar button", default: "rail", choices: [
      { value: "rail", label: "Rail" }, { value: "hide", label: "Hide" },
    ] },
  },
};
const element: any = new Proxy({}, {
  get: () => () => element,
});
type Rendered = {
  items: (Rendered | string)[];
  id?: string;
  src?: string;
  data?: Uint8Array | string;
  click?: (event: unknown, cx: unknown) => void;
};

function recordElement() {
  const node: Rendered = { items: [] };
  const proxy: any = new Proxy(node, {
    get(target, method) {
      if (method in target || method === "id" || method === "click") {
        if (method === "id" && !target.id) return (id: string) => { target.id = id; return proxy; };
        return Reflect.get(target, method);
      }
      if (method === "child") return (item: Rendered | string) => { node.items.push(item); return proxy; };
      if (method === "children") return (items: Rendered[]) => { node.items.push(...items); return proxy; };
      if (method === "when") return (yes: boolean, build: (el: Rendered) => void) => { if (yes) build(proxy); return proxy; };
      if (method === "on_click") return (action: Rendered["click"]) => { node.click = action; return proxy; };
      return () => proxy;
    },
  });
  return proxy;
}

function* renderedItems(node: Rendered | string): Iterable<Rendered | string> {
  yield node;
  if (typeof node !== "string") for (const child of node.items) yield* renderedItems(child);
}

function control(tree: Rendered | string, id: string) {
  return Array.from(renderedItems(tree)).find((item): item is Rendered => typeof item !== "string" && item.id === id);
}

function activeLayout(tree: Rendered, name: string) {
  const tile = `st-l-${name}`;
  const section = tree.items.find((item) => control(item, tile));
  expect(section).toBeDefined();
  return section!;
}

let record = false;
let platform = "linux";
let wslList: { code: number; stdout: string; stderr: string } | Error;
let execHandler: ((cmd: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>) | null = null;
let qrTextHandler: ((path: string) => Promise<string | null>) | null = null;
let appSettings: Record<string, any> = { zoom: 1 };
const commands: string[] = [];
let otherLayouts: Record<string, { title?: string }> = {};
const makeElement = () => record ? recordElement() : element;
let unavailable: Record<string, unknown> = {};
const values: Record<string, any> = {
  View: class {},
  localAgentInventory: async () => [
    { name: "Alpha", run: ["alpha", "--flag"], path: "/qa/bin/alpha" },
    { name: "Beta", run: ["beta"], path: null },
  ],
  div: makeElement,
  h_flex: makeElement,
  v_flex: makeElement,
  svg: (src: string) => {
    const el = makeElement();
    if (record) el.src = src;
    return el;
  },
  imageData: (bytes: Uint8Array | string) => {
    const el = makeElement();
    if (record) {
      el.src = "imageData";
      el.data = bytes;
    }
    return el;
  },
  Popup: { new: makeElement },
  window: () => ({ platform }),
  settings: () => appSettings,
  updates: () => ({ core: { version: "0.1.22" } }),
  hc: async () => ({ code: 0, stdout: '{"machines":[]}', stderr: "" }),
  exec: async (cmd: string, args: string[] = []) => {
    if (execHandler) return execHandler(cmd, args);
    if (wslList instanceof Error) throw wslList;
    return wslList;
  },
  layout: () => otherLayouts[shown.name] ?? shown,
  layouts: () => ["example", ...Object.keys(otherLayouts)],
  run: (cmd: string, args: { name: string }) => {
    commands.push(cmd);
    if (cmd === "layout.switch") shown.name = args.name;
  },
  layoutOptions: () => ({}),
  unavailableLayoutOptions: () => unavailable,
  shared: () => shown.name,
  appHome: () => "/home",
  notify: (n: any) => { disk.toasts.push(n); },
  readTextFile: async (path: string) => {
    if (qrTextHandler && path.endsWith("/qr.svg")) return qrTextHandler(path);
    if (disk.readFail) throw new Error(disk.readFail);
    return disk.raw;
  },
  writeTextFile: async (_path: string, text: string, expected: string | null) => {
    disk.writes++;
    if (disk.beforeWrite) await disk.beforeWrite();
    if (disk.fail) throw new Error(disk.fail);
    if (disk.race !== undefined) {
      disk.raw = disk.race;
      disk.race = undefined;
    }
    if (expected !== disk.raw) throw new Error("changed since read");
    disk.raw = text;
  },
};
const names = [...source.matchAll(/^import \{([^}]*)\}/gm)].flatMap(m => m[1].split(",").map(n => n.trim()));
const args = names.map(name => values[name] ?? (() => undefined));
const Settings = new Function(...names, source.replace(/^import .*;\n/gm, "").replace("export default class Settings", "return class Settings"))(...args);

function settled(invoke: (cx: unknown) => void) {
  return new Promise<void>((done) => {
    invoke({ spawn: (task: (cx: unknown) => Promise<void>) => task({ notify: done }) });
  });
}

async function change(raw: string | null, edit: (q: Record<string, any>) => void, fail?: string, readFail?: string) {
  resetDisk(raw, { fail, readFail });
  const view = new Settings();
  await settled((cx) => view.change(edit, cx));
  return { view, toasts: disk.toasts };
}

test("unavailable positions keep their row, explain why, and cannot be clicked", () => {
  record = true;
  unavailable = {
    zebra: { blocked: { off: ["usage"] }, active: "on" },
    mode: { blocked: { hide: ["panel"] }, active: "rail" },
  };
  try {
    const view = new Settings();
    const tree = view.layoutOptionRows({});
    const strings = [...renderedItems(tree)].filter((item) => typeof item === "string");
    expect(strings).toContain("Zebra");
    expect(strings).toContain("Requires mod: usage.");
    expect(strings).toContain("Requires mod: panel.");
    expect(control(tree, "st-opt-zebra-0")).toBeDefined();
    expect(control(tree, "st-opt-zebra-0")?.click).toBeUndefined();
    expect(control(tree, "st-opt-zebra-1")?.click).toBeFunction();
    expect(control(tree, "st-opt-mode-0")?.click).toBeFunction();
    expect(control(tree, "st-opt-mode-1")?.click).toBeUndefined();
  } finally {
    record = false;
    unavailable = {};
  }
});

test("a change writes settings.json, keeping what else it holds", async () => {
  const { view, toasts } = await change('{"font_size": 15}', (q) => { q.wsl = "Ubuntu"; });
  expect(JSON.parse(disk.raw!)).toEqual({ font_size: 15, wsl: "Ubuntu" });
  expect(view.person).toEqual({ font_size: 15, wsl: "Ubuntu" });
  expect(toasts).toEqual([]);
});

type Choice = (value: string, cx: unknown) => void;

function captureChoice(view: InstanceType<typeof Settings>, render: () => void) {
  let choose!: Choice;
  view.layoutOptionPicker = (_t: unknown, _id: string, _options: unknown, _selected: unknown, action: Choice) => {
    choose = action;
    return element;
  };
  render();
  return (value: string) => settled((cx) => choose(value, cx));
}

async function clickFirstOption(raw: string, race?: string, clicks = 1) {
  resetDisk(raw, { race });
  const view = new Settings();
  const labels: string[] = [];
  const actions: ((event: unknown, cx: unknown) => void)[] = [];
  view.row = (_t: unknown, label: string) => { labels.push(label); return element; };
  view.toggle = (_t: unknown, _id: string, _on: boolean, action: (event: unknown, cx: unknown) => void) => {
    actions.push(action);
    return element;
  };
  captureChoice(view, () => view.layoutOptionRows({}));
  expect(labels).toEqual(["Zebra", "Apple", "Sidebar button"]);
  await Promise.all(Array.from({ length: clicks }, () => settled((cx) => actions[0](null, cx))));
}

function layoutChoice(view: InstanceType<typeof Settings>) {
  view.row = () => element;
  view.toggle = () => element;
  return captureChoice(view, () => view.layoutOptionRows({}));
}

test("the Layout card follows a pick and brings its options with it", () => {
  resetDisk(null);
  otherLayouts = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [
    `other-${i}`, { title: `Other ${i}` },
  ]));
  record = true;
  try {
    const view = new Settings();
    view.previews = {};
    view.layoutTitles = Object.fromEntries(Object.entries(otherLayouts).map(([name, { title }]) => [name, title]));
    const cx = { spawn() {}, notify() {} };
    const first = view.layoutPicker({}, cx);
    const firstActive = activeLayout(first, "example");
    expect(Array.from(renderedItems(firstActive))).toContain("Zebra");
    expect(control(firstActive, "st-opt-zebra")).toBeDefined();
    expect(control(firstActive, "st-l-other-0")).toBeUndefined();
    expect(Array.from(renderedItems(first))).toContain("11");
    const next = control(first, "st-l-other-0");
    expect(next).toBeDefined();
    next!.click!(null, cx);

    const second = view.layoutPicker({}, cx);
    const active = activeLayout(second, "other-0");
    expect(Array.from(renderedItems(active))).toContain("Other 0");
    expect(Array.from(renderedItems(active))).toContain("This layout has no options.");
    expect(control(second, "st-opt-zebra")).toBeUndefined();
    expect(control(active, "st-l-example")).toBeUndefined();
    expect(Array.from(renderedItems(second))).toContain("11");

    otherLayouts = { "other-0": otherLayouts["other-0"], "other-1": otherLayouts["other-1"] };
    const third = Array.from(renderedItems(view.layoutPicker({}, cx)));
    expect(third).toContain("2");
  } finally {
    record = false;
    otherLayouts = {};
  }
});

test("an option click can save when settings.json is empty", async () => {
  resetDisk("");
  await layoutChoice(new Settings())("hide");
  expect(JSON.parse(disk.raw!)).toEqual({ layouts: { example: { mode: "hide" } } });
  expect(disk.toasts).toEqual([]);
});

test("overlapping clicks keep the layout each control was rendered for", async () => {
  resetDisk('{"layouts":{"example":{"mode":"rail"},"other":{"mode":"hide"}},"keep":1}');
  const view = new Settings();
  const example = layoutChoice(view);
  const write = delayNextWrite();
  const pending = example("hide");
  await write.started;
  shown.name = "other";
  const other = layoutChoice(view);
  const second = other("rail");
  write.release();
  await Promise.all([pending, second]);
  expect(JSON.parse(disk.raw!)).toEqual({ layouts: { example: { mode: "hide" }, other: { mode: "rail" } }, keep: 1 });
  expect(disk.toasts).toEqual([]);
});

test("an option click retries a conflict and preserves unrelated choices", async () => {
  const raw = '{"layouts":{"example":{"retired":"keep"},"other":{"mode":"full"}},"outside":1}';
  const raced = '{"layouts":{"example":{"retired":"keep"},"other":{"mode":"full"}},"outside":2}';
  await clickFirstOption(raw, raced);
  expect(disk.writes).toBe(2);
  expect(JSON.parse(disk.raw!)).toEqual({
    layouts: { example: { retired: "keep", zebra: true }, other: { mode: "full" } },
    outside: 2,
  });
  expect(disk.toasts).toEqual([]);
});

test("two switch clicks before reload flip the latest saved value twice", async () => {
  await clickFirstOption('{"layouts":{"example":{"zebra":"retired","keep":1}}}', undefined, 2);
  expect(JSON.parse(disk.raw!)).toEqual({ layouts: { example: { zebra: false, keep: 1 } } });
  expect(disk.writes).toBeGreaterThanOrEqual(2);
  expect(disk.toasts).toEqual([]);
});

test("an option click leaves malformed settings maps alone", async () => {
  for (const raw of ['{"layouts":[]}', '{"layouts":{"example":[]}}']) {
    await clickFirstOption(raw);
    expect(disk.raw).toBe(raw);
    expect(disk.writes).toBe(0);
    expect(disk.toasts[0].body).toContain("must be an object");
  }
});

test("a broken settings.json is never written over, and says so", async () => {
  for (const raw of ['{"font_size": 15, "theme": "x",}', "null", "[]", "42", "{broken"]) {
    const { toasts } = await change(raw, (q) => { q.wsl = "Ubuntu"; });
    expect(disk.writes).toBe(0);
    expect(toasts).toEqual([{ title: "settings.json has errors: fix it first", level: "error" }]);
  }
});

test("a write that keeps failing is reported, not dropped", async () => {
  const { view, toasts } = await change("{}", (q) => { q.wsl = "Ubuntu"; }, "disk full");
  expect(disk.writes).toBe(3);
  expect(toasts).toEqual([{ title: "Not saved to settings.json", body: "disk full", level: "error" }]);
  expect(view.person?.wsl).toBeUndefined();
});

test("a settings.json that can't be read, or an edit that throws, says why", async () => {
  const unread = await change("{}", (q) => { q.wsl = "Ubuntu"; }, undefined, "permission denied");
  expect(disk.writes).toBe(0);
  expect(unread.toasts).toEqual([{ title: "Cannot read settings.json", body: "permission denied", level: "error" }]);

  const thrown = await change("{}", () => { throw new Error("no such section"); });
  expect(disk.writes).toBe(0);
  expect(thrown.toasts).toEqual([{ title: "Cannot read settings.json", body: "no such section", level: "error" }]);
});

test("Settings surfaces distro list failures and recovers without losing the selected distro", async () => {
  const view = new Settings();
  view.person = { wsl: "Ubuntu" };
  view.wslDistros = [];
  platform = "windows";
  try {
    wslList = new Error("wsl.exe unavailable");
    await view.loadMachines();
    expect(view.wslListError).toContain("Couldn't list WSL distros: Error: wsl.exe unavailable");
    expect(view.person.wsl).toBe("Ubuntu");
    wslList = { code: 1, stdout: "", stderr: "WSL is starting" };
    await view.loadMachines();
    expect(view.wslListError).toContain("WSL is starting");
    wslList = { code: 0, stdout: "Ubuntu\r\n日本語\r\nubuntu\r\ndocker-desktop\r\n", stderr: "" };
    await view.loadMachines();
    expect(view.wslListError).toBeNull();
    expect(view.wslDistros).toEqual(["Ubuntu", "日本語"]);
  } finally {
    platform = "linux";
  }
});

test("Settings WSL Restart runs app.restart without requesting an update", () => {
  const view = new Settings();
  view.person = { wsl: "Ubuntu" };
  view.wslDistros = ["Ubuntu"];
  view.machineList = [];
  commands.length = 0;
  record = true;
  platform = "windows";
  try {
    const restart = control(view.machines({}), "st-wsl-restart");
    expect(restart?.click).toBeFunction();
    restart!.click!(null, {});
    expect(commands).toEqual(["app.restart"]);
  } finally {
    record = false;
    platform = "linux";
  }
});

test("Settings saves the chosen distro at once and keeps what else settings.json holds", async () => {
  resetDisk('{"font":"Geist","core":"/home/Name With Space/hc"}');
  const view = new Settings();
  view.handle = { focus() {} };
  await view.load();
  await settled((cx) => view.selectWsl("Ubuntu", cx));
  const expected = { font: "Geist", core: "/home/Name With Space/hc", wsl: "Ubuntu" };
  expect(view.person).toEqual(expected);
  expect(JSON.parse(disk.raw!)).toEqual(expected);
});

test("Settings saves Windows as no distro", async () => {
  resetDisk('{"font":"Geist","wsl":"Ubuntu"}');
  const view = new Settings();
  view.handle = { focus() {} };
  await view.load();
  await settled((cx) => view.selectWsl(null, cx));
  expect(view.person).toEqual({ font: "Geist" });
  expect(JSON.parse(disk.raw!)).toEqual({ font: "Geist" });
});

test("agents section shows both executable paths and missing commands", async () => {
  record = true;
  try {
    const view = new Settings();
    await view.loadAgents();
    const tree = view.agents({});
    const text = [...renderedItems(tree)].filter(item => typeof item === "string");
    expect(text).toContain("1 de 2 CLIs encontradas");
    expect(text).toContain("/qa/bin/alpha");
    expect(text).toContain("beta");
    expect(text).toContain("Não encontrada");
    expect(control(tree, "st-agents-refresh")?.click).toBeFunction();
  } finally {
    record = false;
  }
});

test("mobile section is discoverable, disabled by default, links to mobile.pair, and never runs bridge CLI", async () => {
  record = true;
  appSettings = { zoom: 1 };
  commands.length = 0;
  const execCalls: Array<[string, string[]]> = [];
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    return { code: 0, stdout: "{}", stderr: "" };
  };
  try {
    const view = new Settings();
    view.section = "mobile";
    await view.loadMobile();
    const tree = view.mobile({});
    const text = [...renderedItems(tree)].filter((item) => typeof item === "string") as string[];
    const svgs = [...renderedItems(tree)].filter((item): item is Rendered => typeof item !== "string" && typeof item.src === "string");
    expect(text).toContain("Conectar celular");
    expect(text).toContain("Desativado (opt-in)");
    expect(execCalls).toEqual([]);
    expect(control(tree, "st-mobile-generate-qr")).toBeUndefined();
    expect(svgs).toEqual([]);
    const openBtn = control(tree, "st-mobile-open-pair");
    expect(openBtn?.click).toBeFunction();
    openBtn!.click!(null, {});
    expect(commands).toContain("mobile.pair");
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section rejects invalid or public private_wss endpoints fail-closed without QR or CLI calls", async () => {
  record = true;
  const badEndpoints = [
    undefined,
    "ws://my-box.ts.net:8443",
    "wss://0.0.0.0:8443",
    "wss://user:pass@my-box.ts.net:8443",
    "wss://evil.example.com:8443",
  ];
  const execCalls: Array<[string, string[]]> = [];
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    return { code: 0, stdout: "{}", stderr: "" };
  };
  try {
    for (const ep of badEndpoints) {
      appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: ep } };
      const view = new Settings();
      await view.loadMobile();
      const tree = view.mobile({});
      const text = [...renderedItems(tree)].filter((item) => typeof item === "string") as string[];
      expect(text.some((s) => s.includes("Não configurado"))).toBe(true);
      expect(control(tree, "st-mobile-generate-qr")).toBeUndefined();
    }
    expect(execCalls).toEqual([]);
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section shows stopped state without endpoint leak or QR when bridge is not running", async () => {
  record = true;
  appSettings = {
    zoom: 1,
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://secret-host.ts.net:8443" },
  };
  const execCalls: Array<[string, string[]]> = [];
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    return { code: 0, stdout: JSON.stringify({ ok: true, running: false }), stderr: "" };
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    const tree = view.mobile({});
    const text = [...renderedItems(tree)].filter((item) => typeof item === "string") as string[];
    const svgs = [...renderedItems(tree)].filter((item): item is Rendered => typeof item !== "string" && typeof item.src === "string");
    expect(execCalls).toEqual([["herdr-mobile-bridge", ["status"]]]);
    expect(text.some((s) => s.includes("Ponte parada"))).toBe(true);
    expect(text.some((s) => s.includes("secret-host.ts.net"))).toBe(false);
    expect(control(tree, "st-mobile-generate-qr")).toBeUndefined();
    expect(svgs).toEqual([]);
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section generates QR only on explicit click, validates qrPath, and handles expiry/consumed", async () => {
  record = true;
  appSettings = {
    zoom: 1,
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://my-box.ts.net:8443" },
  };
  const execCalls: Array<[string, string[]]> = [];
  const qrFixture = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><path fill="#000" d="M0 0h1v1H0z"/></svg>';
  const qrReadPaths: string[] = [];
  let statusPayload: any = {
    ok: true,
    running: true,
    mode: "private_wss",
    advertisedEndpoint: "wss://my-box.ts.net:8443",
    hasActiveInvite: false,
    inviteExpiresAt: null,
    devices: ["pixel-9"],
  };
  let pairPayload: any = {
    ok: true,
    hasActiveInvite: true,
    inviteExpiresAt: Date.now() + 120_000,
    qrPath: "/tmp/herdr-mobile-bridge/qr.svg",
  };
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    if (cmd === "sh") {
      const target = args[3];
      if (target === "/tmp/herdr-mobile-bridge/qr.svg") {
        return { code: 0, stdout: "/tmp/herdr-mobile-bridge/qr.svg\n", stderr: "" };
      }
      return { code: 1, stdout: "", stderr: "" };
    }
    if (args[0] === "status") return { code: 0, stdout: JSON.stringify(statusPayload), stderr: "" };
    if (args[0] === "pair") return { code: 0, stdout: JSON.stringify(pairPayload), stderr: "" };
    return { code: 1, stdout: "", stderr: "unexpected" };
  };
  qrTextHandler = async (path: string) => {
    qrReadPaths.push(path);
    return qrFixture;
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    expect(execCalls).toEqual([["herdr-mobile-bridge", ["status"]]]);

    let tree = view.mobile({});
    const qrBtn = control(tree, "st-mobile-generate-qr");
    expect(qrBtn?.click).toBeFunction();

    // Arbitrary .svg outside canonical <stateDir>/qr.svg must be rejected fail-closed
    pairPayload = { ok: true, hasActiveInvite: true, inviteExpiresAt: Date.now() + 60_000, qrPath: "/tmp/evil/other.svg" };
    await settled((cx) => qrBtn!.click!(null, cx));
    tree = view.mobile({});
    expect(qrReadPaths).toEqual([]);
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && i.src === "imageData")).toEqual([]);

    // Valid pair
    pairPayload = { ok: true, hasActiveInvite: true, inviteExpiresAt: Date.now() + 120_000, qrPath: "/tmp/herdr-mobile-bridge/qr.svg" };
    await settled((cx) => qrBtn!.click!(null, cx));
    expect(execCalls.filter(([c]) => c === "herdr-mobile-bridge").at(-1)).toEqual(["herdr-mobile-bridge", ["pair"]]);
    expect(qrReadPaths).toEqual(["/tmp/herdr-mobile-bridge/qr.svg"]);
    tree = view.mobile({});
    const qrImages = [...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && i.src === "imageData");
    expect(qrImages).toHaveLength(1);
    expect(qrImages[0].data).toEqual(qrFixture);

    // Rotation (inviteExpiresAt mismatch) clears stale QR
    statusPayload = { ...statusPayload, hasActiveInvite: true, inviteExpiresAt: pairPayload.inviteExpiresAt + 5000 };
    await view.loadMobile();
    tree = view.mobile({});
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && i.src === "imageData")).toEqual([]);
    const textAfterRotate = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
    expect(textAfterRotate.some((s) => s.includes("Convite atualizado"))).toBe(true);

    // Consumed on subsequent status check
    view.mobileInvite = { qrSvg: qrFixture, expiresAt: Date.now() + 60_000 };
    statusPayload = { ...statusPayload, hasActiveInvite: false, inviteExpiresAt: null };
    await view.loadMobile();
    tree = view.mobile({});
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && i.src === "imageData")).toEqual([]);
    const textAfterConsume = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
    expect(textAfterConsume.some((s) => s.includes("Convite utilizado"))).toBe(true);

    // Expired at render time
    view.mobileInvite = { qrSvg: qrFixture, expiresAt: Date.now() - 1000 };
    view.mobileInviteState = "active";
    tree = view.mobile({});
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && i.src === "imageData")).toEqual([]);
    const textAfterExpire = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
    expect(textAfterExpire.some((s) => s.includes("QR expirado"))).toBe(true);
  } finally {
    record = false;
    execHandler = null;
    qrTextHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section rejects oversized QR bytes before rendering", async () => {
  record = true;
  appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "loopback" } };
  execHandler = async (cmd, args) => {
    if (cmd === "herdr-mobile-bridge" && args[0] === "status") {
      return { code: 0, stdout: JSON.stringify({ ok: true, running: true, mode: "loopback", endpoint: "ws://127.0.0.1:9999", devices: [] }), stderr: "" };
    }
    if (cmd === "herdr-mobile-bridge" && args[0] === "pair") {
      return { code: 0, stdout: JSON.stringify({ ok: true, hasActiveInvite: true, inviteExpiresAt: Date.now() + 120_000, qrPath: "/tmp/herdr-mobile-bridge/qr.svg" }), stderr: "" };
    }
    if (cmd === "sh") return { code: 0, stdout: "/tmp/herdr-mobile-bridge/qr.svg\n", stderr: "" };
    return { code: 1, stdout: "", stderr: "" };
  };
  qrTextHandler = async () => "x".repeat(1024 * 1024 + 1);
  try {
    const view = new Settings();
    await view.loadMobile();
    const qrButton = control(view.mobile({}), "st-mobile-generate-qr");
    await settled((cx) => qrButton!.click!(null, cx));
    const tree = view.mobile({});
    expect(view.mobileInvite).toBeNull();
    expect(view.mobileError).toBe("QR inválido ou indisponível.");
    expect([...renderedItems(tree)].some((item) => typeof item !== "string" && item.src === "imageData")).toBe(false);
  } finally {
    record = false;
    execHandler = null;
    qrTextHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section rejects endpoint mismatch, config fingerprint drift, and disguised revoke flags", async () => {
  record = true;
  appSettings = {
    zoom: 1,
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://my-box.ts.net:8443" },
  };
  const execCalls: Array<[string, string[]]> = [];
  let statusPayload: any = {
    ok: true,
    running: true,
    mode: "private_wss",
    advertisedEndpoint: "wss://wrong-box.ts.net:8443",
    hasActiveInvite: false,
    devices: ["--help", "phone-1"],
  };
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    if (args[0] === "status") return { code: 0, stdout: JSON.stringify(statusPayload), stderr: "" };
    if (args[0] === "revoke") return { code: 0, stdout: JSON.stringify({ ok: true }), stderr: "" };
    return { code: 1, stdout: "", stderr: "" };
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    let tree = view.mobile({});
    // Mismatched advertisedEndpoint must be rejected fail-closed
    expect(control(tree, "st-mobile-generate-qr")).toBeUndefined();

    // Matching endpoint + invalid deviceId filtered out
    statusPayload = { ...statusPayload, advertisedEndpoint: "wss://my-box.ts.net:8443/" };
    await view.loadMobile();
    expect(view.mobileStatus.devices).toEqual(["phone-1"]);

    // Direct call with disguised flag must be ignored
    view.mobileConfirmRevoke = "--help";
    await view.revokeMobileDevice("--help");
    expect(execCalls.some(([, a]) => a[0] === "revoke")).toBe(false);

    // Config change invalidates stale cached status/QR in render
    appSettings = {
      zoom: 1,
      mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://other.ts.net:8443" },
    };
    tree = view.mobile({});
    expect(control(tree, "st-mobile-generate-qr")).toBeUndefined();
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section matches config.ts validatePrivateWssEndpoint rules", async () => {
  record = true;
  const cases = [
    "wss://my-box.ts.net:8443",
    "wss://100.64.0.10:8443",
    "wss://192.168.1.50:8443",
    "wss://evil.example.com:8443",
    "ws://my-box.ts.net:8443",
    "wss://user:pass@my-box.ts.net:8443",
    "wss://0.0.0.0:8443",
  ];
  execHandler = async () => ({ code: 0, stdout: JSON.stringify({ ok: true, running: false }), stderr: "" });
  try {
    for (const ep of cases) {
      let configValid = true;
      try {
        validatePrivateWssEndpoint(ep);
      } catch {
        configValid = false;
      }
      appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: ep } };
      const view = new Settings();
      await view.loadMobile();
      const tree = view.mobile({});
      const text = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
      const settingsAccepted = !text.some((s) => s.includes("Não configurado"));
      expect(settingsAccepted).toBe(configValid);
    }
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section reports expired instead of consumed after TTL and drops stale revoke confirmation on stop", async () => {
  record = true;
  appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "loopback" } };
  let statusPayload: any = {
    ok: true,
    running: true,
    mode: "loopback",
    endpoint: "ws://127.0.0.1:9999",
    hasActiveInvite: false,
    inviteExpiresAt: null,
    devices: ["phone-1"],
  };
  execHandler = async (_cmd, args) => {
    if (args[0] === "status") return { code: 0, stdout: JSON.stringify(statusPayload), stderr: "" };
    return { code: 1, stdout: "", stderr: "" };
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    let tree = view.mobile({});
    const revokeBtn = control(tree, "st-mobile-revoke-0");
    revokeBtn!.click!(null, { notify() {} });
    expect(view.mobileConfirmRevoke).toBe("phone-1");

    // Bridge stop clears any half-confirmed revoke even if the same device returns later.
    statusPayload = { ...statusPayload, running: false };
    await view.loadMobile();
    expect(view.mobileConfirmRevoke).toBeNull();
    statusPayload = { ...statusPayload, running: true };
    await view.loadMobile();
    tree = view.mobile({});
    expect(control(tree, "st-mobile-revoke-0")).toBeDefined();
    expect(control(tree, "st-mobile-revoke-confirm-0")).toBeUndefined();

    // Status reporting inactive after the local invite TTL is expiry, not consumption.
    view.mobileInvite = { qrSvg: "<svg/>", expiresAt: Date.now() - 1000 };
    view.mobileInviteState = "active";
    await view.loadMobile();
    expect(view.mobileInviteState).toBe("expired");
    tree = view.mobile({});
    const text = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
    expect(text.some((s) => s.includes("QR expirado"))).toBe(true);
    expect(text.some((s) => s.includes("Convite utilizado"))).toBe(false);
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section discards an in-flight pair result after state is cleared", async () => {
  record = true;
  appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "loopback" } };
  let startedVerify!: () => void;
  let releaseVerify!: () => void;
  const verifyStarted = new Promise<void>((resolve) => { startedVerify = resolve; });
  const verifyGate = new Promise<void>((resolve) => { releaseVerify = resolve; });
  execHandler = async (cmd, args) => {
    if (cmd === "herdr-mobile-bridge" && args[0] === "status") {
      return {
        code: 0,
        stdout: JSON.stringify({
          ok: true,
          running: true,
          mode: "loopback",
          endpoint: "ws://127.0.0.1:9999",
          hasActiveInvite: false,
          devices: [],
        }),
        stderr: "",
      };
    }
    if (cmd === "herdr-mobile-bridge" && args[0] === "pair") {
      return {
        code: 0,
        stdout: JSON.stringify({
          ok: true,
          hasActiveInvite: true,
          inviteExpiresAt: Date.now() + 120_000,
          qrPath: "/tmp/herdr-mobile-bridge/qr.svg",
        }),
        stderr: "",
      };
    }
    if (cmd === "sh") {
      startedVerify();
      await verifyGate;
      return { code: 0, stdout: "/tmp/herdr-mobile-bridge/qr.svg\n", stderr: "" };
    }
    return { code: 1, stdout: "", stderr: "" };
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    const tree = view.mobile({});
    const qrBtn = control(tree, "st-mobile-generate-qr");
    const done = settled((cx) => qrBtn!.click!(null, cx));
    await verifyStarted;
    view.clearMobileState();
    releaseVerify();
    await done;
    expect(view.mobileInvite).toBeNull();
    const after = view.mobile({});
    expect([...renderedItems(after)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});

test("mobile section requires per-device confirmation before calling revoke CLI", async () => {
  record = true;
  appSettings = { zoom: 1, mobile_bridge: { enabled: true, mode: "loopback" } };
  const execCalls: Array<[string, string[]]> = [];
  let devices = ["phone-1"];
  execHandler = async (cmd, args) => {
    execCalls.push([cmd, args]);
    if (args[0] === "status") {
      return {
        code: 0,
        stdout: JSON.stringify({ ok: true, running: true, mode: "loopback", endpoint: "ws://127.0.0.1:9999", hasActiveInvite: false, devices }),
        stderr: "",
      };
    }
    if (args[0] === "revoke") {
      devices = [];
      return { code: 0, stdout: JSON.stringify({ ok: true, deviceId: args[2] }), stderr: "" };
    }
    return { code: 1, stdout: "", stderr: "" };
  };
  try {
    const view = new Settings();
    await view.loadMobile();
    let tree = view.mobile({});
    const revokeBtn = control(tree, "st-mobile-revoke-0");
    expect(revokeBtn?.click).toBeFunction();

    // First click asks confirmation, does NOT call revoke CLI
    revokeBtn!.click!(null, { notify() {} });
    expect(execCalls.some(([, a]) => a[0] === "revoke")).toBe(false);

    tree = view.mobile({});
    const confirmBtn = control(tree, "st-mobile-revoke-confirm-0");
    expect(confirmBtn?.click).toBeFunction();
    await settled((cx) => confirmBtn!.click!(null, cx));

    expect(execCalls).toContainEqual(["herdr-mobile-bridge", ["revoke", "--device", "phone-1"]]);
  } finally {
    record = false;
    execHandler = null;
    appSettings = { zoom: 1 };
  }
});
