export function cliArgs(stateDb, ...args) {
  return stateDb ? ["--state-db", stateDb, ...args] : args;
}

export function parseCliResult(result) {
  if (result.code !== 0) {
    throw new Error(String(result.stderr || result.stdout || `herdr-orchestrate exited ${result.code}`).trim());
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error("herdr-orchestrate returned invalid JSON");
  }
}

export function resolveStateDb(explicit, selection) {
  for (const value of [explicit?.state_db, selection?.state_db]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export function reviewSelection(explicit, selection) {
  const run_id = explicit?.run_id ?? selection?.run_id;
  const task_id = explicit?.task_id ?? selection?.task_id;
  if (!run_id || !task_id) return null;
  return {
    run_id,
    task_id,
    state_db: resolveStateDb(explicit, selection),
  };
}

export function sameReviewSelection(left, right) {
  return Boolean(left && right
    && left.run_id === right.run_id
    && left.task_id === right.task_id
    && (left.state_db ?? null) === (right.state_db ?? null));
}

export function canApplyReviewResponse(requestId, latestRequestId, selection, currentSelection) {
  return requestId === latestRequestId && sameReviewSelection(selection, currentSelection);
}

export function taskActions(task) {
  const actions = ["note", "message", "review"];
  if (task.worktree) actions.push("workspace");
  if (task.status === "running") actions.push("stop");
  if (task.status === "starting") actions.push("reconcile");
  if (task.status === "review") actions.push("approve", "abandon");
  if (["queued", "failed", "blocked", "stopped"].includes(task.status)) {
    if (task.status !== "queued") actions.push("retry");
    actions.push("abandon");
  }
  return actions;
}

export function retryArgs(task) {
  return [
    "retry",
    task.run_id,
    task.id,
    ...(task.status === "blocked" || !task.retryable ? ["--confirm-stopped"] : []),
  ];
}

export function reconcileArgs(task) {
  return ["reconcile", task.run_id, task.id, "--confirm-stopped"];
}

export function inboxArgs(selection, limit = 100) {
  return ["messages", "inbox", selection.run_id, selection.task_id, "--limit", String(limit)];
}

export function replyMessageArgs(selection, messageId, body) {
  return ["messages", "reply", selection.run_id, selection.task_id, String(messageId), body];
}

export function ackMessageArgs(selection, messageId) {
  return ["messages", "ack", selection.run_id, selection.task_id, String(messageId)];
}

export function sendMessageArgs(selection, body, { kind = "status", deliver = false } = {}) {
  return [
    "messages", "send", selection.run_id, selection.task_id, body,
    ...(kind === "status" ? [] : ["--kind", kind]),
    ...(deliver ? ["--deliver"] : []),
  ];
}

export function workspaceCommentAddArgs(workspacePath, body) {
  return ["comments", "add", workspacePath, body];
}

export function workspaceCommentListArgs(workspacePath, limit = 100) {
  return ["comments", "list", workspacePath, "--limit", String(limit)];
}

export function clearReplyDraft(view) {
  view.message.set_value("");
  view.replyToId = null;
}
