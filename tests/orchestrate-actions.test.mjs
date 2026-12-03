import test from "node:test";
import assert from "node:assert/strict";
import { cliArgs, taskActions } from "../defaults/mods/orchestrate/actions.mjs";
import {
  cliArgs as reviewCliArgs,
  retryArgs,
  reconcileArgs,
  resolveStateDb,
  reviewSelection,
  sameReviewSelection,
  parseCliResult,
  taskActions as reviewTaskActions,
} from "../defaults/mods/orchestrate-review/actions.mjs";
import {
  resolveStateDb as sidebarStateDb,
  reviewSelection as sidebarReviewSelection,
  parseCliResult as parseSidebarCliResult,
} from "../defaults/mods/orchestrate/actions.mjs";

test("builds argument arrays without shell parsing", () => {
  assert.deepEqual(
    cliArgs("/var/state/task db.sqlite", "messages", "send", "run1", "task1", "Run tests; then report"),
    ["--state-db", "/var/state/task db.sqlite", "messages", "send", "run1", "task1", "Run tests; then report"],
  );
  assert.deepEqual(cliArgs(null, "runs"), ["runs"]);
});

test("offers only actions valid for each task state", () => {
  assert.deepEqual(taskActions({ status: "starting", worktree: "/work/task" }),
    ["note", "message", "review", "workspace", "reconcile"]);
  assert.deepEqual(taskActions({ status: "running", worktree: "/work/task" }),
    ["note", "message", "review", "workspace", "stop"]);
  assert.deepEqual(taskActions({ status: "review", worktree: "/work/task" }),
    ["note", "message", "review", "workspace", "approve", "abandon"]);
  assert.deepEqual(taskActions({ status: "stopped", worktree: "/work/task" }),
    ["note", "message", "review", "workspace", "retry", "abandon"]);
  assert.deepEqual(taskActions({ status: "abandoned", worktree: "/work/task" }),
    ["note", "message", "review", "workspace"]);
});

test("keeps details and note access without offering workspace before dispatch", () => {
  assert.deepEqual(taskActions({ status: "queued", worktree: null }),
    ["note", "message", "review", "abandon"]);
});

test("review mod keeps the same CLI and eligibility contract within its sandbox", () => {
  assert.deepEqual(reviewCliArgs("/state/db", "status", "run1"),
    cliArgs("/state/db", "status", "run1"));
  assert.deepEqual(reviewCliArgs(null, "runs"), ["runs"]);
  for (const status of ["starting", "running", "review", "stopped", "abandoned", "queued"]) {
    const task = { status, worktree: status === "queued" ? null : "/work/task" };
    assert.deepEqual(reviewTaskActions(task), taskActions(task));
  }
});

test("blocked and ambiguous retries require explicit stopped confirmation", () => {
  assert.deepEqual(retryArgs({
    run_id: "run1", id: "task1", status: "blocked", retryable: 1,
  }), ["retry", "run1", "task1", "--confirm-stopped"]);
  assert.deepEqual(retryArgs({
    run_id: "run1", id: "task1", status: "failed", retryable: 0,
  }), ["retry", "run1", "task1", "--confirm-stopped"]);
  assert.deepEqual(retryArgs({
    run_id: "run1", id: "task1", status: "failed", retryable: 1,
  }), ["retry", "run1", "task1"]);
});

test("reconcile confirms the interrupted coordinator before resolving a missing terminal", () => {
  assert.deepEqual(reconcileArgs({
    run_id: "run1", id: "task1",
  }), ["reconcile", "run1", "task1", "--confirm-stopped"]);
});

test("review selection prefers explicit window props and falls back to shared panel state", () => {
  assert.deepEqual(reviewSelection(
    { run_id: "window-run", task_id: "window-task", state_db: "/window.sqlite" },
    { run_id: "shared-run", task_id: "shared-task", state_db: "/shared.sqlite" },
  ), { run_id: "window-run", task_id: "window-task", state_db: "/window.sqlite" });
  assert.deepEqual(reviewSelection(
    {},
    { run_id: "shared-run", task_id: "shared-task", state_db: "/shared.sqlite" },
  ), { run_id: "shared-run", task_id: "shared-task", state_db: "/shared.sqlite" });
  assert.deepEqual(sidebarReviewSelection(
    { state_db: "/layout.sqlite" },
    { run_id: "shared-run", task_id: "shared-task" },
  ), { run_id: "shared-run", task_id: "shared-task", state_db: "/layout.sqlite" });
  assert.equal(reviewSelection({}, null), null);
  assert.deepEqual(sidebarReviewSelection(
    {}, { run_id: "shared-run", task_id: "shared-task", state_db: "/shared.sqlite" },
  ), reviewSelection({}, { run_id: "shared-run", task_id: "shared-task", state_db: "/shared.sqlite" }));
});

test("explicit layout database wins over shared selection and otherwise uses the CLI default", () => {
  const cases = [
    [{ state_db: " /explicit.sqlite " }, { state_db: "/shared.sqlite" }, "/explicit.sqlite"],
    [{}, { state_db: " /shared.sqlite " }, "/shared.sqlite"],
    [{}, {}, null],
    [{ state_db: "  " }, {}, null],
  ];
  for (const [props, shared, expected] of cases) {
    assert.equal(resolveStateDb(props, shared), expected);
    assert.equal(sidebarStateDb(props, shared), expected);
  }
  assert.equal(resolveStateDb({}, {}, "/unsupported-settings.sqlite"), null);
  assert.equal(sidebarStateDb({}, {}, "/unsupported-settings.sqlite"), null);
});

test("late responses are accepted only for the still-selected task and database", () => {
  const request = { run_id: "run-a", task_id: "task-a", state_db: "/a.sqlite" };
  assert.equal(sameReviewSelection(request, { ...request }), true);
  assert.equal(sameReviewSelection(request, { ...request, task_id: "task-b" }), false);
  assert.equal(sameReviewSelection(request, { ...request, state_db: "/b.sqlite" }), false);
  assert.equal(sameReviewSelection(request, null), false);
});

test("review CLI rejects failed commands and malformed JSON with visible errors", () => {
  assert.throws(() => parseCliResult({
    code: 2, stdout: "", stderr: "database is locked",
  }), /database is locked/);
  assert.throws(() => parseCliResult({
    code: 0, stdout: "not-json", stderr: "",
  }), /invalid JSON/);
  assert.deepEqual(parseCliResult({
    code: 0, stdout: "{\"tasks\":[]}", stderr: "",
  }), { tasks: [] });
  assert.throws(() => parseSidebarCliResult({
    code: 1, stdout: "", stderr: "bad state database",
  }), /bad state database/);
});
