import { View, div } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { checking, closeOverlay, exec, notify, openOverlay, props, theme } from "herdr";
import { cliArgs, retryArgs, taskActions } from "./actions.mjs";

const failure = (error) => String(error?.stderr || error?.stdout || error?.message || error).trim();

export default class OrchestrateReview extends View {
  init(_props, cx) {
    this.taskData = null;
    this.taskList = [];
    this.notes = [];
    this.messages = [];
    this.error = "";
    this.reviewError = "";
    this.busy = false;
    this.note = TextareaState.new({ placeholder: "Write a note…" });
    this.message = TextareaState.new({ placeholder: "Write a message…" });
    if (!checking() && !props()?.confirmAction) cx.spawn(async (cx) => this.load(cx));
  }

  async cli(...args) {
    const stateDb = props()?.state_db;
    const result = await exec("herdr-orchestrate", cliArgs(stateDb, ...args), { timeout: 120000 });
    if (result.code !== 0) throw new Error(failure(result) || `herdr-orchestrate exited ${result.code}`);
    try {
      return JSON.parse(result.stdout);
    } catch {
      throw new Error("herdr-orchestrate returned invalid JSON");
    }
  }

  async load(cx) {
    const p = props() ?? {};
    if (!p.run_id || !p.task_id) return;
    try {
      const [status, notes, messages] = await Promise.all([
        this.cli("status", p.run_id),
        this.cli("notes", "list", p.run_id, p.task_id),
        this.cli("messages", "list", p.run_id, p.task_id),
      ]);
      this.taskList = status.tasks ?? [];
      const task = this.taskList.find((item) => item.id === p.task_id);
      this.taskData = task ? { task, review: null } : null;
      this.notes = notes.notes ?? [];
      this.messages = messages.messages ?? [];
      this.reviewError = "";
      if (task?.worktree) {
        try {
          const details = await this.cli("show", p.run_id, p.task_id);
          this.taskData = details;
        } catch (error) {
          this.reviewError = `Review data unavailable: ${failure(error)}`;
        }
      }
      this.error = "";
    } catch (error) {
      this.error = failure(error);
    }
    cx.notify();
  }

