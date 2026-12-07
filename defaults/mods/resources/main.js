import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar } from "gpui-base";
import { theme, spaces, terminals, machines, exec, hc, run, props, closeOverlay, openOverlay, window, checking } from "herdr";

const fmtBytes = (kb) => {
  const bytes = kb * 1024;
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
};

function parsePs(stdout) {
  const list = [];
  for (const line of (stdout ?? "").split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s*(.*)$/);
    if (!m) continue;
    list.push({
      pid: Number(m[1]),
      ppid: Number(m[2]),
      cpu: Number(m[3]),
      rssKb: Number(m[4]),
      comm: m[5],
      args: m[6] || m[5],
    });
  }
  return list;
}

function parseMeminfo(stdout) {
  let totalKb = 0;
  let availKb = 0;
  for (const line of (stdout ?? "").split("\n")) {
    if (line.startsWith("MemTotal:")) totalKb = Number(line.match(/\d+/)?.[0] ?? 0);
    else if (line.startsWith("MemAvailable:")) availKb = Number(line.match(/\d+/)?.[0] ?? 0);
  }
  return { totalKb, usedKb: Math.max(0, totalKb - availKb) };
}

function parsePorts(stdout, isMac) {
  const ports = [];
  const seen = new Set();
  for (const line of (stdout ?? "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (isMac) {
      // lsof -iTCP -sTCP:LISTEN -nP -Fpcn (or standard columns)
      const cols = trimmed.split(/\s+/);
      if (cols.length < 9 || cols[0] === "COMMAND") continue;
      const comm = cols[0];
      const pid = Number(cols[1]);
      const nameCol = cols[8] ?? "";
      const pm = nameCol.match(/:(\d+)$/);
      if (!pm) continue;
      const port = Number(pm[1]);
      const key = `tcp:${port}:${pid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ports.push({ proto: "tcp", port, addr: nameCol, proc: comm, pid });
    } else {
      // ss -tulpnH
      const cols = trimmed.split(/\s+/);
      if (cols.length < 5) continue;
      const proto = cols[0];
      const local = cols[4];
      const pm = local.match(/:(\d+)$/);
      if (!pm) continue;
      const port = Number(pm[1]);
      const procCol = cols.slice(5).join(" ");
      const pm2 = procCol.match(/\("([^"]+)",pid=(\d+)/);
      const proc = pm2 ? pm2[1] : "process";
      const pid = pm2 ? Number(pm2[2]) : null;
      const key = `${proto}:${port}:${pid ?? 0}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ports.push({ proto, port, addr: local, proc, pid });
    }
  }
  return ports.sort((a, b) => a.port - b.port);
}

