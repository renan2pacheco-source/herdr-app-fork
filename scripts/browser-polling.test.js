import { describe, expect, test } from "bun:test";
import {
  shouldPollTabList,
  canPollBrowser,
  withConsumerId,
  PendingRpcDrain,
  frameCaptureParams,
  shouldRequestFrameCapture,
  shouldSyncActiveTab,
  ViewportSyncQueue,
} from "../defaults/mods/herdr-browser/frame-polling.js";

async function flushPromises() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

describe("browser frame polling", () => {
  test("does not poll or start CLI fallback without a live consumer lease", () => {
    expect(canPollBrowser({ closed: false, hasConsumer: false })).toBe(false);
    expect(canPollBrowser({ closed: true, hasConsumer: true })).toBe(false);
    expect(canPollBrowser({ closed: false, hasConsumer: true })).toBe(true);
  });

  test("binds panel RPCs to their lease so stale in-flight creates are rejected", () => {
    expect(withConsumerId({ url: "file:///fixture.html" }, "lease-a")).toEqual({
      url: "file:///fixture.html",
      consumer_id: "lease-a",
    });
    expect(withConsumerId({ consumer_id: "caller-value" }, null)).toEqual({
      consumer_id: "caller-value",
    });
  });

  test("waits for all started RPCs before releasing the panel lease", async () => {
    const drain = new PendingRpcDrain();
    const endCreate = drain.begin();
    const endOther = drain.begin();
    let closed = false;
    const closing = drain.wait().then(() => { closed = true; });
    endCreate();
    await flushPromises();
    expect(closed).toBe(false);
    endOther();
    await closing;
    expect(closed).toBe(true);
    endOther();
    expect(drain.pending).toBe(0);
  });

  test("stays quiet for hidden windows", () => {
    expect(shouldPollTabList({ visible: false, active: true, hasBridge: true, pollTick: 1 })).toBe(false);
  });

  test("probes idle visible tabs every six ticks with the in-process bridge", () => {
    const options = { visible: true, active: false, hasBridge: true };
    expect(shouldPollTabList({ ...options, pollTick: 5 })).toBe(false);
    expect(shouldPollTabList({ ...options, pollTick: 6 })).toBe(true);
  });

  test("checks every tick while frames are streaming through the bridge", () => {
    expect(shouldPollTabList({ visible: true, active: true, hasBridge: true, pollTick: 7 })).toBe(true);
  });

  test("requests fast capture only for a visible pane in the selected tab", () => {
    const visible = {
      windowVisible: true,
      paneTab: "browser-tab",
      focusedTab: "browser-tab",
      paneZoomed: false,
      hasZoomedSibling: false,
    };
    expect(shouldRequestFrameCapture(visible)).toBe(true);
    expect(shouldRequestFrameCapture({ ...visible, windowVisible: false })).toBe(false);
    expect(shouldRequestFrameCapture({ ...visible, focusedTab: "terminal-tab" })).toBe(false);
    expect(shouldRequestFrameCapture({ ...visible, hasZoomedSibling: true })).toBe(false);
    expect(shouldRequestFrameCapture({ ...visible, paneZoomed: true, hasZoomedSibling: true })).toBe(true);
  });

  test("serializes fast-capture demand only while a visible page is active", () => {
    expect(frameCaptureParams({ frameCaptureVisible: true, active: false })).toEqual({ capture_demand: false });
    expect(frameCaptureParams({ frameCaptureVisible: true, active: true })).toEqual({ capture_demand: true });
    expect(frameCaptureParams({ frameCaptureVisible: false, active: true })).toEqual({ capture_demand: false });
  });

  test("keeps the process fallback rate bounded", () => {
    const options = { visible: true, hasBridge: false };
    expect(shouldPollTabList({ ...options, active: false, pollTick: 63 })).toBe(true);
    expect(shouldPollTabList({ ...options, active: true, pollTick: 25 })).toBe(true);
    expect(shouldPollTabList({ ...options, active: true, pollTick: 26 })).toBe(false);
  });

  test("syncs a newly active desktop tab to the visible pane", () => {
    expect(shouldSyncActiveTab({
      tabChanged: true,
      customViewport: false,
      tab: { id: "desktop", mobile: false },
    })).toBe(true);
  });

  test("does not replace an explicitly selected custom or mobile viewport", () => {
    expect(shouldSyncActiveTab({
      tabChanged: true,
      customViewport: true,
      tab: { id: "custom", mobile: false },
    })).toBe(false);
    expect(shouldSyncActiveTab({
      tabChanged: true,
      customViewport: false,
      tab: { id: "mobile", mobile: true },
    })).toBe(false);
  });

  test("serializes automatic and manual viewport RPCs and keeps the manual one latest", async () => {
    const calls = [];
    const settled = [];
    let releaseFirst;
    const send = (request) => {
      calls.push(request);
      if (calls.length === 1) return new Promise((resolve) => { releaseFirst = resolve; });
      return Promise.resolve(request);
    };
    const queue = new ViewportSyncQueue(send, (...args) => settled.push(args));
    const automatic = { tabId: "tab", width: 508, height: 867, automatic: true };
    const mobile = { tabId: "tab", width: 390, height: 844, mobile: true, automatic: false };
    queue.enqueue(automatic);
    await flushPromises();
    queue.enqueue({ ...automatic, width: 900, height: 700 });
    queue.enqueue(mobile);
    expect(calls).toEqual([automatic]);
    releaseFirst({ width: 508, height: 867 });
    await flushPromises();
    expect(calls).toEqual([automatic, mobile]);
    expect(settled[0][0]).toBe(automatic);
    expect(settled[1][0]).toBe(mobile);
  });

  test("reports an RPC failure and permits a bounded retry for the same dimensions", async () => {
    const calls = [];
    const settled = [];
    const send = (request) => {
      calls.push(request);
      return calls.length === 1
        ? Promise.reject(new Error("temporary failure"))
        : Promise.resolve(request);
    };
    const queue = new ViewportSyncQueue(send, (...args) => settled.push(args));
    const request = { key: "tab:508x867@1", tabId: "tab", width: 508, height: 867, automatic: true };
    queue.enqueue(request);
    await flushPromises();
    expect(settled[0][2].message).toBe("temporary failure");
    queue.enqueue(request);
    await flushPromises();
    expect(calls).toEqual([request, request]);
    expect(settled[1][1]).toBe(request);
  });
});
