# Workspace Sleep Implementation Plan

> **For agentic workers:** Use subagent-driven implementation; implement the tasks below with focused tests.

**Goal:** Make sleeping workspaces reliably close and restore their saved tabs and panes.

**Architecture:** Keep the existing shared snapshot format and existing resume commands. Restore the first pane through `space.new`/`tab.new`, terminal panes with `terminal.open`, and mod panes with `pane.split`; persist retry progress to avoid duplicate commands after a timeout.

**Tech Stack:** Herdr JavaScript mods; Bun tests.

**Spec:** `docs/superpowers/specs/2026-12-09-space-sleep-design.md`

## Global Constraints

- Sleep ends processes through `space.close`.
- Do not change core API or add dependencies.
- Use each installed agent CLI's documented continuation command: Claude, Codex, OpenCode, Cursor Agent, Command Code and Mistral Vibe.

## Review Focus

- Empty tabs and missing pane lists must not crash restore — test no-pane snapshot.
- Multiple panes in an existing tab must all return — test a two-pane tab.
- A failed/no-op workspace creation must leave the saved snapshot intact — test unchanged spaces.
- Sidebar and context menu must create equivalent snapshots — test both paths.
- A timed-out partial restore must resume without duplicate creation — test retry after delayed pane publication.
- Mod-pane cwd cannot be restored through the current command API — keep this as a documented limitation.
- A rejected one-way command cannot be distinguished from delayed state publication — retain the snapshot and in-flight marker to avoid duplicate processes; document manual discard as recovery.

---

### Task 1: Restore all panes and preserve snapshots on failed wake

**Files:**
- Modify: `defaults/mods/spaces/main.js`
- Modify: `defaults/mods/menu/main.js`
- Test: `scripts/spaces-sleep.test.ts`

**Interfaces:**
- Consumes: existing `spaces()`, `panes()`, `run()`, and shared snapshot fields.
- Produces: wake flow issuing `terminal.open` for saved terminal panes and `pane.split` for mod panes; persist restore progress and remove a snapshot only after successful restoration.

- [ ] Add failing tests for multiple panes and failed wake retention; confirm current code loses panes or removes the snapshot.
- [ ] Implement the smallest restore loop and preserve snapshots when no new space appears.
- [ ] Make context-menu sleep snapshot match sidebar snapshot, including supported agent argv.
- [ ] Run `bun test scripts/spaces-sleep.test.ts` and `bun test scripts/spaces.test.ts`.
