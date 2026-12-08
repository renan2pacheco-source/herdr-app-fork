import { View, div } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import {
  checking, closeOverlay, exec, notify, openOverlay, props, shared, theme,
} from "herdr";
import {
  ackMessageArgs, canApplyReviewResponse, clearReplyDraft, cliArgs, inboxArgs, parseCliResult,
  reconcileArgs, replyMessageArgs, resolveStateDb, retryArgs, reviewSelection, sameReviewSelection,
  sendMessageArgs, taskActions, workspaceCommentAddArgs, workspaceCommentListArgs,
} from "./actions.mjs";

const failure = (error) => String(error?.stderr || error?.stdout || error?.message || error).trim();
const STATE_KEY = "orchestrate.selection";

export default class OrchestrateReview extends View {
  init(_props, cx) {
    this.selection = null;
    this.requestId = 0;
    this.taskData = null;
    this.taskList = [];
    this.notes = [];
    this.workspaceComments = [];
    this.workspaceCommentsError = "";
    this.messages = [];
    this.inbox = [];
    this.agentHistory = [];
    this.agentHistoryError = "";
    this.replyToId = null;
    this.messageKind = "status";
    this.error = "";
    this.reviewError = "";
    this.busy = false;
    this.loading = false;
    this.note = TextareaState.new({ placeholder: "Write a note…" });
    this.workspaceComment = TextareaState.new({ placeholder: "Comment on this workspace…" });
    this.message = TextareaState.new({ placeholder: "Write a message…" });
    if (!checking() && !props()?.confirmAction) this.syncSelection(cx);
  }

  currentSelection() {
    return reviewSelection(props() ?? {}, shared(STATE_KEY));
  }

  syncSelection(cx) {
    const selection = this.currentSelection();
    if (sameReviewSelection(selection, this.selection)) return;
    this.selection = selection;
    this.taskData = null;
    this.taskList = [];
    this.notes = [];
    this.workspaceComments = [];
    this.workspaceCommentsError = "";
    this.messages = [];
    this.inbox = [];
    this.agentHistory = [];
    this.agentHistoryError = "";
    this.replyToId = null;
    this.note.set_value("");
    this.workspaceComment.set_value("");
    this.message.set_value("");
    this.error = "";
    this.reviewError = "";
    if (selection) this.load(cx, selection);
    // shared() already subscribes this panel to selection changes.
  }

  async cli(selection, ...args) {
    const stateDb = resolveStateDb(selection, null, null);
    const result = await exec("herdr-orchestrate", cliArgs(stateDb, ...args), { timeout: 120000 });
    return parseCliResult(result);
  }

  async load(cx, selection = this.currentSelection()) {
    if (!selection) return;
    const requestId = ++this.requestId;
    this.selection = selection;
    this.loading = true;
    try {
      const [status, notes, messages, inbox] = await Promise.all([
        this.cli(selection, "status", selection.run_id),
        this.cli(selection, "notes", "list", selection.run_id, selection.task_id),
        this.cli(selection, "messages", "list", selection.run_id, selection.task_id),
        this.cli(selection, ...inboxArgs(selection, 500)),
      ]);
      let agentHistory = [];
      let agentHistoryError = "";
      try {
        const agents = await this.cli(selection, "agents", "list", "--run",
          selection.run_id, "--limit", "500");
        const attempts = (agents.agents ?? [])
          .filter((agent) => agent.task_id === selection.task_id);
        agentHistory = await Promise.all(attempts.map(async (agent) => ({
          agent,
          history: await this.cli(selection, "agents", "history", agent.id, "--limit", "100"),
        })));
      } catch (error) {
        agentHistoryError = `Attempt history unavailable: ${failure(error)}`;
      }
      const taskList = status.tasks ?? [];
      const task = taskList.find((item) => item.id === selection.task_id);
      let taskData = task ? { task, review: null } : null;
      let reviewError = "";
      let workspaceComments = [];
      let workspaceCommentsError = "";
      if (task?.worktree) {
        try {
          taskData = await this.cli(selection, "show", selection.run_id, selection.task_id);
        } catch (error) {
          reviewError = `Review data unavailable: ${failure(error)}`;
        }
        try {
          const comments = await this.cli(selection,
            ...workspaceCommentListArgs(task.worktree, 500));
          workspaceComments = comments.comments ?? [];
        } catch (error) {
          workspaceCommentsError = `Workspace comments unavailable: ${failure(error)}`;
        }
      }
      if (!canApplyReviewResponse(requestId, this.requestId, selection, this.currentSelection())) return;
      this.taskList = taskList;
      this.taskData = taskData;
      this.notes = notes.notes ?? [];
      this.workspaceComments = workspaceComments;
      this.workspaceCommentsError = workspaceCommentsError;
      this.messages = messages.messages ?? [];
      this.inbox = inbox.messages ?? [];
      this.agentHistory = agentHistory;
      this.agentHistoryError = agentHistoryError;
      this.reviewError = reviewError;
      this.error = "";
    } catch (error) {
      if (canApplyReviewResponse(requestId, this.requestId, selection, this.currentSelection())) {
        this.error = failure(error);
      }
    } finally {
      if (requestId === this.requestId) {
        this.loading = false;
        cx.notify();
      }
    }
  }

