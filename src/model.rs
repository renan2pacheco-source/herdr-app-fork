//! The app's shared world, the same for every layout: spaces, each with
//! tabs (named pieces of work), each tab holding its terminals and
//! how they're split. Plus which pane has focus and agent attention (done vs
//! seen) with Herdr's rollup. Pure data; the window drives it.

use crate::layout::{Axis, Content, Node};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap};

/// A named piece of work in a space: its terminals and how they're split.
#[derive(Clone, Debug)]
pub struct Tab {
    pub id: String,
    pub name: String,
    /// The arrangement: a row/column tree of terminal blocks. Its id is the tab's.
    pub root: Node,
    pub focused: Option<String>,
    /// Panes focused before, most recent last: closing the focused pane goes back.
    pub before: Vec<String>,
    pub zoomed: Option<String>,
    /// Put away (ms since the epoch): out of the lists, still running. Comes
    /// back when it's shown or one of its agents needs the person.
    pub settled: Option<u64>,
    /// Fields of its document entry this build doesn't read (a newer build's),
    /// written back as they were.
    pub rest: serde_json::Map<String, serde_json::Value>,
}

/// A place to work, plus the folder its new terminals start in.
#[derive(Clone, Debug)]
pub struct Space {
    pub id: String,
    /// The name someone gave it; empty: named after where its first
    /// terminal is (Herdr's way, `Model::space_name`).
    pub name: String,
    pub folder: String,
    /// The machine its terminals run on (`hc machine ls`); None: this one.
    pub machine: Option<String>,
    pub tabs: Vec<Tab>,
    /// The selected tab.
    pub active: Option<String>,
    /// Fields of its document entry this build doesn't read (a newer build's),
    /// written back as they were.
    pub rest: serde_json::Map<String, serde_json::Value>,
}

/// A closed space, so opening it again doesn't ask for its name.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Recent {
    pub name: String,
    pub folder: String,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Alert {
    /// Needs the person (blocked or error).
    Blocked,
    /// Finished while the person wasn't looking.
    Done,
}

/// What core and the user's attention say about one terminal.
#[derive(Clone, Debug, Default)]
pub struct Agent {
    /// The program's 7501 word (working, idle, done, blocked, error), if it reports.
    pub word: Option<String>,
    /// The agent's name from its 7501 report (`app`), e.g. "claude-code".
    pub app: Option<String>,
    /// Whether the person has seen it since it last stopped working.
    pub seen: bool,
    /// Core's turn counter: goes up each time it stops working.
    pub turn: u64,
    /// The last turn a person looked at on any client (`herdr.seen`, docs/labels.md).
    /// None: no client shares it yet, so `seen` decides.
    pub seen_turn: Option<u64>,
    /// Bumped on every state change (for "most recent" ordering).
    pub seq: u64,
    /// When the state last changed, ms since the epoch (0: not since the app started).
    pub since: u64,
}

#[derive(Default)]
pub struct Model {
    pub spaces: Vec<Space>,
    /// The selected space.
    pub active: Option<String>,
    pub recent: Vec<Recent>,
    /// Each pane's live folder, for its display name.
    pub pane_folders: BTreeMap<String, String>,
    pub agents: HashMap<String, Agent>,
    seq: u64,
    /// Where each terminal works now: its repo (worktrees included) and branch.
    pub folder_info: HashMap<String, FolderInfo>,
}

/// Herdr's attention priority: blocked > done > working > idle > nothing.
pub fn priority(status: Option<&str>) -> u8 {
    match status {
        Some("blocked") => 4,
        Some("done") => 3,
        Some("working") => 2,
        Some("idle") => 1,
        _ => 0,
    }
}

impl Tab {
    /// A tab with one terminal pane.
    pub fn new(id: &str, name: &str, pane_id: &str, address: &str) -> Tab {
        Tab::with_pane(id, name, pane(pane_id, address))
    }

    /// A tab with one pane (a terminal or a mod).
    pub fn with_pane(id: &str, name: &str, pane: Node) -> Tab {
        Tab {
            id: id.to_owned(),
            name: name.to_owned(),
            focused: Some(pane.id.clone()),
            before: Vec::new(),
            root: Node::container(id, Axis::Row, vec![pane]),
            zoomed: None,
            settled: None,
            rest: Default::default(),
        }
    }

    /// Focuses a pane and remembers the one it leaves. A zoomed tab shows the
    /// pane it focuses, never a hidden one.
    pub fn focus(&mut self, pane: &str) {
        if self.zoomed.is_some() {
            self.zoomed = Some(pane.to_owned());
        }
        if let Some(old) = self.focused.take().filter(|o| o != pane) {
            self.before.retain(|p| *p != old && p != pane);
            self.before.push(old);
            if self.before.len() > 32 {
                self.before.remove(0);
            }
        }
        self.focused = Some(pane.to_owned());
    }

    /// The focused pane, else the first one.
    pub fn focused_pane(&self) -> Option<String> {
        self.focused.clone().filter(|p| self.root.find(p).is_some()).or_else(|| self.root.panes().first().map(|n| n.id.clone()))
    }

    /// What's drawn: only the zoomed pane when one is zoomed.
    pub fn shown(&self) -> &Node {
        self.zoomed.as_deref().and_then(|z| self.root.find(z)).unwrap_or(&self.root)
    }
}

impl Space {
    pub fn sleeping(&self) -> bool {
        self.rest.get("sleep").and_then(Value::as_object)
            .and_then(|sleep| sleep.get("state")).and_then(Value::as_str)
            == Some("sleeping")
    }

    pub fn sleep_state(&self) -> Option<&Value> {
        self.rest.get("sleep")
    }

    pub fn set_sleep_state(&mut self, state: Value) {
        self.rest.insert("sleep".into(), state);
    }

    pub fn clear_sleep_state(&mut self) {
        self.rest.remove("sleep");
    }
}

impl Space {
    pub fn tab(&self, id: &str) -> Option<&Tab> {
        self.tabs.iter().find(|c| c.id == id)
    }

    /// The selected tab, else the first.
    pub fn active_tab(&self) -> Option<&Tab> {
        self.active.as_deref().and_then(|a| self.tab(a)).or(self.tabs.first())
    }

    fn select(&mut self, ctx: &str) {
        if self.tab(ctx).is_some() {
            self.active = Some(ctx.to_owned());
        }
    }
}

impl Model {
    /// Repoint one existing terminal pane without changing its id or tree position.
    pub fn replace_pane_terminal(&mut self, pane: &str, address: &str) -> bool {
        let Some(node) = self.tabs().find_map(|tab| tab.root.find(pane)) else { return false };
        if node.terminal().is_none() { return false; }
        let Some(node) = self.spaces.iter_mut().flat_map(|space| &mut space.tabs)
            .find_map(|tab| tab.root.find_mut(pane)) else { return false };
        if let crate::layout::Kind::Block { content: Content::Terminal { terminal } } = &mut node.kind {
            *terminal = address.to_owned();
            true
        } else {
            false
        }
    }
    pub fn fresh_id(&mut self, prefix: &str) -> String {
        use std::hash::{BuildHasher, Hasher};
        let random = || std::collections::hash_map::RandomState::new().build_hasher().finish();
        format!("{prefix}{:016x}{:016x}", random(), random())
    }

    pub fn fresh_id_on(&mut self, prefix: &str, machine: Option<&str>) -> String {
        crate::mirror::qualify(&self.fresh_id(prefix), machine)
    }

    /// Machine blocks have one order on every screen; order inside each stays shared.
    pub fn order_spaces(&mut self) {
        self.spaces.sort_by(|a, b| a.machine.cmp(&b.machine));
    }

    pub fn move_space(&mut self, id: &str, index: usize) -> bool {
        self.order_spaces();
        let Some(from) = self.spaces.iter().position(|s| s.id == id) else { return false };
        let machine = self.spaces[from].machine.clone();
        let first = self.spaces.iter().position(|s| s.machine == machine).unwrap();
        let last = self.spaces.iter().rposition(|s| s.machine == machine).unwrap();
        let to = index.saturating_sub(1).clamp(first, last);
        let space = self.spaces.remove(from);
        self.spaces.insert(to, space);
        true
    }

    /// Moves a tab within its space (1 = first). Only a tab id: not `space_of`, which also
    /// finds the space of a pane or container, and those have no place in `tabs`.
    pub fn move_tab(&mut self, id: &str, index: usize) -> bool {
        let Some((p, from)) = self.spaces.iter_mut().find_map(|p| p.tabs.iter().position(|c| c.id == id).map(|from| (p, from))) else { return false };
        let tab = p.tabs.remove(from);
        let to = index.saturating_sub(1).min(p.tabs.len());
        p.tabs.insert(to, tab);
        true
    }

    /// Moves a tab `by` places, skipping settled tabs as `tab.next` does, wrapping at
    /// either end.
    pub fn shift_tab(&mut self, id: &str, by: i64) -> bool {
        let Some(p) = self.spaces.iter().find(|p| p.tabs.iter().any(|c| c.id == id)) else { return false };
        let shown: Vec<_> = p.tabs.iter().enumerate().filter(|(_, c)| c.settled.is_none() || c.id == id).map(|(i, _)| i).collect();
        let from = shown.iter().position(|&i| p.tabs[i].id == id).unwrap();
        let n = shown.len() as i64;
        let to = shown[(from as i64 + by.rem_euclid(n)).rem_euclid(n) as usize];
        self.move_tab(id, to + 1)
    }

    pub fn active_index(&self) -> Option<usize> {
        let id = self.active.as_deref()?;
        self.spaces.iter().position(|p| p.id == id).or((!self.spaces.is_empty()).then_some(0))
    }

    pub fn active_space(&self) -> Option<&Space> {
        self.active_index().map(|i| &self.spaces[i])
    }

    pub fn active_tab(&self) -> Option<&Tab> {
        self.active_space()?.active_tab()
    }

    pub fn space(&self, id: &str) -> Option<&Space> {
        self.spaces.iter().find(|p| p.id == id)
    }

    pub fn space_mut(&mut self, id: &str) -> Option<&mut Space> {
        self.spaces.iter_mut().find(|p| p.id == id)
    }

    pub fn tabs(&self) -> impl Iterator<Item = &Tab> {
        self.spaces.iter().flat_map(|p| p.tabs.iter())
    }

    pub fn tab(&self, id: &str) -> Option<&Tab> {
        self.tabs().find(|c| c.id == id)
    }

    pub fn tab_mut(&mut self, id: &str) -> Option<&mut Tab> {
        self.spaces.iter_mut().flat_map(|p| p.tabs.iter_mut()).find(|c| c.id == id)
    }

    /// The space holding a tab or a node inside one.
    pub fn space_of(&self, node: &str) -> Option<&Space> {
        self.spaces.iter().find(|p| p.tabs.iter().any(|c| c.id == node || c.root.find(node).is_some()))
    }

    /// Whether `pane_id` belongs to a space going through sleep or wake. Such a
    /// space kills its terminals on purpose (and respawns them on wake), so the
    /// exit events must not prune its panes and delete the persisted sleep state.
    pub fn pane_sleep_managed(&self, pane_id: &str) -> bool {
        self.space_of(pane_id)
            .and_then(|space| space.sleep_state())
            .is_some_and(|sleep| {
                sleep.get("version").and_then(Value::as_i64) == Some(1)
                    && matches!(
                        sleep.get("state").and_then(Value::as_str),
                        Some("stopping" | "sleeping" | "waking")
                    )
            })
    }

    /// Upserts the saved relaunch info (cwd + agent resume argv) for a pane, kept
    /// in the unknown document field `rest.relaunch` so it round-trips with no API
    /// change. Returns whether anything changed (caller then persists).
    pub fn update_relaunch(&mut self, pane_id: &str, cwd: &str, argv: Option<&[String]>) -> bool {
        self.update_relaunch_inner(pane_id, cwd, argv, None, None, false)
    }

    /// Upserts the saved relaunch info plus provider/host metadata for a pane.
    /// Always replaces/clears stale `argv`/`app` when the running program changes
    /// so an old identity is never reopened, and never infers `shell` from a
    /// missing `app` alone.
    pub fn update_relaunch_record(
        &mut self,
        pane_id: &str,
        cwd: &str,
        argv: Option<&[String]>,
        app: Option<&str>,
        machine: Option<&str>,
    ) -> bool {
        self.update_relaunch_inner(pane_id, cwd, argv, app, machine, true)
    }

