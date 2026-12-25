import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(join(import.meta.dir, "../defaults/mods/herdr-sim/main.js"), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class HerdrSim extends View", "class HerdrSim extends View");

function makeSim(initialSpace = "A") {
  let spaces = [{ id: initialSpace, active: true }];
  const bindings = new Map([
    ["panel.serial:A", "serial-A"],
  ]);
  let poll;
  let pollMs;
  const spawned = [];
  const View = class {};
  const InputState = { new: () => ({ on() {} }) };
  const noop = () => {};
  const { HerdrSim, fitOrcaPhoneFrame } = new Function(
    "View", "div", "svg", "videoSurface", "Button", "h_flex", "Input", "InputState", "v_flex",
    "appHome", "checking", "exec", "props", "readTextFile", "setShared", "shared", "spaces", "theme", "writeTextFile", "startVideo",
    `${source}\nreturn { HerdrSim, fitOrcaPhoneFrame };`,
  )(
    View, noop, noop, noop, noop, noop, noop, InputState, noop,
    noop, () => false, noop, () => null, noop, (key, value) => bindings.set(key, value),
    (key) => bindings.get(key), () => spaces, noop, noop, noop,
  );
  const cx = {
    focus_handle: () => ({}),
    spawn: (task) => spawned.push(task),
    notify: noop,
    timer: { every(ms, callback) { pollMs = ms; poll = callback; return { cancel: noop }; } },
  };
  const sim = new HerdrSim();
  sim.init({}, cx);
  sim.start = noop;
  sim.stop = noop;
  return {
    sim,
    fitOrcaPhoneFrame,
    poll: () => poll(cx),
    pollMs: () => pollMs,
    spawned,
    activate(id) { spaces = [{ id, active: true }]; },
  };
}

describe("herdr-sim workspace switch contract", () => {
  test("A→B→A hides B without rebinding or restarting A's preserved session", () => {
    const { sim, activate, poll } = makeSim();
    expect(sim.serial).toBe("serial-A");
    const frame = { frameId: 19 };
    const session = { frame: () => frame };
    sim.session = session;
    sim.status = "ready";
    let starts = 0;
    let stops = 0;
    sim.start = () => starts++;
    sim.stop = () => stops++;

    activate("B");
    expect(sim.workspaceId).toBe("A");
    expect(sim.serial).toBe("serial-A");
    poll();
    expect(sim.workspaceId).toBe("A");
    expect(sim.spaceKey).toBe("panel.serial:A");
    expect(sim.serial).toBe("serial-A");
    expect(sim.session).toBe(session);
    expect(sim.session.frame()).toBe(frame);
    expect(starts).toBe(0);
    expect(stops).toBe(0);

    activate("A");
    expect(sim.workspaceId).toBe("A");
    expect(sim.spaceKey).toBe("panel.serial:A");
    expect(sim.serial).toBe("serial-A");
    expect(sim.session).toBe(session);
    expect(sim.session.frame()).toBe(frame);
    expect(starts).toBe(0);
    expect(stops).toBe(0);
  });

  test("unbound workspace stays empty even when inventory has booted devices", async () => {
    const { sim, spawned } = makeSim();
    sim.serial = "";
    sim.start = () => { throw new Error("must not auto-connect an unbound workspace"); };
    sim.fetchDevices = async () => [{ id: "emulator-5554", booted: true }];
    spawned.length = 0;
    sim.refreshDevices(true, {
      spawn(task) { spawned.push(task); },
      notify() {},
    });
    await spawned.shift()({ notify() {} });
    expect(sim.serial).toBe("");
  });

  test("a stale inventory response cannot overwrite the latest device refresh", async () => {
    const { sim, spawned } = makeSim();
    let resolveOld;
    let resolveNew;
    sim.serial = "";
    sim.fetchDevices = () => new Promise((resolve) => {
      if (!resolveOld) resolveOld = resolve;
      else resolveNew = resolve;
    });
    const cx = { spawn(task) { spawned.push(task); }, notify() {} };
    spawned.length = 0;
    sim.refreshDevices(false, cx);
    sim.refreshDevices(false, cx);
    const oldTask = spawned.shift()(cx);
    const newTask = spawned.shift()(cx);
    const newest = [{ id: "serial-B", booted: true }];
    resolveNew(newest);
    await newTask;
    resolveOld([{ id: "serial-A", booted: true }]);
    await oldTask;
    expect(sim.devices).toEqual(newest);
    expect(sim.serial).toBe("");
  });

  test("a late boot result cannot replace a newer explicit AVD binding", async () => {
    const { sim, spawned } = makeSim();
    let resolveBoot;
    sim.runAndroidCli = () => new Promise((resolve) => { resolveBoot = resolve; });
    sim.fetchDevices = async () => [{ id: "emulator-old", booted: true }];
    let starts = 0;
    sim.start = () => starts++;
    const cx = { spawn(task) { spawned.push(task); }, notify() {} };
    spawned.length = 0;
    sim.bootAvd({ id: "avd:Old", avd: "Old", booted: false }, cx);
    const bootTask = spawned.shift()(cx);

    sim.selectionGeneration++;
    sim.serial = "avd:New";
    resolveBoot({ code: 0, stdout: JSON.stringify({ serial: "emulator-old" }) });
    await bootTask;

    expect(sim.serial).toBe("avd:New");
    expect(starts).toBe(0);
  });

  test("render(cx) on workspace switch stops old session without calling cx.notify() during render", async () => {
    let spaces = [{ id: "A", active: true }];
    const bindings = new Map([
      ["panel.serial:A", "emulator-5554"],
      ["panel.serial:B", "emulator-5556"],
    ]);
    const spawned = [];
    const View = class {};
    const InputState = { new: () => ({ on() {}, value: () => "", set_value() {} }) };
    const uiProxy = () => new Proxy(() => uiProxy(), {
      get: (_t, prop) => prop === "then" ? undefined : () => uiProxy(),
      apply: () => uiProxy(),
    });
    const uiClass = uiProxy();
    const noop = () => {};
    const { HerdrSim } = new Function(
      "View", "div", "svg", "videoSurface", "Button", "h_flex", "Input", "InputState", "v_flex",
      "appHome", "checking", "exec", "nextCommand", "props", "readTextFile", "setShared", "shared", "spaces", "theme", "writeTextFile", "startVideo",
      `${source}\nreturn { HerdrSim };`,
    )(
      View, uiProxy, uiProxy, uiProxy, uiClass, uiProxy, uiClass, InputState, uiProxy,
      noop, () => false, noop, () => new Promise(() => {}), () => null, noop,
      (key, value) => bindings.set(key, value),
      (key) => bindings.get(key),
      () => spaces,
      () => ({
        background: "#111", surface: "#222", raised: "#333", border: "#444",
        input: "#555", foreground: "#eee", muted: "#aaa", dim: "#777",
        working: "#0f0", blocked: "#f00",
      }),
      noop,
      noop,
    );

    const initCx = {
      focus_handle: () => ({ focus: noop }),
      spawn: (task) => spawned.push(task),
      notify: noop,
      timer: { every: () => ({ cancel: noop }) },
    };
    const sim = new HerdrSim();
    sim.init({}, initCx);
    let stoppedOldSession = 0;
    sim.session = { stop: () => { stoppedOldSession++; } };
    sim.status = "ready";
    sim.picking = true;
    sim.error = "stale";
    const initialGen = sim.generation;
    const initialSelGen = sim.selectionGeneration;
    const initialRefGen = sim.deviceRefreshGeneration;

    let renderNotifyCalls = 0;
    const renderCx = {
      spawn: (task) => spawned.push(task),
      notify: () => {
        renderNotifyCalls++;
        throw new Error("cx.notify() is not allowed during the render phase; request a re-render from an event handler instead");
      },
    };

    // Initial render on A: no workspace change, no notify
    expect(() => sim.render(renderCx)).not.toThrow();
    expect(renderNotifyCalls).toBe(0);

    // Switch workspace A -> B, then render(cx)
    spaces = [{ id: "B", active: true }];
    spawned.length = 0;
    let fetchCalls = 0;
    sim.fetchDevices = async () => {
      fetchCalls++;
      return [{ id: "emulator-5556", booted: true }];
    };
    let startedSerial = null;
    sim.start = () => { startedSerial = sim.serial; };

    expect(() => sim.render(renderCx)).not.toThrow();
    expect(renderNotifyCalls).toBe(0);
    expect(stoppedOldSession).toBe(1);
    expect(sim.session).toBeNull();
    expect(sim.status).toBe("idle");
    expect(sim.error).toBeNull();
    expect(sim.picking).toBe(false);
    expect(sim.workspaceId).toBe("B");
    expect(sim.spaceKey).toBe("panel.serial:B");
    expect(sim.serial).toBe("emulator-5556");
    expect(sim.generation).toBe(initialGen + 1);
    expect(sim.selectionGeneration).toBe(initialSelGen + 1);
    expect(sim.deviceRefreshGeneration).toBe(initialRefGen + 2);
    expect(spawned.length).toBe(1);

    // Subsequent render on B does not re-sync or loop
    expect(() => sim.render(renderCx)).not.toThrow();
    expect(spawned.length).toBe(1);

    // Spawned refreshDevices task runs outside render and safely starts/notifies
    let taskNotifyCalls = 0;
    await spawned[0]({ spawn: (t) => spawned.push(t), notify: () => { taskNotifyCalls++; } });
    expect(fetchCalls).toBe(1);
    expect(startedSerial).toBe("emulator-5556");
    expect(taskNotifyCalls).toBe(0); // start() handles its own notify
  });
});

describe("herdr-sim phone frame", () => {
  test("keeps the compact Orca bezel and scales the chassis on larger panes", () => {
    const { fitOrcaPhoneFrame } = makeSim();
    const compact = fitOrcaPhoneFrame(320, 680, 9 / 16);
    const large = fitOrcaPhoneFrame(760, 1360, 1080 / 1920);

    expect(compact.bezel).toBeCloseTo(Math.max(7, Math.min(Math.min(compact.screenWidth, compact.screenHeight) * 0.021, 15)));
    expect(large.bezel).toBeGreaterThanOrEqual(28);
    expect(large.bezel / Math.min(large.screenWidth, large.screenHeight))
      .toBeGreaterThan(compact.bezel / Math.min(compact.screenWidth, compact.screenHeight));
    expect(large.outerRadius).toBeGreaterThan(compact.outerRadius);
  });

  for (const [width, height] of [[1080, 2340], [2340, 1080]]) {
    test(`${width}×${height} keeps aspect and maps touches within the screen`, () => {
      const { sim, fitOrcaPhoneFrame } = makeSim();
      sim.metrics = { width, height };
      const touches = [];
      sim.session = { touch: async (...args) => { touches.push(args); } };
      for (const [paneW, paneH] of [[320, 900], [1200, 480]]) {
        const frame = fitOrcaPhoneFrame(paneW, paneH, width / height);
        const { screenWidth: w, screenHeight: h } = frame;
        expect(frame.frameWidth).toBeLessThanOrEqual(paneW);
        expect(frame.frameHeight).toBeLessThanOrEqual(paneH);
        expect(Math.max(frame.frameWidth - paneW, frame.frameHeight - paneH)).toBeCloseTo(-0.5);
        expect(w / h).toBeCloseTo(width / height, 8);
        const send = (action, x, y) => sim.sendTouch({ local_position: { x, y } }, action, w, h);
        send("down", -2, 0);
        send("down", w / 4, h / 2);
        send("move", w + 2, -2);
        send("up", w, h);
        expect(touches.splice(0)).toEqual([
          ["down", width / 4, height / 2],
          ["move", width - 1, 0],
          ["up", width - 1, height - 1],
        ]);
      }
    });
  }
});