  async mutate(label, args, cx, close = false) {
    if (this.busy || this.loading || !this.selection) return;
    const selection = this.selection;
    this.busy = true;
    cx.notify();
    let succeeded = false;
    try {
      await this.cli(selection, ...args);
      succeeded = true;
      if (close && props()?.overlay) closeOverlay(props().overlay);
      notify({ title: `Orchestration: ${label}`, body: "Complete", level: "success" });
    } catch (error) {
      const message = failure(error);
      if (sameReviewSelection(selection, this.currentSelection())) this.error = message;
      notify({ title: `Orchestration: ${label} failed`, body: message, level: "error", timeout: 15000 });
    } finally {
      this.busy = false;
      cx.notify();
    }
    if (succeeded && !close && sameReviewSelection(selection, this.currentSelection())) {
      await this.load(cx, selection);
    } else if (!succeeded && !close && sameReviewSelection(selection, this.currentSelection())) {
      const message = this.error;
      await this.load(cx, selection);
      this.error = message;
      cx.notify();
    }
    return succeeded;
  }

  confirm(action, text) {
    const p = this.selection;
    if (!p) return;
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
    const p = this.selection;
    if (!p) return;
    const succeeded = await this.mutate("add note", [
      "notes", "add", p.run_id, p.task_id, this.note.value(),
    ], cx);
    if (succeeded) this.note.set_value("");
  }

  async saveWorkspaceComment(cx) {
    const workspace = this.taskData?.task?.worktree;
    if (!workspace) return;
    const succeeded = await this.mutate("add workspace comment", [
      ...workspaceCommentAddArgs(workspace, this.workspaceComment.value()),
    ], cx);
    if (succeeded) this.workspaceComment.set_value("");
  }

  async sendMessage(deliver, cx) {
    const p = this.selection;
    if (!p) return;
    const succeeded = await this.mutate(deliver ? "deliver message" : "record message", [
      ...sendMessageArgs(p, this.message.value(), { kind: this.messageKind, deliver }),
    ], cx);
    if (succeeded) this.message.set_value("");
  }

  async sendReply(cx) {
    const p = this.selection;
    if (!p || !this.replyToId) return;
    const succeeded = await this.mutate("reply to message", [
      ...replyMessageArgs(p, this.replyToId, this.message.value()),
    ], cx);
    if (succeeded) {
      clearReplyDraft(this);
      cx.notify();
    }
  }

  async acknowledge(message, cx) {
    const p = this.selection;
    if (!p) return;
    await this.mutate("acknowledge message", [...ackMessageArgs(p, message.id)], cx);
  }

