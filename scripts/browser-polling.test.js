import { describe, expect, test } from "bun:test";
import {
  shouldPollTabList,
  shouldRequestFrameCapture,
  shouldSyncActiveTab,
  queueLatestViewportSync,
} from "../defaults/mods/herdr-browser/frame-polling.js";

describe("browser frame polling", () => {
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

  test("coalesces resize requests while one viewport RPC is in flight", () => {
    const first = { key: "tab:508x867@1", tabId: "tab", width: 508, height: 867 };
    const latest = { key: "tab:900x700@1", tabId: "tab", width: 900, height: 700 };
    const queued = queueLatestViewportSync({ inFlight: first, queued: null }, latest);
    expect(queued.inFlight).toBe(first);
    expect(queued.queued).toBe(latest);
    const newest = { ...latest, width: 1024, height: 768 };
    expect(queueLatestViewportSync(queued, newest).queued).toBe(newest);
  });
});
