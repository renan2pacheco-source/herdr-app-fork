import test from "node:test";
import assert from "node:assert/strict";
import {
  cliArgs, taskActions, taskWorkspaceContains, taskWorkspaceSpace, taskBranchMatches,
  taskWorkspaceError, automationSummary, searchResultTarget,
} from "../defaults/mods/orchestrate/actions.mjs";
import {
  cliArgs as reviewCliArgs,
  retryArgs,
  reconcileArgs,
  resolveStateDb,
  reviewSelection,
  sameReviewSelection,
  parseCliResult,
  taskActions as reviewTaskActions,
  inboxArgs,
  replyMessageArgs,
  ackMessageArgs,
  sendMessageArgs,
  clearReplyDraft,
  canApplyReviewResponse,
  workspaceCommentAddArgs,
  workspaceCommentListArgs,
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

test("summarizes automation status and nearest enabled local due time", () => {
  assert.deepEqual(automationSummary([
    { id: "later", enabled: true, next_run_at: "2026-01-02T00:00:00+00:00", next_run_local: "2026-01-01T16:00:00-08:00" },
    { id: "off", enabled: false, next_run_at: "2026-01-01T00:00:00+00:00", next_run_local: "2025-12-31T16:00:00-08:00" },
    { id: "soon", enabled: true, next_run_at: "2026-01-01T12:00:00+00:00", next_run_local: "2026-01-01T04:00:00-08:00" },
  ]), {
    enabled: 2,
    disabled: 1,
    next: "2026-01-01T04:00:00-08:00",
  });
  assert.deepEqual(automationSummary([]), { enabled: 0, disabled: 0, next: null });
});

test("search targets preserve task ids and workspace paths, including unavailable paths", () => {
  assert.deepEqual(searchResultTarget({
    source: "agent_report",
    run_id: "run12345",
    task_id: "test-task",
    workspace_path: "/work/repo/task",
    workspace_available: false,
  }), {
    kind: "task",
    run_id: "run12345",
    task_id: "test-task",
    workspace_path: "/work/repo/task",
    workspace_available: false,
  });
  assert.deepEqual(searchResultTarget({
    source: "workspace_comment",
    workspace_path: "/work/repo",
    workspace_available: true,
  }), {
    kind: "workspace",
    workspace_path: "/work/repo",
    workspace_available: true,
  });
  assert.equal(searchResultTarget({ source: "note" }), null);
});

test("workspace comments use explicit repo paths and preserve Unicode and spaces", () => {
  const path = "/work/repo with ünicode/task";
  assert.deepEqual(workspaceCommentAddArgs(path, "Keep café"), [
    "comments", "add", path, "Keep café",
  ]);
  assert.deepEqual(workspaceCommentListArgs(path), [
    "comments", "list", path, "--limit", "100",
  ]);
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

test("matches task worktrees by path boundary, including spaces and Unicode", () => {
  const root = "/tmp/Área de trabalho/run á/task 1";
  assert.equal(taskWorkspaceContains(root, `${root}/src/arquivo ü.rs`), true);
  assert.equal(taskWorkspaceContains(root, root), true);
  assert.equal(taskWorkspaceContains(root, `${root}-old`), false);
  assert.equal(taskWorkspaceContains(root, "/tmp/Área de trabalho/run á/task 10"), false);
  assert.equal(taskWorkspaceContains(root, null), false);
});

test("reuses only a local Herdr space rooted in the selected task checkout", () => {
  const task = { worktree: "/repo one/checkout α" };
  const local = { id: "local", machine: null, folder: "/repo one/checkout α", tabs: [] };
  const nested = {
    id: "nested", machine: null, folder: "/unrelated",
    tabs: [{ id: "tab-1" }],
  };
  const remote = { id: "remote", machine: "offline-host", folder: task.worktree, tabs: [] };
  const panes = [{ tab: "tab-1", cwd: `${task.worktree}/src` }];
  assert.equal(taskWorkspaceSpace(task, [local, nested, remote], panes), local);
  assert.equal(taskWorkspaceSpace({ ...task, machine: "offline-host" }, [local], panes), null);
  assert.equal(taskWorkspaceSpace({ ...task, worktree: "/missing" }, [local], panes), null);
});

test("two DAG tasks in different repositories resolve to their own spaces", () => {
  const taskA = { worktree: "/repos/one/task α" };
  const taskB = { worktree: "/repos/two/task β" };
  const spaces = [
    { id: "space-a", machine: null, folder: taskA.worktree, tabs: [] },
    { id: "space-b", machine: null, folder: taskB.worktree, tabs: [] },
  ];
  assert.equal(taskWorkspaceSpace(taskA, spaces, []).id, "space-a");
  assert.equal(taskWorkspaceSpace(taskB, spaces, []).id, "space-b");
});

test("task workspace is rejected when its checkout branch differs", () => {
  const task = { branch: "agent/run/task" };
  assert.equal(taskBranchMatches(task, "agent/run/task"), true);
  assert.equal(taskBranchMatches(task, "agent/other/task"), false);
  assert.equal(taskBranchMatches(task, ""), false);
  assert.equal(taskBranchMatches({}, "agent/run/task"), false);
});

test("task workspace validation fails closed for missing, moved, divergent, or remote checkouts", () => {
  const task = { worktree: "/repo/checkout", branch: "agent/run/task" };
  assert.match(taskWorkspaceError(task, null, null), /missing or unavailable/);
  assert.match(taskWorkspaceError(task, "/repo/other", task.branch), /no longer points/);
  assert.match(taskWorkspaceError(task, task.worktree, "agent/other/task"), /branch does not match/);
  assert.match(taskWorkspaceError({ ...task, machine: "offline-host" }, null, null), /another machine/);
  assert.equal(taskWorkspaceError(task, task.worktree, task.branch), null);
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

test("review message commands preserve run, task, type, reply and delivery scope", () => {
  const selection = { run_id: "run-a", task_id: "task-a" };
  assert.deepEqual(inboxArgs(selection, 500), [
    "messages", "inbox", "run-a", "task-a", "--limit", "500",
  ]);
  assert.deepEqual(replyMessageArgs(selection, 17, "Keep the current API"), [
    "messages", "reply", "run-a", "task-a", "17", "Keep the current API",
  ]);
  assert.deepEqual(ackMessageArgs(selection, 17), ["messages", "ack", "run-a", "task-a", "17"]);
  assert.deepEqual(sendMessageArgs(selection, "Question?", { kind: "question" }), [
    "messages", "send", "run-a", "task-a", "Question?", "--kind", "question",
  ]);
  assert.deepEqual(sendMessageArgs(selection, "Run tests", { deliver: true }), [
    "messages", "send", "run-a", "task-a", "Run tests", "--deliver",
  ]);
});

test("clearing a sent reply resets both its text and linked-message target", () => {
  const state = {
    message: { value: "Yes, add the test", set_value(value) { this.value = value; } },
    replyToId: 17,
  };
  clearReplyDraft(state);
  assert.equal(state.message.value, "");
  assert.equal(state.replyToId, null);
});

test("late review loads cannot replace a newer message inbox for the same selection", () => {
  const selection = { run_id: "run-a", task_id: "task-a", state_db: null };
  assert.equal(canApplyReviewResponse(4, 5, selection, selection), false);
  assert.equal(canApplyReviewResponse(5, 5, selection, selection), true);
  assert.equal(canApplyReviewResponse(5, 5, selection, {
    ...selection, task_id: "task-b",
  }), false);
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
