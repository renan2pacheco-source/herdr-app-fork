export function cliArgs(stateDb, ...args) {
  return stateDb ? ["--state-db", stateDb, ...args] : args;
}

export function taskActions(task) {
  const actions = ["note", "message", "review"];
  if (task.worktree) actions.push("workspace");
  if (task.status === "running") actions.push("stop");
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