  async mutate(label, args, cx, close = false) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    let succeeded = false;
    try {
      await this.cli(...args);
      succeeded = true;
      if (close) closeOverlay(props().overlay);
      notify({ title: `Orchestration: ${label}`, body: "Complete", level: "success" });
      if (!close) await this.load(cx);
    } catch (error) {
      this.error = failure(error);
      notify({ title: `Orchestration: ${label} failed`, body: this.error, level: "error", timeout: 15000 });
    }
    this.busy = false;
    cx.notify();
    return succeeded;
  }

  confirm(action, text) {
    const p = props();
    openOverlay({
      mod: "orchestrate-review", kind: "dialog", width: 400, height: 220,
      props: {
        run_id: p.run_id, task_id: p.task_id, state_db: p.state_db,
        task_status: this.taskData?.task?.status,
        task_retryable: this.taskData?.task?.retryable,
        confirmAction: action, confirmText: text,
      },
    });
  }

  async saveNote(cx) {
    const p = props();
    const succeeded = await this.mutate("add note", [
      "notes", "add", p.run_id, p.task_id, this.note.value(),
    ], cx);
    if (succeeded) this.note.set_value("");
  }

  async sendMessage(deliver, cx) {
    const p = props();
    const succeeded = await this.mutate(deliver ? "deliver message" : "record message", [
      "messages", "send", p.run_id, p.task_id, this.message.value(),
      ...(deliver ? ["--deliver"] : []),
    ], cx);
    if (succeeded) this.message.set_value("");
  }

  async confirmAction(cx) {
    const p = props();
    const action = p.confirmAction;
    const args = action === "retry"
      ? retryArgs({
        run_id: p.run_id,
        id: p.task_id,
        status: p.task_status,
        retryable: p.task_retryable,
      })
      : [action, p.run_id, p.task_id];
    await this.mutate(action, args, cx, true);
  }

  button(id, label, action, primary = false) {
    const t = theme();
    return div().id(id).h(29).px(9).flex().items_center().rounded(6)
      .bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(10.5)
      .cursor_pointer().hover((el) => el.opacity(0.86)).on_click(action).child(label);
  }

  renderConfirm(cx) {
    const t = theme();
    const p = props();
    return v_flex().id("orchestrate-confirm").size_full().min_h(0).p(18).gap(12)
      .bg(t.popover).text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child(`${p.confirmAction} task?`))
      .child(div().flex_1().text_size(12).text_color(t.muted).child(p.confirmText))
      .child(h_flex().justify_end().gap(8)
        .child(this.button("orchestrate-confirm-cancel", "Cancel", () => closeOverlay(p.overlay)))
        .child(this.button("orchestrate-confirm-yes", "Confirm", (_e, cx) => this.confirmAction(cx), true)));
  }

  render(cx) {
    const t = theme();
    const p = props() ?? {};
    if (p.confirmAction) return this.renderConfirm(cx);
    const task = this.taskData?.task;
    const review = this.taskData?.review;
    const actions = task ? taskActions(task) : [];
    if (!task) {
      return v_flex().id("orchestrate-review").size_full().min_h(0).p(14).bg(t.surface)
        .text_color(t.foreground).child(this.error || "Loading task review…");
    }
    const control = (id, label, action, primary = false) =>
      this.button(id, label, action, primary);
    const entry = (title, body) => v_flex().gap(3)
      .child(div().text_size(10).font_semibold().text_color(t.dim).child(title))
      .child(div().text_size(11).selectable(true).child(body || "—"));
    const dependency = (id) => {
      const item = this.taskList.find((candidate) => candidate.id === id);
      return `${id} · ${item?.status ?? "missing"}`;
    };
    return v_flex().id("orchestrate-review").size_full().min_h(0).p(14).gap(9)
      .bg(t.surface).text_color(t.foreground)
      .child(h_flex().flex_none().items_center().gap(8)
        .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold().child(task.id))
        .child(div().text_size(10).text_color(t[task.status] ?? t.muted).child(task.status))
        .child(control("orchestrate-review-refresh", "Refresh", (_e, cx) => this.load(cx))))
      .child(h_flex().flex_none().gap(6)
        .when(actions.includes("approve"), (el) => el.child(control("orchestrate-approve", "Approve",
          () => this.confirm("approve", "This unblocks dependent tasks."), true)))
        .when(actions.includes("retry"), (el) => el.child(control("orchestrate-retry", "Retry",
          () => this.confirm("retry", task.status === "blocked" || !task.retryable
            ? "Retry only after inspecting the previous worker. A live recorded worker is still refused."
            : "Retry this task in its existing worktree."))))
        .when(actions.includes("stop"), (el) => el.child(control("orchestrate-stop", "Stop",
          () => this.confirm("stop", "This stops the recorded worker but keeps its branch and worktree."))))
        .when(actions.includes("abandon"), (el) => el.child(control("orchestrate-abandon", "Abandon",
          () => this.confirm("abandon", "This is terminal for dispatch/retry; task files remain untouched.")))))
      .child(v_flex().flex_1().min_h(0).gap(9).overflow_y_scrollbar()
        .child(entry("Prompt", task.prompt))
        .child(entry("Report", task.report))
        .child(entry("Receipt", task.receipt))
        .child(entry("Dependencies", task.depends_on?.map(dependency).join("\n")))
        .child(entry("Commits", review?.commits?.map((item) => `${item.hash} ${item.subject}`).join("\n")))
        .child(entry("Diff summary", review?.diffstat))
        .child(entry("Patch", review?.patch))
        .child(entry("Notes", this.notes.map((note) => `${note.author} · ${note.created_at}\n${note.body}`).join("\n\n")))
        .child(entry("Messages", this.messages.map((message) =>
          `${message.sender} · ${message.created_at} · ${message.delivered ? "delivered" : "recorded"}\n${message.body}${message.delivery_error ? `\n${message.delivery_error}` : ""}`,
        ).join("\n\n")))
        .when(Boolean(this.error || this.reviewError), (el) => el.child(div().text_color(t.blocked)
          .child(this.error || this.reviewError))))
      .child(Textarea.new(this.note).h(60).rounded(6).border_1().border_color(t.input)
        .bg(t.background).text_color(t.foreground).text_size(11))
      .child(h_flex().flex_none().justify_end().child(control(
        "orchestrate-add-note", "Add note", (_e, cx) => this.saveNote(cx),
      )))
      .child(Textarea.new(this.message).h(60).rounded(6).border_1().border_color(t.input)
        .bg(t.background).text_color(t.foreground).text_size(11))
      .child(h_flex().flex_none().justify_end().gap(6)
        .child(control("orchestrate-record-message", "Record message", (_e, cx) => this.sendMessage(false, cx)))
        .when(task.status === "running", (el) => el.child(control(
          "orchestrate-deliver-message", "Deliver to worker", (_e, cx) => this.sendMessage(true, cx), true,
        ))));
  }
}
