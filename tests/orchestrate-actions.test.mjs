import test from "node:test";
import assert from "node:assert/strict";
import { cliArgs, taskActions } from "../defaults/mods/orchestrate/actions.mjs";
import {
  cliArgs as reviewCliArgs,
  retryArgs,
  taskActions as reviewTaskActions,
} from "../defaults/mods/orchestrate-review/actions.mjs";

test("builds argument arrays without shell parsing", () => {
  assert.deepEqual(
    cliArgs("/var/state/task db.sqlite", "messages", "send", "run1", "task1", "Run tests; then report"),
    ["--state-db", "/var/state/task db.sqlite", "messages", "send", "run1", "task1", "Run tests; then report"],
  );
  assert.deepEqual(cliArgs(null, "runs"), ["runs"]);
});

test("offers only actions valid for each task state", () => {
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
  for (const status of ["running", "review", "stopped", "abandoned", "queued"]) {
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