  async confirmAction(cx) {
    const p = this.selection ?? reviewSelection(props() ?? {}, null);
    if (!p) return;
    this.selection = p;
    const action = p.confirmAction;
    const args = action === "reconcile"
      ? reconcileArgs({ run_id: p.run_id, id: p.task_id })
      : action === "retry"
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
      .child(div().text_size(15).font_semibold().child(`${p.confirmAction} ${p.task_id}?`))
      .child(div().flex_1().text_size(12).text_color(t.muted).child(p.confirmText))
      .child(h_flex().justify_end().gap(8)
        .child(this.button("orchestrate-confirm-cancel", "Cancel", () => closeOverlay(p.overlay)))
        .child(this.button("orchestrate-confirm-yes", "Confirm", (_e, cx) => this.confirmAction(cx), true)));
  }

  render(cx) {
    const t = theme();
    const p = props() ?? {};
    if (p.confirmAction) return this.renderConfirm(cx);
    this.syncSelection(cx);
    const task = this.taskData?.task;
    const review = this.taskData?.review;
    const actions = task ? taskActions(task) : [];
    if (!task) {
      return v_flex().id("orchestrate-review").size_full().min_h(0).p(14).bg(t.surface)
        .text_color(t.foreground)
        .child(this.error || (this.selection ? "Loading task review…" : "Select a task in Orchestration runs."));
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
    const allMessages = new Map([...this.messages, ...this.inbox]
      .map((message) => [message.id, message]));
    const pendingMessageIds = new Set(this.inbox.map((message) => message.id));
    const agentHistoryRows = this.agentHistory.flatMap(({ agent, history }) => [
      v_flex().id(`orchestrate-agent-${agent.id}`).gap(3).px(6).py(5)
        .rounded(5).bg(t.background)
        .child(div().text_size(10).font_semibold()
          .child(`Attempt ${agent.attempt} · ${agent.id.slice(0, 8)} · ${agent.status}`))
        .child(div().text_size(9).text_color(t.dim)
          .child(`Started ${agent.started_at} · ${agent.terminal || "no terminal recorded"}`)),
      ...history.events.map((event) => div().id(`orchestrate-agent-event-${event.id}`)
        .px(8).py(3).text_size(9).text_color(t.muted)
        .child(`${event.created_at} · ${event.origin} · ${event.kind} · ${event.status}`)),
      ...(history.truncated ? [div().text_size(9).text_color(t.dim)
        .child(`History truncated: showing ${history.events.length} of ${history.total} events.`)] : []),
    ]);
    const messageRows = [...allMessages.values()].sort((left, right) => left.id - right.id).map((message) => {
      const pending = pendingMessageIds.has(message.id);
      return v_flex().id(`orchestrate-message-${message.id}`).gap(4).px(6).py(5)
        .rounded(5).bg(t.background)
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().text_size(9.5).text_color(t.dim).truncate()
            .child(`${message.sender} · ${message.kind} · ${message.created_at}${message.reply_to ? ` · reply to #${message.reply_to}` : ""}`))
          .child(div().text_size(9).text_color(message.acknowledged_at ? t.dim : t.muted)
            .child(message.acknowledged_at ? "acknowledged" : message.delivered ? "delivered" : "recorded")))
        .child(div().text_size(10.5).selectable(true).child(message.body))
        .when(Boolean(message.delivery_error), (el) => el.child(div().text_size(9)
          .text_color(t.blocked).child(message.delivery_error)))
        .when(pending, (el) => el.child(h_flex().gap(5).justify_end()
          .child(control(`orchestrate-message-reply-${message.id}`, "Reply", (_e, cx) => {
            this.replyToId = message.id;
            cx.notify();
          }))
          .child(control(`orchestrate-message-ack-${message.id}`, "Acknowledge",
            (_e, cx) => this.acknowledge(message, cx)))));
    });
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
          () => this.confirm("abandon", "This is terminal for dispatch/retry; task files remain untouched."))))
        .when(actions.includes("reconcile"), (el) => el.child(control("orchestrate-reconcile", "Reconcile start",
          () => this.confirm("reconcile", "Confirm the interrupted coordinator has exited. Herdr checks the receipt terminal and never launches a worker: it reattaches a match, returns to queued only when no worktree or branch was created, marks recorded work blocked, and leaves unrecorded artifacts for inspection.")))))
      .child(v_flex().flex_1().min_h(0).gap(9).overflow_y_scrollbar()
        .child(entry("Prompt", task.prompt))
        .child(entry("Report", task.report))
        .child(entry("Receipt", task.receipt))
        .child(div().text_size(10).font_semibold().text_color(t.dim).child("Agent attempts"))
        .when(this.agentHistory.length === 0 && !this.agentHistoryError, (el) =>
           el.child(div().text_size(10).text_color(t.muted)
             .child("No persisted attempts for this task.")))
        .children(agentHistoryRows)
        .when(Boolean(this.agentHistoryError), (el) => el.child(div().text_size(10)
           .text_color(t.blocked).child(this.agentHistoryError)))
        .child(entry("Dependencies", task.depends_on?.map(dependency).join("\n")))
        .child(entry("Commits", review?.commits?.map((item) => `${item.hash} ${item.subject}`).join("\n")))
        .child(entry("Diff summary", review?.diffstat))
        .child(entry("Patch", review?.patch))
        .child(entry("Task notes", this.notes.map((note) => `${note.author} · ${note.created_at}\n${note.body}`).join("\n\n")))
        .child(entry("Workspace comments", this.workspaceComments.map((comment) =>
          `${comment.author} · ${comment.created_at}\n${comment.body}`).join("\n\n")))
        .when(Boolean(this.workspaceCommentsError), (el) => el.child(div().text_size(9.5)
          .text_color(t.blocked).child(this.workspaceCommentsError)))
        .child(div().text_size(10).font_semibold().text_color(t.dim)
          .child(`Messages · ${this.inbox.length}${this.inbox.length === 500 ? "+" : ""} pending`))
        .children(messageRows)
        .when(Boolean(this.error || this.reviewError), (el) => el.child(div().text_color(t.blocked)
          .child(this.error || this.reviewError))))
      .child(Textarea.new(this.note).h(60).rounded(6).border_1().border_color(t.input)
        .bg(t.background).text_color(t.foreground).text_size(11))
      .child(h_flex().flex_none().justify_end().child(control(
        "orchestrate-add-note", "Add note", (_e, cx) => this.saveNote(cx),
      )))
      .when(Boolean(task.worktree), (el) => el
        .child(Textarea.new(this.workspaceComment).h(48).rounded(6).border_1()
          .border_color(t.input).bg(t.background).text_color(t.foreground).text_size(11))
        .child(h_flex().flex_none().justify_end().child(control(
          "orchestrate-add-workspace-comment", "Add workspace comment",
          (_e, cx) => this.saveWorkspaceComment(cx),
        ))))
      .child(Textarea.new(this.message).h(60).rounded(6).border_1().border_color(t.input)
        .bg(t.background).text_color(t.foreground).text_size(11))
      .when(Boolean(this.replyToId), (el) => el.child(div().text_size(9).text_color(t.muted)
        .child(`Replying to message #${this.replyToId}; this records a reply but does not deliver it.`)))
      .child(h_flex().flex_none().justify_end().gap(6)
        .when(Boolean(this.replyToId), (el) => el.child(control(
          "orchestrate-send-reply", "Send reply", (_e, cx) => this.sendReply(cx), true,
        )))
        .when(!this.replyToId, (el) => el
          .child(control(`orchestrate-message-kind-${this.messageKind}`, `Type: ${this.messageKind}`, (_e, cx) => {
            const kinds = ["status", "question", "handoff", "review"];
            this.messageKind = kinds[(kinds.indexOf(this.messageKind) + 1) % kinds.length];
            cx.notify();
          }))
          .child(control("orchestrate-record-message", "Record message", (_e, cx) => this.sendMessage(false, cx)))
        .when(task.status === "running", (el) => el.child(control(
          "orchestrate-deliver-message", "Deliver to worker", (_e, cx) => this.sendMessage(true, cx), true,
        )))));
  }
}
