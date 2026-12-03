# Distributed orchestration parity design

## Intent

Make the local Herdr orchestration mod a usable, native-feeling control surface for distributed task runs, rather than a thin launcher. Keep the existing `herdr-orchestrate` SQLite/worktree coordinator as the source of truth and extend its CLI only for user workflows the mod cannot safely perform today.

## Goals

- Ship the orchestration mod and task review experience with Herdr, using the existing GPUI mod APIs and theme.
- Show runs, task states, dependencies/approval gates, worker receipts, review information, notes, and messages.
- Support explicit dispatch, approval, safe retry, stop/abandon, notes, and task messages from CLI and mod.
- Preserve existing databases, task worktrees, branches, and current CLI syntax.
- Keep each worker isolated in its existing task worktree; never merge into the base branch, push, deploy, or delete worktrees.

## Non-goals

- Scheduled automations, distributed DAG execution beyond the coordinator's current bounded dependency graph, or a durable terminal transcript service.
- Changes to Herdr core, the computer-use backend, or a new GUI automation backend.
- Automatically retrying, approving, abandoning, or deleting work.

## Approaches

1. **UI-only wrapper:** add buttons around existing CLI commands. Rejected because stop/abandon, notes, and messages are absent from the inspected CLI, so this would either omit requested workflows or bypass the coordinator's state protections.
2. **Extend the CLI and ship a thin native mod (selected):** add validated, backward-compatible CLI operations and persist coordination metadata in the existing SQLite database; have the mod call those operations and render their results. This keeps state transitions and safety checks in one existing backend.
3. **Build new core APIs:** rejected because the core is unnecessary for these workflows and project guidance keeps orchestration features in mods/tooling unless a concrete core-only capability is required.

## Behavior

- Keep the current `init`, `runs`, `status`, `dispatch`, `refresh`, `show`, `find`, `wait`, `approve`, `retry`, and `spawn` commands compatible.
- Keep dependency approval as the existing gate: dependencies remain blocked until a task is explicitly approved. Present blockers and approval actions in the mod; do not introduce a second gate model.
- Add explicit worker stop and task abandonment. Stop targets only the task's recorded terminal and leaves its branch/worktree untouched. Abandon is a terminal state that prevents dispatch/retry; it does not erase work.
- Add persistent task notes and task-to-task/run messages in SQLite, with bounded text, timestamps, validated identifiers, and append/list operations. Messages are coordination records, not implicit shell input; delivery to a live worker remains an explicit action.
- Expose these operations in the mod with task-state-aware controls, visible errors, confirmation for destructive/irreversible state transitions, and refresh after mutations.
- Package the mod/review view in Herdr's shipped defaults and make it reachable from the existing interface without modifying Herdr core.

## Constraints and implementation calls

- Use Python standard library and existing SQLite schema migration style; no new dependencies.
- Preserve the existing state database and worktrees. Additive schema migration only.
- Reuse `agent-desktop`/Herdr's native GPUI mod pattern; no web UI or separate computer-use implementation.
- Do not copy or edit the user's live `~/.config/herdr-app` files. The shipped implementation belongs in this checkout.
- Verify CLI behavior with its unittest suite and the mod with `herdr-app check`; run the app's documented test command where build storage permits.

## Open implementation choices

- The exact message recipient/address format and existing `hc send` interface must be checked before wiring delivery; the persistent inbox/list flow should work independently of delivery.
- "Stop" should use the core's exact-terminal operation after confirming its semantics; if a recorded terminal cannot be safely targeted, report an error and leave task state unchanged.
