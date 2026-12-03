import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  checking, exec, focused, notify, openOverlay, panes, pickFiles, pickFolder,
  props, run, shared, setShared, spaces, theme, window,
} from "herdr";
import {
  automationSummary, cliArgs, parseCliResult, resolveStateDb, taskActions,
  taskWorkspaceError, taskWorkspaceSpace,
} from "./actions.mjs";

const STATE_KEY = "orchestrate.selection";
const STATUS = {
  queued: "idle", starting: "working", running: "working", review: "done",
  approved: "done", stopped: "idle", abandoned: "idle", blocked: "blocked", failed: "blocked",
};
const failure = (error) => String(error?.stderr || error?.stdout || error?.message || error).trim();

export default class Orchestrate extends View {
  init(_modProps, cx) {
    this.db = resolveStateDb(props() ?? {}, null);
    this.runs = [];
    this.tasks = [];
    this.automations = [];
    this.automationError = "";
    this.runId = null;
    this.pinnedRunId = null;
    this.busy = false;
    this.loading = false;
    this.loadId = 0;
    this.error = "";
    if (checking()) return;
    cx.timer.every(5000, (cx) => {
      if (window()?.visible !== false && !this.loading) this.load(cx, true);
    });
    cx.spawn(async (cx) => this.load(cx));
  }

  async cli(...args) {
    const result = await exec("herdr-orchestrate", cliArgs(this.db, ...args), { timeout: 120000 });
    return parseCliResult(result);
  }

  async load(cx, quiet = false) {
    if (this.loading && quiet) return;
    const loadId = ++this.loadId;
    this.loading = true;
    const selectedRunId = this.runId;
    const pinnedRunId = this.pinnedRunId;
    try {
      const runs = (await this.cli("runs")).runs ?? [];
      if (loadId !== this.loadId) return;
      this.runs = runs;
      try {
        this.automations = (await this.cli("automations", "list")).automations ?? [];
        this.automationError = "";
      } catch {
        this.automationError = "Automation status unavailable";
      }
      if (loadId !== this.loadId) return;
      const cwd = focused()?.cwd;
      let runId = selectedRunId;
      if (cwd && !pinnedRunId) {
        const found = await this.cli("find", cwd);
        if (loadId !== this.loadId) return;
        if (found.run && runs.some((item) => item.id === found.run.id)) runId = found.run.id;
      }
      if (pinnedRunId && runs.some((item) => item.id === pinnedRunId)) {
        runId = pinnedRunId;
      } else if (!runs.some((item) => item.id === runId)) {
        runId = runs[0]?.id ?? null;
      }
      this.runId = runId;
      let tasks = runId ? (await this.cli("status", runId)).tasks ?? [] : [];
      if (loadId !== this.loadId) return;
      if (tasks.some((task) => task.status === "running")) {
        await this.cli("refresh", runId);
        if (loadId !== this.loadId) return;
        tasks = (await this.cli("status", runId)).tasks ?? [];
      }
      if (loadId !== this.loadId) return;
      this.tasks = tasks;
      this.error = "";
    } catch (error) {
      if (!quiet && loadId === this.loadId) this.error = failure(error);
    } finally {
      if (loadId === this.loadId) {
        this.loading = false;
        cx.notify();
      }
    }
  }

