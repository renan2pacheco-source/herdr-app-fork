// App-owned settings mod. Writes changes immediately; no Save step.

import { View, div, svg, image, imageData } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input, Popup } from "gpui-base";
import { localAgentInventory, hc, exec, run, theme, themes, fonts, updates, telemetry, settings, layout, layoutOptions, unavailableLayoutOptions, layouts, shared, appHome, readTextFile, writeTextFile, playSound, props, closeOverlay, notify, window } from "herdr";
import { alertEnabled, toggleAlert } from "./alert-policy.js";

const I = (name) => `frame/settings/${name}.svg`;
const MAX_MOBILE_QR_BYTES = 1024 * 1024;

const SECTIONS = [
  { id: "look", title: "Look", icon: "palette" },
  ...(window()?.platform === "macos" ? [{ id: "keyboard", title: "Keyboard", icon: "keyboard" }] : []),
  { id: "agents", title: "Agentes e ferramentas", icon: "plug" },
  { id: "machines", title: "Machines", icon: "server" },
  { id: "integrations", title: "Integrações", icon: "plug" },
  { id: "mobile", title: "Conectar celular", icon: "plug" },
  { id: "alerts", title: "Alerts", icon: "bell" },
  { id: "updates", title: "Updates", icon: "refresh" },
  { id: "privacy", title: "Privacy", icon: "shield" },
];

const LOOKS = { main: "Herdr", terminals: "Terminals", win98: "Herdr 98" };
const APPEARANCES = [
  [null, "System"],
  ["light", "Light"],
  ["dark", "Dark"],
];

// What the app uses when settings.json names no font (settings.rs).
const DEFAULT_FONT = "JetBrains Mono";
const DEFAULT_UI_FONT = "Geist";

function isPrivateOrTailscaleHost(hostname) {
  const lower = String(hostname || "").toLowerCase();
  if (lower.endsWith(".ts.net")) return true;
  if (lower === "localhost" || lower === "127.0.0.1" || lower === "::1") return false;
  const m4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(lower);
  if (m4) {
    const a = Number(m4[1]);
    const b = Number(m4[2]);
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }
  if (lower.startsWith("[fd7a:115c:a1e0:") || lower.startsWith("fd7a:115c:a1e0:")) return true;
  return false;
}

function normalizeEndpoint(ep) {
  if (typeof ep !== "string") return "";
  try {
    const url = new URL(ep.trim());
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function isPrivateWss(ep) {
  if (typeof ep !== "string") return false;
  const trimmed = ep.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "wss:") return false;
    if (url.username || url.password) return false;
    if (!url.hostname || url.hostname === "0.0.0.0" || url.hostname === "[::]") return false;
    return isPrivateOrTailscaleHost(url.hostname);
  } catch {
    return false;
  }
}

function isValidDeviceId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !id.startsWith("-") && /^[A-Za-z0-9._:@-]+$/.test(id);
}

async function verifySafeQrPath(qrPath) {
  if (typeof qrPath !== "string" || !qrPath.trim()) return null;
  if (qrPath.includes("\0") || qrPath.includes("..")) return null;
  if (!qrPath.startsWith("/")) return null;
  if (!qrPath.endsWith("/qr.svg")) return null;
  try {
    const out = await exec("sh", [
      "-c",
      'dir="${HERDR_MOBILE_BRIDGE_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/herdr-mobile-bridge}"; [ -n "$dir" ] || exit 1; cdir=$(cd -P "$dir" 2>/dev/null && pwd -P) || exit 1; [ -O "$cdir" ] || exit 1; expected="$cdir/qr.svg"; [ ! -L "$expected" ] && [ -f "$expected" ] && [ -O "$expected" ] || exit 1; [ "$1" = "$expected" ] || exit 1; printf "%s\n" "$expected"',
      "sh",
      qrPath,
    ]);
    const resolved = (out && out.code === 0 ? out.stdout : "").trim();
    return resolved && resolved === qrPath ? resolved : null;
  } catch {
    return null;
  }
}

async function readSafeQrSvg(qrPath) {
  try {
    const svgText = await readTextFile(qrPath);
    if (typeof svgText !== "string" || svgText.length === 0 || svgText.length > MAX_MOBILE_QR_BYTES) {
      return null;
    }
    return svgText;
  } catch {
    return null;
  }
}

function readMobileBridgeConfig() {
  const raw = settings()?.mobile_bridge;
  const cfg = raw && typeof raw === "object" ? raw : { enabled: false, mode: "loopback" };
  const enabled = cfg.enabled === true;
  const mode = cfg.mode === undefined ? "loopback" : cfg.mode;
  const modeOk = mode === "loopback" || mode === "private_wss";
  const endpointOk = modeOk && (mode === "loopback" || isPrivateWss(cfg.private_endpoint));
  const normalizedEndpoint = mode === "private_wss" && endpointOk ? normalizeEndpoint(cfg.private_endpoint) : "";
  const fingerprint = `${enabled ? 1 : 0}:${modeOk ? mode : "invalid"}:${normalizedEndpoint}`;
  return { enabled, mode, modeOk, endpointOk, normalizedEndpoint, fingerprint };
}

const FORM_PROVIDERS = [
  {
    id: "bitbucket",
    group: "review",
    title: "Bitbucket",
    desc: "Pull requests e status de revisão via workspace e App Password.",
    fields: [
      { key: "workspace", label: "Workspace", placeholder: "meu-workspace" },
      { key: "username", label: "Usuário ou e-mail", placeholder: "nome@empresa.com" },
      { key: "app_password", label: "App Password / Token", placeholder: "ATBB...", masked: true },
    ],
    summary: (d) => (d.workspace ? (d.username ? `${d.workspace} · ${d.username}` : d.workspace) : null),
  },
  {
    id: "azure_devops",
    group: "review",
    title: "Azure DevOps",
    desc: "Pull requests e checks via URL da organização e PAT.",
    fields: [
      { key: "org_url", label: "URL da organização", placeholder: "https://dev.azure.com/sua-org" },
      { key: "token", label: "Personal Access Token", placeholder: "PAT...", masked: true },
    ],
    summary: (d) => d.org_url || null,
  },
  {
    id: "gitea",
    group: "review",
    title: "Gitea",
    desc: "Pull requests e checks em instância Gitea via token.",
    fields: [
      { key: "base_url", label: "URL da instância", placeholder: "https://gitea.empresa.com" },
      { key: "token", label: "Personal Access Token", placeholder: "Token...", masked: true },
    ],
    summary: (d) => d.base_url || null,
  },
  {
    id: "linear",
    group: "task",
    title: "Linear",
    desc: "Issues e ciclos usados pela skill herdr-linear e pelos agentes.",
    fields: [
      { key: "api_key", label: "API Key", placeholder: "lin_api_...", masked: true },
    ],
    testCmd: ["herdr-linear", "connection", "status"],
    summary: (d, st) => st?.account || (d.api_key ? "Chave salva" : null),
  },
  {
    id: "jira",
    group: "task",
    title: "Jira",
    desc: "Issues e transições usados pela skill herdr-jira e pelos agentes.",
    fields: [
      { key: "base_url", label: "URL base", placeholder: "https://empresa.atlassian.net" },
      { key: "email", label: "E-mail (Cloud; opcional no Server/DC)", placeholder: "voce@empresa.com", optional: true },
      { key: "api_token", label: "API Token / PAT", placeholder: "ATATT3...", masked: true },
    ],
    testCmd: ["herdr-jira", "connection", "status"],
    summary: (d, st) => st?.account || d.base_url || null,
  },
];