    fn update_relaunch_inner(
        &mut self,
        pane_id: &str,
        cwd: &str,
        argv: Option<&[String]>,
        app: Option<&str>,
        machine: Option<&str>,
        sync_provider: bool,
    ) -> bool {
        let Some(space_id) = self.space_of(pane_id).map(|s| s.id.clone()) else { return false };
        let tab_id = self.tab_of(pane_id).map(|t| t.id.clone());
        let Some(space) = self.space_mut(&space_id) else { return false };
        let Some(panes) = space
            .rest
            .entry("relaunch".to_owned())
            .or_insert_with(|| json!({ "version": 1, "panes": {} }))
            .get_mut("panes")
            .and_then(|p| p.as_object_mut())
        else {
            return false;
        };
        let Some(obj) = panes.entry(pane_id.to_owned()).or_insert_with(|| json!({})).as_object_mut() else {
            return false;
        };
        let mut changed = false;
        if let Some(tab) = tab_id {
            if obj.get("tab").and_then(Value::as_str) != Some(tab.as_str()) {
                obj.insert("tab".into(), json!(tab));
                changed = true;
            }
        }
        if !cwd.is_empty() && obj.get("cwd").and_then(Value::as_str) != Some(cwd) {
            obj.insert("cwd".into(), json!(cwd));
            changed = true;
        }
        match argv {
            Some(argv) => {
                let value = json!(argv);
                if obj.get("argv") != Some(&value) {
                    obj.insert("argv".into(), value);
                    changed = true;
                }
            }
            None if sync_provider => {
                if obj.remove("argv").is_some() {
                    changed = true;
                }
            }
            None => {}
        }
        if !sync_provider {
            return changed;
        }
        if let Some(app) = app.filter(|s| !s.is_empty()) {
            if obj.get("app").and_then(Value::as_str) != Some(app) {
                obj.insert("app".into(), json!(app));
                changed = true;
            }
            let target_kind = if Self::is_known_shell_name(app) && !argv.is_some_and(|a| !a.is_empty()) {
                "shell"
            } else {
                "agent"
            };
            if obj.get("kind").and_then(Value::as_str) != Some(target_kind) {
                obj.insert("kind".into(), json!(target_kind));
                changed = true;
            }
        } else {
            if obj.remove("app").is_some() {
                changed = true;
            }
            if argv.is_some_and(|a| !a.is_empty()) {
                if obj.get("kind").and_then(Value::as_str) != Some("agent") {
                    obj.insert("kind".into(), json!("agent"));
                    changed = true;
                }
            } else if argv.is_some_and(|a| a.is_empty()) {
                if obj.get("kind").and_then(Value::as_str) != Some("shell") {
                    obj.insert("kind".into(), json!("shell"));
                    changed = true;
                }
            } else if obj.remove("kind").is_some() {
                changed = true;
            }
        }
        if let Some(machine) = machine.filter(|s| !s.is_empty()) {
            if obj.get("machine").and_then(Value::as_str) != Some(machine) {
                obj.insert("machine".into(), json!(machine));
                changed = true;
            }
        } else if obj.remove("machine").is_some() {
            changed = true;
        }
        changed
    }

    /// Synchronizes a pane's persisted relaunch/resume state from Core's
    /// authenticated `resume_target` projection and optional B2.3b metadata
    /// (`recovery_target`, `resume_cause`, `recovery_block`).
    pub fn sync_pane_resume_state(
        &mut self,
        pane_id: &str,
        state: &crate::hc::ResumeTargetState,
        recovery_target: &crate::hc::ResumeTargetState,
        resume_cause: &crate::hc::ResumeCauseState,
        recovery_block: &crate::hc::RecoveryBlockState,
        live_cwd: &str,
        app: Option<&str>,
        machine: Option<&str>,
        confirmed_shell: bool,
    ) -> bool {
        use crate::hc::{RecoveryBlockState, ResumeCause, ResumeCauseState, ResumeTarget, ResumeTargetState};

        let Some(space_id) = self.space_of(pane_id).map(|s| s.id.clone()) else { return false };
        let tab_id = self.tab_of(pane_id).map(|t| t.id.clone());
        let Some(space) = self.space_mut(&space_id) else { return false };
        let Some(panes) = space
            .rest
            .entry("relaunch".to_owned())
            .or_insert_with(|| json!({ "version": 1, "panes": {} }))
            .get_mut("panes")
            .and_then(|p| p.as_object_mut())
        else {
            return false;
        };
        let Some(obj) = panes.entry(pane_id.to_owned()).or_insert_with(|| json!({})).as_object_mut() else {
            return false;
        };
        let mut changed = false;
        let set_str = |obj: &mut serde_json::Map<String, Value>, key: &str, val: &str| -> bool {
            if obj.get(key).and_then(Value::as_str) != Some(val) {
                obj.insert(key.to_owned(), json!(val));
                true
            } else {
                false
            }
        };
        let sync_opt_str = |obj: &mut serde_json::Map<String, Value>, key: &str, val: Option<&str>| -> bool {
            match val {
                Some(v) => set_str(obj, key, v),
                None => obj.remove(key).is_some(),
            }
        };

        if let Some(tab) = tab_id {
            changed |= set_str(obj, "tab", &tab);
        }
        let update_machine = |obj: &mut serde_json::Map<String, Value>, preserve_existing: bool| -> bool {
            if preserve_existing {
                return false;
            }
            if let Some(machine) = machine.filter(|s| !s.is_empty()) {
                set_str(obj, "machine", machine)
            } else {
                obj.remove("machine").is_some()
            }
        };
        let apply_target = |obj: &mut serde_json::Map<String, Value>,
                            target: &ResumeTarget,
                            status: &str,
                            preserve_machine: bool,
                            block: Option<&str>|
         -> bool {
            let mut c = false;
            c |= update_machine(obj, preserve_machine);
            c |= set_str(obj, "cwd", &target.cwd);
            let argv_val = json!(target.argv);
            if obj.get("argv") != Some(&argv_val) {
                obj.insert("argv".into(), argv_val);
                c = true;
            }
            c |= set_str(obj, "app", &target.provider);
            c |= set_str(obj, "kind", "agent");
            let rt_val = json!({
                "provider": target.provider,
                "session_id": target.session_id,
                "argv": target.argv,
                "cwd": target.cwd,
                "source": "osc7577"
            });
            if obj.get("resume_target") != Some(&rt_val) {
                obj.insert("resume_target".into(), rt_val);
                c = true;
            }
            c |= sync_opt_str(obj, "recovery_block", block);
            c |= set_str(obj, "resume_status", status);
            c
        };
        let apply_shell_or_agent = |obj: &mut serde_json::Map<String, Value>, allow_shell: bool| -> bool {
            let mut c = false;
            c |= update_machine(obj, false);
            if !live_cwd.is_empty() {
                c |= set_str(obj, "cwd", live_cwd);
            }
            if allow_shell {
                let empty = json!([]);
                if obj.get("argv") != Some(&empty) {
                    obj.insert("argv".into(), empty);
                    c = true;
                }
                c |= set_str(obj, "kind", "shell");
                if let Some(app) = app.filter(|s| !s.is_empty()) {
                    c |= set_str(obj, "app", app);
                } else if obj.remove("app").is_some() {
                    c = true;
                }
            } else {
                if obj.remove("argv").is_some() {
                    c = true;
                }
                if let Some(app) = app.filter(|s| !s.is_empty()) {
                    c |= set_str(obj, "app", app);
                    c |= set_str(obj, "kind", "agent");
                } else {
                    if obj.remove("app").is_some() {
                        c = true;
                    }
                    if obj.remove("kind").is_some() {
                        c = true;
                    }
                }
            }
            c
        };

        let explicit_block = match recovery_block {
            RecoveryBlockState::Blocked(reason) => Some(reason.as_str()),
            RecoveryBlockState::Invalid => Some("invalid_recovery_block"),
            RecoveryBlockState::Absent | RecoveryBlockState::Null => None,
        };
        let cause_str = match resume_cause {
            ResumeCauseState::Valid(c) => Some(c.as_str()),
            ResumeCauseState::Invalid => Some("invalid"),
            ResumeCauseState::Absent | ResumeCauseState::Null => None,
        };

        let prior_matches_target = |obj: &serde_json::Map<String, Value>, target: &ResumeTarget| -> bool {
            let Some(prev) = obj.get("resume_target").and_then(Value::as_object) else {
                return true;
            };
            prev.get("provider").and_then(Value::as_str) == Some(target.provider.as_str())
                && prev.get("session_id").and_then(Value::as_str) == Some(target.session_id.as_str())
        };

        // Precedence: explicit cause/block/invalidity overrides contradictory `resume_target`.
        match resume_cause {
            ResumeCauseState::Valid(cause @ (ResumeCause::Clear | ResumeCause::Expired | ResumeCause::Finished)) => {
                if obj.remove("resume_target").is_some() {
                    changed = true;
                }
                let contradictory_target = matches!(state, ResumeTargetState::Valid(_) | ResumeTargetState::Invalid);
                let allow_shell = confirmed_shell
                    && matches!(cause, ResumeCause::Clear | ResumeCause::Expired)
                    && explicit_block.is_none()
                    && !contradictory_target;
                changed |= apply_shell_or_agent(obj, allow_shell);
                changed |= sync_opt_str(obj, "recovery_block", explicit_block);
                if explicit_block.is_some() {
                    changed |= set_str(obj, "resume_status", "blocked");
                } else if matches!(cause, ResumeCause::Expired | ResumeCause::Finished) {
                    changed |= set_str(obj, "resume_status", "exited");
                } else if obj.remove("resume_status").is_some() {
                    changed = true;
                }
                changed |= set_str(obj, "resume_cause", cause.as_str());
                return changed;
            }
            ResumeCauseState::Valid(ResumeCause::Disabled | ResumeCause::Invalid) | ResumeCauseState::Invalid => {
                let block = explicit_block.unwrap_or_else(|| {
                    if matches!(resume_cause, ResumeCauseState::Valid(ResumeCause::Disabled)) {
                        "resume_disabled"
                    } else {
                        "invalid_resume_target"
                    }
                });
                if !obj.contains_key("resume_target") {
                    changed |= apply_shell_or_agent(obj, false);
                }
                changed |= set_str(obj, "recovery_block", block);
                changed |= set_str(obj, "resume_status", "blocked");
                changed |= sync_opt_str(obj, "resume_cause", cause_str);
                return changed;
            }
            ResumeCauseState::Valid(ResumeCause::Lost) => {
                if let ResumeTargetState::Valid(target) = recovery_target {
                    if !prior_matches_target(obj, target) {
                        let block = explicit_block.unwrap_or("identity_mismatch");
                        changed |= set_str(obj, "recovery_block", block);
                        changed |= set_str(obj, "resume_status", "blocked");
                        changed |= set_str(obj, "resume_cause", "lost");
                        return changed;
                    }
                    let status = if explicit_block.is_some() { "blocked" } else { "recovering" };
                    let preserve_host = obj.contains_key("resume_target") || obj.contains_key("machine");
                    changed |= apply_target(obj, target, status, preserve_host, explicit_block);
                } else if obj.contains_key("resume_target") {
                    let status = if explicit_block.is_some() { "blocked" } else { "recovering" };
                    changed |= sync_opt_str(obj, "recovery_block", explicit_block);
                    changed |= set_str(obj, "resume_status", status);
                } else if explicit_block.is_some() {
                    changed |= apply_shell_or_agent(obj, false);
                    changed |= sync_opt_str(obj, "recovery_block", explicit_block);
                    changed |= set_str(obj, "resume_status", "blocked");
                } else {
                    changed |= apply_shell_or_agent(obj, confirmed_shell && matches!(state, ResumeTargetState::Null));
                    if obj.remove("recovery_block").is_some() {
                        changed = true;
                    }
                    if obj.remove("resume_status").is_some() {
                        changed = true;
                    }
                }
                changed |= set_str(obj, "resume_cause", "lost");
                return changed;
            }
            ResumeCauseState::Absent | ResumeCauseState::Null | ResumeCauseState::Valid(ResumeCause::Set) => {}
        }

        match state {
            ResumeTargetState::Valid(target) => {
                let status = if explicit_block.is_some() { "blocked" } else { "active" };
                changed |= apply_target(obj, target, status, false, explicit_block);
                changed |= sync_opt_str(obj, "resume_cause", cause_str);
            }
            ResumeTargetState::Invalid => {
                let block = explicit_block.unwrap_or("invalid_resume_target");
                if !obj.contains_key("resume_target") {
                    changed |= apply_shell_or_agent(obj, false);
                }
                changed |= set_str(obj, "recovery_block", block);
                changed |= set_str(obj, "resume_status", "blocked");
                changed |= sync_opt_str(obj, "resume_cause", cause_str);
            }
            ResumeTargetState::Null => {
                if obj.contains_key("resume_target") {
                    // Legacy Core without `resume_cause`: preserve last known target + original host.
                    if let Some(block) = explicit_block {
                        changed |= set_str(obj, "recovery_block", block);
                        changed |= set_str(obj, "resume_status", "blocked");
                    } else {
                        if obj.remove("recovery_block").is_some() {
                            changed = true;
                        }
                        changed |= set_str(obj, "resume_status", "unavailable");
                    }
                } else {
                    changed |= apply_shell_or_agent(obj, confirmed_shell && explicit_block.is_none());
                    changed |= sync_opt_str(obj, "recovery_block", explicit_block);
                    if explicit_block.is_some() {
                        changed |= set_str(obj, "resume_status", "blocked");
                    }
                }
            }
            ResumeTargetState::Absent => {
                // Older Core without `resume_target`: never erase an existing authenticated
                // target or rebind its host on transient status/reconnect; otherwise apply
                // B1 shell/invalidation logic (never keep stale argv or infer shell on missing app).
                if !obj.contains_key("resume_target") {
                    changed |= apply_shell_or_agent(obj, confirmed_shell && explicit_block.is_none());
                    changed |= sync_opt_str(obj, "recovery_block", explicit_block);
                    if explicit_block.is_some() {
                        changed |= set_str(obj, "resume_status", "blocked");
                    }
                }
            }
        }
        changed
    }

