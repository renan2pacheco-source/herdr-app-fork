import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, machines, spaces, exec, hc, home, run, props, closeOverlay, pickFolder } from "herdr";

function repoNameFromUrl(raw) {
  const s = (raw ?? "").trim().replace(/\/+$/, "").replace(/\.git$/, "");
  if (!s) return "";
  const parts = s.split(/[/:]/).filter(Boolean);
  return parts[parts.length - 1] || "";
}

function normalizeCloneUrl(raw) {
  const s = (raw ?? "").trim();
  if (!s) return "";
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) return `https://github.com/${s}.git`;
  return s;
}

export default class ProjectAdd extends View {
  init(_props, cx) {
    const active = spaces().find((s) => s.active);
    this.machine = props()?.machine !== undefined ? (props().machine || null) : (active?.machine ?? null);
    this.mode = props()?.mode ?? "menu"; // "menu" | "clone" | "new" | "remote-folder"
    this.busy = false;
    this.error = null;
    this.status = null;
    this.machines = [];
    this.focused = null;

    this.urlInput = InputState.new({ placeholder: "https://github.com/org/repo ou org/repo" });
    this.destInput = InputState.new({ placeholder: "~/Projects/repo (opcional)" });
    this.nameInput = InputState.new({ placeholder: "meu-projeto" });
    this.parentInput = InputState.new({ placeholder: "~/Projects", value: "~/Projects" });
    this.remotePathInput = InputState.new({ placeholder: "/home/usuario/projeto" });

    for (const [k, st] of [
      ["url", this.urlInput],
      ["dest", this.destInput],
      ["name", this.nameInput],
      ["parent", this.parentInput],
      ["remote", this.remotePathInput],
    ]) {
      st.on("focus", (_e, cx) => { this.focused = k; cx.notify(); });
      st.on("blur", (_e, cx) => { if (this.focused === k) this.focused = null; cx.notify(); });
    }
    this.urlInput.on("submit", (_e, cx) => { cx.spawn(async (cx) => { await this.submitClone(cx); }); });
    this.nameInput.on("submit", (_e, cx) => { cx.spawn(async (cx) => { await this.submitNew(cx); }); });
    this.remotePathInput.on("submit", (_e, cx) => { cx.spawn(async (cx) => { await this.submitRemoteFolder(cx); }); });

    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code === 0) {
          this.machines = (JSON.parse(r.stdout).machines ?? [])
            .filter((m) => m.state === "connected" && !m.temporary)
            .map((m) => m.name);
        }
      } catch {}
      cx.notify();
    });
  }

  async runCmd(cmd, args) {
    if (this.machine) {
      return await hc(["exec", "--on", this.machine, cmd, ...args]);
    }
    return await exec(cmd, args);
  }

  async resolveDest(rawPath) {
    const p = (rawPath ?? "").trim();
    if (!p) return "";
    if (!this.machine) {
      const h = home().replace(/\\/g, "/").replace(/\/$/, "");
      if (p === "~") return h;
      if (p.startsWith("~/")) return `${h}/${p.slice(2)}`;
      return p;
    }
    const r = await hc(["exec", "--on", this.machine, "sh", "-c", "printf %s \"$HOME\""]);
    const h = (r.stdout ?? "").trim().replace(/\/$/, "") || "~";
    if (p === "~") return h;
    if (p.startsWith("~/")) return `${h}/${p.slice(2)}`;
    return p;
  }

  async browseLocalFolder(cx) {
    if (this.machine) {
      this.mode = "remote-folder";
      this.error = null;
      this.remotePathInput.focus();
      cx.notify();
      return;
    }
    try {
      const folder = await pickFolder();
      if (!folder) return;
      closeOverlay(props()?.overlay);
      run("space.new", { folder, focus: true });
    } catch (err) {
      this.error = String(err?.message ?? err);
      cx.notify();
    }
  }

  async submitRemoteFolder(cx) {
    const raw = this.remotePathInput.value().trim();
    if (!raw || this.busy) return;
    this.busy = true;
    this.error = null;
    this.status = "Verificando pasta remota…";
    cx.notify();
    try {
      const target = await this.resolveDest(raw);
      const check = await this.runCmd("test", ["-d", target]);
      if (check.code !== 0) {
        this.error = `Pasta não encontrada em ${this.machine}: ${target}`;
        this.busy = false;
        this.status = null;
        cx.notify();
        return;
      }
      closeOverlay(props()?.overlay);
      run("space.new", { folder: target, machine: this.machine, focus: true });
    } catch (err) {
      this.error = String(err?.message ?? err);
      this.busy = false;
      this.status = null;
      cx.notify();
    }
  }

  async submitClone(cx) {
    const rawUrl = this.urlInput.value().trim();
    if (!rawUrl || this.busy) {
      this.error = "Informe a URL ou org/repo do GitHub.";
      cx.notify();
      return;
    }
    const name = repoNameFromUrl(rawUrl) || "repo";
    const rawDest = this.destInput.value().trim() || `~/Projects/${name}`;
    this.busy = true;
    this.error = null;
    this.status = `Clonando ${rawUrl}…`;
    cx.notify();
    try {
      const dest = await this.resolveDest(rawDest);
      const parent = dest.slice(0, dest.lastIndexOf("/")) || ".";
      await this.runCmd("mkdir", ["-p", parent]);
      const isSlug = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(rawUrl);
      let res = isSlug
        ? await this.runCmd("gh", ["repo", "clone", rawUrl, dest])
        : { code: 1 };
      if (res.code !== 0) {
        const cloneUrl = normalizeCloneUrl(rawUrl);
        res = await this.runCmd("git", ["clone", cloneUrl, dest]);
      }
      if (res.code !== 0) {
        this.error = (res.stderr || res.stdout || "Falha ao clonar repositório.").trim();
        this.busy = false;
        this.status = null;
        cx.notify();
        return;
      }
      closeOverlay(props()?.overlay);
      run("space.new", {
        name,
        folder: dest,
        ...(this.machine ? { machine: this.machine } : {}),
        focus: true,
      });
    } catch (err) {
      this.error = String(err?.message ?? err);
      this.busy = false;
      this.status = null;
      cx.notify();
    }
  }

  async submitNew(cx) {
    const name = this.nameInput.value().trim();
    if (!name || this.busy) {
      this.error = "Informe o nome do novo projeto.";
      cx.notify();
      return;
    }
    const baseRaw = this.parentInput.value().trim() || "~/Projects";
    this.busy = true;
    this.error = null;
    this.status = `Criando ${name}…`;
    cx.notify();
    try {
      const baseDir = (await this.resolveDest(baseRaw)).replace(/\/+$/, "");
      const dest = `${baseDir}/${name}`;
      const mk = await this.runCmd("mkdir", ["-p", dest]);
      if (mk.code !== 0) {
        this.error = (mk.stderr || "Não foi possível criar a pasta.").trim();
        this.busy = false;
        this.status = null;
        cx.notify();
        return;
      }
      await this.runCmd("git", ["-C", dest, "init"]);
      closeOverlay(props()?.overlay);
      run("space.new", {
        name,
        folder: dest,
        ...(this.machine ? { machine: this.machine } : {}),
        focus: true,
      });
    } catch (err) {
      this.error = String(err?.message ?? err);
      this.busy = false;
      this.status = null;
      cx.notify();
    }
  }

  btn(t, id, label, onClick, accent = false) {
    return div()
      .id(id)
      .px(12)
      .py(6)
      .rounded(7)
      .border_1()
      .border_color(accent ? t.accent : t.border)
      .bg(accent ? t.accent : t.raised)
      .cursor_pointer()
      .text_size(12.5)
      .font_medium()
      .text_color(accent ? t.accent_foreground : t.foreground)
      .hover((s) => s.opacity(0.9))
      .on_click(onClick)
      .child(label);
  }

  field(t, key, label, inputState) {
    return v_flex()
      .gap(4)
      .child(div().text_size(12).text_color(t.muted).child(label))
      .child(
        Input.new(inputState)
          .w_full()
          .h(34)
          .px(10)
          .rounded(7)
          .border_1()
          .border_color(this.focused === key ? t.accent : t.input)
          .bg(t.background)
          .text_size(13)
          .text_color(t.foreground),
      );
  }

  optionRow(t, id, iconName, title, subtitle, onClick) {
    return h_flex()
      .id(id)
      .px(12)
      .py(11)
      .gap(12)
      .rounded(9)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .child(svg(`mods/workspace-chrome/${iconName}.svg`).size(16).flex_none().text_color(t.foreground))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(div().text_size(13.5).font_medium().text_color(t.foreground).child(title))
          .child(div().text_size(11.5).text_color(t.muted).child(subtitle)),
      )
      .child(svg("mods/workspace-chrome/chevron-right.svg").size(13).flex_none().text_color(t.dim));
  }

  render(cx) {
    const t = theme();
    const machineNames = [null, ...new Set([...machines().filter((m) => !m.temporary).map((m) => m.name), ...this.machines])];

    return v_flex()
      .id("project-add-dialog")
      .track_focus(this.handle)
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .on_key_down((e) => {
        if (e.key === "escape") {
          if (this.mode !== "menu") { this.mode = "menu"; this.error = null; cx.notify(); }
          else closeOverlay(props()?.overlay);
        }
      })
      .child(
        h_flex()
          .px(16)
          .py(12)
          .gap(10)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(div().flex_1().text_size(14).font_medium().child("Adicionar projeto"))
          .child(
            h_flex()
              .id("pa-machine")
              .px(9)
              .py(4)
              .gap(6)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .items_center()
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                const idx = machineNames.indexOf(this.machine);
                this.machine = machineNames[(idx + 1) % machineNames.length];
                cx.notify();
              })
              .child(svg(`mods/workspace-chrome/${this.machine ? "server" : "monitor"}.svg`).size(13).text_color(t.muted))
              .child(div().text_size(12).text_color(t.foreground).child(this.machine ?? "Linux local")),
          )
          .child(this.btn(t, "pa-close", "×", () => closeOverlay(props()?.overlay))),
      )
      .child(
        v_flex()
          .flex_1()
          .p(16)
          .gap(12)
          .when(this.mode === "menu", (el) =>
            el
              .child(this.optionRow(t, "pa-opt-folder", "folder", "Procurar pasta…", this.machine ? `Informar caminho em ${this.machine}` : "Abrir uma pasta local existente como workspace", (_e, cx) => {
                cx.spawn(async (cx) => { await this.browseLocalFolder(cx); });
              }))
              .child(this.optionRow(t, "pa-opt-clone", "git-branch", "Clonar a partir de URL…", "Clonar repositório do GitHub ou URL Git na máquina escolhida", (_e, cx) => {
                this.mode = "clone";
                this.error = null;
                this.urlInput.focus();
                cx.notify();
              }))
              .child(this.optionRow(t, "pa-opt-new", "folder-plus", "Criar novo projeto…", "Criar pasta, inicializar git init e abrir workspace", (_e, cx) => {
                this.mode = "new";
                this.error = null;
                this.nameInput.focus();
                cx.notify();
              }))
              .child(this.optionRow(t, "pa-opt-blank", "plus", "Espaço em branco", "Abrir um workspace vazio na máquina selecionada", () => {
                closeOverlay(props()?.overlay);
                run("space.new", { ...(this.machine ? { machine: this.machine } : {}), focus: true });
              })),
          )
          .when(this.mode === "clone", (el) =>
            el
              .child(this.field(t, "url", "URL do repositório ou org/repo", this.urlInput))
              .child(this.field(t, "dest", "Pasta destino (opcional)", this.destInput))
              .child(
                h_flex()
                  .gap(8)
                  .pt(4)
                  .child(this.btn(t, "pa-clone-go", this.busy ? "Clonando…" : "Clonar e abrir", (_e, cx) => {
                    cx.spawn(async (cx) => { await this.submitClone(cx); });
                  }, true))
                  .child(this.btn(t, "pa-back", "Voltar", (_e, cx) => {
                    this.mode = "menu";
                    this.error = null;
                    cx.notify();
                  })),
              ),
          )
          .when(this.mode === "new", (el) =>
            el
              .child(this.field(t, "name", "Nome do projeto", this.nameInput))
              .child(this.field(t, "parent", "Pasta pai", this.parentInput))
              .child(
                h_flex()
                  .gap(8)
                  .pt(4)
                  .child(this.btn(t, "pa-new-go", this.busy ? "Criando…" : "Criar e abrir", (_e, cx) => {
                    cx.spawn(async (cx) => { await this.submitNew(cx); });
                  }, true))
                  .child(this.btn(t, "pa-back", "Voltar", (_e, cx) => {
                    this.mode = "menu";
                    this.error = null;
                    cx.notify();
                  })),
              ),
          )
          .when(this.mode === "remote-folder", (el) =>
            el
              .child(this.field(t, "remote", `Caminho da pasta em ${this.machine}`, this.remotePathInput))
              .child(
                h_flex()
                  .gap(8)
                  .pt(4)
                  .child(this.btn(t, "pa-remote-go", this.busy ? "Verificando…" : "Abrir workspace", (_e, cx) => {
                    cx.spawn(async (cx) => { await this.submitRemoteFolder(cx); });
                  }, true))
                  .child(this.btn(t, "pa-back", "Voltar", (_e, cx) => {
                    this.mode = "menu";
                    this.error = null;
                    cx.notify();
                  })),
              ),
          )
          .when(Boolean(this.status), (el) => el.child(div().text_size(12).text_color(t.accent).child(this.status)))
          .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.ansi1).child(this.error))),
      );
  }
}
