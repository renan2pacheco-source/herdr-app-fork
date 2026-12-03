# Distributed orchestration parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a safe, complete Herdr orchestration mod backed by CLI workflows for approval gates, stop/abandon, retry, notes, and messages.

**Architecture:** The existing `herdr-orchestrate` Python CLI and SQLite database remain authoritative for task state and coordination metadata. Herdr ships a native GPUI mod that reads and mutates that state only through the CLI; task worktrees remain intact on stop/abandon.

**Tech Stack:** Python 3 standard library, SQLite, `hc`, JavaScript GPUI mods, Herdr app CLI/tests.

**Spec:** `docs/superpowers/specs/2026-12-02-distributed-orchestration-parity-design.md`

## Global Constraints

- Preserve existing CLI syntax and existing databases through additive schema migration only.
- Keep dependency approval as the existing dispatch gate; do not add a competing gate model.
- Stop/abandon/retry are explicit; never automatically retry, approve, abandon, or delete worktrees.
- Stop targets only the task's recorded terminal; stop and abandon preserve branch/worktree data.
- No changes to Herdr core, no added dependencies, and no web/computer-use backend.
- Keep the live `~/.config/herdr-app` files untouched; implement the shipped mod in this repository.

## Review Focus

- Old SQLite databases missing new metadata tables must open without loss; test legacy schema migration.
- Stop with missing/unknown terminal must leave task state and worktree unchanged; test no-handle and failed-`hc` paths.
- Retry/dispatch/approval races must not launch or approve twice; test compare-and-set state transitions.
- Empty, oversized, malformed, or cross-task note/message inputs must fail validation without partial writes; test boundaries and atomicity.
- UI controls shown for an ineligible task must not bypass CLI validation; test command-level eligibility and state-aware rendering/check.

---

### Task 1: Extend orchestration state and CLI operations

**Files:**
- Modify: `/home/renan/.local/share/herdr-tooling/herdr_orchestrate.py`
- Test: `/home/renan/.local/share/herdr-tooling/tests/test_herdr_orchestrate.py`
- Test: `/home/renan/.local/share/herdr-tooling/tests/test_herdr_orchestrate_cli.py`

**Interfaces:**
- Consumes: existing `StateStore`, task lifecycle, `_run_hc`, and CLI dispatch.
- Produces: compatible commands for `stop`, `abandon`, `notes add|list`, and `messages send|list`; stop/abandon preserve task workspace data; state transition methods validate allowed states and update atomically.

- [x] **Step 1: Add failing tests** for additive schema migration, bounded/validated notes and messages, allowed/denied abandon transitions, exact-terminal stop, and CLI JSON output.
- [x] **Step 2: Run the focused tests** with `python3 -m unittest discover -s tests -p 'test_herdr_orchestrate*.py' -v`; confirm expected failures.
- [x] **Step 3: Implement additive tables and operations** using existing connection/transaction patterns; validate text limits and run/task IDs; stop only the recorded terminal and change state only after successful termination confirmation.
- [x] **Step 4: Run focused and full CLI tests** with `python3 -m unittest discover -s tests -v`; confirm pass.

### Task 2: Document the CLI workflow

**Files:**
- Modify: `/home/renan/.local/share/herdr-tooling/README.md`

**Interfaces:**
- Consumes: the CLI syntax from Task 1.
- Produces: examples and safety semantics for stop, abandon, approval gates, notes, and messages.

- [x] **Step 1: Document exact commands** and JSON behavior, including retained worktrees, explicit delivery, and failure handling.
- [x] **Step 2: Check examples** against `herdr-orchestrate --help` and subcommand help.

### Task 3: Ship the native orchestration panel and review view

**Files:**
- Create: `defaults/mods/orchestrate/main.js`
- Create: `defaults/mods/orchestrate/actions.mjs`
- Create: `defaults/mods/orchestrate/mod.json`
- Create: `defaults/mods/orchestrate-review/main.js` (or fold into an existing review mod if repository inspection identifies one)
- Modify: `defaults/layouts/main.json` only if needed to expose the panel without replacing existing user layouts.
- Test: `herdr-app check` for each new mod.

**Interfaces:**
- Consumes: CLI operations from Task 1, existing `run`, `exec`, `pickFiles`, `shared`, `spaces`, `panes`, and theme APIs.
- Produces: run/task selection, refresh, create/dispatch, state-aware approve/retry/stop/abandon, review summary, notes, messages, and workspace navigation.

- [x] **Step 1: Add `tests/orchestrate-actions.test.mjs`** for CLI argument construction and state-to-action eligibility; run it with `node --test tests/orchestrate-actions.test.mjs`.
- [x] **Step 2: Implement the mod** in existing GPUI style; bound polling, preserve errors, ask for confirmation before stop/abandon, and refresh after successful mutation.
- [x] **Step 3: Implement review display** for task prompt/report/receipt/diff summary, dependencies and persisted notes/messages; do not feed message text to a worker automatically.
- [x] **Step 4: Run `herdr-app check`** on each mod and fix all reported errors.
- [x] **Step 5: Verify the panel is reachable** in an isolated Herdr app home or the documented sandbox; do not alter the user's live home.

### Task 4: Full verification and closeout

**Files:**
- Review: all files above.

**Interfaces:**
- Consumes: completed CLI and mod.
- Produces: verified changes and separate scoped commits in the app and tooling repositories.

- [x] **Step 1: Run CLI tests**: `python3 -m unittest discover -s tests -v` in `/home/renan/.local/share/herdr-tooling`.
- [x] **Step 2: Run app checks/tests** with `TMPDIR=/tmp/opencode` and build output outside the quota-constrained `/tmp`; use `cargo test` if `just` remains unavailable. Build and mod checks passed; 667 Rust tests passed and one unrelated watcher test failed reproducibly in isolation.
- [x] **Step 3: Inspect both repository diffs** and ensure no live config, user data, or unrelated WIP is included.
- [ ] **Step 4: Commit only task-scoped changes** in each repository with lowercase conventional commit messages.