    /// Builds the persisted `sleeping` snapshot for panes the core lost after a
    /// restart/reboot. Live peers stay untouched; wake respawns only lost panes
    /// that have a proven resume recipe (or are legitimate shells) on the same host.
    /// Agents without a proven session ID keep their pane skeleton with
    /// `recoverable: false` and never fall back to `[]` (bash).
    pub fn recovery_sleep_state(&self, space_id: &str, lost_panes: &[String]) -> Option<Value> {
        let space = self.space(space_id)?;
        let relaunch = space
            .rest
            .get("relaunch")
            .and_then(|r| r.get("panes"))
            .and_then(|p| p.as_object());
        let space_machine = space.machine.as_deref().filter(|s| !s.is_empty());
        let mut panes = Vec::new();
        for tab in &space.tabs {
            for node in tab.root.terminals() {
                let Some(address) = node.terminal() else { continue };
                let pane_id = node.id.clone();
                if !lost_panes.iter().any(|lost| lost == &pane_id) {
                    continue;
                }
                let info = relaunch.and_then(|p| p.get(&pane_id));
                let cwd = info
                    .and_then(|i| i["cwd"].as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
                    .unwrap_or_else(|| space.folder.clone());
                let terminal_machine = address.split_once('/').map(|(m, _)| m).filter(|s| !s.is_empty());
                let relaunch_machine = info
                    .and_then(|i| i.get("machine"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty());
                let host_divergent = terminal_machine != space_machine
                    || relaunch_machine.is_some_and(|m| Some(m) != space_machine);
                let relaunch_app = info
                    .and_then(|i| i.get("app"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty());
                let agent_app = self
                    .agents
                    .get(address)
                    .and_then(|a| a.app.as_deref())
                    .filter(|s| !s.is_empty());
                let app = relaunch_app.or(agent_app);
                let kind = info.and_then(|i| i.get("kind")).and_then(Value::as_str);
                let raw_argv = info.and_then(|i| i.get("argv"));
                let resume_status = info
                    .and_then(|i| i.get("resume_status"))
                    .and_then(Value::as_str);
                let recovery_block = info
                    .and_then(|i| i.get("recovery_block"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty());
                let resume_unavailable = resume_status == Some("unavailable");
                let app_is_shell = app.is_some_and(Self::is_known_shell_name);
                let is_agent = (app.is_some() && !app_is_shell)
                    || kind == Some("agent")
                    || raw_argv.and_then(Value::as_array).is_some_and(|a| !a.is_empty());

                let (argv, recoverable, auto_spawn, reason, resolved_kind) = if host_divergent {
                    (
                        Value::Null,
                        false,
                        false,
                        Some("host_mismatch"),
                        if is_agent {
                            "agent"
                        } else if kind == Some("shell") || app_is_shell {
                            "shell"
                        } else {
                            "unknown"
                        },
                    )
                } else if resume_status == Some("blocked") || recovery_block.is_some() {
                    (
                        raw_argv.cloned().unwrap_or(Value::Null),
                        false,
                        false,
                        Some(recovery_block.unwrap_or("recovery_blocked")),
                        "agent",
                    )
                } else if resume_status == Some("recovering") {
                    (
                        raw_argv.cloned().unwrap_or(Value::Null),
                        false,
                        false,
                        Some("recovering"),
                        "agent",
                    )
                } else if resume_status == Some("exited") {
                    (Value::Null, false, false, Some("agent_exited"), "agent")
                } else if resume_unavailable {
                    // Historical target preserved after `resume_target: null` / runtime loss;
                    // blocked from auto-spawn until Core B2.3b distinguishes explicit clear.
                    (
                        raw_argv.cloned().unwrap_or(Value::Null),
                        false,
                        false,
                        Some("resume_target_unavailable"),
                        "agent",
                    )
                } else if raw_argv.is_some_and(Self::is_proven_resume_argv) {
                    // Proven agent resume command is preserved, but auto-spawn stays
                    // gated until Phase B2 wires Core claim/idempotency.
                    (
                        raw_argv.cloned().unwrap_or(Value::Null),
                        true,
                        false,
                        Some("requires_claim_b2"),
                        "agent",
                    )
                } else if is_agent {
                    let reason = if raw_argv.and_then(Value::as_array).is_some_and(|a| !a.is_empty()) {
                        "unsafe_recovery_argv"
                    } else {
                        "missing_recipe"
                    };
                    (Value::Null, false, false, Some(reason), "agent")
                } else if kind == Some("shell")
                    || app_is_shell
                    || raw_argv.and_then(Value::as_array).is_some_and(|a| a.is_empty())
                {
                    (json!([]), true, true, None, "shell")
                } else {
                    // Missing relaunch/agent metadata after reboot cannot prove this
                    // was a shell: keep it manually recoverable without auto-spawning bash.
                    (Value::Null, true, false, Some("missing_recipe"), "unknown")
                };

                let name = node.title.clone();
                panes.push(json!({
                    "space": space.id,
                    "tab": tab.id,
                    "pane": pane_id,
                    "terminal": address,
                    "machine": space.machine,
                    "cwd": cwd,
                    "name": name,
                    "kind": resolved_kind,
                    "app": app,
                    "argv": argv,
                    "recoverable": recoverable,
                    "auto_spawn": auto_spawn,
                    "reason": reason
                }));
            }
        }
        if panes.is_empty() {
            return None;
        }
        Some(json!({
            "version": 1,
            "state": "sleeping",
            "machine": space.machine,
            "panes": panes,
            "targets": [],
            "restored": [],
            "error": null,
            "recovered": true
        }))
    }

    /// Merges newly discovered lost panes into an existing v1 sleep state, or
    /// sets a fresh recovery sleep state when none exists. Prevents subsequent
    /// `checked_closed` passes from pruning newly missing panes in an already
    /// sleeping/waking workspace.
    pub fn merge_recovery_sleep_state(&mut self, space_id: &str, lost_panes: &[String]) -> bool {
        let Some(next) = self.recovery_sleep_state(space_id, lost_panes) else {
            return false;
        };
        let Some(space) = self.space_mut(space_id) else {
            return false;
        };
        let Some(existing) = space.sleep_state().cloned() else {
            space.set_sleep_state(next);
            return true;
        };
        if existing.get("version").and_then(Value::as_i64) != Some(1)
            || !matches!(
                existing.get("state").and_then(Value::as_str),
                Some("stopping" | "sleeping" | "waking")
            )
        {
            return false;
        }
        let mut merged = existing;
        let Some(existing_panes) = merged.get_mut("panes").and_then(Value::as_array_mut) else {
            space.set_sleep_state(next);
            return true;
        };
        let new_panes = next["panes"].as_array().into_iter().flatten();
        for pane in new_panes {
            let Some(id) = pane.get("pane").and_then(Value::as_str) else { continue };
            if !existing_panes.iter().any(|p| p.get("pane").and_then(Value::as_str) == Some(id)) {
                existing_panes.push(pane.clone());
            }
        }
        space.set_sleep_state(merged);
        true
    }

    pub fn is_known_shell_name(name: &str) -> bool {
        let base = name
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or(name)
            .trim_start_matches('-');
        let base = base.strip_suffix(".exe").unwrap_or(base);
        matches!(
            base.to_ascii_lowercase().as_str(),
            "bash" | "zsh" | "fish" | "sh" | "dash" | "ash" | "nu" | "nushell" | "pwsh" | "powershell" | "cmd"
        )
    }

    /// Accepts only exact, adapter-compatible resume commands with a proven
    /// session/conversation ID (never `--continue`, `--last`, or prompt replay).
    pub fn is_proven_resume_argv(argv: &Value) -> bool {
        let Some(args) = argv.as_array() else { return false };
        if args.len() != 3 {
            return false;
        }
        let (Some(bin), Some(flag), Some(id)) = (
            args[0].as_str(),
            args[1].as_str(),
            args[2].as_str(),
        ) else {
            return false;
        };
        if id.is_empty() || id.starts_with('-') {
            return false;
        }
        matches!(
            (bin, flag),
            ("claude", "--resume")
                | ("codex", "resume")
                | ("agy", "--conversation")
                | ("opencode", "--session")
                | ("commandcode", "--session")
        )
    }

    /// Builds a proven resume argv when both a compatible adapter and a valid
    /// session/conversation ID are known.
    pub fn recovery_argv_for_session(app: &str, session_id: &str) -> Option<Vec<String>> {
        if session_id.is_empty() || session_id.starts_with('-') {
            return None;
        }
        match app.to_lowercase().as_str() {
            "claude" | "claude-code" => Some(vec!["claude".into(), "--resume".into(), session_id.into()]),
            "codex" => Some(vec!["codex".into(), "resume".into(), session_id.into()]),
            "agy" | "antigravity" => Some(vec!["agy".into(), "--conversation".into(), session_id.into()]),
            "opencode" => Some(vec!["opencode".into(), "--session".into(), session_id.into()]),
            "commandcode" | "command-code" => Some(vec!["commandcode".into(), "--session".into(), session_id.into()]),
            _ => None,
        }
    }

    /// The tab holding a node (pane, container).
    pub fn tab_of(&self, node: &str) -> Option<&Tab> {
        self.tabs().find(|c| c.root.find(node).is_some())
    }

    fn tab_of_mut(&mut self, node: &str) -> Option<&mut Tab> {
        self.spaces.iter_mut().flat_map(|p| p.tabs.iter_mut()).find(|c| c.root.find(node).is_some())
    }

    /// Adds a space at the end and selects it.
    /// What a space is called: its name, else its first terminal's checkout
    /// (a worktree's own folder; outside git its folder), as Herdr names workspaces.
    pub fn space_name(&self, p: &Space, home: &str) -> String {
        if !p.name.is_empty() {
            return p.name.clone();
        }
        let first = p.tabs.iter().flat_map(|c| c.root.terminals()).next();
        let folder = first
            .and_then(|n| n.terminal().and_then(|a| self.folder_info.get(a)).map(|f| f.top.clone()).or_else(|| self.pane_folders.get(&n.id).cloned()))
            .unwrap_or_else(|| p.folder.clone());
        folder_name(&folder, home)
    }

    /// What a tab is called: its name, else its place in its space (1, 2, ...).
    pub fn tab_name(p: &Space, c: &Tab) -> String {
        if !c.name.is_empty() {
            return c.name.clone();
        }
        (p.tabs.iter().position(|x| x.id == c.id).unwrap_or(0) + 1).to_string()
    }

    pub fn add_space(&mut self, id: &str, name: &str, folder: &str, ctx: Tab) {
        self.insert_space(id, name, folder, ctx, true);
    }

    /// Adds a space without showing it; with no space shown yet, it is shown.
    pub fn add_space_unshown(&mut self, id: &str, name: &str, folder: &str, ctx: Tab) {
        self.insert_space(id, name, folder, ctx, false);
    }

    fn insert_space(&mut self, id: &str, name: &str, folder: &str, ctx: Tab, show: bool) {
        let show = show || self.active_index().is_none();
        let active = Some(ctx.id.clone());
        self.spaces.push(Space { id: id.to_owned(), name: name.to_owned(), folder: folder.to_owned(), machine: None, tabs: vec![ctx], active, rest: Default::default() });
        self.recent.retain(|r| r.name != name);
        if show {
            self.active = Some(id.to_owned());
        }
    }

    /// Adds a tab after the space's selected one and selects it (not the space).
    pub fn add_tab(&mut self, space: &str, ctx: Tab) -> bool {
        self.insert_tab(space, ctx, true)
    }

    /// Adds a tab at the end of the space, so several keep their order; its selected tab stays.
    pub fn add_tab_unselected(&mut self, space: &str, ctx: Tab) -> bool {
        self.insert_tab(space, ctx, false)
    }

    fn insert_tab(&mut self, space: &str, ctx: Tab, select: bool) -> bool {
        let Some(p) = self.space_mut(space) else { return false };
        if !select {
            p.tabs.push(ctx);
            return true;
        }
        let at = p.active.as_deref().and_then(|a| p.tabs.iter().position(|c| c.id == a)).map_or(p.tabs.len(), |i| i + 1);
        p.active = Some(ctx.id.clone());
        p.tabs.insert(at, ctx);
        true
    }

    /// Splits `target` (a pane) with a new terminal pane and focuses it.
    pub fn split(&mut self, target: &str, axis: Axis, new_pane: &str, address: &str) -> bool {
        self.split_with(target, axis, pane(new_pane, address))
    }

    /// Splits a pane with any block: a terminal, or a mod (a viewer beside the shell).
    pub fn split_with(&mut self, target: &str, axis: Axis, block: Node) -> bool {
        let machine = self.space_of(target).and_then(|s| s.machine.clone());
        let container = self.fresh_id_on("s", machine.as_deref());
        let new_pane = block.id.clone();
        let Some(c) = self.tab_of_mut(target) else { return false };
        if !c.root.split(target, axis, block, container) {
            return false;
        }
        c.zoomed = None;
        c.focus(&new_pane);
        true
    }

    /// Rearranges existing panes in one tab without changing their terminal addresses.
    /// No edge swaps their places; an edge places the source beside the target.
    pub fn move_pane(&mut self, source: &str, target: &str, edge: Option<crate::layout::Edge>) -> bool {
        if source == target {
            return false;
        }
        let Some(tab) = self.tab_of(source) else { return false };
        if !tab.root.find(source).is_some_and(Node::is_pane) || !tab.root.find(target).is_some_and(Node::is_pane) {
            return false;
        }
        let mut root = tab.root.clone();
        if let Some(edge) = edge {
            use crate::layout::Edge;
            let mut pane = root.remove(source).unwrap();
            pane.size = None;
            let axis = if matches!(edge, Edge::Left | Edge::Right) { Axis::Row } else { Axis::Column };
            let machine = self.space_of(source).and_then(|s| s.machine.clone());
            let container = self.fresh_id_on("s", machine.as_deref());
            if !root.split(target, axis, pane, container) {
                return false;
            }
            if matches!(edge, Edge::Left | Edge::Top) {
                root.swap(source, target);
            }
        } else if !root.swap(source, target) {
            return false;
        }
        let tab = self.tab_of_mut(source).unwrap();
        tab.root = root;
        tab.focus(source);
        true
    }

    pub fn swap_panes(&mut self, pane: &str, target: &str) -> Result<(), String> {
        let is_pane = |m: &Model, id: &str| m.tab_of(id).and_then(|c| c.root.find(id)).is_some_and(Node::is_pane);
        if !is_pane(self, pane) {
            return Err(format!("no pane {pane:?}"));
        }
        if !is_pane(self, target) {
            return Err(format!("no target pane {target:?}"));
        }
        if pane == target {
            return Err("pane.swap target is the pane itself".into());
        }
        let Some(c) = self.tab_of_mut(pane) else { return Err(format!("no pane {pane:?}")) };
        if c.root.find(target).is_none() {
            return Err(format!("pane.swap target {target:?} is in another tab"));
        }
        c.root.swap(pane, target);
        Ok(())
    }

    /// Removes a pane. Returns what else closed: the tab, and the space if it was its last.
    pub fn remove_pane(&mut self, pane_id: &str) -> (bool, bool) {
        let Some(c) = self.tab_of_mut(pane_id) else { return (false, false) };
        c.root.remove(pane_id);
        // One pane left is all there is to show: the zoom ends with the split.
        if c.zoomed.as_deref() == Some(pane_id) || c.root.panes().len() < 2 {
            c.zoomed = None;
        }
        if !c.root.panes().is_empty() {
            c.before.retain(|p| p != pane_id);
            if c.focused.as_deref() == Some(pane_id) {
                // Back to the pane focused before it that's still here, else the first.
                let here: Vec<String> = c.root.panes().iter().map(|n| n.id.clone()).collect();
                c.before.retain(|p| here.contains(p));
                c.focused = c.before.pop().or_else(|| here.first().cloned());
            }
            return (false, false);
        }
        let id = c.id.clone();
        let (_, space_closed) = self.remove_tab(&id);
        (true, space_closed)
    }

    /// Removes a tab. Returns its terminal addresses and whether its space closed.
    pub fn remove_tab(&mut self, ctx: &str) -> (Vec<String>, bool) {
        let Some(pi) = self.spaces.iter().position(|p| p.tab(ctx).is_some()) else { return (vec![], false) };
        let p = &mut self.spaces[pi];
        let ci = p.tabs.iter().position(|c| c.id == ctx).unwrap();
        let removed = p.tabs.remove(ci);
        if p.active.as_deref() == Some(ctx) {
            // The tab that slides into the slot, or the last one.
            p.active = p.tabs.get(ci).or(p.tabs.last()).map(|c| c.id.clone());
        }
        let closed = p.tabs.is_empty();
        if closed {
            let id = p.id.clone();
            self.remove_space(&id);
        }
        (addresses(&removed.root), closed)
    }

    /// Removes a space (remembered in `recent`). Returns its terminal addresses.
    pub fn remove_space(&mut self, id: &str) -> Vec<String> {
        let Some(pi) = self.spaces.iter().position(|p| p.id == id) else { return vec![] };
        let was_active = self.active_index() == Some(pi);
        let p = self.spaces.remove(pi);
        self.recent.retain(|r| r.name != p.name);
        self.recent.insert(0, Recent { name: p.name.clone(), folder: p.folder.clone() });
        self.recent.truncate(20);
        if was_active {
            self.active = self.spaces.get(pi).or(self.spaces.last()).map(|p| p.id.clone());
        }
        p.tabs.iter().flat_map(|c| addresses(&c.root)).collect()
    }

    /// The focused pane of the selected space's selected tab.
    pub fn focused_pane(&self) -> Option<String> {
        self.active_tab()?.focused_pane()
    }

    /// Selects a tab and its space. Shown again, a settled tab is back.
    pub fn select_tab(&mut self, ctx: &str) -> bool {
        let Some(p) = self.spaces.iter_mut().find(|p| p.tab(ctx).is_some()) else { return false };
        p.select(ctx);
        self.active = Some(p.id.clone());
        self.unsettle(ctx);
        true
    }

    /// Puts a tab away. The shown one hands over to the next unsettled
    /// tab of its space, if there is one.
    pub fn settle(&mut self, ctx: &str, now: u64) -> bool {
        let Some(c) = self.tab_mut(ctx) else { return false };
        c.settled = Some(now);
        let Some(p) = self.spaces.iter_mut().find(|p| p.tab(ctx).is_some()) else { return true };
        if p.active_tab().is_some_and(|c| c.id == ctx) {
            let i = p.tabs.iter().position(|c| c.id == ctx).unwrap_or(0);
            let n = p.tabs.len();
            if let Some(next) = (1..n).map(|k| &p.tabs[(i + k) % n]).find(|c| c.settled.is_none()) {
                p.active = Some(next.id.clone());
            }
        }
        true
    }

    pub fn unsettle(&mut self, ctx: &str) -> bool {
        self.tab_mut(ctx).is_some_and(|c| c.settled.take().is_some())
    }

    /// Zooms a pane, or unzooms it when it's the zoomed one. A tab with one
    /// pane doesn't zoom. Zooming focuses the pane: a zoomed tab never hides
    /// the pane that has the keyboard. Returns whether the pane is now zoomed.
    pub fn toggle_zoom(&mut self, pane_id: &str) -> bool {
        let Some(c) = self.tab_of_mut(pane_id) else { return false };
        if c.root.panes().len() < 2 {
            return false;
        }
        if c.zoomed.as_deref() == Some(pane_id) {
            c.zoomed = None;
            return false;
        }
        c.zoomed = Some(pane_id.to_owned());
        c.focus(pane_id);
        true
    }

    /// Focuses a pane anywhere: selects its space and tab.
    pub fn focus_pane(&mut self, pane_id: &str) -> bool {
        let Some(c) = self.tab_of_mut(pane_id) else { return false };
        c.focus(pane_id);
        let ctx = c.id.clone();
        self.select_tab(&ctx)
    }

    /// The address shown in a pane block.
    pub fn address_of(&self, pane_id: &str) -> Option<String> {
        self.tabs().find_map(|c| c.root.find(pane_id)).and_then(|n| n.terminal()).map(str::to_owned)
    }

    pub fn pane_of(&self, address: &str) -> Option<String> {
        self.tabs().flat_map(|c| c.root.terminals()).find(|n| n.terminal() == Some(address)).map(|n| n.id.clone())
    }

    /// Every terminal in every tab, in space → tab → pane order.
    pub fn all_addresses(&self) -> Vec<String> {
        self.tabs().flat_map(|c| addresses(&c.root)).collect()
    }

    /// Applies a status word from core (Herdr's seen rules).
    pub fn set_word(&mut self, address: &str, word: Option<String>, app: Option<String>, looking: bool) -> bool {
        let a = self.agents.entry(address.to_owned()).or_insert_with(|| Agent { seen: true, ..Default::default() });
        a.app = app.or(a.app.take());
        if a.word == word {
            return false;
        }
        let was_busy = matches!(a.word.as_deref(), Some("working" | "blocked" | "error"));
        match word.as_deref() {
            Some("working" | "blocked" | "error") => a.seen = true,
            // A finish you didn't watch is "done" until you look at it.
            Some(_) if was_busy => a.seen = looking,
            _ => {}
        }
        a.word = word;
        self.seq += 1;
        a.seq = self.seq;
        a.since = now_ms();
        true
    }

    /// Herdr's attention rule for a change of 7501 word: needing you always
    /// alerts; finishing alerts only if the person wasn't looking.
    pub fn alert(prev: Option<&str>, new: Option<&str>, looking: bool) -> Option<Alert> {
        let blocked = |w: Option<&str>| matches!(w, Some("blocked" | "error"));
        let busy = |w: Option<&str>| matches!(w, Some("working" | "blocked" | "error"));
        if blocked(new) && !blocked(prev) {
            Some(Alert::Blocked)
        } else if busy(prev) && new.is_some() && !busy(new) && !looking {
            Some(Alert::Done)
        } else {
            None
        }
    }

    /// `alert` for one terminal: only ours ring. A sub-agent reports to its
    /// parent; a terminal in none of the spaces (another machine's, another
    /// app's) isn't the person's business here.
    pub fn alert_for(&self, addr: &str, sub_agent: bool, prev: Option<&str>, new: Option<&str>, looking: bool) -> Option<Alert> {
        if sub_agent || self.pane_of(addr).is_none() {
            return None;
        }
        Self::alert(prev, new, looking)
    }

    /// Marks what the person is looking at as seen.
    pub fn mark_seen(&mut self, addresses: &[String]) -> bool {
        let mut changed = false;
        for addr in addresses {
            if let Some(a) = self.agents.get_mut(addr)
                && !a.seen
            {
                a.seen = true;
                changed = true;
            }
        }
        changed
    }

    /// Core's turn and the shared seen turn for an agent; true when either changed.
    pub fn set_turn(&mut self, address: &str, turn: u64, seen_turn: Option<u64>) -> bool {
        let Some(a) = self.agents.get_mut(address) else { return false };
        let changed = (a.turn, a.seen_turn) != (turn, seen_turn);
        (a.turn, a.seen_turn) = (turn, seen_turn);
        changed
    }

    /// What the UI shows: working, blocked, done (finished, unseen), idle, or None (not an agent).
    pub fn status(&self, address: &str) -> Option<&'static str> {
        let a = self.agents.get(address)?;
        Some(match a.word.as_deref()? {
            "working" => "working",
            "blocked" | "error" => "blocked",
            _ if a.seen_turn.map_or(!a.seen, |s| a.turn > s) => "done",
            _ => "idle",
        })
    }

    /// When something in a tab last changed state, ms (None: nothing since the app started).
    pub fn changed_at(&self, c: &Tab) -> Option<u64> {
        addresses(&c.root).iter().filter_map(|a| self.agents.get(a)).map(|a| a.since).filter(|t| *t > 0).max()
    }

    /// Since when an agent in a tab has been working, ms (the earliest, if several).
    pub fn working_since(&self, c: &Tab) -> Option<u64> {
        addresses(&c.root)
            .iter()
            .filter_map(|a| self.agents.get(a))
            .filter(|a| a.word.as_deref() == Some("working") && a.since > 0)
            .map(|a| a.since)
            .min()
    }

    /// The most urgent status among some terminals.
    pub fn rollup<'a>(&self, addresses: impl IntoIterator<Item = &'a String>) -> Option<&'static str> {
        addresses.into_iter().filter_map(|a| self.status(a)).max_by_key(|s| priority(Some(s)))
    }


}

pub fn pane(id: &str, address: &str) -> Node {
    Node::block(id, Content::Terminal { terminal: address.to_owned() })
}

/// A folder as a name: its last part, `~` for the home folder (`/` and `\` both).
pub fn folder_name(path: &str, home: &str) -> String {
    let full = path;
    let path = path.trim_end_matches(['/', '\\']);
    let home = home.trim_end_matches(['/', '\\']);
    let same = if cfg!(windows) { path.eq_ignore_ascii_case(home) } else { path == home };
    if full.is_empty() || same {
        return "~".into();
    }
    if path.is_empty() {
        return full[..1].to_owned();
    }
    path.rsplit(['/', '\\']).find(|s| !s.is_empty()).unwrap_or(path).to_owned()
}

/// Terminal addresses in a subtree, in tree order.
pub fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn addresses(node: &Node) -> Vec<String> {
    node.terminals().iter().filter_map(|n| n.terminal().map(str::to_owned)).collect()
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct FolderInfo {
    /// The checkout's top folder (a worktree's own), else the folder itself.
    pub top: String,
    pub branch: Option<String>,
}

/// A space as mods see it. `name` is what to call it; `named`: someone gave it
/// (else it's Herdr's automatic name, which a mod may show its own way).
pub fn space_json(m: &Model, p: &Space, index: usize, branch: Option<&str>, home: &str) -> Value {
    let active = p.active_tab().map(|c| c.id.clone());
    let tabs: Vec<Value> = p
        .tabs
        .iter()
        .enumerate()
        .map(|(i, c)| {
            json!({
                "id": c.id,
                "index": i + 1,
                "name": Model::tab_name(p, c),
                "named": !c.name.is_empty(),
                "active": Some(&c.id) == active.as_ref(),
                "status": m.rollup(&addresses(&c.root)),
                "panes": c.root.panes().len(),
                "zoomed": c.zoomed.is_some(),
                "settled": c.settled.is_some(),
                "settled_at": c.settled,
                "changed_at": m.changed_at(c),
                "working_since": m.working_since(c),
            })
        })
        .collect();
    let all: Vec<String> = p.tabs.iter().flat_map(|c| addresses(&c.root)).collect();
    json!({
        "id": p.id,
        "index": index + 1,
        "name": m.space_name(p, home),
        "named": !p.name.is_empty(),
        "folder": p.folder,
        "machine": p.machine,
        "branch": branch,
        "active": m.active.as_deref() == Some(&p.id),
        "sleeping": p.sleeping(),
        "status": m.rollup(&all),
        "tabs": tabs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folders_name_as_in_herdr_on_every_system() {
        assert_eq!(folder_name("/home/can", "/home/can"), "~");
        assert_eq!(folder_name("/home/can/", "/home/can"), "~");
        assert_eq!(folder_name("/Users/can/Projects/herdr", "/Users/can"), "herdr");
        assert_eq!(folder_name("/", "/home/can"), "/");
        assert_eq!(folder_name("", "/home/can"), "~");
        assert_eq!(folder_name(r"C:\Users\can\src\api", r"C:\Users\can"), "api");
        assert_eq!(folder_name(r"\\?\C:\Users\can\src\api\", r"C:\Users\can"), "api");
        assert_eq!(folder_name("C:/Users/can/src/web", r"C:\Users\can"), "web");
    }

    #[test]
    fn unnamed_spaces_follow_their_first_terminal_and_tabs_count() {
        let mut m = Model::default();
        m.add_space("p1", "", "/home/me", Tab::new("c1", "", "x1", "t1"));
        m.add_tab("p1", Tab::new("c2", "review", "x2", "t2"));
        m.add_tab("p1", Tab::new("c3", "", "x3", "t3"));
        let p = m.space("p1").unwrap().clone();
        assert_eq!(m.space_name(&p, "/home/me"), "~");
        m.pane_folders.insert("x1".into(), "/src/notes".into());
        assert_eq!(m.space_name(&p, "/home/me"), "notes");
        m.folder_info.insert("t1".into(), FolderInfo { top: "/src/herdr".into(), branch: Some("main".into()) });
        assert_eq!(m.space_name(&p, "/home/me"), "herdr");
        let names: Vec<String> = p.tabs.iter().map(|c| Model::tab_name(&p, c)).collect();
        assert_eq!(names.iter().map(String::as_str).collect::<Vec<_>>(), ["1", "review", "3"]);
        m.space_mut("p1").unwrap().name = "api".into();
        assert_eq!(m.space_name(m.space("p1").unwrap(), "/home/me"), "api");
    }


    #[test]
    fn space_sleep_state_can_be_set_read_and_cleared() {
            let mut m = Model::default();
            m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "t1"));
            let space = m.space_mut("s").unwrap();
            assert!(!space.sleeping());
            assert!(space.sleep_state().is_none());

            let state = json!({"state":"sleeping","panes":[{"pane":"p","cwd":"/work"}]});
            space.set_sleep_state(state.clone());
            assert!(space.sleeping());
            assert_eq!(space.sleep_state(), Some(&state));

            space.clear_sleep_state();
            assert!(!space.sleeping());
            assert!(space.sleep_state().is_none());
        }

    #[test]
    fn pane_sleep_managed_covers_stopping_sleeping_waking_and_clears_on_wake() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "t1"));
        m.add_space("o", "other", "/o", Tab::new("t2", "", "q", "t2"));
        // No sleep state: ordinary exit events may prune the pane.
        assert!(!m.pane_sleep_managed("p"));

        for state in ["stopping", "sleeping", "waking"] {
            m.space_mut("s").unwrap().set_sleep_state(
                json!({ "version": 1, "state": state, "panes": [] }),
            );
            assert!(m.pane_sleep_managed("p"), "{state} must own its panes");
            // Another space's pane is never managed by this sleep state.
            assert!(!m.pane_sleep_managed("q"));
        }

        // A future/unknown version must not silently claim panes.
        m.space_mut("s").unwrap().set_sleep_state(
            json!({ "version": 99, "state": "sleeping" }),
        );
        assert!(!m.pane_sleep_managed("p"));

        // Wake completes and clears the snapshot: the pane is prunable again.
        m.space_mut("s").unwrap().set_sleep_state(
            json!({ "version": 1, "state": "sleeping" }),
        );
        assert!(m.pane_sleep_managed("p"));
        m.space_mut("s").unwrap().clear_sleep_state();
        assert!(!m.pane_sleep_managed("p"));
    }

    #[test]
    fn relaunch_info_persists_cwd_argv_and_feeds_recovery_sleep_state() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "t1"));

        // Unknown pane: nothing stored.
        assert!(!m.update_relaunch("nope", "/x", None));

        // First sighting stores tab, cwd and a proven agent resume argv.
        let argv = vec![
            "claude".to_string(),
            "--resume".to_string(),
            "sess-claude-1".to_string(),
        ];
        assert!(m.update_relaunch("p", "/work/sub", Some(&argv)));
        let relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p"];
        assert_eq!(relaunch["tab"], json!("t"));
        assert_eq!(relaunch["cwd"], json!("/work/sub"));
        assert_eq!(relaunch["argv"], json!(["claude", "--resume", "sess-claude-1"]));

        // A later update without argv keeps the saved resume command and, as nothing
        // changed, reports no update.
        assert!(!m.update_relaunch("p", "/work/sub", None));
        assert_eq!(m.space("s").unwrap().rest["relaunch"]["panes"]["p"]["argv"], json!(["claude", "--resume", "sess-claude-1"]));
        // Same data again: no change.
        assert!(!m.update_relaunch("p", "/work/sub", Some(&argv)));

        // Recovery builds a sleeping snapshot the wake command accepts.
        let state = m
            .recovery_sleep_state("s", &["p".to_owned()])
            .expect("recovery state");
        assert_eq!(state["version"], json!(1));
        assert_eq!(state["state"], json!("sleeping"));
        assert_eq!(state["recovered"], json!(true));
        let panes = state["panes"].as_array().unwrap();
        assert_eq!(panes.len(), 1);
        assert_eq!(panes[0]["pane"], json!("p"));
        assert_eq!(panes[0]["tab"], json!("t"));
        assert_eq!(panes[0]["cwd"], json!("/work/sub"));
        assert_eq!(panes[0]["argv"], json!(["claude", "--resume", "sess-claude-1"]));
        assert_eq!(panes[0]["recoverable"], json!(true));
        assert_eq!(panes[0]["auto_spawn"], json!(false));
        assert_eq!(panes[0]["reason"], json!("requires_claim_b2"));

        // Marking the space with it makes the pane sleep-managed (no prune) and sleeping.
        m.space_mut("s").unwrap().set_sleep_state(state);
        assert!(m.pane_sleep_managed("p"));
        assert!(m.space("s").unwrap().sleeping());
    }

    #[test]
    fn cold_recovery_does_not_resume_codex_last_and_leaves_live_bash_alone() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "codex", "p", "codex-term"));
        m.add_tab("s", Tab::new("bt", "bash", "bp", "bash-term"));
        assert!(m.update_relaunch("p", "/work/project", Some(&[
            "codex".into(), "resume".into(), "--last".into()
        ])));
        assert!(m.update_relaunch("bp", "/work", Some(&[])));

        let state = m.recovery_sleep_state("s", &["p".into()]).unwrap();
        assert_eq!(state["panes"][0]["pane"], json!("p"));
        assert_eq!(state["panes"][0]["tab"], json!("t"));
        // Unsafe agent argv must NEVER fall back to [] (bash).
        assert_eq!(state["panes"][0]["argv"], Value::Null);
        assert_eq!(state["panes"][0]["recoverable"], json!(false));
        assert_eq!(state["panes"][0]["auto_spawn"], json!(false));
        assert_eq!(state["panes"][0]["reason"], json!("unsafe_recovery_argv"));
        assert_eq!(state["panes"].as_array().unwrap().len(), 1);
        assert_eq!(m.tab("bt").unwrap().root.panes()[0].id, "bp");
        assert_eq!(m.space("s").unwrap().rest["relaunch"]["panes"]["bp"]["argv"], json!([]));

        // A concrete Codex session remains resumable; only the ambiguous alias is rejected.
        assert!(m.update_relaunch("p", "/work/project", Some(&[
            "codex".into(), "resume".into(), "session-123".into()
        ])));
        let state = m.recovery_sleep_state("s", &["p".into()]).unwrap();
        assert_eq!(state["panes"][0]["argv"], json!(["codex", "resume", "session-123"]));
        assert_eq!(state["panes"][0]["recoverable"], json!(true));
        assert_eq!(state["panes"][0]["auto_spawn"], json!(false));
        assert_eq!(state["panes"][0]["reason"], json!("requires_claim_b2"));
    }

    #[test]
    fn update_relaunch_record_invalidates_stale_argv_and_does_not_infer_shell_when_app_missing() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "t1"));
        assert!(m.update_relaunch_record(
            "p",
            "/work",
            Some(&["claude".into(), "--resume".into(), "old-id".into()]),
            Some("claude"),
            None,
        ));
        // Switching to another agent without a proven recipe must clear the old argv.
        assert!(m.update_relaunch_record("p", "/work", None, Some("agy"), None));
        assert!(m.space("s").unwrap().rest["relaunch"]["panes"]["p"].get("argv").is_none());

        // Clearing app without an explicit shell argv must clear kind/argv and not infer shell.
        assert!(m.update_relaunch_record("p", "/work", None, None, None));
        let state = m.recovery_sleep_state("s", &["p".into()]).unwrap();
        assert_eq!(state["panes"][0]["kind"], json!("unknown"));
        assert_eq!(state["panes"][0]["argv"], Value::Null);
        assert_eq!(state["panes"][0]["auto_spawn"], json!(false));
        assert_eq!(state["panes"][0]["reason"], json!("missing_recipe"));
    }

    #[test]
    fn proven_resume_argv_accepts_only_compatible_adapters_with_session_id() {
        for valid in [
            json!(["agy", "--conversation", "conv-1"]),
            json!(["opencode", "--session", "oc-1"]),
            json!(["commandcode", "--session", "cc-1"]),
            json!(["claude", "--resume", "cl-1"]),
            json!(["codex", "resume", "cx-1"]),
        ] {
            assert!(Model::is_proven_resume_argv(&valid), "expected valid: {valid}");
        }
        for invalid in [
            json!([]),
            json!(["claude", "--continue"]),
            json!(["opencode", "--continue"]),
            json!(["commandcode", "--continue"]),
            json!(["codex", "resume", "--last"]),
            json!(["claude", "fix the bug"]),
            json!(["agy", "hello"]),
            json!(["claude", "--resume", "cl-1", "extra prompt"]),
            json!(["agy", "--conversation", ""]),
            json!(["claude", "--resume", "--last"]),
            json!(["bash", "--session", "1"]),
        ] {
            assert!(!Model::is_proven_resume_argv(&invalid), "expected invalid: {invalid}");
        }
        assert_eq!(
            Model::recovery_argv_for_session("antigravity", "c-1"),
            Some(vec!["agy".into(), "--conversation".into(), "c-1".into()])
        );
        assert_eq!(
            Model::recovery_argv_for_session("claude-code", "cl-1"),
            Some(vec!["claude".into(), "--resume".into(), "cl-1".into()])
        );
        assert_eq!(
            Model::recovery_argv_for_session("opencode", "oc-1"),
            Some(vec!["opencode".into(), "--session".into(), "oc-1".into()])
        );
        assert_eq!(
            Model::recovery_argv_for_session("command-code", "cc-1"),
            Some(vec!["commandcode".into(), "--session".into(), "cc-1".into()])
        );
        assert_eq!(Model::recovery_argv_for_session("bash", "1"), None);
        assert_eq!(Model::recovery_argv_for_session("claude", "--last"), None);
    }

    #[test]
    fn agent_without_recipe_never_falls_back_to_bash_and_shell_stays_recoverable() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t1", "agent", "pa", "ta"));
        m.add_tab("s", Tab::new("t2", "shell", "ps", "ts"));
        assert!(m.update_relaunch_record("pa", "/work/a", None, Some("agy"), None));
        assert!(m.update_relaunch_record("ps", "/work/s", Some(&[]), None, None));

        let state = m.recovery_sleep_state("s", &["pa".into(), "ps".into()]).unwrap();
        let panes = state["panes"].as_array().unwrap();
        assert_eq!(panes.len(), 2);
        assert_eq!(panes[0]["pane"], json!("pa"));
        assert_eq!(panes[0]["kind"], json!("agent"));
        assert_eq!(panes[0]["app"], json!("agy"));
        assert_eq!(panes[0]["argv"], Value::Null);
        assert_eq!(panes[0]["recoverable"], json!(false));
        assert_eq!(panes[0]["auto_spawn"], json!(false));
        assert_eq!(panes[0]["reason"], json!("missing_recipe"));

        assert_eq!(panes[1]["pane"], json!("ps"));
        assert_eq!(panes[1]["kind"], json!("shell"));
        assert_eq!(panes[1]["argv"], json!([]));
        assert_eq!(panes[1]["recoverable"], json!(true));
        assert_eq!(panes[1]["auto_spawn"], json!(true));
        assert_eq!(panes[1]["reason"], Value::Null);
    }

    #[test]
    fn recovery_rejects_divergent_host_and_preserves_identity() {
        let mut m = Model::default();
        let mut tab = Tab::new("t1", "remote", "p1", "other/t1");
        tab.focus("p1");
        m.add_space("vps:s1", "work", "/work", tab);
        m.space_mut("vps:s1").unwrap().machine = Some("vps".into());
        assert!(m.update_relaunch_record(
            "p1",
            "/work",
            Some(&["claude".into(), "--resume".into(), "cl-1".into()]),
            Some("claude"),
            Some("other"),
        ));

        let state = m.recovery_sleep_state("vps:s1", &["p1".into()]).unwrap();
        let pane = &state["panes"][0];
        assert_eq!(pane["pane"], json!("p1"));
        assert_eq!(pane["tab"], json!("t1"));
        assert_eq!(pane["argv"], Value::Null);
        assert_eq!(pane["recoverable"], json!(false));
        assert_eq!(pane["auto_spawn"], json!(false));
        assert_eq!(pane["reason"], json!("host_mismatch"));
    }

    #[test]
    fn merge_recovery_sleep_state_preserves_existing_and_adds_new_lost_panes() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t1", "first", "p1", "term1"));
        m.add_tab("s", Tab::new("t2", "second", "p2", "term2"));
        assert!(m.merge_recovery_sleep_state("s", &["p1".into()]));
        assert!(m.merge_recovery_sleep_state("s", &["p1".into(), "p2".into()]));
        let panes = m.space("s").unwrap().sleep_state().unwrap()["panes"].as_array().unwrap();
        assert_eq!(panes.len(), 2);
        assert_eq!(panes[0]["pane"], json!("p1"));
        assert_eq!(panes[1]["pane"], json!("p2"));
    }

    #[test]
    fn two_projects_preserve_independent_identities_layouts_and_live_peers() {
        let mut m = Model::default();
        m.add_space("s1", "proj-a", "/a", Tab::new("t1", "main", "p1", "ta1"));
        m.split("p1", Axis::Row, "p2", "ta2");
        m.focus_pane("p2");
        m.add_space("s2", "proj-b", "/b", Tab::new("t2", "main", "p3", "tb1"));
        assert!(m.update_relaunch_record(
            "p1",
            "/a",
            Some(&["opencode".into(), "--session".into(), "oc-a".into()]),
            Some("opencode"),
            None,
        ));
        assert!(m.update_relaunch_record(
            "p3",
            "/b",
            Some(&["commandcode".into(), "--session".into(), "cc-b".into()]),
            Some("commandcode"),
            None,
        ));

        assert!(m.merge_recovery_sleep_state("s1", &["p1".into()]));
        assert!(m.merge_recovery_sleep_state("s2", &["p3".into()]));

        // Live peer p2 and split/focus in proj-a remain intact.
        assert_eq!(m.tab("t1").unwrap().root.panes().len(), 2);
        assert_eq!(m.tab("t1").unwrap().focused_pane().as_deref(), Some("p2"));
        assert_eq!(
            m.space("s1").unwrap().sleep_state().unwrap()["panes"].as_array().unwrap().len(),
            1
        );
        assert_eq!(
            m.space("s1").unwrap().sleep_state().unwrap()["panes"][0]["argv"],
            json!(["opencode", "--session", "oc-a"])
        );
        assert_eq!(
            m.space("s2").unwrap().sleep_state().unwrap()["panes"][0]["argv"],
            json!(["commandcode", "--session", "cc-b"])
        );
    }

    #[test]
    fn recovery_without_saved_relaunch_falls_back_to_space_folder_and_shell() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "t1"));
        let state = m
            .recovery_sleep_state("s", &["p".to_owned()])
            .expect("recovery state");
        let pane = &state["panes"][0];
        assert_eq!(pane["cwd"], json!("/work"));
        assert_eq!(pane["kind"], json!("unknown"));
        assert_eq!(pane["argv"], Value::Null);
        assert_eq!(pane["recoverable"], json!(true));
        assert_eq!(pane["auto_spawn"], json!(false));
        assert_eq!(pane["reason"], json!("missing_recipe"));
        assert_eq!(state["state"], json!("sleeping"));
    }

    #[test]
    fn known_shell_app_with_empty_argv_stays_shell_and_auto_spawns() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "shell", "p", "t1"));
        assert!(m.update_relaunch_record("p", "/work", Some(&[]), Some("zsh"), None));
        let relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p"];
        assert_eq!(relaunch["kind"], json!("shell"));
        assert_eq!(relaunch["app"], json!("zsh"));

        let state = m.recovery_sleep_state("s", &["p".to_owned()]).unwrap();
        let pane = &state["panes"][0];
        assert_eq!(pane["kind"], json!("shell"));
        assert_eq!(pane["argv"], json!([]));
        assert_eq!(pane["recoverable"], json!(true));
        assert_eq!(pane["auto_spawn"], json!(true));
        assert_eq!(pane["reason"], Value::Null);
    }

    #[test]
    fn legacy_agent_without_metadata_stays_unknown_without_bash_autospawn() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "claude", "p", "t1"));
        // Simulate legacy relaunch entry (cwd/tab only, no app/kind/argv) and empty agents cache after reboot.
        m.space_mut("s").unwrap().rest.insert(
            "relaunch".into(),
            json!({ "version": 1, "panes": { "p": { "tab": "t", "cwd": "/work/old" } } }),
        );
        let state = m.recovery_sleep_state("s", &["p".to_owned()]).unwrap();
        let pane = &state["panes"][0];
        assert_eq!(pane["cwd"], json!("/work/old"));
        assert_eq!(pane["kind"], json!("unknown"));
        assert_eq!(pane["argv"], Value::Null);
        assert_eq!(pane["recoverable"], json!(true));
        assert_eq!(pane["auto_spawn"], json!(false));
        assert_eq!(pane["reason"], json!("missing_recipe"));
    }

    #[test]
    fn recovery_snapshot_contains_only_panes_missing_after_restart() {
        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t1", "first", "p", "t1"));
        m.add_tab("s", Tab::new("t2", "second", "q", "t2"));

        let state = m
            .recovery_sleep_state("s", &["p".to_owned()])
            .expect("recovery state");

        let panes = state["panes"].as_array().unwrap();
        assert_eq!(panes.len(), 1);
        assert_eq!(panes[0]["pane"], json!("p"));
        assert_eq!(panes[0]["terminal"], json!("t1"));
    }

    #[test]
    fn replacing_terminal_keeps_pane_ids_and_tree_and_rejects_nonterminals() {
            let mut m = Model::default();
            m.add_space("s", "work", "/work", Tab::new("t", "task", "p", "old"));
            m.split_with(
                "p",
                Axis::Row,
                Node::block(
                    "mod-pane",
                    Content::Mod {
                        name: "viewer".into(),
                        props: Value::Null,
                    },
                ),
            );
            let before = m.tab("t").unwrap().root.clone();
            assert!(m.replace_pane_terminal("p", "new"));
            let root = &m.tab("t").unwrap().root;
            assert_eq!(
                root.panes()
                    .iter()
                    .map(|pane| pane.id.as_str())
                    .collect::<Vec<_>>(),
                before
                    .panes()
                    .iter()
                    .map(|pane| pane.id.as_str())
                    .collect::<Vec<_>>()
            );
            assert_eq!(root.find("p").unwrap().terminal(), Some("new"));
            assert_eq!(root.find("mod-pane"), before.find("mod-pane"));
            assert_eq!(
                root.find("t").unwrap().children().len(),
                before.find("t").unwrap().children().len()
            );
            assert!(!m.replace_pane_terminal("mod-pane", "unexpected"));
            assert!(!m.replace_pane_terminal("missing", "unexpected"));
            assert_eq!(
                m.tab("t").unwrap().root.find("p").unwrap().terminal(),
                Some("new")
            );
        }

    #[test]
    fn alerts_follow_herdr() {
        let alert = Model::alert;
        assert_eq!(alert(Some("working"), Some("blocked"), true), Some(Alert::Blocked));
        assert_eq!(alert(Some("blocked"), Some("error"), false), None);
        assert_eq!(alert(Some("working"), Some("idle"), false), Some(Alert::Done));
        assert_eq!(alert(Some("blocked"), Some("done"), false), Some(Alert::Done));
        assert_eq!(alert(Some("working"), Some("idle"), true), None);
        assert_eq!(alert(None, Some("idle"), false), None);
        assert_eq!(alert(Some("working"), None, false), None);
    }

    #[test]
    fn only_our_own_agents_alert() {
        let m = model_with_one();
        // In a space: it rings.
        assert_eq!(m.alert_for("t1", false, Some("working"), Some("done"), false), Some(Alert::Done));
        // Another machine's, or another app's, in none of the spaces: quiet.
        assert_eq!(m.alert_for("vps/t7", false, Some("working"), Some("done"), false), None);
        assert_eq!(m.alert_for("t9", false, Some("working"), Some("blocked"), false), None);
        // A sub-agent reports to its parent, not to the person.
        assert_eq!(m.alert_for("t1", true, Some("working"), Some("blocked"), false), None);
    }

    #[test]
    fn tab_move_refuses_panes_and_containers_and_leaves_the_tabs_alone() {
        let mut m = Model::default();
        m.add_space("s1", "api", "/src", Tab::new("c1", "", "x1", "t1"));
        m.split("x1", crate::layout::Axis::Column, "x2", "t2");
        m.add_tab("s1", Tab::new("c2", "", "x3", "t3"));
        // The column split wraps x1 and x2 in a container of their own, inside the tab's root.
        let inner = &m.tab("c1").unwrap().root.children()[0];
        assert!(!inner.is_pane() && inner.id != "c1");
        let container = inner.id.clone();
        let tabs = |m: &Model| m.space("s1").unwrap().tabs.iter().map(|c| c.id.clone()).collect::<Vec<_>>();
        for id in ["x1", "x3", container.as_str(), "s1", "nope"] {
            assert!(!m.move_tab(id, 2), "{id}");
            assert_eq!(tabs(&m), ["c1", "c2"], "{id}");
        }
        assert!(m.move_tab("c2", 1));
        assert_eq!(tabs(&m), ["c2", "c1"]);
        assert!(m.move_tab("c2", 9));
        assert_eq!(tabs(&m), ["c1", "c2"]);
    }

    #[test]
    fn shift_tab_steps_over_the_shown_tabs_and_wraps() {
        let mut m = Model::default();
        m.add_space("s1", "api", "/src", Tab::new("c1", "", "x1", "t1"));
        for (c, x) in [("c2", "x2"), ("c3", "x3"), ("c4", "x4")] {
            m.add_tab("s1", Tab::new(c, "", x, "t"));
        }
        let tabs = |m: &Model| m.space("s1").unwrap().tabs.iter().map(|c| c.id.clone()).collect::<Vec<_>>();
        assert!(m.shift_tab("c2", 1));
        assert_eq!(tabs(&m), ["c1", "c3", "c2", "c4"]);
        assert!(m.shift_tab("c2", -1));
        assert_eq!(tabs(&m), ["c1", "c2", "c3", "c4"]);
        // Past either end: to the other end.
        assert!(m.shift_tab("c4", 1));
        assert_eq!(tabs(&m), ["c4", "c1", "c2", "c3"]);
        assert!(m.shift_tab("c4", -1));
        assert_eq!(tabs(&m), ["c1", "c2", "c3", "c4"]);
        // A settled tab isn't shown, so a step goes past it.
        m.space_mut("s1").unwrap().tabs[2].settled = Some(1);
        assert!(m.shift_tab("c2", 1));
        assert_eq!(tabs(&m), ["c1", "c3", "c4", "c2"]);
        assert!(m.shift_tab("c2", 0));
        assert_eq!(tabs(&m), ["c1", "c3", "c4", "c2"]);
        // Past the end with the settled one before it: to the front.
        assert!(m.shift_tab("c2", 1));
        assert_eq!(tabs(&m), ["c2", "c1", "c3", "c4"]);
        // The settled tab itself moves among the shown ones.
        assert!(m.shift_tab("c3", -1));
        assert_eq!(tabs(&m), ["c2", "c3", "c1", "c4"]);
        // More places than tabs wraps round; i64's ends don't overflow.
        assert!(m.shift_tab("c4", 7));
        assert_eq!(tabs(&m), ["c4", "c2", "c3", "c1"]);
        assert!(m.shift_tab("c4", i64::MAX));
        assert!(m.shift_tab("c4", i64::MIN));
        assert!(!m.shift_tab("x1", 1));
        assert!(!m.shift_tab("nope", 1));
    }

    fn model_with_one() -> Model {
        let mut m = Model::default();
        m.add_space("p1", "api", "/src/api", Tab::new("c1", "fix login", "x1", "t1"));
        m
    }

    #[test]
    fn unshown_spaces_and_unselected_tabs_keep_what_is_shown() {
        let mut m = Model::default();
        m.add_space_unshown("p1", "", "/a", Tab::new("c1", "", "x1", "t1"));
        assert_eq!(m.active.as_deref(), Some("p1"), "with nothing shown, the new space is");
        m.add_space_unshown("p2", "", "/b", Tab::new("c2", "", "x2", "t2"));
        assert_eq!(m.active.as_deref(), Some("p1"));
        assert_eq!(m.space("p2").unwrap().active.as_deref(), Some("c2"), "shown later, it opens on its tab");
        assert!(m.add_tab_unselected("p1", Tab::new("c3", "", "x3", "t3")));
        assert!(m.add_tab_unselected("p2", Tab::new("c4", "", "x4", "t4")));
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c1"));
        assert_eq!(m.space("p2").unwrap().active.as_deref(), Some("c2"));
        assert!(m.add_tab_unselected("p1", Tab::new("c5", "", "x5", "t5")));
        let order: Vec<&str> = m.space("p1").unwrap().tabs.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(order, ["c1", "c3", "c5"], "at the end, in the order they came");
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c1"));

        let mut stale = Model { active: Some("gone".into()), ..Model::default() };
        stale.add_space_unshown("p9", "", "/c", Tab::new("c9", "", "x9", "t9"));
        assert_eq!(stale.active.as_deref(), Some("p9"), "a stale id shows nothing, so the new space is shown");
    }

    #[test]
    fn settling_the_shown_tab_hands_over_and_showing_it_brings_it_back() {
        let mut m = model_with_one();
        m.add_tab("p1", Tab::new("c2", "docs", "x2", "t2"));
        m.select_tab("c1");
        assert!(m.settle("c1", 5));
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c2"));
        assert_eq!(m.tab("c1").unwrap().settled, Some(5));
        // The last unsettled one stays shown, settled.
        assert!(m.settle("c2", 6));
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c2"));
        m.select_tab("c1");
        assert_eq!(m.tab("c1").unwrap().settled, None);
    }

    #[test]
    fn closing_the_last_pane_closes_tab_then_space_and_remembers_it() {
        let mut m = model_with_one();
        m.add_tab("p1", Tab::new("c2", "docs", "x2", "t2"));
        m.add_space("p2", "web", "/src/web", Tab::new("c3", "deploy", "x3", "t3"));
        assert_eq!(m.active.as_deref(), Some("p2"));
        assert_eq!(m.remove_pane("x3"), (true, true));
        assert_eq!(m.active.as_deref(), Some("p1"));
        assert_eq!(m.recent, [Recent { name: "web".into(), folder: "/src/web".into() }]);
        // A tab closes with its last pane; the space stays while it has another.
        assert_eq!(m.remove_pane("x2"), (true, false));
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c1"));
        // Opening it again takes it off the recent list.
        m.add_space("p4", "web", "/src/web", Tab::new("c4", "x", "x4", "t4"));
        assert!(m.recent.is_empty());
    }

    #[test]
    fn a_mod_is_a_pane_beside_terminals() {
        let mut m = model_with_one();
        let viewer = Node::block("x2", Content::Mod { name: "markdown".into(), props: json!({ "file": "README.md" }) });
        assert!(m.split_with("x1", Axis::Row, viewer));
        let c = m.tab("c1").unwrap();
        assert_eq!(c.root.panes().len(), 2);
        assert_eq!(c.focused.as_deref(), Some("x2"));
        // It has no terminal: nothing to restart or kill, and the tab survives
        // its terminal pane closing.
        assert_eq!(m.address_of("x2"), None);
        assert_eq!(m.remove_pane("x1"), (false, false));
        assert_eq!(m.tab("c1").unwrap().root.panes().len(), 1);
    }

    #[test]
    fn pane_moves_preserve_terminals_and_focus_for_swap_and_every_edge() {
        use crate::layout::Edge;
        for edge in [None, Some(Edge::Left), Some(Edge::Right), Some(Edge::Top), Some(Edge::Bottom)] {
            let mut m = model_with_one();
            m.split("x1", Axis::Row, "x2", "t2");
            m.split("x2", Axis::Column, "x3", "t3");
            assert!(m.move_pane("x1", "x3", edge));
            assert_eq!(m.focused_pane().as_deref(), Some("x1"));
            for (pane, address) in [("x1", "t1"), ("x2", "t2"), ("x3", "t3")] {
                assert_eq!(m.address_of(pane).as_deref(), Some(address));
            }
            let root = &m.active_tab().unwrap().root;
            assert_eq!(root.panes().len(), 3);
            if let Some(edge) = edge {
                let parent = root.parent_of("x1").unwrap();
                let expected_axis = if matches!(edge, Edge::Left | Edge::Right) { Axis::Row } else { Axis::Column };
                assert_eq!(parent.axis(), Some(expected_axis));
                let ids: Vec<_> = parent.children().iter().map(|n| n.id.as_str()).collect();
                let source = ids.iter().position(|id| *id == "x1").unwrap();
                let target = ids.iter().position(|id| *id == "x3").unwrap();
                assert_eq!(source < target, matches!(edge, Edge::Left | Edge::Top));
                assert_eq!(source.abs_diff(target), 1);
            }
        }
    }

    #[test]
    fn cross_axis_pane_moves_split_equally_not_with_the_old_slot_size() {
        use crate::layout::{Edge, Size};
        for old_size in [Some(Size::Weight { weight: 0.5 }), Some(Size::Px { px: 200. })] {
            let mut m = model_with_one();
            m.split("x1", Axis::Row, "x2", "t2");
            m.tab_of_mut("x2").unwrap().root.find_mut("x2").unwrap().size = old_size;
            assert!(m.move_pane("x2", "x1", Some(Edge::Bottom)));
            let parent = m.active_tab().unwrap().root.parent_of("x2").unwrap();
            assert_eq!(parent.children()[0].size, None);
            assert_eq!(parent.children()[1].size, None);
        }
    }

    #[test]
    fn invalid_pane_moves_leave_the_model_alone() {
        let mut m = model_with_one();
        m.add_tab("p1", Tab::new("c2", "docs", "x2", "t2"));
        let before = format!("{:?}", m.spaces);
        for (source, target) in [("x1", "x1"), ("x1", "missing"), ("missing", "x1"), ("x1", "x2"), ("c1", "x1")] {
            assert!(!m.move_pane(source, target, None));
            assert_eq!(format!("{:?}", m.spaces), before);
        }
    }

    #[test]
    fn new_tabs_go_after_the_selected_one() {
        let mut m = model_with_one();
        m.add_tab("p1", Tab::new("c2", "b", "x2", "t2"));
        m.select_tab("c1");
        m.add_tab("p1", Tab::new("c3", "c", "x3", "t3"));
        let order: Vec<&str> = m.spaces[0].tabs.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(order, ["c1", "c3", "c2"]);
        assert_eq!(m.active_tab().map(|c| c.id.as_str()), Some("c3"));
    }

    fn three_panes_and_another_tab() -> Model {
        let mut m = model_with_one();
        m.split("x1", Axis::Row, "x2", "t2");
        m.split("x2", Axis::Row, "x3", "t3");
        m.add_tab("p1", Tab::new("c2", "docs", "x4", "t4"));
        m.select_tab("c1");
        m.focus_pane("x1");
        m
    }

    fn pane_order(m: &Model, tab: &str) -> Vec<String> {
        m.tab(tab).unwrap().root.panes().iter().map(|n| n.id.clone()).collect()
    }

    #[test]
    fn swapping_panes_by_id_trades_places_and_keeps_focus_on_the_same_id() {
        let mut m = three_panes_and_another_tab();
        assert_eq!(m.swap_panes("x1", "x3"), Ok(()));
        assert_eq!(pane_order(&m, "c1"), ["x3", "x2", "x1"]);
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
        assert_eq!(m.address_of("x1").as_deref(), Some("t1"));
        assert_eq!(m.swap_panes("x2", "x3"), Ok(()));
        assert_eq!(pane_order(&m, "c1"), ["x2", "x3", "x1"]);
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
    }

    #[test]
    fn swapping_panes_by_id_refuses_each_bad_pair_without_changes() {
        let mut m = three_panes_and_another_tab();
        let cases = [
            ("nope", "x2", "no pane \"nope\""),
            ("x1", "nope", "no target pane \"nope\""),
            ("x1", "x1", "pane.swap target is the pane itself"),
            ("x1", "x4", "pane.swap target \"x4\" is in another tab"),
        ];
        for (pane, target, error) in cases {
            assert_eq!(m.swap_panes(pane, target), Err(error.to_owned()), "{pane} {target}");
            assert_eq!(pane_order(&m, "c1"), ["x1", "x2", "x3"], "{pane} {target}");
            assert_eq!(pane_order(&m, "c2"), ["x4"], "{pane} {target}");
            assert_eq!(m.focused_pane().as_deref(), Some("x1"), "{pane} {target}");
        }
    }

    #[test]
    fn swapping_refuses_a_container_as_pane_or_target() {
        let mut m = three_panes_and_another_tab();
        let container = m.tab("c1").unwrap().root.id.clone();
        assert_eq!(m.swap_panes(&container, "x1"), Err(format!("no pane {container:?}")));
        assert_eq!(m.swap_panes("x1", &container), Err(format!("no target pane {container:?}")));
        assert_eq!(pane_order(&m, "c1"), ["x1", "x2", "x3"]);
    }

    #[test]
    fn splits_focus_the_new_pane_and_closing_it_moves_focus() {
        let mut m = model_with_one();
        assert!(m.split("x1", Axis::Row, "x9", "t9"));
        assert_eq!(m.focused_pane().as_deref(), Some("x9"));
        assert_eq!(m.remove_pane("x9"), (false, false));
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
        // The arrangement keeps the tab's id with one pane left.
        assert_eq!(m.active_tab().unwrap().root.id, "c1");
    }

    #[test]
    fn closing_the_focused_pane_goes_back_to_the_one_before() {
        let mut m = model_with_one();
        m.split("x1", Axis::Row, "x2", "t2");
        m.split("x2", Axis::Row, "x3", "t3");
        // From x2 to x3; closing x3 lands on x2, not on the first pane.
        m.remove_pane("x3");
        assert_eq!(m.focused_pane().as_deref(), Some("x2"));
        // Clicked around: x1, then x2; close x2 and it's x1.
        m.split("x2", Axis::Row, "x4", "t4");
        m.focus_pane("x1");
        m.focus_pane("x4");
        m.remove_pane("x4");
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
        // The one before is gone too: the next one back that's still there.
        m.split("x2", Axis::Row, "x5", "t5");
        m.focus_pane("x2");
        m.remove_pane("x5");
        m.remove_pane("x2");
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
    }

    #[test]
    fn finishes_you_did_not_watch_are_done_until_seen() {
        let mut m = model_with_one();
        m.set_word("t1", Some("working".into()), Some("claude".into()), false);
        assert_eq!(m.status("t1"), Some("working"));
        m.set_word("t1", Some("idle".into()), None, false);
        assert_eq!(m.status("t1"), Some("done"));
        assert_eq!(m.rollup(&m.all_addresses()), Some("done"));
        m.mark_seen(&["t1".into()]);
        assert_eq!(m.status("t1"), Some("idle"));
        // Watching it finish: straight to idle.
        m.set_word("t1", Some("working".into()), None, true);
        m.set_word("t1", Some("done".into()), None, true);
        assert_eq!(m.status("t1"), Some("idle"));
        m.set_word("t1", Some("blocked".into()), None, true);
        assert_eq!(m.rollup(&m.all_addresses()), Some("blocked"));
        // Error is also a busy/attention state; finishing unwatched becomes done.
        m.set_word("t1", Some("error".into()), None, true);
        assert_eq!(m.status("t1"), Some("blocked"));
        m.set_word("t1", Some("idle".into()), None, false);
        assert_eq!(m.status("t1"), Some("done"));
        m.mark_seen(&["t1".into()]);
        assert_eq!(m.status("t1"), Some("idle"));
    }

    #[test]
    fn a_shared_seen_turn_decides_over_this_screen() {
        let mut m = model_with_one();
        m.set_word("t1", Some("working".into()), None, true);
        m.set_word("t1", Some("idle".into()), None, true);
        assert_eq!(m.status("t1"), Some("idle"));
        // Another client hasn't seen turn 3 (marked unread): done, though we watched.
        assert!(m.set_turn("t1", 3, Some(2)));
        assert_eq!(m.status("t1"), Some("done"));
        assert!(!m.set_turn("t1", 3, Some(2)));
        // Seen elsewhere: idle, though we didn't watch.
        m.set_word("t1", Some("working".into()), None, false);
        m.set_word("t1", Some("idle".into()), None, false);
        m.set_turn("t1", 4, Some(4));
        assert_eq!(m.status("t1"), Some("idle"));
        // Needing you or working beats seen.
        m.set_word("t1", Some("blocked".into()), None, false);
        assert_eq!(m.status("t1"), Some("blocked"));
        // No label: this screen's own rule.
        m.set_word("t1", Some("idle".into()), None, false);
        m.set_turn("t1", 5, None);
        assert_eq!(m.status("t1"), Some("done"));
    }

    #[test]
    fn focusing_another_pane_in_a_zoomed_tab_moves_the_zoom() {
        let mut m = model_with_one();
        assert!(m.split("x1", Axis::Row, "x2", "t2"));
        m.tab_mut("c1").unwrap().zoomed = Some("x2".into());
        assert!(m.focus_pane("x1"));
        assert_eq!(m.tab("c1").unwrap().zoomed.as_deref(), Some("x1"));
        // A tab nobody zoomed stays unzoomed when focus moves.
        m.tab_mut("c1").unwrap().zoomed = None;
        assert!(m.focus_pane("x2"));
        assert_eq!(m.tab("c1").unwrap().zoomed, None);
    }

    #[test]
    fn zooming_a_pane_focuses_it() {
        let mut m = model_with_one();
        // A tab with one pane doesn't zoom.
        assert!(!m.toggle_zoom("x1"));
        assert!(m.split("x1", Axis::Row, "x2", "t2"));
        assert!(m.focus_pane("x2"));
        // Zooming the other pane (its header's button) shows it and gives it the keyboard.
        assert!(m.toggle_zoom("x1"));
        assert_eq!(m.tab("c1").unwrap().zoomed.as_deref(), Some("x1"));
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
        assert_eq!(m.tab("c1").unwrap().before, ["x2"]);
        // Unzooming leaves focus where it is.
        assert!(!m.toggle_zoom("x1"));
        assert_eq!(m.tab("c1").unwrap().zoomed, None);
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
    }

    #[test]
    fn a_tab_left_with_one_pane_is_not_zoomed() {
        let mut m = model_with_one();
        m.split("x1", Axis::Row, "x2", "t2");
        m.split("x2", Axis::Row, "x3", "t3");
        // A hidden pane closes (its program exits): two are left, x1 stays zoomed.
        assert!(m.toggle_zoom("x1"));
        m.remove_pane("x3");
        assert_eq!(m.tab("c1").unwrap().zoomed.as_deref(), Some("x1"));
        // The last hidden pane closes: x1 is the tab's only pane, with nothing to unzoom to.
        m.remove_pane("x2");
        assert_eq!(m.tab("c1").unwrap().zoomed, None);
    }

    #[test]
    fn focus_follows_panes_across_tabs_and_spaces() {
        let mut m = model_with_one();
        m.add_tab("p1", Tab::new("c2", "b", "x2", "t2"));
        assert_eq!(m.focused_pane().as_deref(), Some("x2"));
        m.add_space("p2", "web", "/w", Tab::new("c3", "c", "x3", "t3"));
        assert!(m.focus_pane("x1"));
        assert_eq!(m.active.as_deref(), Some("p1"));
        assert_eq!(m.focused_pane().as_deref(), Some("x1"));
        assert_eq!(m.active_tab().map(|c| addresses(c.shown())).unwrap_or_default(), ["t1"]);
    }

    #[test]
    fn sync_pane_resume_state_preserves_history_on_absent_and_null_and_blocks_unsafe_spawn() {
        use crate::hc::{RecoveryBlockState, ResumeCauseState, ResumeTarget, ResumeTargetState};

        let mut m = Model::default();
        m.add_space("s", "work", "/work", Tab::new("t", "main", "p_agent", "t1"));
        m.split("p_agent", Axis::Row, "p_shell", "t2");

        // 1. Valid authenticated target persists provider/id/argv/cwd and active status.
        let valid = ResumeTargetState::Valid(ResumeTarget {
            provider: "agy".into(),
            session_id: "conv-1".into(),
            argv: vec!["agy".into(), "--conversation".into(), "conv-1".into()],
            cwd: "/work/agy".into(),
        });
        assert!(m.sync_pane_resume_state(
            "p_agent",
            &valid,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            None,
            false
        ));
        // Idempotent on repeat.
        assert!(!m.sync_pane_resume_state(
            "p_agent",
            &valid,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            None,
            false
        ));

        // 2. Absent (older Core / transient status) does NOT erase active authenticated target.
        assert!(!m.sync_pane_resume_state(
            "p_agent",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            None,
            false
        ));
        let relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p_agent"];
        assert_eq!(relaunch["resume_status"], json!("active"));
        assert_eq!(relaunch["argv"], json!(["agy", "--conversation", "conv-1"]));

        // 3. Legitimate B1 shell with Absent/Null still gets shell auto-spawn.
        assert!(m.sync_pane_resume_state(
            "p_shell",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work",
            Some("zsh"),
            None,
            true
        ));

        // 4. Null (legacy Core without resume_cause) marks target unavailable WITHOUT erasing history.
        assert!(m.sync_pane_resume_state(
            "p_agent",
            &ResumeTargetState::Null,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            None,
            false
        ));
        let relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p_agent"];
        assert_eq!(relaunch["resume_status"], json!("unavailable"));
        assert_eq!(relaunch["argv"], json!(["agy", "--conversation", "conv-1"]));

        let sleep = m.recovery_sleep_state("s", &["p_agent".into(), "p_shell".into()]).unwrap();
        let panes = sleep["panes"].as_array().unwrap();
        assert_eq!(panes[0]["pane"], json!("p_agent"));
        assert_eq!(panes[0]["recoverable"], json!(false));
        assert_eq!(panes[0]["auto_spawn"], json!(false));
        assert_eq!(panes[0]["reason"], json!("resume_target_unavailable"));
        assert_eq!(panes[1]["pane"], json!("p_shell"));
        assert_eq!(panes[1]["auto_spawn"], json!(true));

        // 5. Shell -> unknown agent (Absent, no confirmed shell) invalidates shell argv/kind.
        assert!(m.sync_pane_resume_state(
            "p_shell",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work",
            None,
            None,
            false
        ));
        let shell_relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p_shell"];
        assert!(shell_relaunch.get("argv").is_none());
        assert!(shell_relaunch.get("kind").is_none());

        // 6. Legacy argv without resume_target is invalidated on Absent when not a confirmed shell.
        m.update_relaunch("p_shell", "/work", Some(&["claude".into(), "--resume".into(), "old-1".into()]));
        assert!(m.sync_pane_resume_state(
            "p_shell",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work",
            Some("claude"),
            None,
            false
        ));
        let legacy_relaunch = &m.space("s").unwrap().rest["relaunch"]["panes"]["p_shell"];
        assert!(legacy_relaunch.get("argv").is_none());
        assert_eq!(legacy_relaunch["kind"], json!("agent"));

        // 7. Historical target preserves original machine when host changes/absent without new Valid target.
        assert!(m.sync_pane_resume_state(
            "p_agent",
            &valid,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            Some("alpha"),
            false
        ));
        assert!(!m.sync_pane_resume_state(
            "p_agent",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            Some("beta"),
            false
        ));
        assert!(m.sync_pane_resume_state(
            "p_agent",
            &ResumeTargetState::Null,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Absent,
            &RecoveryBlockState::Absent,
            "/work/agy",
            Some("agy"),
            None,
            false
        ));
        assert_eq!(m.space("s").unwrap().rest["relaunch"]["panes"]["p_agent"]["machine"], json!("alpha"));
    }

    #[test]
    fn sync_pane_resume_state_handles_b2_3b_causes_blocks_and_two_workspaces() {
        use crate::hc::{RecoveryBlockState, ResumeCause, ResumeCauseState, ResumeTarget, ResumeTargetState};

        let mut m = Model::default();
        m.add_space("s1", "proj-a", "/work/a", Tab::new("t1", "main", "pa", "alpha/t1"));
        m.space_mut("s1").unwrap().machine = Some("alpha".into());
        m.add_space("s2", "proj-b", "/work/b", Tab::new("t2", "main", "pb", "beta/t2"));
        m.space_mut("s2").unwrap().machine = Some("beta".into());

        let target_a = ResumeTarget {
            provider: "commandcode".into(),
            session_id: "cc-a".into(),
            argv: vec!["commandcode".into(), "--session".into(), "cc-a".into()],
            cwd: "/work/a".into(),
        };
        let target_b = ResumeTarget {
            provider: "opencode".into(),
            session_id: "oc-b".into(),
            argv: vec!["opencode".into(), "--session".into(), "oc-b".into()],
            cwd: "/work/b".into(),
        };

        // set -> lost (with recovery_target + host preservation) -> blocked -> restarted -> clear
        assert!(m.sync_pane_resume_state(
            "pa",
            &ResumeTargetState::Valid(target_a.clone()),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Set),
            &RecoveryBlockState::Null,
            "/work/a",
            Some("commandcode"),
            Some("alpha"),
            false
        ));
        assert!(m.sync_pane_resume_state(
            "pa",
            &ResumeTargetState::Null,
            &ResumeTargetState::Valid(target_a.clone()),
            &ResumeCauseState::Valid(ResumeCause::Lost),
            &RecoveryBlockState::Null,
            "/work/a",
            Some("commandcode"),
            Some("other-host"),
            false
        ));
        let relaunch_a = &m.space("s1").unwrap().rest["relaunch"]["panes"]["pa"];
        assert_eq!(relaunch_a["resume_status"], json!("recovering"));
        assert_eq!(relaunch_a["machine"], json!("alpha"));
        assert_eq!(relaunch_a["argv"], json!(["commandcode", "--session", "cc-a"]));
        let sleep_a = m.recovery_sleep_state("s1", &["pa".into()]).unwrap();
        assert_eq!(sleep_a["panes"][0]["reason"], json!("recovering"));
        assert_eq!(sleep_a["panes"][0]["auto_spawn"], json!(false));

        // Blocked on lost preserves identity and exposes visible block reason without auto-spawn.
        assert!(m.sync_pane_resume_state(
            "pa",
            &ResumeTargetState::Null,
            &ResumeTargetState::Valid(target_a.clone()),
            &ResumeCauseState::Valid(ResumeCause::Lost),
            &RecoveryBlockState::Blocked("claim_conflict".into()),
            "/work/a",
            Some("commandcode"),
            Some("alpha"),
            false
        ));
        let sleep_blocked = m.recovery_sleep_state("s1", &["pa".into()]).unwrap();
        assert_eq!(sleep_blocked["panes"][0]["reason"], json!("claim_conflict"));
        assert_eq!(sleep_blocked["panes"][0]["auto_spawn"], json!(false));

        // Restarted clears block and restores active.
        assert!(m.sync_pane_resume_state(
            "pa",
            &ResumeTargetState::Valid(target_a),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Set),
            &RecoveryBlockState::Null,
            "/work/a",
            Some("commandcode"),
            Some("alpha"),
            false
        ));
        assert!(m.space("s1").unwrap().rest["relaunch"]["panes"]["pa"].get("recovery_block").is_none());
        assert_eq!(m.space("s1").unwrap().rest["relaunch"]["panes"]["pa"]["resume_status"], json!("active"));

        // Clear removes historical target and unsafe argv; confirmed shell becomes shell.
        assert!(m.sync_pane_resume_state(
            "pa",
            &ResumeTargetState::Null,
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Clear),
            &RecoveryBlockState::Null,
            "/work/a",
            Some("zsh"),
            Some("alpha"),
            true
        ));
        let cleared_a = &m.space("s1").unwrap().rest["relaunch"]["panes"]["pa"];
        assert!(cleared_a.get("resume_target").is_none());
        assert_eq!(cleared_a["argv"], json!([]));
        assert_eq!(cleared_a["kind"], json!("shell"));

        // Expired removes historical target/argv and marks exited (never resurrects).
        assert!(m.sync_pane_resume_state(
            "pb",
            &ResumeTargetState::Valid(target_b),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Set),
            &RecoveryBlockState::Null,
            "/work/b",
            Some("opencode"),
            Some("beta"),
            false
        ));
        assert!(m.sync_pane_resume_state(
            "pb",
            &ResumeTargetState::Null,
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Expired),
            &RecoveryBlockState::Null,
            "/work/b",
            Some("opencode"),
            Some("beta"),
            false
        ));
        let expired_b = &m.space("s2").unwrap().rest["relaunch"]["panes"]["pb"];
        assert!(expired_b.get("resume_target").is_none());
        assert!(expired_b.get("argv").is_none());
        assert_eq!(expired_b["resume_status"], json!("exited"));
        let sleep_b = m.recovery_sleep_state("s2", &["pb".into()]).unwrap();
        assert_eq!(sleep_b["panes"][0]["reason"], json!("agent_exited"));
        assert_eq!(sleep_b["panes"][0]["auto_spawn"], json!(false));

        // Disabled / Invalid fail closed.
        assert!(m.sync_pane_resume_state(
            "pb",
            &ResumeTargetState::Null,
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Disabled),
            &RecoveryBlockState::Blocked("resume_disabled".into()),
            "/work/b",
            Some("opencode"),
            Some("beta"),
            false
        ));
        assert_eq!(m.space("s2").unwrap().rest["relaunch"]["panes"]["pb"]["resume_status"], json!("blocked"));
        assert_eq!(m.space("s2").unwrap().rest["relaunch"]["panes"]["pb"]["recovery_block"], json!("resume_disabled"));
    }

    #[test]
    fn sync_pane_resume_state_preserves_local_absence_and_rejects_contradictions() {
        use crate::hc::{RecoveryBlockState, ResumeCause, ResumeCauseState, ResumeTarget, ResumeTargetState};

        let mut m = Model::default();
        m.add_space("s_local", "local", "/work/local", Tab::new("t1", "main", "pl", "t1"));

        let local_target = ResumeTarget {
            provider: "opencode".into(),
            session_id: "oc-local".into(),
            argv: vec!["opencode".into(), "--session".into(), "oc-local".into()],
            cwd: "/work/local".into(),
        };
        let other_target = ResumeTarget {
            provider: "commandcode".into(),
            session_id: "cc-other".into(),
            argv: vec!["commandcode".into(), "--session".into(), "cc-other".into()],
            cwd: "/work/local".into(),
        };

        // Local authenticated target (machine = None -> absent key).
        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Valid(local_target.clone()),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Set),
            &RecoveryBlockState::Null,
            "/work/local",
            Some("opencode"),
            None,
            false
        ));
        assert!(m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"].get("machine").is_none());

        // Lost with peer machine must NOT rebind local history to peer.
        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Null,
            &ResumeTargetState::Valid(local_target.clone()),
            &ResumeCauseState::Valid(ResumeCause::Lost),
            &RecoveryBlockState::Null,
            "/work/local",
            Some("opencode"),
            Some("peer"),
            false
        ));
        let relaunch = &m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"];
        assert!(relaunch.get("machine").is_none());
        assert_eq!(relaunch["resume_status"], json!("recovering"));

        // Lost with mismatched recovery_target (different provider/session) must NOT swap identity.
        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Null,
            &ResumeTargetState::Valid(other_target.clone()),
            &ResumeCauseState::Valid(ResumeCause::Lost),
            &RecoveryBlockState::Null,
            "/work/local",
            Some("opencode"),
            None,
            false
        ));
        let relaunch = &m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"];
        assert_eq!(relaunch["resume_status"], json!("blocked"));
        assert_eq!(relaunch["recovery_block"], json!("identity_mismatch"));
        assert_eq!(relaunch["resume_target"]["session_id"], json!("oc-local"));

        // Contradictory Valid target + Disabled cause fails closed without promoting target.
        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Valid(other_target.clone()),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Disabled),
            &RecoveryBlockState::Null,
            "/work/local",
            Some("opencode"),
            None,
            false
        ));
        let relaunch = &m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"];
        assert_eq!(relaunch["resume_status"], json!("blocked"));
        assert_eq!(relaunch["recovery_block"], json!("resume_disabled"));
        assert_eq!(relaunch["resume_target"]["session_id"], json!("oc-local"));

        // Clear/Expired/Finished removes history even when `state` is Absent or contradictory Valid.
        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Absent,
            &ResumeTargetState::Absent,
            &ResumeCauseState::Valid(ResumeCause::Clear),
            &RecoveryBlockState::Absent,
            "/work/local",
            Some("opencode"),
            None,
            false
        ));
        let relaunch = &m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"];
        assert!(relaunch.get("resume_target").is_none());
        assert!(relaunch.get("argv").is_none());

        assert!(m.sync_pane_resume_state(
            "pl",
            &ResumeTargetState::Valid(other_target),
            &ResumeTargetState::Null,
            &ResumeCauseState::Valid(ResumeCause::Finished),
            &RecoveryBlockState::Null,
            "/work/local",
            Some("commandcode"),
            None,
            false
        ));
        let relaunch = &m.space("s_local").unwrap().rest["relaunch"]["panes"]["pl"];
        assert!(relaunch.get("resume_target").is_none());
        assert!(relaunch.get("argv").is_none());
        assert_eq!(relaunch["resume_status"], json!("exited"));
    }
}
