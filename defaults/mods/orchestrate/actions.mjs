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

export function automationSummary(automations) {
  const items = Array.isArray(automations) ? automations : [];
  const enabledItems = items.filter((item) => item?.enabled === true);
  const next = enabledItems.reduce((soonest, item) =>
    typeof item.next_run_at === "string"
      && (!soonest || item.next_run_at < soonest.next_run_at)
      ? item
      : soonest, null);
  return {
    enabled: enabledItems.length,
    disabled: items.length - enabledItems.length,
    next: typeof next?.next_run_local === "string" ? next.next_run_local : null,
  };
}

export function searchResultTarget(result) {
  if (result?.source === "workspace_comment") {
    return {
      kind: "workspace",
      workspace_path: result.workspace_path ?? null,
      workspace_available: result.workspace_available === true,
    };
  }
  if (typeof result?.run_id !== "string" || typeof result?.task_id !== "string") return null;
  return {
    kind: "task",
    run_id: result.run_id,
    task_id: result.task_id,
    workspace_path: result.workspace_path ?? null,
    workspace_available: result.workspace_available === true,
  };
}

export function resolveStateDb(explicit, selection) {
  for (const value of [explicit?.state_db, selection?.state_db]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export function taskWorkspaceContains(taskPath, candidatePath) {
  if (typeof taskPath !== "string" || typeof candidatePath !== "string") return false;
  const normalize = (path) => path.replace(/\\/g, "/").replace(/\/+$/, "") || "/";
  const root = normalize(taskPath);
  const candidate = normalize(candidatePath);
  return candidate === root || candidate.startsWith(root === "/" ? root : `${root}/`);
}

export function taskWorkspaceSpace(task, allSpaces, allPanes) {
  if (!task?.worktree || task.machine) return null;
  return allSpaces.find((space) =>
    (space.machine ?? null) === null
    && [space.folder, ...allPanes
      .filter((pane) => (space.tabs ?? []).some((tab) => tab.id === pane.tab))
      .map((pane) => pane.cwd)]
      .some((path) => taskWorkspaceContains(task.worktree, path)),
  ) ?? null;
}

export function taskBranchMatches(task, branch) {
  return typeof task?.branch === "string" && task.branch.length > 0 && task.branch === branch;
}

export function taskWorkspaceError(task, gitRoot, branch) {
  if (task?.machine) return `Task is assigned to another machine: ${task.machine}.`;
  if (!task?.worktree || !gitRoot) return "The recorded task worktree is missing or unavailable.";
  const normalize = (path) => path.replace(/\\/g, "/").replace(/\/+$/, "") || "/";
  if (normalize(task.worktree) !== normalize(gitRoot)) {
    return "The recorded task worktree no longer points to its repository root.";
  }
  if (!taskBranchMatches(task, branch)) {
    return `The checkout branch does not match the task record (expected ${task.branch || "unknown"}, found ${branch || "unknown"}).`;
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
