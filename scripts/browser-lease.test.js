import { describe, expect, test } from "bun:test";
import {
  BrowserLeaseController,
  shouldFallbackToCli,
} from "../defaults/mods/herdr-browser/lease-controller.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("browser lease controller", () => {
  test("bridge daemon_not_running only allows CLI fallback for consumer.acquire", () => {
    const err = new Error("daemon_not_running");
    expect(shouldFallbackToCli("consumer.acquire", err, ["consumer", "acquire"])).toBe(true);
    expect(shouldFallbackToCli("consumer.acquire", err, null)).toBe(false);
    expect(shouldFallbackToCli("consumer.renew", err, ["consumer", "renew", "c1"])).toBe(false);
    expect(shouldFallbackToCli("consumer.release", err, ["consumer", "release", "c1"])).toBe(false);
    expect(shouldFallbackToCli("tab.list", err, ["tabs"])).toBe(false);
    expect(shouldFallbackToCli("page.mouse", err, ["mouse", "click", "1", "1"])).toBe(false);
    expect(shouldFallbackToCli("tab.viewport", err, ["viewport", "800", "600"])).toBe(false);
    expect(shouldFallbackToCli("consumer.acquire", new Error("other_error"), ["consumer", "acquire"])).toBe(false);
  });

  test("single-flight renew and reacquire after delay > TTL preserves existing tabs", async () => {
    let clock = 1000;
    const calls = [];
    const renewGate = deferred();
    const preservedTabs = [
      { id: "tab-1", url: "https://example.com", title: "Example", active: true, frame_seq: 12, shm_path: "/shm/1" },
    ];
    let acquireCount = 0;

    const resynced = [];
    const lostEvents = [];

    const controller = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (method, params) => {
        calls.push({ method, params });
        if (method === "consumer.acquire") {
          acquireCount++;
          return Promise.resolve({ consumer_id: `lease-${acquireCount}` });
        }
        if (method === "consumer.renew") {
          return renewGate.promise;
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve(preservedTabs),
      onLeaseLost: (epoch, reason) => lostEvents.push({ epoch, reason }),
      onTabsResynced: (tabs, epoch) => resynced.push({ tabs, epoch }),
    });

    const initial = await controller.acquireInitial();
    expect(initial).toBe("lease-1");

    // Advance past 500ms renew interval; call maybeRenew multiple times while in-flight
    clock += 600;
    const p1 = controller.maybeRenew();
    clock += 600;
    const p2 = controller.maybeRenew();
    expect(p1).not.toBeNull();
    expect(p2).toBeNull();
    await Promise.resolve();
    expect(calls.filter((c) => c.method === "consumer.renew").length).toBe(1);

    // Simulate delay > 1500ms TTL: daemon reports renewed: false
    clock += 2000;
    renewGate.resolve({ renewed: false });
    const result = await p1;

    expect(result.ok).toBe(true);
    expect(controller.consumerId).toBe("lease-2");
    expect(controller.recoveryState).toBeNull();
    expect(lostEvents).toEqual([{ epoch: 2, reason: "lease_expired" }]);
    expect(resynced).toEqual([{ tabs: preservedTabs, epoch: 2 }]);
    expect(calls.some((c) => c.method === "tab.create")).toBe(false);
  });

  test("daemon swap with same tab id resets state and forces fresh resync", async () => {
    let clock = 0;
    let daemonGen = 1;
    const lostEvents = [];
    const resynced = [];

    const controller = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (method) => {
        if (method === "consumer.acquire") {
          return Promise.resolve({ consumer_id: `d${daemonGen}-c1` });
        }
        if (method === "consumer.renew") {
          daemonGen = 2;
          return Promise.reject(new Error("daemon_not_running"));
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve([
        { id: "tab-1", url: "https://new-daemon.local", active: true, frame_seq: 1, shm_path: "/shm/d2-tab1" },
      ]),
      onLeaseLost: (epoch, reason) => lostEvents.push({ epoch, reason }),
      onTabsResynced: (tabs, epoch) => resynced.push({ tabs, epoch }),
    });

    await controller.acquireInitial();
    clock += 600;
    const res = await controller.maybeRenew();

    expect(res.ok).toBe(true);
    expect(controller.consumerId).toBe("d2-c1");
    expect(lostEvents.length).toBe(1);
    expect(resynced.length).toBe(1);
    expect(resynced[0].tabs[0].id).toBe("tab-1");
    expect(resynced[0].tabs[0].shm_path).toBe("/shm/d2-tab1");
  });

  test("new empty daemon enters explicit recovery UI without auto-reopening URLs or looping", async () => {
    let clock = 0;
    let acquireCalls = 0;
    const calls = [];
    const emptyEvents = [];

    const controller = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (method, params) => {
        calls.push({ method, params });
        if (method === "consumer.acquire") {
          acquireCalls++;
          return Promise.resolve({ consumer_id: `lease-${acquireCalls}` });
        }
        if (method === "consumer.renew") {
          return Promise.reject(new Error("daemon_not_running"));
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve([]),
      onEmptyDaemon: (epoch, state) => emptyEvents.push({ epoch, state }),
    });

    await controller.acquireInitial();
    clock += 600;
    const res = await controller.maybeRenew();

    expect(res.ok).toBe(true);
    expect(res.empty).toBe(true);
    expect(acquireCalls).toBe(2);
    expect(emptyEvents.length).toBe(1);
    expect(controller.recoveryState?.kind).toBe("empty_daemon");
    expect(calls.some((c) => c.method === "tab.create")).toBe(false);
  });

  test("transient failure recovers within bounded attempts; permanent failure stops without loop", async () => {
    let clock = 0;
    let attempts = 0;

    const recovering = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      maxReacquireAttempts: 3,
      rpc: (method) => {
        if (method === "consumer.acquire") {
          attempts++;
          if (attempts === 1) return Promise.resolve({ consumer_id: "c1" });
          if (attempts === 2) return Promise.reject(new Error("daemon_not_running"));
          return Promise.resolve({ consumer_id: "c2" });
        }
        if (method === "consumer.renew") {
          return Promise.resolve({ renewed: false });
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve([{ id: "tab-1", active: true }]),
    });

    await recovering.acquireInitial();
    clock += 600;
    const okRes = await recovering.maybeRenew();
    expect(okRes.ok).toBe(true);
    expect(recovering.consumerId).toBe("c2");
    expect(recovering.recoveryState).toBeNull();

    // Permanent failure stops at maxReacquireAttempts
    let failAttempts = 0;
    const failing = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      maxReacquireAttempts: 2,
      rpc: (method) => {
        if (method === "consumer.acquire") {
          failAttempts++;
          if (failAttempts === 1) return Promise.resolve({ consumer_id: "c1" });
          return Promise.reject(new Error("daemon_not_running"));
        }
        if (method === "consumer.renew") {
          return Promise.reject(new Error("daemon_not_running"));
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve([]),
    });

    await failing.acquireInitial();
    clock += 600;
    const failRes = await failing.maybeRenew();
    expect(failRes.ok).toBe(false);
    expect(failAttempts).toBe(3); // 1 initial + 2 bounded retries
    expect(failing.recoveryState?.kind).toBe("reacquire_failed");
    // Subsequent maybeRenew does not loop
    clock += 1000;
    expect(failing.maybeRenew()).toBeNull();
  });

  test("closing mid-acquire releases the newly acquired lease and discards result", async () => {
    const acquireGate = deferred();
    const released = [];

    const controller = new BrowserLeaseController({
      sleep: () => Promise.resolve(),
      rpc: (method, params) => {
        if (method === "consumer.acquire") return acquireGate.promise;
        if (method === "consumer.release") {
          released.push(params.consumer_id);
          return Promise.resolve({ released: true });
        }
        return Promise.resolve({});
      },
      resyncTabs: () => Promise.resolve([]),
    });

    const acquiring = controller.acquireInitial();
    await controller.close();
    acquireGate.resolve({ consumer_id: "late-lease" });
    const id = await acquiring;

    expect(id).toBeNull();
    expect(controller.consumerId).toBeNull();
    expect(released).toEqual(["late-lease"]);
  });

  test("parallel consumer keeps daemon alive while stalled consumer expires and resyncs", async () => {
    let clock = 0;
    const ttlMs = 1500;
    const leases = new Map();
    let seq = 0;
    const daemonTabs = [{ id: "tab-shared", url: "https://app.local", active: true, frame_seq: 5 }];

    function daemonRpc(method, params) {
      // Expire old leases
      for (const [id, exp] of leases.entries()) {
        if (clock > exp) leases.delete(id);
      }
      if (method === "consumer.acquire") {
        const id = `c-${++seq}`;
        leases.set(id, clock + ttlMs);
        return Promise.resolve({ consumer_id: id });
      }
      if (method === "consumer.renew") {
        if (!leases.has(params.consumer_id)) {
          return Promise.resolve({ renewed: false });
        }
        leases.set(params.consumer_id, clock + ttlMs);
        return Promise.resolve({ renewed: true });
      }
      if (method === "consumer.release") {
        leases.delete(params.consumer_id);
        return Promise.resolve({ released: true });
      }
      if (method === "tab.list") {
        if (!leases.has(params.consumer_id)) {
          return Promise.reject(new Error("invalid consumer"));
        }
        return Promise.resolve(daemonTabs);
      }
      return Promise.resolve({});
    }

    const resyncedA = [];
    const consumerA = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (m, p) => daemonRpc(m, p),
      resyncTabs: (cid) => daemonRpc("tab.list", { consumer_id: cid }),
      onTabsResynced: (tabs) => resyncedA.push(tabs),
    });
    const consumerB = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (m, p) => daemonRpc(m, p),
      resyncTabs: (cid) => daemonRpc("tab.list", { consumer_id: cid }),
    });

    await consumerA.acquireInitial();
    await consumerB.acquireInitial();

    // Consumer B renews regularly while A is stalled > TTL
    clock += 600;
    await consumerB.maybeRenew();
    clock += 600;
    await consumerB.maybeRenew();
    clock += 600; // now t=1800, A's lease (exp 1500) expired, B is alive
    await consumerB.maybeRenew();

    const resA = await consumerA.maybeRenew();
    expect(resA.ok).toBe(true);
    expect(consumerA.consumerId).toBe("c-3");
    expect(consumerB.consumerId).toBe("c-2");
    expect(resyncedA).toEqual([daemonTabs]);
    expect(leases.size).toBe(2);
  });

  test("releases acquired lease when resyncTabs fails during retry (no lease leak)", async () => {
    let clock = 0;
    let acqSeq = 0;
    let resyncAttempts = 0;
    const released = [];
    const sleepCalls = [];

    const controller = new BrowserLeaseController({
      now: () => clock,
      sleep: (ms) => {
        sleepCalls.push(ms);
        return Promise.resolve();
      },
      retryDelayMs: 120,
      maxReacquireAttempts: 3,
      rpc: (method, params) => {
        if (method === "consumer.acquire") {
          return Promise.resolve({ consumer_id: `c-${++acqSeq}` });
        }
        if (method === "consumer.renew") {
          return Promise.resolve({ renewed: false });
        }
        if (method === "consumer.release") {
          released.push(params.consumer_id);
          return Promise.resolve({ released: true });
        }
        return Promise.resolve({});
      },
      resyncTabs: () => {
        resyncAttempts++;
        if (resyncAttempts === 1) return Promise.reject(new Error("transient tab.list error"));
        return Promise.resolve([{ id: "tab-1", active: true }]);
      },
    });

    await controller.acquireInitial();
    clock += 600;
    const res = await controller.maybeRenew();

    expect(res.ok).toBe(true);
    expect(controller.consumerId).toBe("c-3");
    expect(released).toEqual(["c-2"]);
    expect(sleepCalls).toEqual([120]);
  });

  test("marks daemonLost on daemon_not_running and releases lease if closed mid-resync", async () => {
    let clock = 0;
    const resyncStarted = deferred();
    const resyncGate = deferred();
    const released = [];
    const lostInfos = [];

    const controller = new BrowserLeaseController({
      now: () => clock,
      sleep: () => Promise.resolve(),
      rpc: (method, params) => {
        if (method === "consumer.acquire") {
          return Promise.resolve({ consumer_id: "c-new" });
        }
        if (method === "consumer.renew") {
          return Promise.reject(new Error("daemon_not_running"));
        }
        if (method === "consumer.release") {
          released.push(params.consumer_id);
          return Promise.resolve({ released: true });
        }
        return Promise.resolve({});
      },
      resyncTabs: () => {
        resyncStarted.resolve();
        return resyncGate.promise;
      },
      onLeaseLost: (_epoch, _reason, info) => lostInfos.push(info),
    });

    await controller.acquireInitial();
    clock += 600;
    const reacquiring = controller.maybeRenew();
    await resyncStarted.promise;
    await controller.close();
    resyncGate.resolve([{ id: "late-tab" }]);
    const res = await reacquiring;

    expect(lostInfos).toEqual([{ daemonLost: true }]);
    expect(res.stale).toBe(true);
    expect(released).toContain("c-new");
  });
});