export default class Resources extends View {
  init(_props, cx) {
    this.tab = props()?.tab ?? "resources"; // "resources" | "ptys" | "ports"
    const active = spaces().find((s) => s.active);
    this.machine = props()?.machine ?? active?.machine ?? null;
    this.loading = false;
    this.error = null;
    this.notice = null;
    this.mem = { totalKb: 0, usedKb: 0 };
    this.procs = [];
    this.ports = [];
    this.expanded = new Set();
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!checking()) {
      cx.spawn(async (cx) => {
        await this.refresh();
        cx.notify();
      });
    }
  }

  async runShell(cmd) {
    if (this.machine) {
      return await hc(["exec", "--on", this.machine, "sh", "-c", cmd]);
    }
    return await exec("sh", ["-c", cmd]);
  }

  async refresh() {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    try {
      const isMac = !this.machine && window()?.platform === "macos";
      const cmd = isMac
        ? "vm_stat | head -n 5; echo '---PS---'; ps -eo pid=,ppid=,pcpu=,rss=,comm=,args=; echo '---PORTS---'; lsof -iTCP -sTCP:LISTEN -nP 2>/dev/null || true"
        : "cat /proc/meminfo 2>/dev/null || true; echo '---PS---'; ps -eo pid=,ppid=,pcpu=,rss=,comm=,args= 2>/dev/null || true; echo '---PORTS---'; ss -tulpnH 2>/dev/null || true";
      const res = await this.runShell(cmd);
      const out = res.stdout ?? "";
      const [memPart = "", rest = ""] = out.split("---PS---");
      const [psPart = "", portsPart = ""] = rest.split("---PORTS---");
      this.mem = parseMeminfo(memPart);
      this.procs = parsePs(psPart);
      this.ports = parsePorts(portsPart, isMac);
    } catch (err) {
      this.error = String(err?.message ?? err);
    } finally {
      this.loading = false;
    }
  }

  buildOwnership() {
    const byPid = new Map(this.procs.map((p) => [p.pid, p]));
    const children = new Map();
    for (const p of this.procs) {
      if (!children.has(p.ppid)) children.set(p.ppid, []);
      children.get(p.ppid).push(p);
    }
    const collectTree = (rootPid, out = new Set()) => {
      if (!rootPid || out.has(rootPid)) return out;
      out.add(rootPid);
      for (const c of children.get(rootPid) ?? []) collectTree(c.pid, out);
      return out;
    };

    const liveTerms = terminals().filter((t) => t.state === "live" && (t.machine ?? null) === (this.machine ?? null));
    const spaceMap = new Map(spaces().map((s) => [s.id, s]));
    const pidOwner = new Map(); // pid -> { spaceId, spaceName, isAgent, termName, addr }
    const groups = new Map(); // groupKey -> { id, title, kind, rssKb, cpu, items: [] }

    const addGroupItem = (key, title, kind, proc, meta) => {
      if (!groups.has(key)) groups.set(key, { id: key, title, kind, rssKb: 0, cpu: 0, items: [] });
      const g = groups.get(key);
      g.rssKb += proc.rssKb;
      g.cpu += proc.cpu;
      g.items.push({ proc, ...meta });
    };

    for (const t of liveTerms) {
      const pid = t.pid;
      if (!pid) continue;
      const sp = spaceMap.get(t.space);
      const spaceName = sp?.name ?? t.space_name ?? "Terminal";
      const isAgent = Boolean(t.program?.agent);
      const tree = collectTree(pid);
      for (const p of tree) {
        const proc = byPid.get(p);
        if (!proc) continue;
        pidOwner.set(p, { spaceId: t.space, spaceName, isAgent, termName: t.name || t.program?.name || t.address, addr: t.address });
        addGroupItem(`space:${t.space ?? spaceName}`, spaceName, isAgent ? "agent" : "term", proc, { addr: t.address, termName: t.name, isAgent });
      }
    }

    let herdrRss = 0;
    let agentRss = 0;
    let termRss = 0;
    for (const p of this.procs) {
      const owner = pidOwner.get(p.pid);
      if (owner) {
        if (owner.isAgent) agentRss += p.rssKb;
        else termRss += p.rssKb;
        continue;
      }
      if (/^herdr(-app|-core|-browser)?$/i.test(p.comm)) {
        herdrRss += p.rssKb;
        addGroupItem("herdr", "Herdr", "herdr", p, { protected: true });
      }
    }

    const sortedGroups = [...groups.values()].sort((a, b) => b.rssKb - a.rssKb);
    for (const g of sortedGroups) g.items.sort((a, b) => b.proc.rssKb - a.proc.rssKb);
    return { sortedGroups, pidOwner, herdrRss, agentRss, termRss, liveTerms };
  }

  async killPid(pid, label, cx, force = false) {
    if (!pid) return;
    const sig = force ? "-KILL" : "-TERM";
    this.notice = `Encerrando ${label} (PID ${pid})…`;
    cx.notify();
    await this.runShell(`kill ${sig} ${pid} 2>/dev/null || true`);
    await new Promise((r) => setTimeout(r, 250));
    await this.refresh();
    const stillAlive = this.procs.some((p) => p.pid === pid);
    this.notice = stillAlive
      ? `${label} (PID ${pid}) ainda ativo. Tente encerrar novamente ou feche o terminal.`
      : `${label} (PID ${pid}) encerrado.`;
    cx.notify();
  }

  async killPty(term, cx) {
    this.notice = `Encerrando PTY ${term.name || term.address}…`;
    cx.notify();
    await hc(["kill", term.address]).catch(() => null);
    await new Promise((r) => setTimeout(r, 200));
    await this.refresh();
    this.notice = `PTY ${term.name || term.address} encerrado.`;
    cx.notify();
  }

  openPort(port) {
    const url = `http://127.0.0.1:${port}`;
    const plat = window()?.platform;
    const cmd = plat === "macos" ? "open" : plat === "windows" ? "cmd" : "xdg-open";
    const args = plat === "windows" ? ["/c", "start", "", url] : [url];
    exec(cmd, args).catch(() => null);
  }

  btn(t, id, label, onClick, danger = false) {
    return div()
      .id(id)
      .px(8)
      .py(3)
      .rounded(6)
      .border_1()
      .border_color(danger ? t.ansi1 + "66" : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .text_size(11.5)
      .text_color(danger ? t.ansi1 : t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .child(label);
  }

  renderResources(t, ownership, cx) {
    const { sortedGroups, herdrRss, agentRss, termRss } = ownership;
    const totalShown = herdrRss + agentRss + termRss;
    const totalSys = this.mem.totalKb || Math.max(totalShown, 1);
    const barW = 520;
    const seg = (kb, color) => {
      const w = Math.max(kb > 0 ? 4 : 0, Math.round((kb / totalSys) * barW));
      return w > 0 ? div().h(4).w(w).bg(color) : null;
    };

    return v_flex()
      .flex_1()
      .min_h(0)
      .child(
        v_flex()
          .px(16)
          .py(12)
          .gap(8)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .justify_between()
              .items_center()
              .child(div().text_size(13).font_medium().text_color(t.foreground).child("Memória"))
              .child(div().text_size(12).text_color(t.muted).child(
                this.mem.totalKb
                  ? `${fmtBytes(totalShown)} / ${fmtBytes(this.mem.totalKb)}`
                  : fmtBytes(totalShown),
              )),
          )
          .child(
            h_flex()
              .gap(16)
              .flex_wrap()
              .child(this.legend(t, t.ansi4, "Herdr", fmtBytes(herdrRss)))
              .child(this.legend(t, t.ansi2, "Agentes", fmtBytes(agentRss)))
              .child(this.legend(t, t.dim, "Outros terminais", fmtBytes(termRss))),
          )
          .child(
            h_flex()
              .w_full()
              .h(4)
              .rounded(2)
              .overflow_hidden()
              .bg(t.raised)
              .children([seg(herdrRss, t.ansi4), seg(agentRss, t.ansi2), seg(termRss, t.dim)].filter(Boolean)),
          ),
      )
      .child(
        h_flex()
          .px(16)
          .py(7)
          .border_b(1)
          .border_color(t.border)
          .text_size(11.5)
          .text_color(t.dim)
          .child(div().flex_1().child("Nome"))
          .child(div().w(64).text_right().child("CPU"))
          .child(div().w(78).text_right().child("↓ RSS"))
          .child(div().w(84)),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("res-list")
              .size_full()
              .overflow_y_scroll()
              .p(8)
              .gap(2)
              .when(sortedGroups.length === 0, (el) =>
                el.child(div().p(16).text_size(12.5).text_color(t.dim).child(this.loading ? "Coletando processos…" : "Nenhum processo em execução.")),
              )
              .children(
                sortedGroups.flatMap((g) => {
                  const open = this.expanded.has(g.id);
                  const head = h_flex()
                    .id(`res-grp-${g.id}`)
                    .h(30)
                    .px(8)
                    .rounded(7)
                    .items_center()
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => {
                      open ? this.expanded.delete(g.id) : this.expanded.add(g.id);
                      cx.notify();
                    })
                    .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(12).mr(6).text_color(t.dim))
                    .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(g.title))
                    .child(div().w(64).text_right().text_size(12).text_color(t.muted).child(`${Math.round(g.cpu)}%`))
                    .child(div().w(78).text_right().text_size(12).text_color(t.foreground).child(fmtBytes(g.rssKb)))
                    .child(div().w(84));
                  if (!open) return [head];
                  const kids = g.items.map((item, idx) =>
                    h_flex()
                      .id(`res-proc-${item.proc.pid}-${idx}`)
                      .h(28)
                      .pl(28)
                      .pr(8)
                      .rounded(6)
                      .items_center()
                      .hover((s) => s.bg(t.hover))
                      .child(div().size(6).rounded(3).mr(8).bg(item.isAgent ? t.ansi2 : item.protected ? t.ansi4 : t.dim))
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .truncate()
                          .text_size(12)
                          .text_color(t.muted)
                          .tooltip(item.proc.args)
                          .child(`${item.proc.comm} (${item.proc.pid})`),
                      )
                      .child(div().w(64).text_right().text_size(11.5).text_color(t.dim).child(`${Math.round(item.proc.cpu)}%`))
                      .child(div().w(78).text_right().text_size(11.5).text_color(t.muted).child(fmtBytes(item.proc.rssKb)))
                      .child(
                        h_flex()
                          .w(84)
                          .justify_end()
                          .when(!item.protected, (el) =>
                            el.child(this.btn(t, `res-kill-${item.proc.pid}`, "Encerrar", (_e, cx) => {
                              cx.spawn(async (cx) => { await this.killPid(item.proc.pid, item.proc.comm, cx); });
                            }, true)),
                          ),
                      ),
                  );
                  return [head, ...kids];
                }),
              ),
          )
          .child(Scrollbar.vertical("res-list").mode("hover").absolute().inset_0()),
      );
  }

  legend(t, color, label, val) {
    return v_flex()
      .gap(2)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().size(7).rounded(4).bg(color))
          .child(div().text_size(11.5).text_color(t.muted).child(label)),
      )
      .child(div().text_size(13).font_medium().text_color(t.foreground).child(val));
  }

  renderPtys(t, ownership, cx) {
    const { liveTerms } = ownership;
    const spaceMap = new Map(spaces().map((s) => [s.id, s]));
    return div()
      .relative()
      .flex_1()
      .min_h(0)
      .child(
        v_flex()
          .id("pty-list")
          .size_full()
          .overflow_y_scroll()
          .p(12)
          .gap(6)
          .when(liveTerms.length === 0, (el) =>
            el.child(div().p(16).text_size(12.5).text_color(t.dim).child("Nenhum PTY ativo nesta máquina.")),
          )
          .children(
            liveTerms.map((term) => {
              const sp = spaceMap.get(term.space);
              return h_flex()
                .id(`pty-${term.address}`)
                .px(12)
                .py(9)
                .rounded(8)
                .border_1()
                .border_color(t.border)
                .bg(t.raised)
                .gap(10)
                .items_center()
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(2)
                    .child(
                      h_flex()
                        .gap(8)
                        .items_center()
                        .child(div().text_size(13).font_medium().text_color(t.foreground).truncate().child(term.name || term.program?.name || term.address))
                        .child(div().text_size(11).text_color(t.dim).child(term.address)),
                    )
                    .child(div().text_size(11.5).text_color(t.muted).truncate().child(`${sp?.name ?? term.space_name ?? "Workspace"}${term.pid ? ` · PID ${term.pid}` : ""}`)),
                )
                .child(this.btn(t, `pty-focus-${term.address}`, "Focar", () => {
                  closeOverlay(props()?.overlay);
                  run("terminal.show", { terminal: term.address });
                }))
                .child(this.btn(t, `pty-kill-${term.address}`, "Encerrar", (_e, cx) => {
                  cx.spawn(async (cx) => { await this.killPty(term, cx); });
                }, true));
            }),
          ),
      )
      .child(Scrollbar.vertical("pty-list").mode("hover").absolute().inset_0());
  }

  renderPorts(t, ownership, cx) {
    const { pidOwner } = ownership;
    return div()
      .relative()
      .flex_1()
      .min_h(0)
      .child(
        v_flex()
          .id("port-list")
          .size_full()
          .overflow_y_scroll()
          .p(12)
          .gap(6)
          .when(this.ports.length === 0, (el) =>
            el.child(div().p(16).text_size(12.5).text_color(t.dim).child(this.loading ? "Escaneando portas…" : "Nenhuma porta em escuta detectada.")),
          )
          .children(
            this.ports.map((p, idx) => {
              const owner = p.pid ? pidOwner.get(p.pid) : null;
              const isHerdr = /^herdr(-app|-core)?$/i.test(p.proc);
              return h_flex()
                .id(`port-${p.port}-${idx}`)
                .px(12)
                .py(9)
                .rounded(8)
                .border_1()
                .border_color(t.border)
                .bg(t.raised)
                .gap(10)
                .items_center()
                .child(
                  div()
                    .px(8)
                    .py(3)
                    .rounded(6)
                    .bg(t.background)
                    .border_1()
                    .border_color(t.border)
                    .text_size(12.5)
                    .font_medium()
                    .text_color(t.accent)
                    .child(`:${p.port}`),
                )
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(2)
                    .child(div().text_size(13).font_medium().text_color(t.foreground).truncate().child(`${p.proc}${p.pid ? ` (PID ${p.pid})` : ""}`))
                    .child(div().text_size(11.5).text_color(t.muted).truncate().child(owner ? `${owner.spaceName} · ${p.addr}` : `${p.proto.toUpperCase()} · ${p.addr}`)),
                )
                .when(!this.machine, (el) =>
                  el.child(this.btn(t, `port-open-${p.port}-${idx}`, "Abrir", () => this.openPort(p.port))),
                )
                .when(Boolean(p.pid) && !isHerdr, (el) =>
                  el.child(this.btn(t, `port-kill-${p.port}-${idx}`, "Fechar porta", (_e, cx) => {
                    cx.spawn(async (cx) => { await this.killPid(p.pid, `:${p.port} (${p.proc})`, cx); });
                  }, true)),
                );
            }),
          ),
      )
      .child(Scrollbar.vertical("port-list").mode("hover").absolute().inset_0());
  }

  render(cx) {
    const t = theme();
    const ownership = this.buildOwnership();
    const machineNames = [null, ...machines().filter((m) => m.state === "connected" && !m.temporary).map((m) => m.name)];
    const tabBtn = (id, label) => {
      const on = this.tab === id;
      return div()
        .id(`res-tab-${id}`)
        .px(10)
        .py(5)
        .rounded(7)
        .border_1()
        .border_color(on ? t.border : t.background + "00")
        .bg(on ? t.raised : t.background + "00")
        .cursor_pointer()
        .text_size(12.5)
        .font_medium()
        .text_color(on ? t.foreground : t.muted)
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { this.tab = id; cx.notify(); })
        .child(label);
    };

    return v_flex()
      .id("resources-dialog")
      .track_focus(this.handle)
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .on_key_down((e) => {
        if (e.key === "escape") closeOverlay(props()?.overlay);
      })
      .child(
        h_flex()
          .px(14)
          .py(10)
          .gap(8)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(tabBtn("resources", "Recursos"))
          .child(tabBtn("ptys", `PTYs ${ownership.liveTerms.length}`))
          .child(tabBtn("ports", `Portas ${this.ports.length}`))
          .child(div().flex_1())
          .when(machineNames.length > 1, (el) =>
            el.child(
              this.btn(t, "res-machine", this.machine ?? "Local", (_e, cx) => {
                const idx = machineNames.indexOf(this.machine);
                this.machine = machineNames[(idx + 1) % machineNames.length];
                cx.spawn(async (cx) => { await this.refresh(); cx.notify(); });
              }),
            ),
          )
          .child(this.btn(t, "res-refresh", this.loading ? "Atualizando…" : "Atualizar", (_e, cx) => {
            cx.spawn(async (cx) => { await this.refresh(); cx.notify(); });
          }))
          .child(this.btn(t, "res-close", "×", () => closeOverlay(props()?.overlay))),
      )
      .when(Boolean(this.error), (el) =>
        el.child(div().px(16).py(8).text_size(12).text_color(t.ansi1).child(this.error)),
      )
      .when(Boolean(this.notice), (el) =>
        el.child(div().px(16).py(6).bg(t.raised).border_b(1).border_color(t.border).text_size(12).text_color(t.accent).child(this.notice)),
      )
      .child(
        this.tab === "resources"
          ? this.renderResources(t, ownership, cx)
          : this.tab === "ptys"
            ? this.renderPtys(t, ownership, cx)
            : this.renderPorts(t, ownership, cx),
      )
      .child(
        h_flex()
          .px(16)
          .py(10)
          .border_t(1)
          .border_color(t.border)
          .justify_between()
          .items_center()
          .child(
            h_flex()
              .id("res-clean-wt")
              .gap(6)
              .items_center()
              .cursor_pointer()
              .text_size(12.5)
              .text_color(t.muted)
              .hover((s) => s.text_color(t.foreground))
              .on_click(() => {
                const sp = spaces().find((s) => s.active);
                closeOverlay(props()?.overlay);
                openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: sp?.id, action: "open" } });
              })
              .child("Limpar espaços de trabalho / worktrees →"),
          )
          .child(div().text_size(11.5).text_color(t.dim).child(this.machine ?? "Linux local")),
      );
  }
}
