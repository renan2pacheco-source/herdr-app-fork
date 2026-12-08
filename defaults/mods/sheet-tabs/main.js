import { View, div, svg, image } from "gpui-kit";
import { Button, h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { spaces, panes, checking, run, openOverlay, theme, window, shared, setShared, layout, settings } from "herdr";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";


// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
// Memoized: titles repeat across renders, the Unicode regexes do not need to.
const cleanCache = new Map();
const clean = (s) => {
  const key = s ?? "";
  const hit = cleanCache.get(key);
  if (hit !== undefined) return hit;
  const out = key.replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();
  if (cleanCache.size > 512) cleanCache.clear();
  cleanCache.set(key, out);
  return out;
};
const TAB_HEIGHT = 35;

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
const labelCache = new Map();
function label(tab, lead) {
  const key = JSON.stringify([lead?.title, lead?.terminal, lead?.program?.key, tab.named, tab.name, lead?.program?.name, lead?.program?.agent]);
  const hit = labelCache.get(key);
  if (hit !== undefined) return hit;
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  let result = base;
  if (lead?.program?.agent) {
    const live = clean(lead.title);
    // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
    if ((tab.name === prog || !tab.named) && telling) result = live;
  }
  if (labelCache.size > 512) labelCache.clear();
  labelCache.set(key, result);
  return result;
}

// Black or white text, whichever reads better on a program's background.
function inkOn(hex) {
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

function mix(background, foreground, weight) {
  return "#" + [1, 3, 5].map(i => {
    const base = parseInt(background.slice(i, i + 2), 16);
    const ink = parseInt(foreground.slice(i, i + 2), 16);
    return Math.round(base + (ink - base) * weight).toString(16).padStart(2, "0");
  }).join("");
}

function shownPanel(panel, body) {
  return panel && !panel.hidden ? body?.active ?? null : null;
}

export default class Tabs extends View {
  init() {
    this.pressed = null;
    this.pressedIndex = null;
    this.hoverIndex = null;
    this.slotW = {};
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.sidebarSyncKey = null;
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
  }

  // Persisted only from choosePanel (the panel-choice transition); never from render.
  savePanel(space, value) {
    if (checking() || this.panels[space] === value) return;
    this.panels[space] = value;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, cx => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  // Called only on a sidebar mode/visibility transition (see render), never per paint.
  syncSidebar(sidebar, leftMargin) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    // With the sidebar gone the sheet would touch the window's edge: give it the same margin as on the right.
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    if (!sidebar) return;

    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) {
        const now = Date.now();
        if (now - this.swipe.last < 100) return;
        this.swipe.last = now;
        run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      }
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the tab row's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = this.panels[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      if (switching && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition. Render never
    // persists: learn the shown panel in-session only; choosePanel writes it.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.panels[space.id] = now;
    }
  }

  render(cx) {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    const allPanes = panes();
    const leadByTab = new Map();
    for (const p of allPanes) {
      const cur = leadByTab.get(p.tab);
      if (!cur || (!cur.program?.agent && p.program?.agent)) leadByTab.set(p.tab, p);
    }
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    // No mod-side transition handler exists for external sidebar changes
    // (layout.toggle), so this gated check in render is the hook: side-effects
    // fire only on mode/visibility/margin transitions, never per paint.
    const leftMargin = findNode(root, "sheet-left-margin");
    // Latched on the (sidebar, margin) visibility combo: if a margin show/hide
    // is rejected, the mismatch persists but sync must not re-fire every paint.
    const syncKey = `${Boolean(sidebar?.hidden)}|${leftMargin ? Boolean(leftMargin.hidden) : ""}`;
    if (sidebarMode() !== this.sidebarMode || syncKey !== this.sidebarSyncKey) {
      rememberWidth(root, sidebar);
      this.syncSidebar(sidebar, leftMargin);
      this.sidebarSyncKey = syncKey;
    }
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 0;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    const windows = w?.platform === "windows";
    const rowWidth = (this.rowWidth ?? Infinity) / settings().zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - restore - 28 < 90;
    const left = Math.max(compact ? 4 : 11, lightsPadding);
    const right = compact ? 4 : 12;
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const tabRoom = rowWidth - left - right - restore - captionWidth - 28;
    // Keep room for the active tab before giving any of it to the panels.
    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0);
    const iconWidths = enabled.filter(panel => panel === "files" || panel === "changes").length * 32;
    const panelLabels = tabRoom >= 110 + panelWidths;
    const panelIcons = panelLabels || tabRoom >= 110 + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths : panelIcons ? iconWidths : 0);
    const narrowTab = tabWidth < 145;

    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, label, action, round = false, size = round ? 22 : 28) => div().id(id).size(size).flex_none().flex().items_center().justify_center()
      .rounded(round ? size / 2 : 6).when(round, el => el.bg(t.raised)).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so it still reads as part of the sheet.
    const onSheet = allPanes.filter(p => p.tab === selected);
    const sheetColor = (onSheet.find(p => p.zoomed) ?? (onSheet.length === 1 ? onSheet[0] : null))?.program_background ?? null;
    const sheetInk = sheetColor && inkOn(sheetColor);
    const closeInk = sheetColor && mix(sheetColor, sheetInk, 0.78);
    const item = (c, i) => {
      const lead = leadByTab.get(c.id);
      const program = lead?.program;
      const name = label(c, lead);
      const programSheet = c.active && sheetColor;
      const ink = c.active ? sheetInk ?? t.foreground : t.muted;
      const squeeze = c.active && narrowTab;
      const tab = h_flex().id(`tab-${c.id}`).h(30).px(squeeze ? 4 : 11).gap(squeeze ? 4 : 7).rounded(8).items_center().flex_none().text_size(12.5)
        .when(c.active, el => el.bg(sheetColor ?? t.raised).border_1().border_color(t.border).font_medium()
          .when(Number.isFinite(tabWidth), tab => tab.max_w(Math.max(0, tabWidth - (compact ? 0 : 18))).tooltip(name)))
        .when(!programSheet, el => el.hover(s => s.bg(t.hover)))
        .text_color(ink)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; this.pressedIndex = i; this.hoverIndex = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_hover((hovered, cx) => { if (hovered && this.pressed && this.hoverIndex !== i) { this.hoverIndex = i; cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => {
          const from = this.pressed; const hadHover = this.hoverIndex !== null;
          this.pressed = null; this.pressedIndex = null; this.hoverIndex = null;
          if (from && from !== c.id && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
          if (hadHover) cx.notify();
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(!squeeze && Boolean(program?.icon), el => el.child(div().flex_none().opacity(c.active ? 1 : 0.8)
          .child(program.tint ? svg(program.icon).size(14).text_color(c.active ? ink : t.foreground) : image(program.icon).size(14))))
        .child(div().min_w(0).max_w(170).truncate().child(name))
        .when(!squeeze && Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))
        .when(!squeeze && c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(7).flex_none().rounded_full().bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).size(20).p(4).rounded(5).flex_none().text_color(closeInk ?? t.dim).hover(s => s.bg(t.hover).text_color(ink))
          .accessibility_label("Close tab").tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
      return h_flex().id(`tab-slot-${c.id}`).relative().h(TAB_HEIGHT).items_center().flex_none()
        // A rename or status dot on this or an earlier tab can push the active one out.
        // Widths feed the drag hover tracking below (on_hover does not fire while pressed).
        .on_size_change(({ width }, _cx) => { this.slotW[c.id] = width / settings().zoom; if (i <= active) this.scroll.scroll_to_item(active); })
        // Drop lands after this tab (mouse_up moves to i + 1): the line marks that edge.
        .when(this.pressed && this.hoverIndex === i && this.hoverIndex !== this.pressedIndex, el => el.child(
          div().absolute().right(-2).top(2).bottom(2).w(2).rounded(1).bg(t.accent)))
        .child(tab);
    };
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    const browserPane = onSheet.find(p => p.mod === "herdr-browser");
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label));
    };
    const windowIcon = name => svg(`mods/tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const captionSize = compact ? 20 : windows ? 28 : 22;
    return h_flex().id("sheet-tab-row").relative().size_full().min_w(0).pl(left).pr(right)
      .on_size_change(({ width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left" && (this.pressed || this.hoverIndex !== null)) {
          this.pressed = null; this.pressedIndex = null; this.hoverIndex = null; cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const hadHover = this.hoverIndex !== null;
        this.pressed = null; this.pressedIndex = null; this.hoverIndex = null;
        if (hadHover) cx.notify();
      })
      .on_scroll_wheel(e => this.wheel(e))
      .when(Boolean(sidebar?.hidden), el => el.child(h_flex().h(TAB_HEIGHT).self_center().flex_none().items_center()
        .child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(6)
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
          .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
          .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15)))))
      .child(div().relative().flex_initial().min_w(0).h_full()
        .child(h_flex().id("tab-scroll").h_full().gap(4).items_center().overflow_x_scroll().track_scroll(this.scroll)
          .on_window_mouse_move((e, cx) => {
            // While a tab is pressed, on_hover never fires on the tabs passed over;
            // derive the hovered slot from the pointer position instead. The
            // container's gap(4) and recorded slot widths give each slot's span.
            if (!this.pressed || !e.local_position) return;
            const x = e.local_position.x / settings().zoom + (this.scroll.offset()?.x ?? 0);
            let start = 0, idx = shown.length - 1;
            for (let k = 0; k < shown.length; k++) {
              const w = this.slotW[shown[k].id] ?? 0;
              if (x < start + w) { idx = k; break; }
              start += w + 4;
            }
            if (idx !== this.hoverIndex) { this.hoverIndex = idx; cx.notify(); }
          })
          .on_size_change((_size, _cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); } })
          .children(shown.map(item)))
        .when(shown.length > 0, el => el.child(Scrollbar.horizontal("tab-scroll").viewport_from_layout().absolute().top(6).left(0).right(0).h(9))))
      .child(div().h(TAB_HEIGHT).self_center().flex_none().flex().items_center().ml(4)
        .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(15), "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))))
      .child(div().flex_1())
      .child(h_flex().h(TAB_HEIGHT).self_center().flex_none().items_center()
        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
        .child(h_flex().id("herdr-browser").size(28).flex_none().items_center().justify_center().rounded(7)
          .accessibility_label("Browser").tooltip("Browser")
          .when(Boolean(browserPane), el => el.bg(t.selected)).text_color(browserPane ? t.foreground : t.muted)
          .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
          .on_click(() => {
            if (browserPane) run("pane.close", { pane: browserPane.pane });
            else if (selected) run("pane.split", { direction: "right", mod: "herdr-browser" });
            else run("tab.new", { name: "Browser", mod: "herdr-browser", focus: true });
          })
          .child(svg("icons/ui/globe.svg").size(14)))
        .when(w?.buttons, el => el.child(h_flex().ml(compact ? 0 : 16).gap(compact ? 4 : 8).flex_none()
          .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), !windows, captionSize))
          .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), !windows, captionSize))
          .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close"), !windows, captionSize)))));
  }
}