  async act(label, args, cx) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    try {
      const result = await this.cli(...args);
      notify({ title: `Orchestration: ${label}`, body: result.started?.length != null
        ? `${result.started.length} worker(s) started` : "Complete", level: "success" });
    } catch (error) {
      notify({ title: `Orchestration: ${label} failed`, body: failure(error), level: "error", timeout: 15000 });
    }
    this.busy = false;
    await this.load(cx);
  }

  async newRun(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    try {
      const repo = focused()?.cwd ?? await pickFolder({ prompt: "Choose repository for this orchestration run" });
      if (repo) {
        const files = await pickFiles({ prompt: "Open task manifest (JSON)" });
        if (files?.length) {
          const created = await this.cli("init", files[0], "--repo", repo);
          this.runId = created.run_id;
          this.pinnedRunId = created.run_id;
          notify({
            title: "Orchestration run created",
            body: "Review the task list, then choose Dispatch when ready.",
            level: "success",
          });
        }
      }
    } catch (error) {
      notify({ title: "Orchestration: create run failed", body: failure(error), level: "error", timeout: 15000 });
    }
    this.busy = false;
    await this.load(cx);
  }

  review(task) {
    const selection = {
      run_id: this.runId,
      task_id: task.id,
      state_db: this.db,
    };
    setShared(STATE_KEY, selection);
    openOverlay({
      mod: "orchestrate-review", kind: "window", key: `orchestrate-review-${this.runId}-${task.id}`,
      width: 720, height: 680,
      props: selection,
    });
  }

  async workspace(task) {
    if (!task.worktree) return;
    const runId = this.runId;
    if (task.machine) {
      notify({
        title: "Cannot open task workspace",
        body: taskWorkspaceError(task, null, null),
        level: "error",
      });
      return;
    }
    try {
      const root = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: task.worktree });
      const current = await exec("git", ["branch", "--show-current"], { cwd: task.worktree });
      const problem = taskWorkspaceError(
        task,
        root.code === 0 ? root.stdout.trim() : null,
        current.code === 0 ? current.stdout.trim() : null,
      );
      if (problem) throw new Error(problem);
    } catch (error) {
      notify({ title: "Cannot open task workspace", body: failure(error), level: "error", timeout: 15000 });
      return;
    }
    const existing = taskWorkspaceSpace(task, spaces(), panes());
    setShared(STATE_KEY, {
      run_id: runId,
      task_id: task.id,
      state_db: this.db,
    });
    if (existing) run("space.select", { id: existing.id });
    else run("space.new", { name: task.id, folder: task.worktree, focus: true });
  }

  render(cx) {
    const t = theme();
    const current = this.runs.find((item) => item.id === this.runId);
    const automation = automationSummary(this.automations);
    const automationStatus = this.automationError
      || `${automation.enabled} enabled · ${automation.disabled} disabled${automation.next ? ` · next ${automation.next}` : ""}`;
    const selectRun = (id, cx) => {
      this.runId = this.pinnedRunId = id;
      this.load(cx);
    };
    const button = (id, label, action, primary = false) =>
      div().id(id).h(26).px(8).flex().items_center().rounded(5)
        .bg(primary ? t.solid : t.raised)
        .text_color(primary ? t.solid_foreground : t.foreground).text_size(10.5)
        .cursor_pointer().hover((el) => el.opacity(0.86)).on_click(action).child(label);
    const rows = this.tasks.map((task) => {
      const actions = taskActions(task);
      const color = t[STATUS[task.status] ?? "idle"] ?? t.muted;
      return v_flex().id(`orchestrate-task-${task.id}`).px(10).py(7).gap(5)
        .hover((el) => el.bg(t.hover))
        .child(h_flex().gap(7).items_center()
          .child(div().size(7).rounded(4).flex_none().bg(color))
          .child(v_flex().flex_1().min_w(0)
            .when(actions.includes("review"), (el) => el.cursor_pointer().on_click(() => this.review(task)))
            .child(div().text_size(11.5).truncate().child(task.id))
            .child(div().text_size(10).text_color(color).child(task.status)))
          .when(actions.includes("workspace"), (el) => el.child(button(
            `orchestrate-workspace-${task.id}`, "Open", () => this.workspace(task),
          )))
          .when(actions.includes("review"), (el) => el.child(button(
            `orchestrate-review-${task.id}`, task.worktree ? "Review" : "Details",
            () => this.review(task),
          ))))
        .child(task.depends_on?.length
          ? div().pl(14).text_size(9.5).text_color(t.dim).child(`Needs approval: ${task.depends_on.join(", ")}`)
          : div())
        .child(task.receipt ? div().pl(14).text_size(9).text_color(t.dim).truncate().child(task.receipt) : div());
    });
    return v_flex().id("orchestrate-sidebar").size_full().min_h(0).bg(t.chrome).text_color(t.foreground)
      .child(h_flex().flex_none().px(12).py(9).gap(8).items_center()
        .child(div().flex_1().text_size(13).font_semibold().child("Orchestration"))
        .child(div().id("orchestrate-refresh").text_size(11).text_color(t.muted).cursor_pointer()
          .tooltip("Refresh").on_click((_e, cx) => this.load(cx)).child("↻")))
      .child(h_flex().flex_none().px(12).pb(7).gap(6).items_center()
        .child(div().flex_1().min_w(0).text_size(10.5).text_color(t.muted).truncate()
          .child(current?.goal ?? (this.error || "No runs")))
        .child(div().text_size(9).text_color(t.dim).child(current?.id ?? "")))
      .child(h_flex().flex_none().px(12).pb(8).gap(6)
        .child(button("orchestrate-new-run", "New run…", (_e, cx) => this.newRun(cx)))
        .when(current, (el) => el.child(button("orchestrate-dispatch", this.busy ? "…" : "Dispatch",
          (_e, cx) => this.act("dispatch", ["dispatch", this.runId], cx), true))))
       .child(v_flex().flex_none().px(12).pb(7)
         .child(div().text_size(10).text_color(t.dim).child("Runs"))
         .child(h_flex().gap(4).overflow_x_scrollbar().children(this.runs.map((item) =>
           button(`orchestrate-run-${item.id}`, `${item.goal} · ${item.tasks}`,
             (_e, cx) => selectRun(item.id, cx), item.id === this.runId)))))
       .child(v_flex().id("orchestrate-automation-status").flex_none().px(12).pb(7).gap(2)
         .child(div().text_size(10).text_color(t.dim).child("Automations"))
         .child(div().text_size(9.5).text_color(this.automationError ? t.blocked : t.muted)
           .truncate().child(automationStatus)))
       .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().children(rows.length
        ? rows
        : [div().px(12).py(16).text_size(11).text_color(t.dim)
          .child(this.loading ? "Loading…" : this.error || "Select a manifest to create a run.")]));
  }
}
