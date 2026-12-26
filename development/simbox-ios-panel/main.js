import { View, div, svg, videoFrame } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, home, readTextFile, theme } from "herdr";
import { fitFrame, mapPointer, syntheticFrames } from "./preview-fixture.mjs";

const HEADER = 40, PAD = 12, ASPECT = 9 / 19.5;
const CONFIG = `${appHome()}/herdr-ios-sim.json`;
const icon = (name, color, size = 14) => svg(`icons/ui/${name}.svg`).size(size).text_color(color);

export default class HerdrIosSim extends View {
  init(_props, cx) {
    this.size = { width: 420, height: 820 };
    this.config = null;
    this.configState = "absent";
    this.fixtureClick = "Clique no letterbox: ignorado.";
    this.devices = [];
    this.selected = null;
    this.menuOpen = false;
    this.busy = false;
    this.message = "Configure os caminhos na instância de desenvolvimento isolada.";
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(CONFIG);
        this.config = text ? JSON.parse(text) : null;
        if (this.config?.fixture === "green") {
          this.configState = "fixture";
          this.message = "Fixture sintética offline; nenhum simulador conectado.";
        } else if (this.config?.helper && this.config?.binary && this.config?.x86sim) {
          this.config.home ||= `${home()}/.local/share/herdr-simbox`;
          this.configState = "configured";
        }
      } catch (error) {
        this.message = `Configuração inválida: ${String(error)}`;
      }
      cx.notify();
    });
  }

  async runHelper(args) {
    const c = this.config;
    const result = await exec("python3", [c.helper, "--binary", c.binary, "--x86sim-bin", c.x86sim,
      "--home", c.home, ...args], { timeout: 25000 });
    if (result.code !== 0) throw new Error((result.stderr || result.stdout || `exit ${result.code}`).trim());
    return result.stdout;
  }

  async refresh(cx) {
    if (this.busy) return;
    if (this.configState === "fixture") {
      this.message = "Fixture offline: consulta ao Simbox desativada.";
      cx.notify();
      return;
    }
    if (!this.config || !this.config.helper || !this.config.binary || !this.config.x86sim) {
      this.configState = "absent";
      this.message = `Helper ausente ou configuração não encontrada: ${CONFIG}`;
      cx.notify();
      return;
    }
    this.busy = true;
    this.message = "Consultando devices por ação explícita…";
    cx.notify();
    try {
      const results = await Promise.all([
        exec("test", ["-f", this.config.helper], { timeout: 3000 }),
        exec("test", ["-x", this.config.binary], { timeout: 3000 }),
        exec("test", ["-x", this.config.x86sim], { timeout: 3000 }),
      ]);
      if (results.some((r) => r.code !== 0)) {
        this.configState = "absent";
        throw new Error("helper, Simbox ou AppImage x86sim ausente/não executável");
      }
      const rows = JSON.parse(await this.runHelper(["list"]));
      if (!Array.isArray(rows)) throw new Error("native devices não retornou um array");
      this.devices = rows;
      this.configState = "installed";
      this.message = rows.length ? `${rows.length} device(s) encontrado(s).` : "Nenhum device neste home isolado.";
    } catch (error) {
      this.message = String(error?.message ?? error);
    } finally {
      this.busy = false;
      cx.notify();
    }
  }

  async select(device, cx) {
    if (this.busy) return;
    this.busy = true;
    this.menuOpen = false;
    this.message = `Validando ${device.name} (${device.id})…`;
    cx.notify();
    try {
      await this.runHelper(["connect", String(device.id)]);
      this.selected = String(device.id);
      this.message = `Selecionado: ${device.name} · ${device.state}. Visualização ao vivo ainda indisponível.`;
    } catch (error) {
      this.message = String(error?.message ?? error);
    } finally {
      this.busy = false;
      cx.notify();
    }
  }

  button(id, label, onClick, t, disabled = false) {
    return Button.new(id).h(28).px(8).rounded(6).bg(t.raised).text_size(11).disabled(disabled)
      .on_click((_e, cx) => { if (!disabled) onClick(cx); }).child(label);
  }

  selector(t) {
    if (this.configState === "fixture") {
      return h_flex().id("ios-fixture-label").h(32).px(8).gap(7).items_center().rounded(8)
        .border_1().border_color(t.border).bg("#101010")
        .child(icon("smartphone", t.working)).child(div().text_size(12).child("Fixture sintética · verde"));
    }
    const chosen = this.devices.find((d) => String(d.id) === this.selected);
    return h_flex().id("ios-device-selector").h(32).px(8).gap(7).items_center().rounded(8)
      .border_1().border_color(t.border).bg("#101010").cursor_pointer()
      .on_click((_e, cx) => { this.menuOpen = !this.menuOpen; cx.notify(); })
      .child(icon("circle-check", this.configState === "installed" ? t.working : t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(chosen ? `${chosen.name} · ${chosen.state}` : "Selecionar device iOS"))
      .child(icon("chevrons-up-down", t.dim, 13));
  }

  menu(t) {
    const rows = this.devices.map((d) =>
      h_flex().id(`ios-device-${d.id}`).h(34).px(8).gap(8).items_center().rounded(6)
        .when(String(d.id) === this.selected, (el) => el.bg(t.raised))
        .hover((el) => el.bg(t.raised))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(`${d.name} · ${d.state}`))
        .child(this.button(`ios-select-${d.id}`, "Selecionar", (cx) => this.select(d, cx), t, this.busy))
    );
    return v_flex().id("ios-device-menu").absolute().top(HEADER + PAD - 4).left(PAD).w(270).max_h(260).overflow_y_scroll()
      .py(4).rounded(8).border_1().border_color(t.border).bg(t.surface).shadow_md()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .children(rows.length ? rows : [div().p(10).text_size(11).text_color(t.dim).child("Atualize a lista para consultar devices.")]);
  }

  render() {
    const t = theme();
    const availableH = Math.max(180, Math.floor((this.size.height - HEADER - 3 * PAD) * 0.96));
    let screenH = availableH, screenW = Math.round(screenH * ASPECT), bezel = 9, outset = 3;
    for (let i = 0; i < 4; i++) {
      const shortSide = Math.min(screenW, screenH);
      bezel = Math.round(Math.max(8, Math.min(12, shortSide * 0.028)));
      outset = Math.round(Math.max(3, Math.min(5, shortSide * 0.011)));
      const maxH = availableH - 2 * bezel;
      const maxW = Math.max(120, this.size.width - 2 * PAD - 2 * bezel - 2 * outset);
      screenH = Math.round(Math.max(120, Math.min(maxH, maxW / ASPECT)));
      screenW = Math.round(screenH * ASPECT);
    }
    const shortSide = Math.min(screenW, screenH);
    const shellWidth = screenW + 2 * bezel, shellHeight = screenH + 2 * bezel;
    const innerRadius = Math.round(Math.max(18, Math.min(30, shortSide * 0.075)));
    const outerRadius = innerRadius + bezel, inset = outset - Math.max(3, Math.min(5, Math.round(shortSide * 0.01)));
    const viewport = { x: 0, y: 0, width: screenW, height: screenH };
    const fixture = this.configState === "fixture" ? syntheticFrames[1] : null;
    const fitted = fixture ? fitFrame(fixture, viewport) : null;
    const screen = v_flex().id(fixture ? "ios-screen-fixture" : "ios-screen-placeholder")
      .w(screenW).h(screenH).rounded(innerRadius).bg("#000000").items_center().justify_center();
    if (fixture) {
      screen.on_mouse_down("left", (event, cx) => {
        cx.stop_propagation();
        const point = event.local_position;
        const mapped = point ? mapPointer(fixture, viewport, point) : null;
        this.fixtureClick = mapped
          ? `Imagem sintética · toque mapeado ${Math.round(mapped.x)}, ${Math.round(mapped.y)} (input desativado).`
          : "Clique no letterbox: ignorado.";
        cx.notify();
      }).child(videoFrame(fixture.width, fixture.height, fixture.rgba).w(fitted.width).h(fitted.height));
    } else {
      screen.p(22).child(v_flex().items_center().gap(8)
        .child(icon("smartphone", "#77777f", 22))
        .child(div().text_size(12).text_center().text_color("#aaaaaf").child("Visualização ao vivo indisponível"))
        .child(div().text_size(10.5).text_center().text_color("#77777f").child("Sem stream, input ou redimensionamento nesta etapa.")));
    }
    const phone = div().id("ios-phone-frame").relative().w(shellWidth + 2 * outset).h(shellHeight)
      .child(div().absolute().left(outset).top(0).w(shellWidth).h(shellHeight).rounded(outerRadius)
        .border_1().border_color("#2e2e34").bg("#141416").shadow_lg()
        .child(div().absolute().left(bezel - 1).top(bezel - 1).w(screenW).h(screenH)
          .rounded(innerRadius).overflow_hidden().bg("#000000").child(screen)))
      .child(div().absolute().left(inset).top(shellHeight * 0.16).w(4).h(Math.max(18, shellHeight * 0.04)).rounded_l_sm().bg("#000000"))
      .child(div().absolute().left(inset).top(shellHeight * 0.24).w(4).h(Math.max(34, shellHeight * 0.08)).rounded_l_sm().bg("#000000"))
      .child(div().absolute().left(inset).top(shellHeight * 0.33).w(4).h(Math.max(34, shellHeight * 0.08)).rounded_l_sm().bg("#000000"))
      .child(div().absolute().right(inset).top(shellHeight * 0.24).w(4).h(Math.max(42, shellHeight * 0.095)).rounded_r_sm().bg("#000000"));

    return v_flex().id("herdr-ios-sim").relative().size_full().bg(t.background).p(PAD).gap(PAD)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .on_mouse_down("left", (_e, cx) => { if (this.menuOpen) { this.menuOpen = false; cx.notify(); } })
      .child(h_flex().h(HEADER).flex_none().items_center().justify_between().gap(8)
        .child(this.selector(t).flex_1().min_w(120).max_w(250))
        .child(this.button("ios-refresh", this.busy ? "Consultando…" : "Atualizar lista", (cx) => this.refresh(cx), t, this.busy)))
      .child(div().flex_1().min_h(0).overflow_hidden().items_center().justify_center().child(phone))
      .child(h_flex().h(24).flex_none().items_center().text_size(10.5).text_color(t.muted)
        .child(this.configState === "fixture"
          ? `${this.fixtureClick} · ${this.message}`
          : `${this.configState === "installed" ? "Helper e runtime configurados" : "Helper ausente / instância sem configuração"} · ${this.message}`))
      .child(div().absolute().inset_0().when(this.menuOpen, (el) => el.child(this.menu(t))));
  }
}
