# Browser pane responsive viewport implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the embedded browser image resize and reflow with the visible Herdr panel, including tabs opened from the CLI.

**Architecture:** Reuse the browser mod's pane-size callback and existing `tab.viewport` RPC. Synchronize when the server changes the active tab, while preserving explicit custom/mobile viewport settings and ensuring rapid size changes converge on the latest request.

**Tech Stack:** Herdr browser mod JavaScript, Rust/WebKit browser daemon, Bun tests.

**Spec:** `docs/superpowers/specs/2026-12-11-browser-panel-responsive-viewport-design.md`

## Global Constraints

- Preserve existing `herdr-browser` CLI/RPC names and payload formats.
- Keep explicitly selected custom/mobile viewport sizes independent of pane size.
- Do not use the production window as a test fixture for automated tests; use it only for the final reversible visual check.

## Review Focus

- CLI changes the active tab without a pane resize: active tab must adopt the pane dimensions.
- Panel expands/retracts rapidly: displayed image must settle at the latest dimensions.
- A custom/mobile viewport is selected: pane changes must not overwrite it.
- Pane is hidden or browser tab is inactive: do not cause unnecessary capture or resize loops.

---

### Task 1: Synchronize active browser tabs with the visible pane

**Files:**
- Modify: `defaults/mods/herdr-browser/main.js`
- Modify: `defaults/mods/herdr-browser/frame-polling.js` if a pure sync predicate is needed
- Test: `scripts/browser-polling.test.js`

**Interfaces:**
- Use `syncViewportToPane(size)` for desktop viewport updates.
- Keep `tab.viewport` as the daemon operation; do not change its CLI/RPC contract.

- [x] Add focused tests for the desktop-tab switch sync decision and custom viewport preservation.
- [x] Run `bun test scripts/browser-polling.test.js` and confirm the new regression test fails before the fix.
- [x] Update the active-tab-change path to synchronize the new active tab to `viewSize`, while preserving custom viewport settings.
- [x] Ensure out-of-order resize completions cannot make the rendered tab use dimensions older than the latest pane size.
- [x] Run `bun test scripts/browser-polling.test.js`.
- [x] Run `herdr-app check defaults/mods/herdr-browser`.
- [ ] In the running Herdr app, open a CLI tab with `--show`, expand and retract the right panel, and verify reported browser dimensions match the pane and the captured frame remains legible at each size.
