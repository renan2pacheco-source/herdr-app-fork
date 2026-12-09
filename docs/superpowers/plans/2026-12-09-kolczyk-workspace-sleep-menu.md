# Kolczyk Workspace Sleep Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose “Dormir workspace” in the custom Kolczyk workspace context menu.

**Architecture:** Extend the active personal menu at `~/.config/herdr-app/mods/kolczyk/menu.js`, preserving its icon-picker and other custom actions. Reuse the existing Sleep snapshot and confirmed workspace-close behavior.

**Tech Stack:** Herdr mod JavaScript, `herdr-app check`.

**Spec:** `docs/superpowers/specs/2026-12-09-kolczyk-workspace-sleep-menu-design.md`

## Global Constraints

- Preserve “Alterar ícone…” and all current custom menu entries.
- Do not change the layout, core API, or default menu.
- Keep sleeping snapshot semantics and `space.close { confirmed: true }`.

## Review Focus

- Right-click on a workspace must target that exact workspace ID.
- Selecting Sleep must save its state before closing it.
- Existing icon-picker action must still be routed to the Kolczyk dialog.

---

### Task 1: Add Sleep to the active Kolczyk menu

**Files:**
- Modify: `/home/renan/.config/herdr-app/mods/kolczyk/menu.js`
- Verify: `herdr-app check /home/renan/.config/herdr-app/mods/kolczyk`

**Interfaces:**
- Consume the existing `spaces()`, `panes()`, `shared()`, `setShared()` and `run()` mod APIs.
- Add a local `sleepSpace(spaceId)` handler; no new core command or API.

- [ ] Add `sleepSpace(spaceId)` to snapshot workspace metadata, tabs and panes, then save it under `spaces.sleeping` before calling `run("space.close", { id: space.id, confirmed: true })`.
- [ ] Add `["Dormir workspace", "custom.sleep_space", { id: tg.id }]` after “Alterar ícone…” in the `space` menu and route it to `sleepSpace` so it stays visible in the fixed-height popup.
- [ ] Run `herdr-app check /home/renan/.config/herdr-app/mods/kolczyk`; expect exit 0 and `check passed`.
- [ ] Verify the context menu retains “Alterar ícone…” and shows “Dormir workspace”; verify `herdr-app status` has no mod errors.
