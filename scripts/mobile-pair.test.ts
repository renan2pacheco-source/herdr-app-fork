import { test, expect } from "bun:test";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../defaults/mods/mobile-pair/main.js", import.meta.url), "utf8");

type Rendered = {
  items: (Rendered | string)[];
  id?: string;
  src?: string;
  click?: (event: unknown, cx: unknown) => void;
};

function recordElement() {
  const node: Rendered = { items: [] };
  const proxy: any = new Proxy(node, {
    get(target, method) {
      if (method in target || method === "id" || method === "click" || method === "src") {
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

let currentSettings: Record<string, any> = {};
let execHandler: ((cmd: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>) | null = null;
const closed: string[] = [];

const values: Record<string, any> = {
  View: class {},
  div: recordElement,
  h_flex: recordElement,
  v_flex: recordElement,
  svg: (src: string) => {
    const el = recordElement();
    el.src = src;
    return el;
  },
  checking: () => false,
  closeOverlay: (id: string) => closed.push(id),
  exec: async (cmd: string, args: string[] = []) => (execHandler ? execHandler(cmd, args) : { code: 1, stdout: "", stderr: "" }),
  settings: () => currentSettings,
  theme: () => ({ foreground: "#fff", dim: "#888", accent: "#0af", surface: "#111", background: "#000" }),
  window: () => ({ visible: true }),
};

const names = [...source.matchAll(/^import \{([^}]*)\}/gm)].flatMap((m) => m[1].split(",").map((n) => n.trim()));
const args = names.map((name) => values[name] ?? (() => undefined));
const MobilePair = new Function(
  ...names,
  source.replace(/^import .*;\n/gm, "").replace("export default class MobilePair", "return class MobilePair"),
)(...args);

test("mobile-pair rejects public wss:// endpoints fail-closed", () => {
  currentSettings = {
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://public.example.com:8443" },
  };
  const view = new MobilePair();
  const tree = view.render();
  const text = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
  expect(text).toContain("Transport not configured");
});

test("mobile-pair renders QR svg when bridge meta is running with safe qrPath", async () => {
  currentSettings = {
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://desktop.tailnet.ts.net:8443" },
  };
  execHandler = async (_cmd, args) => {
    if (args[3] === "/tmp/herdr-mobile-bridge/qr.svg") {
      return { code: 0, stdout: "", stderr: "" };
    }
    return {
      code: 0,
      stdout: "/tmp/herdr-mobile-bridge\n" + JSON.stringify({
        running: true,
        mode: "private_wss",
        qaLoopbackOnly: false,
        advertisedEndpoint: "wss://desktop.tailnet.ts.net:8443",
        hasActiveInvite: true,
        inviteExpiresAt: Date.now() + 60_000,
        qrPath: "/tmp/herdr-mobile-bridge/qr.svg",
        devicesCount: 1,
      }),
      stderr: "",
    };
  };
  const view = new MobilePair();
  await view.refreshMeta?.();
  const tree = view.render();
  const svgs = [...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string");
  expect(svgs.map((s) => s.src)).toEqual(["/tmp/herdr-mobile-bridge/qr.svg"]);
});

function metaOutput(meta: Record<string, unknown>) {
  return "/tmp/herdr-mobile-bridge\n" + JSON.stringify(meta);
}

function activeMeta() {
  return {
    running: true,
    mode: "private_wss",
    qaLoopbackOnly: false,
    advertisedEndpoint: "wss://desktop.tailnet.ts.net:8443",
    hasActiveInvite: true,
    inviteExpiresAt: Date.now() + 60_000,
    qrPath: "/tmp/herdr-mobile-bridge/qr.svg",
    devicesCount: 1,
  };
}

test("mobile-pair rejects non-canonical QR paths and failed symlink checks", async () => {
  currentSettings = {
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://desktop.tailnet.ts.net:8443" },
  };
  let qrCheckCode = 0;
  execHandler = async (_cmd, args) => {
    if (args[3] !== undefined) return { code: qrCheckCode, stdout: "", stderr: "" };
    return { code: 0, stdout: metaOutput({ ...activeMeta(), qrPath: "/tmp/evil/qr.svg" }), stderr: "" };
  };
  try {
    let view = new MobilePair();
    await view.refreshMeta?.();
    let tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);

    execHandler = async (_cmd, args) => {
      if (args[3] !== undefined) return { code: qrCheckCode, stdout: "", stderr: "" };
      return { code: 0, stdout: metaOutput(activeMeta()), stderr: "" };
    };
    view = new MobilePair();
    await view.refreshMeta?.();
    qrCheckCode = 1;
    await view.refreshMeta?.();
    tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);
  } finally {
    execHandler = null;
    currentSettings = {};
  }
});

test("mobile-pair hides QR after expiry and drops meta when config drifts", async () => {
  currentSettings = {
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://desktop.tailnet.ts.net:8443" },
  };
  execHandler = async (_cmd, args) => {
    if (args[3] !== undefined) return { code: 0, stdout: "", stderr: "" };
    return { code: 0, stdout: metaOutput(activeMeta()), stderr: "" };
  };
  try {
    const view = new MobilePair();
    await view.refreshMeta?.();
    expect(view.meta).toBeTruthy();
    // At render time, an invite that expired after the last status read must not render its QR.
    view.meta.inviteExpiresAt = Date.now() - 1;
    let tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);
    const expiredText = [...renderedItems(tree)].filter((i) => typeof i === "string") as string[];
    expect(expiredText.some((s) => s.includes("expired"))).toBe(true);

    // Refresh under endpoint A, then switch config to endpoint B without refreshing:
    // stale endpoint-A meta must not render.
    view.meta = { ...activeMeta(), inviteExpiresAt: Date.now() + 60_000 };
    await view.refreshMeta?.();
    tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string").map((s) => s.src)).toEqual([
      "/tmp/herdr-mobile-bridge/qr.svg",
    ]);
    currentSettings = {
      mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://other.tailnet.ts.net:8443" },
    };
    tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);
  } finally {
    execHandler = null;
    currentSettings = {};
  }
});

test("mobile-pair discards a stale meta read when settings change mid-flight", async () => {
  currentSettings = {
    mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://desktop.tailnet.ts.net:8443" },
  };
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const startedRead = new Promise<void>((resolve) => { started = resolve; });
  execHandler = async () => {
    started();
    await gate;
    return { code: 0, stdout: metaOutput(activeMeta()), stderr: "" };
  };
  try {
    const view = new MobilePair();
    const pending = view.refreshMeta?.();
    await startedRead;
    currentSettings = {
      mobile_bridge: { enabled: true, mode: "private_wss", private_endpoint: "wss://other.tailnet.ts.net:8443" },
    };
    release();
    await pending;
    expect(view.meta).toBeNull();
    const tree = view.render();
    expect([...renderedItems(tree)].filter((i): i is Rendered => typeof i !== "string" && typeof i.src === "string")).toEqual([]);
  } finally {
    execHandler = null;
    currentSettings = {};
  }
});