export default class Settings extends View {
  init(_props, cx) {
    const asked = props()?.section;
    this.section = SECTIONS.some((s) => s.id === asked) ? asked : "look";
    this.history = [this.section];
    this.historyAt = 0;
    this.sectionQuery = "";
    this.searchInput = InputState.new({ placeholder: "Search Settings" });
    this.searchInput.on("change", (_e, cx) => {
      this.sectionQuery = this.searchInput.value();
      cx.notify();
    });
    this.picking = null; // "font" | "ui_font" | "wsl" while its list is open
    this.filter = "";
    this.fontInput = InputState.new({ placeholder: "Type to search fonts" });
    this.fontInput.on("change", (_e, cx) => { this.filter = this.fontInput.value(); cx.notify(); });
    this.themePicking = { dark: false, light: false };
    this.themeNames = [];
    this.themeMatches = ["graphite", "ink", "moss", "paper"];
    this.themeColors = Object.create(null);
    this.themeFilter = "";
    this.themeFilterInput = InputState.new({ placeholder: "Filter themes..." });
    this.themeFilterInput.on("change", (_e, cx) => { this.themeFilter = this.themeFilterInput.value(); this.filterThemes(cx); cx.notify(); });
    // Theme names load on first picker open, not here: listing the folder in init
    // makes every settings render pay for it (and breaks check/test harnesses).
    this.renameInput = InputState.new();
    this.renameInput.on("focus", (_e, cx) => { this.renameFocused = true; cx.notify(); });
    this.renameInput.on("blur", (_e, cx) => { this.renameFocused = false; cx.notify(); });
    this.renameInput.on("change", (_e, cx) => { if (this.machineEdit?.action === "rename") this.machineEdit.name = this.renameInput.value(); cx.notify(); });
    this.renameInput.on("submit", (_e, cx) => {
      const edit = this.machineEdit;
      if (edit?.action === "rename") this.machineAction(edit.machine, "rename", cx, edit.name);
    });
    this.person = {};
    this.raw = null;
    this.previews = Object.create(null);
    this.previewsOf = "";
    this.layoutTitles = Object.create(null);
    this.showData = false;
    this.machineList = null;
    this.machineLoading = false;
    this.machineError = null;
    this.machineBusy = {};
    this.machineResults = {};
    this.machineEdit = null;
    this.machineNotice = null;
    this.wslDistros = [];
    this.wslListError = null;
    this.gh = { status: "checking", user: null, detail: null, brokenShim: false };
    this.ghLoading = false;
    this.ghConnecting = false;
    this.ghConnectingSince = null;
    this.ghDisconnecting = false;
    this.ghDisconnectingSince = null;
    this.ghNotice = null;
    this.glab = { status: "checking", user: null, detail: null };
    this.glabLoading = false;
    this.glabConnecting = false;
    this.glabConnectingSince = null;
    this.glabDisconnecting = false;
    this.glabDisconnectingSince = null;
    this.glabNotice = null;
    this.intData = {};
    this.intRaw = {};
    this.intInputs = {};
    this.intFocused = null;
    this.intEditing = null;
    this.intTesting = {};
    this.intTestResult = {};
    this.intNotice = {};
    for (const p of FORM_PROVIDERS) {
      this.intInputs[p.id] = {};
      for (const f of p.fields) {
        const st = InputState.new({ placeholder: f.placeholder });
        if (f.masked) st.set_masked(true);
        const focusKey = `${p.id}:${f.key}`;
        st.on("focus", (_e, cx) => { this.intFocused = focusKey; cx.notify(); });
        st.on("blur", (_e, cx) => { if (this.intFocused === focusKey) this.intFocused = null; cx.notify(); });
        this.intInputs[p.id][f.key] = st;
      }
    }
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      await this.load();
      if (this.section === "agents") await this.loadAgents();
      if (this.section === "machines") await this.loadMachines();
      if (this.section === "integrations") await this.loadIntegrations();
      if (this.section === "mobile") await this.loadMobile();
      cx.notify();
    });
    // After "Check now": follow the look (the answer comes from the app), then
    // "Up to date" for a moment.
    cx.timer.every(300, (cx) => {
      if (!this.asked) return;
      if (updates().checking) this.asked = Date.now();
      else if (Date.now() - this.asked >= 3000) this.asked = null;
      cx.notify();
    });
    cx.timer.every(3000, (cx) => {
      if (this.section === "machines") {
        cx.spawn(async (cx) => {
          await this.loadMachines();
          cx.notify();
        });
      } else if (this.section === "mobile") {
        const cfg = readMobileBridgeConfig();
        if (cfg.enabled && cfg.endpointOk && !this.mobileLoading && !this.mobilePairing && !this.mobileRevoking) {
          cx.spawn(async (cx) => {
            await this.loadMobile();
            cx.notify();
          });
        }
      } else if (this.section === "integrations" && (this.ghConnecting || this.ghDisconnecting || this.glabConnecting || this.glabDisconnecting)) {
        cx.spawn(async (cx) => {
          await this.loadIntegrations();
          if (this.ghConnecting && this.gh.status === "connected") {
            this.ghConnecting = false;
            this.ghConnectingSince = null;
            this.ghNotice = null;
          } else if (this.ghConnecting && Date.now() - this.ghConnectingSince > 300_000) {
            this.ghConnecting = false;
            this.ghConnectingSince = null;
            this.ghNotice = "Login não concluído. Use Verificar após autenticar no terminal.";
          } else if (this.ghDisconnecting && this.gh.status === "not-authenticated") {
            this.ghDisconnecting = false;
            this.ghDisconnectingSince = null;
            this.ghNotice = "Sessão do GitHub desconectada.";
          } else if (this.ghDisconnecting && Date.now() - this.ghDisconnectingSince > 300_000) {
            this.ghDisconnecting = false;
            this.ghDisconnectingSince = null;
            this.ghNotice = "Logout não confirmado. Use Verificar para conferir o estado.";
          }
          if (this.glabConnecting && this.glab.status === "connected") {
            this.glabConnecting = false;
            this.glabConnectingSince = null;
            this.glabNotice = null;
          } else if (this.glabConnecting && Date.now() - this.glabConnectingSince > 300_000) {
            this.glabConnecting = false;
            this.glabConnectingSince = null;
            this.glabNotice = "Login não concluído. Use Verificar após autenticar no terminal.";
          } else if (this.glabDisconnecting && this.glab.status === "not-authenticated") {
            this.glabDisconnecting = false;
            this.glabDisconnectingSince = null;
            this.glabNotice = "Sessão do GitLab desconectada.";
          } else if (this.glabDisconnecting && Date.now() - this.glabDisconnectingSince > 300_000) {
            this.glabDisconnecting = false;
            this.glabDisconnectingSince = null;
            this.glabNotice = "Logout não confirmado. Use Verificar para conferir o estado.";
          }
          cx.notify();
        });
      }
    });
  }

  file() {
    return `${appHome()}/settings.json`;
  }

  // Each layout file may name itself and a picture of itself.
  loadPreviews(names, cx) {
    const key = names.join("\n");
    this.previewsOf = key;
    cx.spawn(async (cx) => {
      const previews = Object.create(null);
      const titles = Object.create(null);
      for (const name of names) {
        try {
          const { title, preview } = JSON.parse((await readTextFile(`${appHome()}/layouts/${name}.json`)) ?? "{}");
          if (typeof preview === "string" && preview) previews[name] = preview;
          if (typeof title === "string" && title.trim()) titles[name] = title.trim();
        } catch {}
      }
      if (this.previewsOf !== key) return;
      this.previews = previews;
      this.layoutTitles = titles;
      cx.notify();
    });
  }

  // `broken`: settings.json doesn't parse (mid-edit), or isn't an object, so
  // nothing may be written over it.
  async load() {
    this.raw = await readTextFile(this.file());
    try {
      const person = this.raw ? JSON.parse(this.raw) : {};
      this.broken = !person || typeof person !== "object" || Array.isArray(person);
      this.person = this.broken ? {} : person;
    } catch {
      this.person = {};
      this.broken = true;
    }
  }

  // Changes settings.json the way an agent would: read, change, write back
  // only if nobody changed it meanwhile (else read again and redo). Says so
  // when it couldn't.
  change(edit, cx) {
    cx.spawn(async (cx) => {
      const failed = await this.save(edit);
      if (failed) notify({ ...failed, level: "error" });
      cx.notify();
    });
  }

  // The toast saying why `edit` wasn't written, or null once it is.
  async save(edit) {
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      let next;
      try {
        await this.load();
        if (this.broken) return { title: "settings.json has errors: fix it first" };
        next = JSON.parse(JSON.stringify(this.person));
        edit(next);
      } catch (e) {
        return { title: "Cannot read settings.json", body: String(e?.message ?? e) };
      }
      try {
        await writeTextFile(this.file(), JSON.stringify(next, null, 2) + "\n", this.raw);
        this.person = next;
        return null;
      } catch (e) {
        error = e;
      }
    }
    return { title: "Not saved to settings.json", body: String(error?.message ?? error) };
  }

  close() {
    closeOverlay(props().overlay);
  }

  // Pieces ---------------------------------------------------------------

  heading(t, text, count) {
    return h_flex().items_center().gap(6).px(2).pb(8).text_size(13).font_semibold().text_color(t.foreground)
      .child(text)
      .when(count !== undefined, (el) => el.child(div().text_color(t.muted).font_medium().child(String(count))));
  }

  caption(t, text) {
    return div().px(2).pt(8).text_size(12).line_height("17px").text_color(t.muted).child(text);
  }

  rows(t, rows) {
    return v_flex().w_full().children(rows.map((row, i) => i ? row.border_t(1).border_color(t.border) : row));
  }

  card(t, rows) {
    return this.rows(t, rows).rounded(11).border_1().border_color(t.border).bg(t.background);
  }

  group(t, title, rows, caption) {
    return v_flex().w_full()
      .child(this.heading(t, title))
      .child(this.card(t, rows))
      .when(Boolean(caption), (el) => el.child(this.caption(t, caption)));
  }

  // One setting: what it is on the left, the control on the right.
  row(t, title, about, control) {
    return h_flex()
      .w_full()
      .min_h(52)
      .px(16)
      .py(12)
      .gap(12)
      .items_center()
      .flex_wrap()
      .child(
        v_flex()
          .flex_grow(1)
          .flex_basis(130)
          .min_w(0)
          .gap(3)
          .child(div().text_size(13.5).text_color(t.foreground).child(title))
          .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about))),
      )
      .child(div().flex_none().max_w_full().child(control));
  }

  button(t, id, label, onClick) {
    return div()
      .id(id)
      .px(12)
      .py(5)
      .rounded(14)
      .border_1()
      .border_color(t.border)
      .bg(t.chrome)
      .cursor_pointer()
      .text_size(12.5)
      .text_color(t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .child(label);
  }

  // − value +
  stepper(t, id, value, onMinus, onPlus) {
    const b = (k, label, f) =>
      div()
        .id(`${id}-${k}`)
        .w(28)
        .h(28)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(15)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(f)
        .child(label);
    return h_flex()
      .items_center()
      .rounded(14)
      .border_1()
      .border_color(t.border)
      .bg(t.chrome)
      .overflow_hidden()
      .child(b("minus", "\u2212", onMinus))
      .child(div().w(54).text_size(13).text_color(t.foreground).flex().justify_center().child(value))
      .child(b("plus", "+", onPlus));
  }

  toggle(t, id, on, onClick) {
    return div()
      .id(id)
      .w(36)
      .h(20)
      .rounded(10)
      .p(2)
      .cursor_pointer()
      .bg(on ? t.accent : t.hover)
      .flex()
      .when(on, (el) => el.justify_end())
      .on_click(onClick)
      .child(div().w(16).h(16).rounded(8).bg(on ? t.accent_foreground : t.muted));
  }

  // Look -----------------------------------------------------------------

  // A small drawing of each layout, in the theme's colors (as the welcome draws them).
  preview(t, name) {
    const row = () => div().flex().flex_row();
    const col = () => div().flex().flex_col();
    const term = (bg = t.background, edge = t.border) => div().flex_1().rounded(2).bg(bg).border_1().border_color(edge);
    const line = (w, c = t.dim) => div().h(3).w(w).flex_none().rounded(2).bg(c);
    const lines = (n, c) => col().gap(4).p(5).children([...Array(n)].map((_, i) => line(i % 2 ? 22 : 32, c)));
    const frame = (el) => el.size_full().rounded(6).overflow_hidden().border_1().border_color(t.border).bg(t.surface);
    if (name === "main")
      return frame(row()).bg(t.chrome)
        .child(col().w(36).child(lines(4)))
        .child(col().flex_1().min_w(0).pr(5).pb(6)
          .child(row().h(14).items_end().gap(4).pl(8)
            .child(div().w(24).h(10).rounded_t(3).bg(t.background))
            .child(line(14).self_center()))
          .child(row().flex_1().rounded(3).overflow_hidden().bg(t.background)
            .child(col().flex_1().border_r(1).border_color(t.border).child(lines(2)))
            .child(col().flex_1().child(lines(2)))));
    if (name === "terminals") {
      const card = () => col().flex_1().rounded(4).border_1().border_color("#2c2f34").bg("#17191c").child(row().h(7).px(3).items_center().border_b(1).border_color("#25282c").child(line(14, "#5d6168")));
      return frame(col())
        .bg("#131619")
        .p(4)
        .gap(4)
        .child(row().h(10).gap(3).p(1).rounded(4).bg("#1d1f22").child(div().w(30).rounded(3).bg("#34373c").border_1().border_color("#4a4d53")).child(div().w(30)))
        .child(row().flex_1().gap(4).child(card()).child(card()));
    }
    // A layout of the person's own: a plain frame.
    return frame(col()).child(row().h(11).border_b(1).border_color(t.border)).child(row().flex_1().p(4).child(term()));
  }

  pickerTile(t, selected) {
    return v_flex().gap(4).p(3).rounded(8).border_2()
      .border_color(selected ? t.accent : "#00000000")
      .cursor_pointer()
      .hover((s) => s.bg(t.hover));
  }

  layoutTitle(name) {
    return this.layoutTitles?.[name] || (Object.hasOwn(LOOKS, name) ? LOOKS[name] : name);
  }

  layoutThumbnail(t, name, height) {
    const preview = this.previews[name];
    return div().w_full().h(height).overflow_hidden()
      .child(preview ? image(preview).w_full().h(height).rounded(6).border_1().border_color(t.border) : this.preview(t, name));
  }

  layoutTile(t, name, selected, title) {
    return this.pickerTile(t, selected)
      .id(`st-l-${name}`)
      .role("button")
      .accessibility_label(selected ? `${title}, in use` : title)
      .tooltip(title)
      .on_click((_e, cx) => {
        run("layout.switch", { name });
        cx.notify();
      });
  }

  layoutPicker(t, cx) {
    const current = shared("layout") ?? "main";
    // Shipped looks in the welcome's order, then the person's own; new files show up by themselves.
    const shipped = Object.keys(LOOKS);
    const rank = (n) => (shipped.includes(n) ? shipped.indexOf(n) : shipped.length);
    const names = [...layouts()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const details = names.includes(current) ? names : [...names, current];
    if (details.join("\n") !== this.previewsOf) this.loadPreviews(details, cx);
    const others = names.filter((name) => name !== current);
    const title = layout()?.title?.trim() || this.layoutTitle(current);
    const options = this.layoutOptionRows(t);
    const active = h_flex().w_full().px(16).py(14).gap(16).items_center().flex_wrap()
      .child(this.layoutTile(t, current, true, title).w(162).max_w_full().child(this.layoutThumbnail(t, current, 86)))
      .child(v_flex().flex_grow(1).flex_basis(125).min_w(0).gap(5)
        .child(h_flex().items_center().flex_wrap().gap(8)
          .child(div().text_size(15).font_semibold().text_color(t.foreground).child(title))
          .child(div().px(7).py(2).rounded(6).bg(t.hover).text_size(11).font_medium().text_color(t.accent).child("In use")))
        .when(!options, (el) => el.child(div().text_size(12).text_color(t.muted).child("This layout has no options."))));
    return v_flex().w_full().gap(26)
      .child(this.group(t, "Layout", options ? [active, options] : [active]))
      .when(others.length > 0, (el) => el.child(v_flex().w_full()
        .child(this.heading(t, "Other layouts", others.length))
        .child(h_flex().w_full().flex_wrap().gap(6)
          .children(others.map((name) => {
            const title = this.layoutTitle(name);
            return this.layoutTile(t, name, false, title)
              .w(98)
              .max_w_full()
              .child(this.layoutThumbnail(t, name, 50))
              .child(div().w_full().truncate().text_size(12).text_color(t.muted).child(title));
          })))));
  }

  layoutOptionRows(t) {
    const shown = layout();
    const unavailable = unavailableLayoutOptions();
    const entries = Object.entries(shown?.options ?? {}).filter(([, option]) => option.kind === "switch" || option.kind === "choice");
    if (!entries.length) return null;

    const name = shared("layout");
    const title = shown.title?.trim() || this.layoutTitle(name);
    const active = layoutOptions();
    const change = (key, edit, cx) => this.change((p) => {
      const layouts = p.layouts;
      const previous = layouts && Object.hasOwn(layouts, name) ? layouts[name] : undefined;
      const ensureMap = (object, path) => {
        if (object !== undefined && (!object || typeof object !== "object" || Array.isArray(object)))
          throw new Error(`${path} must be an object`);
      };
      ensureMap(layouts, "layouts");
      ensureMap(previous, `layouts.${name}`);
      const saved = previous && Object.hasOwn(previous, key) ? previous[key] : undefined;
      p.layouts = { ...layouts, [name]: { ...previous, [key]: edit(saved) } };
    }, cx);

    return v_flex()
      .w_full()
      .child(h_flex().px(16).pt(10).gap(8).flex_wrap().items_center()
        .child(div().text_size(12).font_medium().text_color(t.muted).child(`${title} options`))
        .child(div().text_size(12).text_color(t.muted).child("Only affects this layout.")))
      .child(this.rows(t, entries.map(([key, option]) => {
        const id = `st-opt-${key}`;
        const value = Object.hasOwn(active, key) ? active[key] : option.default;
        const availability = Object.hasOwn(unavailable, key) ? unavailable[key] : null;
        const blocked = availability?.blocked ?? {};
        const missing = [...new Set(Object.values(blocked).flat())].join(", ");
        const description = [option.description, missing && `Requires mod: ${missing}.`].filter(Boolean).join(" ");
        const isSwitch = option.kind === "switch";
        const choose = (value, cx) => change(key, () => isSwitch ? value === "on" : value, cx);
        if (isSwitch && !availability) {
          const control = this.toggle(t, id, value, (_e, cx) => change(key, (saved) => !(typeof saved === "boolean" ? saved : option.default), cx));
          return this.row(t, option.label, description, control);
        }
        const choices = isSwitch ? [{ value: "off", label: "Off" }, { value: "on", label: "On" }] : option.choices;
        const control = this.layoutOptionPicker(t, id, choices, availability ? availability.active : value, choose, blocked);
        return this.row(t, option.label, description, control);
      })));
  }

  layoutOptionPicker(t, id, choices, selected, choose, blocked) {
    return h_flex()
      .max_w(256)
      .flex_wrap()
      .p(2)
      .gap(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .children(
        choices.map(({ value, label }, index) => {
          const enabled = !Object.hasOwn(blocked, value);
          return div()
            .id(`${id}-${index}`)
            .max_w(240)
            .truncate()
            .tooltip(label)
            .px(12)
            .py(4)
            .rounded(6)
            .text_size(13)
            .when(selected === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
            .when(selected !== value, (el) => el.text_color(enabled ? t.muted : t.dim))
            .when(enabled, (el) => el.cursor_pointer()
              .when(selected !== value, (el) => el.hover((s) => s.text_color(t.foreground)))
              .on_click((_e, cx) => choose(value, cx)))
            .child(label);
        }),
      );
  }

  segmented(t, id, options, current, select) {
    return h_flex()
      .p(2)
      .gap(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .children(
        options.map(([value, label]) =>
          div()
            .id(`${id}-${label}`)
            .px(12)
            .py(4)
            .rounded(6)
            .text_size(13)
            .cursor_pointer()
            .when(current === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
            .when(current !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_click((_e, cx) => select(value, cx))
            .child(label),
        ),
      );
  }

  appearancePicker(t, cx) {
    const now = this.person.appearance ?? null;
    return h_flex()
      .p(2)
      .gap(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .children(
        APPEARANCES.map(([value, label]) =>
          div()
            .id(`st-ap-${label}`)
            .px(12)
            .py(4)
            .rounded(6)
            .text_size(13)
            .cursor_pointer()
            .when(now === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
            .when(now !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_click((_e, cx) =>
              this.change((p) => {
                if (value === null) delete p.appearance;
                else p.appearance = value;
              }, cx),
            )
            .child(label),
        ),
      );
  }

  // A settings frame can't afford themes(): it resolves every palette into ~30 colors
  // each, which blows the script's render budget with hundreds of installed themes.
  // List the files once, then load only the two colors the visible rows draw.
  async loadThemes(cx) {
    try {
      const listing = await exec("ls", ["-1", `${appHome()}/themes`]);
      if (listing.code !== 0) return;
      this.themeNames = listing.stdout.split(/\r?\n/).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)).sort();
      this.filterThemes(cx);
      cx.notify();
    } catch (_) { /* no themes folder: the built-in presets still work */ }
  }

  loadThemeColors(names, cx) {
    const missing = names.filter((n) => !(n in this.themeColors));
    if (!missing.length) return;
    cx.spawn(async (cx) => {
      for (const name of missing) {
        try {
          const d = JSON.parse(await readTextFile(`${appHome()}/themes/${name}.json`));
          this.themeColors[name] = { background: d.background, accent: d.colors?.accent || d.ansi?.[4] || d.foreground };
        } catch (_) {
          this.themeColors[name] = null;
        }
      }
      cx.notify();
    });
  }

  // Filtering runs here, in event handlers — never in render: scanning hundreds of
  // installed theme names inside render blows the script's budget ("interrupted").
  filterThemes(cx) {
    const q = this.themeFilter.toLowerCase();
    const excluded = layouts();
    this.themeMatches = ["graphite", "ink", "moss", "paper", ...this.themeNames]
      .filter((n) => (n === shared("layout") || !excluded.includes(n)) && n.toLowerCase().includes(q));
    const s = settings();
    this.loadThemeColors([...this.themeMatches.slice(0, 12), s.theme_light, s.theme_dark].filter(Boolean), cx);
  }

  themePicker(t, light, cx) {
    const s = settings();
    const current = light ? s.theme_light : s.theme_dark;
    const which = light ? "light" : "dark";
    const open = this.themePicking[which];
    const labelOf = (name) => name.replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
    const matches = this.themeMatches;
    const fallback = { background: t.background, accent: t.accent };
    const item = (name) => ({ name, label: labelOf(name), colors: this.themeColors[name] || fallback });
    const shown = matches.slice(0, 12).map(item);
    const selected = current ? item(current) : null;
    const close = (cx) => {
      this.themePicking[which] = false;
      this.handle.focus();
      cx.notify();
    };
    const swatch = (colors) =>
      h_flex()
        .w(18)
        .h(10)
        .overflow_hidden()
        .rounded(3)
        .child(div().w(9).h(12).bg(colors.background))
        .child(div().w(9).h(12).bg(colors.accent));
    const label = selected?.label ?? current ?? "Theme";
    const trigger = h_flex()
      .id(`st-t-${which}`)
      .px(7)
      .py(3)
      .gap(7)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(open ? t.accent : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .on_click((_e, cx) => {
        this.themePicking[which] = !open;
        this.themeFilter = "";
        this.themeFilterInput.set_value("");
        if (!open) {
          this.themeFilterInput.focus();
          if (this.themeNames.length) this.filterThemes(cx);
          else cx.spawn(async (cx) => this.loadThemes(cx));
        }
        else this.handle.focus();
        cx.notify();
      })
      .when(Boolean(selected), (el) => el.child(swatch(selected.colors || fallback)))
      .child(div().text_size(13).text_color(t.foreground).child(label))
      .child(div().w(16).h(16).rounded(8).bg(t.hover).text_center().text_size(10).text_color(t.muted).child("⇅"));
    return Popup.new(`st-tp-${which}`, trigger).when(open, (el) => el.content(
      v_flex()
        .id(`st-theme-list-${which}`)
        .w(268)
        .on_mouse_down_out((_e, cx) => close(cx))
        .rounded(8)
        .border_1()
        .border_color(t.border)
        .bg(t.background)
        .on_scroll_wheel((_e, cx) => cx.stop_propagation())
        .child(
          h_flex()
            .px(12)
            .py(1)
            .gap(8)
            .items_center()
            .bg(t.surface)
            .border_b(1)
            .border_color(t.border)
            .child(svg("mods/workspace-chrome/search.svg").size(12).text_color(t.muted))
            .child(Input.new(this.themeFilterInput).h(28).text_color(t.foreground))
            .child(div().px(4).rounded(3).border_1().border_color(t.border).text_size(10).text_color(t.muted).child("Esc")),
        )
        .child(
          div()
            .id(`st-tl-${which}`)
            .h(340)
            .p(3)
            .overflow_y_scrollbar()
            .children(shown.map((item) => {
              const on = item.name === current;
              return h_flex()
                .id(`st-ti-${which}-${item.name}`)
                .h(35)
                .px(8)
                .gap(8)
                .items_center()
                .rounded(5)
                .cursor_pointer()
                .tooltip(item.label)
                .border_1()
                .border_color(on ? t.accent : t.background)
                .when(on, (e) => e.bg(t.selected))
                .when(!on, (e) => e.hover((s) => s.bg(t.hover)))
                .on_click((_e, cx) => {
                  run("app.theme", { name: item.name });
                  close(cx);
                })
                .when(on, (e) => e.child(div().w(10).text_size(11).text_color(t.accent).child("✓")))
                .child(swatch(item.colors))
                .child(div().truncate().text_size(13.5).font_medium().text_color(t.foreground).child(item.label));
            })),
        )
        .when(matches.length > shown.length, (e) =>
          e.child(div().px(12).py(6).text_size(11).text_color(t.muted).child("More results below")),
        ),
    ));
  }

  // The font in use, written in itself; a click opens the list.
  fontButton(t, which, family, def) {
    const open = this.picking === which;
    const trigger = div()
      .id(`st-f-${which}`)
      .w(200)
      .max_w_full()
      .px(12)
      .py(6)
      .rounded(7)
      .border_1()
      .border_color(open ? t.accent : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.picking = open ? null : which;
        this.filter = "";
        this.fontInput.set_value("");
        if (this.picking) this.fontInput.focus();
        else this.handle.focus();
        cx.notify();
      })
      .child(div().font_family(family).text_size(13.5).text_color(t.foreground).child(family));
    return Popup.new(`st-fp-${which}`, trigger)
      .when(open, (el) => el.content(this.fontList(t, which, def)));
  }

  fontList(t, which, def) {
    const q = this.filter.toLowerCase();
    const matches = fonts().filter((f) => f.toLowerCase().includes(q)).slice(0, 200);
    const choose = (name, cx) => {
      this.change((p) => {
        if (name === null) delete p[which];
        else p[which] = name;
      }, cx);
      this.picking = null;
      this.handle.focus();
      cx.notify();
    };
    const item = (id, label, family, onClick) =>
      div()
        .id(id)
        .px(10)
        .py(5)
        .rounded(6)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(onClick)
        .child(div().font_family(family).text_size(13.5).text_color(t.foreground).child(label));
    return v_flex()
      .id(`st-font-list-${which}`)
      .w(360)
      .on_mouse_down_out((_e, cx) => {
        this.picking = null;
        this.handle.focus();
        cx.notify();
      })
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      // Let the child's native scroll run before stopping the page's wheel event.
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .child(
        div()
          .px(12)
          .py(8)
          .border_b(1)
          .border_color(t.border)
          .text_size(13)
          .child(Input.new(this.fontInput).h(28).text_color(t.foreground)),
      )
      .child(
        div()
          .id(`st-fl-${which}`)
          .h(200)
          .p(4)
          .overflow_y_scrollbar()
          .when(!q, (el) => el.child(item(`st-fd-${which}`, `Default (${def})`, def, (_e, cx) => choose(null, cx))))
          .children(matches.map((f, i) => item(`st-fi-${which}-${i}`, f, f, (_e, cx) => choose(f, cx)))),
      );
  }

  look(t, cx) {
    const s = settings();
    const p = this.person;
    // Numbers come back from the host as 32-bit floats: 1.1 reads as 1.100000023841858.
    const same = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-4 : a === b);
    const own = (key, composed, def) => !same(p[key] ?? def, composed);
    const size = (key, value, d, cx) => this.change((q) => (q[key] = Math.max(8, Math.min(32, (q[key] ?? value) + d))), cx);
    const step = (key, value, d, lo, hi, cx) => this.change((q) => (q[key] = Math.round(Math.max(lo, Math.min(hi, (q[key] ?? value) + d)) * 100) / 100), cx);
    const fontRow = (which, sizeKey, title, family, def, sizeNow) =>
      this.row(
        t,
        title,
        own(which, family, def) ? "This layout sets its own; yours shows in the others." : null,
        h_flex()
          .max_w_full()
          .flex_wrap()
          .gap(8)
          .items_center()
          .child(this.fontButton(t, which, family, def))
          // The panels' text follows zoom: they size their rows to it.
          .when(Boolean(sizeKey), (el) => el.child(this.stepper(t, `st-${sizeKey}`, `${Math.round(sizeNow)}`, (_e, cx) => size(sizeKey, sizeNow, -1, cx), (_e, cx) => size(sizeKey, sizeNow, 1, cx)))),
      );
    const typography = [
      this.row(
        t,
        "Zoom",
        "Everything: terminals, panels, text.",
        h_flex()
          .gap(8)
          .items_center()
          .child(this.stepper(t, "st-zoom", `${Math.round(s.zoom * 100)}%`, () => run("app.zoom_out"), () => run("app.zoom_in")))
          .child(this.button(t, "st-zoom-reset", "Reset", () => run("app.zoom_reset"))),
      ),
      fontRow("font", "font_size", "Terminal font", s.font_family, DEFAULT_FONT, s.font_size),
      this.row(
        t,
        "Terminal font weight",
        own("font_weight", s.font_weight, 500) ? "This layout sets its own; yours shows in the others." : `Bold text is ${s.font_weight_bold ?? 700} (font_weight_bold in settings.json).`,
        this.stepper(t, "st-font_weight", `${s.font_weight}`, (_e, cx) => step("font_weight", s.font_weight, -100, 100, 900, cx), (_e, cx) => step("font_weight", s.font_weight, 100, 100, 900, cx)),
      ),
      ...[
        ["terminal_line_height", "Terminal line height", 0.8, 2, 0.1],
        ["terminal_cell_width", "Terminal cell width", 0.8, 2, 0.05],
        ["terminal_scroll_speed", "Terminal scroll speed", 0.1, 5, 0.1],
      ].map(([key, title, min, max, step]) => {
        const by = (d) => (_e, cx) => this.change((q) => (q[key] = Math.max(min, Math.min(max, Math.round(Math.round(((q[key] ?? s[key]) + d) / step) * step * 100) / 100))), cx);
        return this.row(
          t, title,
          own(key, s[key], 1) ? "This layout sets its own; yours shows in the others." : null,
          this.stepper(t, `st-${key}`, `${Math.round(s[key] * 100)}%`, by(-step), by(step)),
        );
      }),
      fontRow("ui_font", null, "Interface font", s.ui_font_family, DEFAULT_UI_FONT),
    ];
    return v_flex()
      .w_full()
      .gap(26)
      .child(this.layoutPicker(t, cx))
      .child(this.group(t, "Theme", [
        this.row(t, "Appearance", "Light or dark, or as your system is now.", this.appearancePicker(t, cx)),
        this.row(t, "Dark", null, this.themePicker(t, false, cx)),
        this.row(t, "Light", null, this.themePicker(t, true, cx)),
      ], "For the layout you're in: each layout keeps its own light and dark theme."))
      .child(this.group(t, "Size and fonts", typography));
  }

  keyboard(t) {
    const choices = [
      ["auto", "Automatic (Alt on US keyboards)"],
      ["on", "Alt"],
      ["off", "Types characters"],
      ["left", "Left Option is Alt"],
      ["right", "Right Option is Alt"],
    ];
    const rows = choices.map(([value, label], i) => {
      const on = (this.person.option_as_alt ?? "auto") === value;
      return h_flex()
        .id(`st-option-${value}`)
        .gap(10)
        .min_h(52)
        .px(16)
        .py(12)
        .items_center()
        .when(i === 0, (el) => el.rounded_t(10))
        .when(i === choices.length - 1, (el) => el.rounded_b(10))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.change((p) => { p.option_as_alt = value; }, cx))
        .child(div().text_color(on ? t.accent : t.muted).child(on ? "◉" : "○"))
        .child(div().text_size(13.5).text_color(t.foreground).child(label));
    });
    return this.group(t, "Option key", rows, "Use Option for terminal shortcuts or to type accents and special characters.");
  }

  async loadAgents() {
    if (this.checkingAgents) return;
    this.checkingAgents = true;
    try {
      this.agentList = await localAgentInventory();
    } catch {
      this.agentList = null;
    } finally {
      this.checkingAgents = false;
    }
  }

  agents(t) {
    const list = this.agentList;
    const summary = this.checkingAgents || list === undefined ? "Verificando…"
      : list === null ? "Falha ao verificar as CLIs."
      : `${list.filter(a => a.path).length} de ${list.length} CLIs encontradas`;
    const refresh = this.button(t, "st-agents-refresh", "Atualizar", (_e, cx) => {
      cx.spawn(async (cx) => { await this.loadAgents(); cx.notify(); });
      cx.notify();
    });
    return this.group(t, "Agentes e ferramentas", [
      this.row(t, "Neste computador", summary, refresh),
      ...(list || []).map(a => this.row(t, a.name || a.key, a.path || a.run[0],
        div().text_size(12).text_color(a.path ? t.foreground : t.muted).child(a.path ? "Encontrada" : "Não encontrada"))),
    ], "Busca local no PATH do aplicativo e nos caminhos absolutos do catálogo. Nenhuma CLI é executada.");
  }

  // Machines -------------------------------------------------------------

  async loadMachines() {
    if (this.machineLoading) return;
    this.machineLoading = true;
    if (window()?.platform === "windows") {
      try {
        const w = await exec("wsl.exe", ["--list", "--quiet"]);
        if (w.code !== 0) throw new Error(w.stderr || w.stdout || `wsl.exe exited with ${w.code}`);
        this.wslListError = null;
        this.wslDistros = w.stdout
          .split(/\r?\n/)
          .map((s) => s.replace(/\0/g, "").trim())
          .filter((s, i, all) => s && !["docker-desktop", "docker-desktop-data"].includes(s.toLowerCase()) && all.findIndex((d) => d.toLowerCase() === s.toLowerCase()) === i);
      } catch (e) { this.wslListError = `Couldn't list WSL distros: ${String(e)}`; }
    }
    try {
      const r = await hc(["machine", "ls", "--json"]);
      if (r.code !== 0) throw new Error(r.stderr || r.stdout || "Couldn't read machines.");
      const list = JSON.parse(r.stdout).machines;
      if (!Array.isArray(list)) throw new Error("Couldn't read machines.");
      this.machineList = list.filter((m) => !m.temporary);
      this.machineError = null;
    } catch (e) {
      this.machineError = String(e);
    } finally {
      this.machineLoading = false;
    }
  }

  machineAction(machine, action, cx, name) {
    if (this.machineBusy[machine]) return;
    if (action === "rename" && (!name?.trim() || name.trim() === machine)) return;
    this.machineBusy[machine] = action;
    delete this.machineResults[machine];
    this.machineEdit = null;
    this.handle.focus();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = ["machine", action, machine];
        if (action === "rename") args.push(name.trim());
        const r = await hc(args);
        let payload = null;
        try { payload = JSON.parse(r.stdout || r.stderr); } catch {}
        if (r.code !== 0) throw new Error(payload?.error?.message || (r.stderr || r.stdout || "It didn't work.").trim());
        const message = action === "update"
          ? `Updated ${machine}${payload?.version ? ` to hc ${payload.version}` : ""}; its terminals kept running.`
          : action === "rename" ? `Renamed ${machine} to ${name.trim()}.` : `Removed ${machine}; its terminals keep running there.`;
        if (action === "update") this.machineResults[machine] = { message, ok: true };
        else this.machineNotice = message;
      } catch (e) {
        this.machineResults[machine] = { message: String(e), ok: false };
      } finally {
        delete this.machineBusy[machine];
      }
      await this.loadMachines();
      cx.notify();
    });
  }

  olderCore(remote, local) {
    const parse = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+.*)?$/.exec(v ?? "");
    const a = parse(remote), b = parse(local);
    if (!a || !b) return false;
    for (let i = 1; i <= 3; i++) {
      if (+a[i] !== +b[i]) return +a[i] < +b[i];
    }
    if (!a[4] || !b[4]) return Boolean(a[4] && !b[4]);
    const x = a[4].split("."), y = b[4].split(".");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      if (x[i] === undefined || y[i] === undefined) return x[i] === undefined;
      const xn = /^\d+$/.test(x[i]), yn = /^\d+$/.test(y[i]);
      return xn && yn ? +x[i] < +y[i] : xn !== yn ? xn : x[i] < y[i];
    }
    return false;
  }

  machineRow(t, m, localVersion) {
    const busy = this.machineBusy[m.name];
    const edit = this.machineEdit?.machine === m.name ? this.machineEdit : null;
    const state = String(m.state ?? "unknown").replace(/[_-]/g, " ");
    const color = ["connected", "online"].includes(m.state) ? t.ansi2 : ["connecting", "reconnecting"].includes(m.state) ? t.working : t.blocked;
    const result = this.machineResults[m.name];
    const controls = h_flex().max_w_full().flex_wrap().gap(6).items_center();
    if (busy) controls.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child(div().text_size(12).text_color(t.muted).child(busy === "update" ? "Updating…" : busy === "rename" ? "Renaming…" : "Removing…"));
    else {
      if (this.olderCore(m.version, localVersion)) controls.child(this.button(t, `st-m-update-${m.name}`, "Update", (_e, cx) => this.machineAction(m.name, "update", cx)));
      for (const [action, label] of [["rename", "Rename"], ["rm", "Remove"]]) {
        controls.child(this.button(t, `st-m-${action}-${m.name}`, label, (_e, cx) => {
          this.machineEdit = { machine: m.name, action, name: m.name };
          if (action === "rename") {
            this.renameInput.set_value(m.name);
            this.renameInput.set_selected_range({ start: 0, end: encodeURIComponent(m.name).replace(/%[0-9A-F]{2}/g, "_").length });
            this.renameFocused = true;
            this.renameInput.focus();
          }
          cx.notify();
        }));
      }
    }
    const row = v_flex().w_full().min_h(52).px(16).py(12).gap(8)
      .child(h_flex().gap(10).items_center().flex_wrap()
        .child(div().w(7).h(7).flex_none().rounded(4).bg(color))
        .child(v_flex().flex_grow(1).flex_basis(130).min_w(0).gap(3)
          .child(div().text_size(13.5).text_color(t.foreground).child(m.name))
          .child(div().text_size(12).line_height("17px").text_color(t.muted).child(`${m.target ?? ""} · ${state} · ${m.version ? `hc ${m.version}` : "hc version unknown"}`)))
        .when(m.keeps_running_after_logout === false, el => el.child(div().id(`st-m-logout-${m.name}`)
          .text_color(t.blocked).cursor_pointer().tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click(() => run("mod.open", { name: "machine-add" })).child("⚠")))
        .child(controls.flex_none()));
    if (m.state === "needs_login") {
      const command = `hc machine login ${m.name}`;
      row.child(v_flex().gap(5)
        .child(div().text_size(12.5).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(command))
          .child(this.button(t, `st-m-login-copy-${m.name}`, this.copiedLogin === command ? "Copied" : "Copy", (_e, cx) => {
            cx.write_to_clipboard(command);
            this.copiedLogin = command;
            cx.notify();
          }))));
    }
    if (busy === "update") row.child(div().text_size(12.5).text_color(t.dim).child("Copying this computer's herdr-core. Its terminals keep running."));
    if (edit && !busy) {
      const cancel = this.button(t, `st-m-cancel-${m.name}`, "Cancel", (_e, cx) => { this.machineEdit = null; this.handle.focus(); cx.notify(); });
      if (edit.action === "rm") row.child(v_flex().gap(8)
        .child(div().text_size(12.5).text_color(t.muted).child(`Remove ${m.name}? Its terminals keep running there.`))
        .child(h_flex().gap(6).child(cancel).child(this.button(t, `st-m-confirm-${m.name}`, "Remove machine", (_e, cx) => this.machineAction(m.name, "rm", cx)))));
      else row.child(v_flex().gap(6)
        .child(div().text_size(12).text_color(t.dim).child("New name (addresses using the old name stop working)"))
        .child(h_flex().gap(6).items_center()
          .child(Input.new(this.renameInput).flex_1().min_w(0).h(32).px(10).rounded(7).border_1().border_color(this.renameFocused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground))
          .child(cancel).child(this.button(t, `st-m-save-${m.name}`, "Save", (_e, cx) => this.machineAction(m.name, "rename", cx, edit.name)))));
    }
    if (result) row.child(div().text_size(12.5).text_color(result.ok ? t.ansi2 : t.blocked).child(result.message));
    return row;
  }

  selectWsl(value, cx) {
    const now = this.person.wsl ?? null;
    this.picking = null;
    this.handle.focus();
    if (now === value) {
      cx.notify();
      return;
    }
    // Saved at once: the next start applies it, and Setup installs hc or offers a retry there.
    this.change((p) => {
      if (value === null) delete p.wsl;
      else p.wsl = value;
    }, cx);
  }

  wslButton(t) {
    const open = this.picking === "wsl";
    const label = this.person.wsl ? `${this.person.wsl} (WSL)` : "Windows";
    const trigger = h_flex()
      .id("st-wsl-button")
      .min_w(140)
      .px(12)
      .py(5)
      .gap(8)
      .items_center()
      .justify_between()
      .rounded(7)
      .border_1()
      .border_color(open ? t.accent : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .child(div().text_size(13).text_color(t.foreground).child(label))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).text_color(t.muted));
    trigger.on_click((_e, cx) => {
      this.picking = open ? null : "wsl";
      if (open) this.handle.focus();
      cx.notify();
    });
    return Popup.new("st-wsl-popover", trigger)
      .when(open, (el) => el.content(this.wslList(t)));
  }

  wslList(t) {
    const now = this.person.wsl ?? null;
    const distros = [...this.wslDistros];
    if (now && !distros.includes(now)) distros.unshift(now);
    const choices = [[null, "Windows"], ...distros.map((d) => [d, `${d} (WSL)`])];
    return v_flex()
      .id("st-wsl-list")
      .min_w(140)
      .mt(4)
      .p(4)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .shadow_md()
      .children(
        choices.map(([value, label]) => {
          const on = now === value;
          return h_flex()
            .id(`st-wsl-${value ?? "windows"}`)
            .px(10)
            .py(6)
            .gap(12)
            .items_center()
            .justify_between()
            .rounded(6)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.selectWsl(value, cx))
            .child(div().text_size(13).text_color(on ? t.foreground : t.muted).child(label))
            .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(12).text_color(t.accent)));
        }),
      );
  }

  machines(t) {
    const version = updates().core.version;
    const activeWsl = settings()?.wsl ?? null;
    const selectedWsl = this.person.wsl ?? null;
    const hasWsl = window()?.platform === "windows" && (this.wslDistros.length > 0 || Boolean(selectedWsl) || Boolean(activeWsl));
    const connected = Boolean(version);
    const pendingRestart = hasWsl && selectedWsl !== activeWsl;
    const localAbout = `${activeWsl ? `WSL (${activeWsl}) · ` : ""}${connected || !hasWsl ? "Connected · " : ""}${version ? `hc ${version}` : "hc version unknown"}${pendingRestart ? ` · Restart to switch to ${selectedWsl ?? "Windows"}` : ""}`;
    const restartBtn = div()
      .id("st-wsl-restart")
      .px(12)
      .py(5)
      .rounded(7)
      .cursor_pointer()
      .bg(t.accent)
      .text_color(t.accent_foreground)
      .text_size(13)
      .font_semibold()
      .hover((s) => s.opacity(0.9))
      .on_click(() => run("app.restart"))
      .child("Restart");
    const statusDot = div().w(7).h(7).rounded(4).bg(t.ansi2);
    const localControl = hasWsl
      ? h_flex()
          .gap(8)
          .items_center()
          .child(this.wslButton(t))
          .when(pendingRestart, (el) => el.child(restartBtn))
          .when(connected, (el) => el.child(statusDot))
      : statusDot;
    const rows = [
      this.row(t, "This computer", localAbout, localControl).id("st-local-machine"),
      ...(hasWsl && this.wslListError ? [this.row(t, "WSL", this.wslListError, div())] : []),
      ...(this.machineList ?? []).map((m) => this.machineRow(t, m, version)),
    ];
    const footer = v_flex().w_full().min_h(52).px(16).py(12).gap(8).justify_center()
      .when(this.machineList === null && !this.machineError, (el) => el.child(h_flex().gap(8).items_center().child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child(div().text_size(12).text_color(t.muted).child("Reading machines…"))))
      .when(this.machineList?.length === 0, (el) => el.child(div().text_size(12).text_color(t.muted).child("No other machines yet.")))
      .when(Boolean(this.machineError), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.machineError)))
      .when(Boolean(this.machineNotice), (el) => el.child(div().text_size(12).text_color(t.ansi2).child(this.machineNotice)))
      .child(h_flex().child(this.button(t, "st-m-add", "Add a machine", () => run("mod.open", { name: "machine-add" }))));
    return this.group(t, "Machines", [...rows, footer], "Your computers, reached over ssh. Their terminals keep running when you disconnect.");
  }

  // Integrações ----------------------------------------------------------

  openExternalUrl(url) {
    const plat = window()?.platform;
    const cmd = plat === "macos" ? "open" : plat === "windows" ? "cmd" : "xdg-open";
    const args = plat === "windows" ? ["/c", "start", "", url] : [url];
    exec(cmd, args).catch(() => null);
  }

  integrationPath(id) {
    return `${appHome()}/integrations/${id}.json`;
  }

  async loadFormProviders() {
    await Promise.all(
      FORM_PROVIDERS.map(async (p) => {
        try {
          const raw = await readTextFile(this.integrationPath(p.id));
          this.intRaw[p.id] = raw;
          this.intData[p.id] = raw ? (JSON.parse(raw) ?? {}) : {};
        } catch {
          this.intRaw[p.id] = null;
          this.intData[p.id] = {};
        }
      }),
    );
  }

  async loadGitLab() {
    if (this.glabLoading) return;
    this.glabLoading = true;
    try {
      const ver = await exec("glab", ["--version"]);
      if (ver.code !== 0) {
        this.glab = { status: "not-installed", user: null, detail: null };
        return;
      }
      const auth = await exec("glab", ["auth", "status"]);
      const out = `${auth.stdout ?? ""}\n${auth.stderr ?? ""}`;
      if (auth.code === 0) {
        const m = out.match(/Logged in to [^\s]+ as ([^\s(]+)/i);
        this.glab = { status: "connected", user: m ? m[1] : null, detail: null };
      } else {
        const loggedOut = /not logged|no token|no accounts/i.test(out);
        this.glab = loggedOut
          ? { status: "not-authenticated", user: null, detail: null }
          : { status: "error", user: null, detail: "A GitLab CLI não conseguiu verificar a sessão." };
      }
    } catch {
      this.glab = { status: "not-installed", user: null, detail: null };
    } finally {
      this.glabLoading = false;
    }
  }

  async loadIntegrations() {
    await Promise.all([this.loadGitHub(), this.loadGitLab(), this.loadFormProviders()]);
  }

  async loadGitHub() {
    if (this.ghLoading) return;
    this.ghLoading = true;
    try {
      const ver = await exec("gh", ["--version"]);
      if (ver.code !== 0) {
        const err = `${ver.stderr ?? ""}\n${ver.stdout ?? ""}`.trim();
        const brokenShim = /mise/i.test(err);
        this.gh = {
          status: "not-installed",
          user: null,
          detail: brokenShim ? "Shim do gh no mise sem binário instalado." : null,
          brokenShim,
        };
        return;
      }
      const auth = await exec("gh", ["auth", "status", "-h", "github.com"]);
      if (auth.code === 0) {
        const api = await exec("gh", ["api", "user", "--jq", ".login"]);
        const user = api.code === 0 ? api.stdout?.trim() : "";
        if (user) {
          this.gh = { status: "connected", user, detail: null, brokenShim: false };
        } else {
          this.gh = {
            status: "error",
            user: null,
            detail: "Não foi possível confirmar a sessão pela API do GitHub. Verifique a conexão e tente novamente.",
            brokenShim: false,
          };
        }
      } else {
        const output = `${auth.stdout ?? ""}\n${auth.stderr ?? ""}`;
        const loggedOut = /not logged (?:in|into)|not authenticated|no valid auth/i.test(output);
        this.gh = loggedOut
          ? { status: "not-authenticated", user: null, detail: null, brokenShim: false }
          : { status: "error", user: null, detail: "A GitHub CLI não conseguiu verificar a sessão.", brokenShim: false };
      }
    } catch {
      this.gh = { status: "not-installed", user: null, detail: null, brokenShim: false };
    } finally {
      this.ghLoading = false;
    }
  }

  connectGitLab(cx) {
    this.glabConnecting = true;
    this.glabConnectingSince = Date.now();
    this.glabNotice = "Abrindo terminal para autenticar no GitLab...";
    cx.notify();
    run("tab.new", { name: "GitLab Login", argv: ["glab", "auth", "login"], focus: true });
  }

  disconnectGitLab(cx) {
    if (this.glabDisconnecting) return;
    this.glabDisconnecting = true;
    this.glabDisconnectingSince = Date.now();
    this.glabNotice = "Confirme a desconexão no terminal. A tela será atualizada quando o estado mudar.";
    cx.notify();
    try {
      run("tab.new", { name: "GitLab Logout", argv: ["glab", "auth", "logout"], focus: true });
    } catch (err) {
      this.glabDisconnecting = false;
      this.glabDisconnectingSince = null;
      this.glabNotice = String(err);
    }
  }

  isProviderConfigured(p) {
    const d = this.intData[p.id] ?? {};
    return p.fields.every((f) => f.optional || (typeof d[f.key] === "string" && d[f.key].trim().length > 0));
  }

  openProviderEdit(p, cx) {
    if (this.intEditing === p.id) {
      this.intEditing = null;
      this.handle.focus();
      cx.notify();
      return;
    }
    const d = this.intData[p.id] ?? {};
    for (const f of p.fields) {
      this.intInputs[p.id][f.key].set_value(typeof d[f.key] === "string" ? d[f.key] : "");
    }
    this.intEditing = p.id;
    this.intNotice[p.id] = null;
    if (p.fields[0]) this.intInputs[p.id][p.fields[0].key].focus();
    cx.notify();
  }

  async writeIntegrationFile(id, data) {
    const dir = `${appHome()}/integrations`;
    const path = this.integrationPath(id);
    if (window()?.platform === "windows") {
      await exec("cmd", ["/c", "if", "not", "exist", dir, "mkdir", dir]).catch(() => null);
    } else {
      await exec("mkdir", ["-p", dir]).catch(() => null);
    }
    const text = JSON.stringify(data, null, 2) + "\n";
    await writeTextFile(path, text, this.intRaw[id] ?? null);
    this.intRaw[id] = text;
    if (window()?.platform !== "windows") {
      await exec("chmod", ["600", path]).catch(() => null);
    }
  }

  async saveProvider(p, cx) {
    const next = {};
    for (const f of p.fields) {
      const val = this.intInputs[p.id][f.key].value().trim();
      if (!f.optional && !val) {
        this.intNotice[p.id] = `Preencha o campo obrigatório: ${f.label}.`;
        cx.notify();
        return;
      }
      if (val) next[f.key] = val;
    }
    try {
      await this.writeIntegrationFile(p.id, next);
      this.intData[p.id] = next;
      this.intEditing = null;
      this.intNotice[p.id] = "Credenciais salvas.";
      this.handle.focus();
      cx.notify();
      if (p.testCmd) await this.testProvider(p, cx);
    } catch (err) {
      this.intNotice[p.id] = `Erro ao salvar: ${err?.message ?? err}`;
      cx.notify();
    }
  }

  async clearProvider(p, cx) {
    try {
      await this.writeIntegrationFile(p.id, {});
      this.intData[p.id] = {};
      this.intTestResult[p.id] = null;
      this.intEditing = null;
      for (const f of p.fields) this.intInputs[p.id][f.key].set_value("");
      this.intNotice[p.id] = "Credenciais removidas.";
    } catch (err) {
      this.intNotice[p.id] = `Erro ao remover: ${err?.message ?? err}`;
    }
    cx.notify();
  }

  async testProvider(p, cx) {
    if (!p.testCmd || this.intTesting[p.id]) return;
    this.intTesting[p.id] = true;
    this.intNotice[p.id] = "Testando conexão\u2026";
    cx.notify();
    try {
      const res = await exec(p.testCmd[0], p.testCmd.slice(1));
      const out = `${res.stdout ?? ""}`.trim();
      let parsed = null;
      try { parsed = out ? JSON.parse(out) : null; } catch { parsed = null; }
      if (res.code === 0 && parsed?.configured) {
        this.intTestResult[p.id] = { ok: true, account: parsed.account ?? null };
        this.intNotice[p.id] = parsed.account ? `Conexão OK · ${parsed.account}` : "Conexão OK.";
      } else {
        const errMsg = parsed?.error || `${res.stderr ?? ""}`.trim() || out || "Falha ao testar conexão.";
        this.intTestResult[p.id] = { ok: false, account: null };
        this.intNotice[p.id] = errMsg;
      }
    } catch (err) {
      this.intTestResult[p.id] = { ok: false, account: null };
      this.intNotice[p.id] = `Erro ao executar ${p.testCmd[0]}: ${err?.message ?? err}`;
    } finally {
      this.intTesting[p.id] = false;
      cx.notify();
    }
  }

  connectGitHub(cx) {
    this.ghConnecting = true;
    this.ghConnectingSince = Date.now();
    this.ghNotice = "Abrindo terminal para autenticar no GitHub...";
    cx.notify();
    run("tab.new", { name: "GitHub Login", argv: ["gh", "auth", "login", "--web"], focus: true });
  }

  installGitHubCli(cx) {
    if (window()?.platform === "windows") {
      this.openExternalUrl("https://cli.github.com");
      return;
    }
    this.ghNotice = "O terminal vai alterar a configuração global do mise. Depois, verifique e conecte.";
    cx.notify();
    run("tab.new", { name: "Install GitHub CLI", argv: ["mise", "use", "-g", "gh"], focus: true });
  }

  disconnectGitHub(cx) {
    if (this.ghDisconnecting) return;
    this.ghDisconnecting = true;
    this.ghDisconnectingSince = Date.now();
    this.ghNotice = "Confirme a desconexão no terminal. A tela será atualizada quando o estado mudar.";
    cx.notify();
    try {
      run("tab.new", {
        name: "GitHub Logout",
        argv: ["gh", "auth", "logout", "-h", "github.com"],
        focus: true,
      });
    } catch (err) {
      this.ghDisconnecting = false;
      this.ghDisconnectingSince = null;
      this.ghNotice = String(err);
    }
  }

  accentButton(t, id, label, onClick) {
    return div()
      .id(id)
      .px(12)
      .py(5)
      .rounded(7)
      .bg(t.accent)
      .cursor_pointer()
      .text_size(13)
      .font_medium()
      .text_color(t.accent_foreground)
      .hover((s) => s.opacity(0.9))
      .on_click(onClick)
      .child(label);
  }

  providerHeader(t, { icon, title, desc, statusText, statusColor, connected, actions }) {
    return h_flex()
      .w_full()
      .px(16)
      .py(14)
      .gap(12)
      .items_center()
      .flex_wrap()
      .child(
        h_flex()
          .flex_grow(1)
          .flex_basis(180)
          .min_w(0)
          .gap(12)
          .items_center()
          .child(
            div()
              .w(34)
              .h(34)
              .rounded(8)
              .border_1()
              .border_color(t.border)
              .bg(t.raised)
              .flex()
              .items_center()
              .justify_center()
              .flex_none()
              .child(svg(I(icon || "plug")).size(17).text_color(t.foreground)),
          )
          .child(
            v_flex()
              .min_w(0)
              .gap(3)
              .child(
                h_flex()
                  .gap(8)
                  .items_center()
                  .flex_wrap()
                  .child(div().text_size(13.5).font_medium().text_color(t.foreground).child(title))
                  .child(
                    div()
                      .px(7)
                      .py(2)
                      .rounded(5)
                      .bg(t.raised)
                      .border_1()
                      .border_color(connected ? t.ansi2 : t.border)
                      .text_size(11)
                      .text_color(statusColor)
                      .child(statusText),
                  ),
              )
              .child(div().text_size(12).line_height("17px").text_color(t.muted).child(desc)),
          ),
      )
      .child(div().flex_none().max_w_full().child(actions));
  }

  cliProviderRows(t, cfg) {
    const { prefix, icon, title, desc, state, loading, disconnecting, notice, cliCmd, installUrl, installLabel, onConnect, onDisconnect, onInstallBroken } = cfg;
    const connected = state.status === "connected";
    const checking = state.status === "checking";
    const statusText = checking
      ? "Verificando\u2026"
      : connected
        ? (state.user ? `Conectado · @${state.user}` : "Conectado")
        : state.status === "error"
          ? "Não foi possível verificar"
        : state.status === "not-installed"
          ? "Não instalado"
          : "Não autenticado";
    const statusColor = connected ? t.ansi2 : checking ? t.muted : t.dim;

    const recheckBtn = () => this.button(t, `st-${prefix}-recheck`, loading ? "Verificando\u2026" : "Verificar", (_e, cx) => {
      cx.spawn(async (cx) => { await this.loadIntegrations(); cx.notify(); });
    });

    const actions = h_flex().gap(8).items_center().flex_wrap();
    if (connected) {
      actions
        .child(recheckBtn())
        .child(this.button(t, `st-${prefix}-disconnect`, disconnecting ? "Saindo\u2026" : "Desconectar", onDisconnect));
    } else if (state.status === "not-installed") {
      if (state.brokenShim && onInstallBroken) {
        actions.child(this.accentButton(t, `st-${prefix}-connect`, `Instalar ${cliCmd} globalmente`, onInstallBroken));
      } else {
        actions.child(this.accentButton(t, `st-${prefix}-install`, installLabel, () => this.openExternalUrl(installUrl)));
      }
      actions.child(recheckBtn());
    } else if (state.status === "error") {
      actions.child(recheckBtn());
    } else if (!checking) {
      actions
        .child(this.accentButton(t, `st-${prefix}-connect`, `Conectar ao ${title}`, onConnect))
        .child(recheckBtn());
    }

    const header = this.providerHeader(t, { icon, title, desc, statusText, statusColor, connected, actions });
    const rows = [header];

    if (!checking && !connected) {
      const msg = state.status === "not-installed"
        ? (state.detail
            ? `${state.detail} Instale via configuração global do mise (todos os projetos que usam essa configuração); depois clique em Verificar e Conectar.`
            : `Instale a CLI do ${title} (${cliCmd}) para habilitar pull requests e checks.`)
        : (state.detail || `A CLI ${cliCmd} está instalada, mas sem autenticação. Clique em "Conectar ao ${title}" ou execute no terminal:`);
      rows.push(
        v_flex()
          .px(16)
          .py(12)
          .gap(8)
          .child(div().text_size(12).line_height("17px").text_color(t.muted).child(msg))
          .when(state.status === "not-authenticated", (el) =>
            el.child(
              div()
                .px(10)
                .py(7)
                .rounded(7)
                .bg(t.raised)
                .border_1()
                .border_color(t.border)
                .text_size(12)
                .text_color(t.foreground)
                .child(`${cliCmd} auth login`),
            ),
          )
          .when(Boolean(notice), (el) =>
            el.child(div().text_size(12).text_color(t.accent).child(notice)),
          ),
      );
    } else if (notice) {
      rows.push(v_flex().px(16).py(8).child(div().text_size(12).text_color(t.muted).child(notice)));
    }
    return rows;
  }

  formProviderRows(t, p) {
    const d = this.intData[p.id] ?? {};
    const configured = this.isProviderConfigured(p);
    const editing = this.intEditing === p.id;
    const testing = Boolean(this.intTesting[p.id]);
    const testRes = this.intTestResult[p.id];
    const notice = this.intNotice[p.id];
    const summaryText = configured ? p.summary(d, testRes) : null;
    const statusText = testRes?.ok
      ? (summaryText ? `Conectado · ${summaryText}` : "Conectado")
      : configured
        ? (summaryText ? `Configurado · ${summaryText}` : "Configurado")
        : "Não configurado";
    const statusColor = (testRes?.ok || configured) ? t.ansi2 : t.dim;

    const actions = h_flex().gap(8).items_center().flex_wrap();
    if (p.testCmd && configured) {
      actions.child(this.button(t, `st-${p.id}-test`, testing ? "Testando\u2026" : "Testar", (_e, cx) => {
        cx.spawn(async (cx) => { await this.testProvider(p, cx); });
      }));
    }
    actions.child(
      (configured ? this.button : this.accentButton).call(
        this,
        t,
        `st-${p.id}-edit`,
        editing ? "Fechar" : (configured ? "Editar" : "Configurar"),
        (_e, cx) => this.openProviderEdit(p, cx),
      ),
    );
    if (configured) {
      actions.child(this.button(t, `st-${p.id}-clear`, "Desconectar", (_e, cx) => {
        cx.spawn(async (cx) => { await this.clearProvider(p, cx); });
      }));
    }

    const rows = [
      this.providerHeader(t, {
        icon: "plug",
        title: p.title,
        desc: p.desc,
        statusText,
        statusColor,
        connected: configured || Boolean(testRes?.ok),
        actions,
      }),
    ];

    if (editing) {
      const form = v_flex().px(16).py(12).gap(10);
      for (const f of p.fields) {
        const focusKey = `${p.id}:${f.key}`;
        form.child(
          v_flex()
            .gap(4)
            .child(div().text_size(12).text_color(t.muted).child(f.label))
            .child(
              Input.new(this.intInputs[p.id][f.key])
                .w_full()
                .h(32)
                .px(10)
                .rounded(7)
                .border_1()
                .border_color(this.intFocused === focusKey ? t.accent : t.input)
                .bg(t.background)
                .text_size(13)
                .text_color(t.foreground),
            ),
        );
      }
      form.child(
        h_flex()
          .gap(8)
          .pt(2)
          .child(this.accentButton(t, `st-${p.id}-save`, "Salvar", (_e, cx) => {
            cx.spawn(async (cx) => { await this.saveProvider(p, cx); });
          }))
          .child(this.button(t, `st-${p.id}-cancel`, "Cancelar", (_e, cx) => {
            this.intEditing = null;
            this.handle.focus();
            cx.notify();
          })),
      );
      if (notice) {
        form.child(div().text_size(12).text_color(testRes?.ok === false ? t.ansi1 : t.accent).child(notice));
      }
      rows.push(form);
    } else if (notice) {
      rows.push(
        v_flex()
          .px(16)
          .py(8)
          .child(div().text_size(12).text_color(testRes?.ok === false ? t.ansi1 : t.muted).child(notice)),
      );
    }
    return rows;
  }

  integrations(t) {
    const ghRows = this.cliProviderRows(t, {
      prefix: "gh",
      icon: "github",
      title: "GitHub",
      desc: "Pull requests, issues e checks via CLI gh.",
      state: this.gh,
      loading: this.ghLoading,
      disconnecting: this.ghDisconnecting,
      notice: this.ghNotice,
      cliCmd: "gh",
      installUrl: "https://cli.github.com",
      installLabel: "Instalar GitHub CLI",
      onConnect: (_e, cx) => this.connectGitHub(cx),
      onDisconnect: (_e, cx) => this.disconnectGitHub(cx),
      onInstallBroken: (_e, cx) => this.installGitHubCli(cx),
    });

    const glabRows = this.cliProviderRows(t, {
      prefix: "glab",
      icon: "plug",
      title: "GitLab",
      desc: "Merge requests e pipelines via CLI glab.",
      state: this.glab,
      loading: this.glabLoading,
      disconnecting: this.glabDisconnecting,
      notice: this.glabNotice,
      cliCmd: "glab",
      installUrl: "https://gitlab.com/gitlab-org/cli",
      installLabel: "Instalar GitLab CLI",
      onConnect: (_e, cx) => this.connectGitLab(cx),
      onDisconnect: (_e, cx) => this.disconnectGitLab(cx),
    });

    const reviewFormRows = FORM_PROVIDERS.filter((p) => p.group === "review").flatMap((p) => this.formProviderRows(t, p));
    const taskRows = FORM_PROVIDERS.filter((p) => p.group === "task").flatMap((p) => this.formProviderRows(t, p));

    return v_flex()
      .gap(26)
      .child(
        this.group(
          t,
          "Provedores de revisão",
          [...ghRows, ...glabRows, ...reviewFormRows],
          "Conecte hosts de código para pull requests, merge requests e verificações usados em Tarefas e pelos agentes.",
        ),
      )
      .child(
        this.group(
          t,
          "Provedores de tarefas",
          taskRows,
          "Conecte Linear e Jira para consultar issues, atualizar status e vincular PRs pelas skills e agentes.",
        ),
      );
  }

  // Mobile ---------------------------------------------------------------

  clearMobileState() {
    this.mobileEpoch = (this.mobileEpoch || 0) + 1;
    this.mobileStatus = null;
    this.mobileInvite = null;
    this.mobileInviteState = null;
    this.mobileError = null;
    this.mobileConfirmRevoke = null;
    this.mobileConfigFingerprint = null;
  }

  async loadMobile() {
    if (this.mobileLoading || this.mobilePairing || this.mobileRevoking) return;
    const cfg = readMobileBridgeConfig();
    if (!cfg.enabled || !cfg.endpointOk) {
      this.clearMobileState();
      return;
    }
    const epoch = (this.mobileEpoch = (this.mobileEpoch || 0) + 1);
    const fpBefore = cfg.fingerprint;
    this.mobileLoading = true;
    try {
      const res = await exec("herdr-mobile-bridge", ["status"]);
      const after = readMobileBridgeConfig();
      if (!after.enabled || !after.endpointOk || after.fingerprint !== fpBefore) {
        this.clearMobileState();
        return;
      }
      if (this.mobileEpoch !== epoch || this.mobilePairing || this.mobileRevoking) return;

      if (!res || res.code !== 0) {
        this.mobileConfigFingerprint = fpBefore;
        this.mobileStatus = { running: false };
        this.mobileInvite = null;
        this.mobileConfirmRevoke = null;
        this.mobileError = "Não foi possível verificar o status da ponte.";
        return;
      }
      const data = JSON.parse((res.stdout || "").trim() || "{}");
      if (!data || data.ok !== true || data.running !== true) {
        this.mobileConfigFingerprint = fpBefore;
        this.mobileStatus = { running: false };
        this.mobileInvite = null;
        this.mobileConfirmRevoke = null;
        this.mobileError = null;
        return;
      }
      const endpointMatches = cfg.mode === "private_wss"
        ? isPrivateWss(data.advertisedEndpoint) && normalizeEndpoint(data.advertisedEndpoint) === cfg.normalizedEndpoint
        : typeof data.endpoint === "string" && data.endpoint.startsWith("ws://127.0.0.1:");
      if (data.mode !== cfg.mode || !endpointMatches) {
        this.mobileConfigFingerprint = fpBefore;
        this.mobileStatus = { running: false };
        this.mobileInvite = null;
        this.mobileConfirmRevoke = null;
        this.mobileError = "Configuração da ponte diverge da configuração atual.";
        return;
      }
      const devices = Array.isArray(data.devices)
        ? data.devices.filter(isValidDeviceId)
        : [];
      this.mobileConfigFingerprint = fpBefore;
      this.mobileStatus = {
        running: true,
        mode: data.mode,
        hasActiveInvite: data.hasActiveInvite === true,
        inviteExpiresAt: typeof data.inviteExpiresAt === "number" ? data.inviteExpiresAt : null,
        devices,
      };
      this.mobileError = null;
      if (this.mobileConfirmRevoke && !devices.includes(this.mobileConfirmRevoke)) {
        this.mobileConfirmRevoke = null;
      }
      if (this.mobileInvite) {
        const now = Date.now();
        const statusExpiresAt = data.inviteExpiresAt;
        if (
          now >= this.mobileInvite.expiresAt ||
          (typeof statusExpiresAt === "number" && now >= statusExpiresAt)
        ) {
          this.mobileInvite = null;
          this.mobileInviteState = "expired";
        } else if (data.hasActiveInvite !== true) {
          this.mobileInvite = null;
          this.mobileInviteState = "consumed";
        } else if (typeof statusExpiresAt !== "number" || !Number.isFinite(statusExpiresAt)) {
          this.mobileInvite = null;
          this.mobileInviteState = "expired";
        } else if (statusExpiresAt !== this.mobileInvite.expiresAt) {
          this.mobileInvite = null;
          this.mobileInviteState = "rotated";
        }
      }
    } catch {
      if (this.mobileEpoch === epoch) {
        this.mobileConfigFingerprint = fpBefore;
        this.mobileStatus = { running: false };
        this.mobileInvite = null;
        this.mobileConfirmRevoke = null;
        this.mobileError = "Não foi possível verificar o status da ponte.";
      }
    } finally {
      this.mobileLoading = false;
    }
  }

  async generateMobileQr() {
    if (this.mobilePairing || this.mobileRevoking) return;
    const cfg = readMobileBridgeConfig();
    if (
      !cfg.enabled ||
      !cfg.endpointOk ||
      this.mobileStatus?.running !== true ||
      this.mobileConfigFingerprint !== cfg.fingerprint
    ) {
      this.clearMobileState();
      return;
    }
    const fpBefore = cfg.fingerprint;
    const epoch = (this.mobileEpoch = (this.mobileEpoch || 0) + 1);
    this.mobilePairing = true;
    this.mobileError = null;
    try {
      const res = await exec("herdr-mobile-bridge", ["pair"]);
      const after = readMobileBridgeConfig();
      if (!after.enabled || !after.endpointOk || after.fingerprint !== fpBefore) {
        this.clearMobileState();
        return;
      }
      if (this.mobileEpoch !== epoch) return;
      if (!res || res.code !== 0) {
        this.mobileInvite = null;
        this.mobileError = "Falha ao gerar QR de pareamento.";
        return;
      }
      const data = JSON.parse((res.stdout || "").trim() || "{}");
      const safeQrPath = data ? await verifySafeQrPath(data.qrPath) : null;
      const afterVerify = readMobileBridgeConfig();
      if (!afterVerify.enabled || !afterVerify.endpointOk || afterVerify.fingerprint !== fpBefore) {
        this.clearMobileState();
        return;
      }
      if (this.mobileEpoch !== epoch) return;
      if (
        !data ||
        data.ok !== true ||
        data.hasActiveInvite !== true ||
        typeof data.inviteExpiresAt !== "number" ||
        !Number.isFinite(data.inviteExpiresAt) ||
        data.inviteExpiresAt <= Date.now() ||
        !safeQrPath
      ) {
        this.mobileInvite = null;
        this.mobileError = "Resposta de pareamento inválida ou caminho de QR inseguro.";
        return;
      }
      const qrSvg = await readSafeQrSvg(safeQrPath);
      const afterRead = readMobileBridgeConfig();
      if (!afterRead.enabled || !afterRead.endpointOk || afterRead.fingerprint !== fpBefore) {
        this.clearMobileState();
        return;
      }
      if (this.mobileEpoch !== epoch) return;
      if (!qrSvg || data.inviteExpiresAt <= Date.now()) {
        this.mobileInvite = null;
        this.mobileError = "QR inválido ou indisponível.";
        return;
      }
      this.mobileInvite = { qrSvg, expiresAt: data.inviteExpiresAt };
      this.mobileInviteState = "active";
    } catch {
      this.mobileInvite = null;
      this.mobileError = "Falha ao gerar QR de pareamento.";
    } finally {
      this.mobilePairing = false;
    }
  }

  async revokeMobileDevice(deviceId) {
    if (this.mobileRevoking || this.mobilePairing) return;
    const cfg = readMobileBridgeConfig();
    if (
      !cfg.enabled ||
      !cfg.endpointOk ||
      this.mobileConfigFingerprint !== cfg.fingerprint ||
      this.mobileStatus?.running !== true ||
      !isValidDeviceId(deviceId) ||
      this.mobileConfirmRevoke !== deviceId ||
      !Array.isArray(this.mobileStatus.devices) ||
      !this.mobileStatus.devices.includes(deviceId)
    ) {
      return;
    }
    const fpBefore = cfg.fingerprint;
    const epoch = (this.mobileEpoch = (this.mobileEpoch || 0) + 1);
    this.mobileRevoking = true;
    this.mobileError = null;
    try {
      const res = await exec("herdr-mobile-bridge", ["revoke", "--device", deviceId]);
      const after = readMobileBridgeConfig();
      if (!after.enabled || !after.endpointOk || after.fingerprint !== fpBefore) {
        this.clearMobileState();
        return;
      }
      if (this.mobileEpoch !== epoch) return;
      const data = JSON.parse((res?.stdout || "").trim() || "{}");
      if (!res || res.code !== 0 || data?.ok !== true) {
        this.mobileError = "Não foi possível revogar o dispositivo.";
        return;
      }
      this.mobileConfirmRevoke = null;
    } catch {
      this.mobileError = "Não foi possível revogar o dispositivo.";
    } finally {
      this.mobileRevoking = false;
    }
    await this.loadMobile();
  }

  mobile(t) {
    const cfg = readMobileBridgeConfig();
    const { enabled, mode, endpointOk, fingerprint } = cfg;
    const openPairBtn = this.button(t, "st-mobile-open-pair", "Abrir painel", () => run("mobile.pair"));

    if (!enabled) {
      return this.group(
        t,
        "Conectar celular",
        [
          this.row(t, "Estado", "Desativado (opt-in)", openPairBtn),
        ],
        "O pareamento móvel está desativado por padrão. Habilite mobile_bridge em settings.json com um endpoint privado wss:// antes de parear.",
      );
    }

    if (!endpointOk) {
      return this.group(
        t,
        "Conectar celular",
        [
          this.row(
            t,
            "Estado",
            "Não configurado — defina mobile_bridge.private_endpoint com wss:// privado (Tailscale ou rede privada, sem credenciais ou 0.0.0.0).",
            openPairBtn,
          ),
        ],
      );
    }

    const fresh = this.mobileConfigFingerprint === fingerprint;
    const modeLabel = mode === "private_wss" ? "Private WSS" : "QA Loopback";
    const running = fresh && this.mobileStatus?.running === true;
    const refreshBtn = this.button(t, "st-mobile-refresh", "Atualizar", (_e, cx) => {
      cx.spawn(async (cx) => { await this.loadMobile(); cx.notify(); });
      cx.notify();
    });

    if (!running) {
      const statusText = this.mobileLoading
        ? "Verificando ponte…"
        : (fresh && this.mobileError) || `Ponte parada (${modeLabel})`;
      return this.group(
        t,
        "Conectar celular",
        [
          this.row(t, "Estado", statusText, h_flex().gap(6).child(refreshBtn).child(openPairBtn)),
        ],
        "Inicie herdr-mobile-bridge manualmente para habilitar a emissão de QR.",
      );
    }

    const devices = this.mobileStatus?.devices || [];
    const generateBtn = this.button(t, "st-mobile-generate-qr", this.mobilePairing ? "Gerando…" : "Gerar QR", (_e, cx) => {
      cx.spawn(async (cx) => { await this.generateMobileQr(); cx.notify(); });
    });

    const rows = [
      this.row(
        t,
        "Estado",
        `Ponte em execução (${modeLabel}) · ${devices.length} dispositivo(s)`,
        h_flex().gap(6).child(refreshBtn).child(generateBtn).child(openPairBtn),
      ),
    ];

    if (this.mobileError) {
      rows.push(this.row(t, "Aviso", this.mobileError, div()));
    }

    if (this.mobileInvite) {
      const now = Date.now();
      if (now >= this.mobileInvite.expiresAt) {
        this.mobileInvite = null;
        this.mobileInviteState = "expired";
        rows.push(this.row(t, "QR de pareamento", "QR expirado. Clique em Gerar QR para emitir um novo convite.", div()));
      } else {
        const ttlSec = Math.max(0, Math.ceil((this.mobileInvite.expiresAt - now) / 1000));
        rows.push(
          this.row(
            t,
            "QR de pareamento",
            `QR de uso único válido por ${ttlSec}s.`,
            div().p(8).rounded(6).bg("#ffffff").child(imageData(this.mobileInvite.qrSvg).w(180).h(180)),
          ),
        );
      }
    } else if (this.mobileInviteState === "consumed") {
      rows.push(this.row(t, "QR de pareamento", "Convite utilizado ou encerrado.", div()));
    } else if (this.mobileInviteState === "expired") {
      rows.push(this.row(t, "QR de pareamento", "QR expirado. Clique em Gerar QR para emitir um novo convite.", div()));
    } else if (this.mobileInviteState === "rotated") {
      rows.push(this.row(t, "QR de pareamento", "Convite atualizado ou substituído. Clique em Gerar QR para emitir um novo convite.", div()));
    }

    const mainGroup = this.group(t, "Conectar celular", rows);
    if (devices.length === 0) return mainGroup;

    const deviceRows = devices.map((deviceId, i) => {
      if (this.mobileConfirmRevoke === deviceId) {
        return this.row(
          t,
          deviceId,
          "Confirmar revogação deste dispositivo?",
          h_flex()
            .gap(6)
            .child(
              this.button(t, `st-mobile-revoke-confirm-${i}`, "Confirmar", (_e, cx) => {
                cx.spawn(async (cx) => { await this.revokeMobileDevice(deviceId); cx.notify(); });
              }),
            )
            .child(
              this.button(t, `st-mobile-revoke-cancel-${i}`, "Cancelar", (_e, cx) => {
                this.mobileConfirmRevoke = null;
                cx.notify();
              }),
            ),
        );
      }
      return this.row(
        t,
        deviceId,
        "Pareado",
        this.button(t, `st-mobile-revoke-${i}`, "Revogar", (_e, cx) => {
          this.mobileConfirmRevoke = deviceId;
          cx.notify();
        }),
      );
    });

    return v_flex()
      .w_full()
      .gap(14)
      .child(mainGroup)
      .child(this.group(t, "Dispositivos pareados", deviceRows));
  }

  // Alerts ---------------------------------------------------------------

  alerts(t) {
    const sounds = this.person.sounds ?? {};
    const on = sounds.enabled !== false;
    const file = (f) => (f ? f.split(/[\\/]/).pop() : "Herdr's sound");
    const alerts = [
      ["needs_decision", "Agente precisa de decisão", "Aviso de agente bloqueado ou esperando sua ação."],
      ["finished", "Agente terminou", "Aviso de fim de turno quando você não está olhando."],
      ["launch_failure", "Falha ao iniciar", "Aviso de falha ao abrir um terminal."],
    ];
    const notifications = this.group(t, "Notificações", alerts.map(([key, label, hint]) =>
      this.row(t, label, hint, this.toggle(t, `st-notification-${key}`,
        alertEnabled(this.person, key), (_e, cx) => this.change(p => toggleAlert(p, key), cx)))),
      "As mudanças são salvas na hora. Desligar um aviso não para sessões nem automações.");
    const controls = this.group(t, "Sounds", [
      this.row(
          t,
          "Play sounds",
          "Play sound only for the agent notifications still enabled above.",
          this.toggle(t, "st-sounds", on, (_e, cx) => this.change((p) => (p.sounds = { ...(p.sounds ?? {}), enabled: !on }), cx)),
      ),
      this.row(t, "An agent needs you", file(sounds.blocked), this.button(t, "st-play-blocked", "Play", () => playSound("blocked"))),
      this.row(t, "An agent finished", file(sounds.done), this.button(t, "st-play-done", "Play", () => playSound("done"))),
    ], "Want your own sounds? Ask your agent to set sounds.done and sounds.blocked in settings.json to an MP3.");
    return v_flex().gap(26).child(notifications).child(controls);
  }

  // Updates --------------------------------------------------------------

  updates(t) {
    const u = updates();
    const a = u.app;
    const c = u.core;
    const checks = !u.off_because && u.checks !== false;
    const at = (secs) => {
      const d = new Date(secs * 1000);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    const asked = this.asked && Date.now() - this.asked < 3000;
    const current = !a.ready && !a.available && !c.ready;
    const result = u.checking ? null : u.checked
      ? `${current ? `${asked ? "✓ " : ""}Up to date. ` : ""}Checked at ${at(u.checked)}.`
      : u.check_failed
        ? "No successful check. Check your connection and try again."
        : u.mode === "off" ? "Automatic checks are off." : "Checks for updates every hour.";
    const check = u.checking
      ? div().px(12).py(5).text_size(13).text_color(t.dim).child("Checking…")
      : this.button(t, "st-check-updates", "Check now", (_e, cx) => {
          this.asked = Date.now();
          run("app.check_updates");
          cx.notify();
        });
    const primary = (id, label, f) =>
      div().id(id).px(12).py(5).rounded(7).cursor_pointer().bg(t.accent).text_color(t.accent_foreground).text_size(13).font_semibold().hover((s) => s.opacity(0.9)).on_click(f).child(label);
    const disabled = "Updates are turned off by HERDR_APP_NO_UPDATE.";
    const ready = !u.off_because && a.updates && a.ready;
    const staged = !ready ? null : u.mode === "auto"
      ? `${ready} is ready. It installs when you quit or restart.`
      : `${ready} is ready. Restart to install it.`;
    let app;
    if (u.off_because) {
      app = [disabled, null];
    } else if (!a.updates) {
      app = ["This build updates with git.", null];
    } else if (a.downloading) {
      app = [a.available ? `Downloading ${a.available}…` : "Downloading…", null];
    } else if (a.available || a.error) {
      app = [
        a.error ? `Download failed. ${a.error}` : `${a.available} is available.`,
        a.available ? primary("st-app-download", a.error ? "Try again" : "Download", () => run("app.download_update")) : null,
      ];
    } else {
      app = [null, null];
    }
    const core = u.off_because
      ? ["In-app core updates are off.", null]
      : c.managed
        ? [`Managed by ${c.managed}.${c.ready ? ` ${c.ready} is available.` : ""}`, null]
        : c.updating
          ? ["Updating… your terminals keep running.", null]
          : c.error
            ? [`The update failed: ${c.error}`, primary("st-core-retry", "Try again", () => run("app.update_core"))]
            : c.ready
              ? [`${c.ready} is available. Your terminals keep running through the update.`, primary("st-core-update", "Update herdr-core", () => run("app.update_core"))]
              : checks
                ? [null, null]
                : ["This build does not check for new core releases.", null];

    const descriptions = {
      auto: "Checks hourly and installs downloaded updates when you quit or restart.",
      notify: "Checks hourly. You choose when to download and restart.",
      off: "Checks only when you choose Check now.",
    };
    return v_flex().w_full().gap(26)
      .when(checks, (el) => el.child(this.group(t, "Update mode", [
        this.row(t, "App updates", descriptions[u.mode], this.segmented(t, "st-updates", [
          ["auto", "Automatic"], ["notify", "Notify only"], ["off", "Off"],
        ], u.mode, (value, cx) => this.change((p) => {
          if (value === "auto") delete p.updates;
          else p.updates = value;
        }, cx))),
        this.row(t, "Check for updates", result, check),
      ])))
      .child(this.group(t, "Herdr", [
        this.row(t, `Herdr ${a.version}`, [app[0], staged].filter(Boolean).join(" "), h_flex().max_w_full().flex_wrap().gap(8)
          .child(this.button(t, "st-whats-new", "What's new", () => { closeOverlay(props()?.overlay); run("app.whats_new"); }))
          .when(Boolean(app[1]), (el) => el.child(app[1]))
          .when(Boolean(ready), (el) => el.child(primary("st-app-update", "Restart to update", () => run("app.update"))))),
      ]))
      .child(this.group(t, "herdr-core", [
        this.row(t, `herdr-core ${c.version ?? ""}`, core[0], core[1] ?? div()),
      ]));
  }


  // Privacy --------------------------------------------------------------

  // A report as it goes out, one line per line of JSON.
  report(t, id, title, about, report) {
    const lines = JSON.stringify(report, null, 2).split("\n");
    return v_flex()
      .w_full()
      .px(16)
      .py(12)
      .gap(4)
      .child(div().text_size(13.5).text_color(t.foreground).child(title))
      .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about)))
      .child(
        v_flex()
          .id(id)
          .mt(4)
          .w_full()
          .min_w(0)
          .p(10)
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .children(lines.map((l) => div().font_family(DEFAULT_FONT).text_size(12).line_height("17px").text_color(t.muted).child(l || " "))),
      );
  }

  privacy(t) {
    const s = telemetry();
    const on = s ? s.setting : this.person.telemetry !== false;
    const at = (secs) => new Date(secs * 1000).toLocaleString();
    const why = s?.off_because ? `Off for now: ${s.off_because} is set where Herdr started.` : null;
    const rows = [
      this.row(
          t,
          "Share anonymous usage data",
          why ?? "Once a day: which agents and features you use, how many spaces and tabs, your system and Herdr's version. Never what's in your terminals, never names of files, folders or projects.",
          this.toggle(t, "st-telemetry", on, (_e, cx) =>
            this.change((p) => {
              if (on) p.telemetry = false;
              else delete p.telemetry;
            }, cx),
          ),
      ),
      this.row(
          t,
          "What we send",
          s && !s.sends ? "This build never sends: it's built from source. You can still see what a release would send." : "Exactly what leaves your computer, word for word.",
          this.button(t, "st-telemetry-show", this.showData ? "Hide" : "Show", (_e, cx) => {
            this.showData = !this.showData;
            cx.notify();
          }),
      ),
    ];
    if (!this.showData) return this.group(t, "Usage data", rows);
    if (!s?.enabled) return this.group(t, "Usage data", rows, "Nothing is collected or sent while it's off.");
    rows.push(...s.queued.map((r, i) => this.report(t, `st-tq-${i}`, `Waiting to send: ${r.day}`, "Sent as is, soon.", r)));
    if (s.draft) rows.push(this.report(t, "st-td", "Today so far", "A draft: it changes until the day ends (UTC), then goes out once.", s.draft));
    if (s.last_sent) rows.push(this.report(t, "st-tl", `Last sent: ${s.last_sent.report.day}`, `Sent ${at(s.last_sent.at)}.`, s.last_sent.report));
    return this.group(t, "Usage data", rows);
  }

  // ----------------------------------------------------------------------

  selectSection(id, cx, push = true) {
    if (push && id !== this.section) {
      this.history = [...this.history.slice(0, this.historyAt + 1), id];
      this.historyAt = this.history.length - 1;
    }
    this.section = id;
    this.picking = null;
    this.machineEdit = null;
    this.handle.focus();
    if (id === "agents") cx.spawn(async (cx) => { await this.loadAgents(); cx.notify(); });
    if (id === "machines") cx.spawn(async (cx) => { await this.loadMachines(); cx.notify(); });
    if (id === "integrations") cx.spawn(async (cx) => { await this.loadIntegrations(); cx.notify(); });
    if (id === "mobile") cx.spawn(async (cx) => { await this.loadMobile(); cx.notify(); });
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const u = updates();
    const waiting = Boolean(u.app.ready || (u.app.available && !(u.mode === "auto" && u.app.downloading)) || (u.core.ready && !u.core.managed));
    const viewport = globalThis.window.viewport_size();
    const zoom = settings().zoom;
    const compact = viewport.width / zoom < 700;
    const q = this.sectionQuery.trim().toLowerCase();
    const shownSections = q
      ? SECTIONS.filter((s) => s.title.toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
      : SECTIONS;
    const currentSection = SECTIONS.find((s) => s.id === this.section) ?? SECTIONS[0];
    const canBack = this.historyAt > 0;
    const canFwd = this.historyAt < this.history.length - 1;
    const nav = v_flex()
      .min_h_full()
      .p(10)
      .gap(4)
      .child(
        h_flex()
          .h(32)
          .px(9)
          .mb(6)
          .gap(7)
          .items_center()
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .child(svg("mods/workspace-chrome/search.svg").size(13).text_color(t.dim))
          .child(Input.new(this.searchInput).flex_1().h_full().text_size(12.5).text_color(t.foreground)),
      )
      .children(
        shownSections.map((s) => {
          const on = s.id === this.section;
          return h_flex()
            .id(`st-s-${s.id}`)
            .gap(10)
            .px(10)
            .py(7)
            .items_center()
            .rounded(8)
            .cursor_pointer()
            .bg(on ? t.raised : "#00000000")
            .hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => this.selectSection(s.id, cx))
            .child(svg(I(s.icon)).size(15).text_color(on ? t.accent : t.dim))
            .child(div().flex_1().text_size(13.5).font_medium().text_color(on ? t.foreground : t.muted).child(s.title))
            .when(s.id === "updates" && waiting, (el) => el.child(div().w(7).h(7).rounded(4).bg(t.accent)));
        }),
      );
    return h_flex()
      .id("settings")
      .track_focus(this.handle)
      .bg(t.chrome)
      .when(Boolean(this.picking) || this.themePicking.dark || this.themePicking.light, (el) => el.on_action("overlay.close", (_e, cx) => {
        this.picking = null;
        this.themePicking = { dark: false, light: false };
        this.handle.focus();
        cx.stop_propagation();
        cx.notify();
      }))
      .w_full()
      .h(Math.max(1, Math.min(620, viewport.height * 0.85 / zoom - 2)))
      .min_h(0)
      .items_start()
      .on_key_down((e, cx) => {
        const k = e.key;
        if (this.machineEdit) {
          if (k === "escape") this.machineEdit = null;
          else return;
          this.handle.focus();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (k === "escape") {
          if (this.picking) this.picking = null;
          else if (this.themePicking.dark || this.themePicking.light) this.themePicking = { dark: false, light: false };
          else return this.close();
          this.handle.focus();
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(div()
        .id("st-nav")
        .flex_none()
        .w(compact ? 154 : 204)
        .h_full()
        .min_h(0)
        .border_r(1)
        .border_color(t.border)
        .overflow_y_scrollbar()
        .child(nav.child(div().flex_1()).child(
          this.button(t, "st-feedback", "Send feedback", () => { closeOverlay(props()?.overlay); run("app.feedback"); }).whitespace_nowrap(),
        )))
      .child(
        // A bar that always shows: the pages are taller than the dialog and
        // people should see that they scroll.
        v_flex()
          .relative()
          .flex_1()
          .min_w(0)
          .h_full()
          .child(
            h_flex()
              .flex_none()
              .h(48)
              .px(compact ? 14 : 28)
              .items_center()
              .justify_between()
              .child(
                h_flex()
                  .gap(12)
                  .items_center()
                  .child(
                    h_flex()
                      .items_center()
                      .rounded(7)
                      .border_1()
                      .border_color(t.border)
                      .bg(t.background)
                      .overflow_hidden()
                      .child(
                        div()
                          .id("st-nav-back")
                          .px(8)
                          .py(4)
                          .text_size(12)
                          .text_color(canBack ? t.foreground : t.dim)
                          .when(canBack, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => {
                            this.historyAt--;
                            this.selectSection(this.history[this.historyAt], cx, false);
                          }))
                          .child("‹"),
                      )
                      .child(div().w(1).h(14).bg(t.border))
                      .child(
                        div()
                          .id("st-nav-fwd")
                          .px(8)
                          .py(4)
                          .text_size(12)
                          .text_color(canFwd ? t.foreground : t.dim)
                          .when(canFwd, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => {
                            this.historyAt++;
                            this.selectSection(this.history[this.historyAt], cx, false);
                          }))
                          .child("›"),
                      ),
                  )
                  .child(div().text_size(15).font_semibold().text_color(t.foreground).child(currentSection.title)),
              )
              .child(
                div()
                  .id("st-close")
                  .size(26)
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded_full()
                  .bg(t.raised)
                  .text_size(14)
                  .text_color(t.muted)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click(() => this.close())
                  .child("×"),
              ),
          )
          .child(
            div()
              .relative()
              .flex_1()
              .min_h(0)
              .child(
                div()
                  .id("st-body")
                  .size_full()
                  .overflow_y_scroll()
                  // Padding inside, not on the scroll area: there it counts as
                  // content and a page that fits still shows a bar.
                  .child(
                    div()
                      .px(compact ? 14 : 28)
                      .pb(compact ? 16 : 22)
                      .pt(4)
                      .child(
                        this.section === "look"
                          ? this.look(t, cx)
                          : this.section === "keyboard"
                            ? this.keyboard(t)
                          : this.section === "agents"
                            ? this.agents(t)
                          : this.section === "machines"
                            ? this.machines(t)
                          : this.section === "integrations"
                            ? this.integrations(t)
                          : this.section === "mobile"
                            ? this.mobile(t)
                          : this.section === "alerts"
                            ? this.alerts(t)
                            : this.section === "privacy"
                              ? this.privacy(t)
                              : this.updates(t),
                      ),
                  ),
              )
              .child(Scrollbar.vertical("st-body").mode("always").absolute().inset_0()),
          ),
      );
  }
}
