import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, knownAgents, openOverlay, props, run, theme } from "herdr";
import { availableBotAgents, botFirstTurn, readBotProfile } from "./actions.mjs";

const PROFILE_KEY = "herdr-bot.profile";
const errorText = (error) => String(error?.message ?? error);

export default class HerdrBot extends View {
  init(_props, cx) {
    this.error = "";
    this.busy = false;
    this.agents = [];
    this.profile = readBotProfile(localStorage.getItem(PROFILE_KEY));
    this.name = InputState.new({ value: this.profile?.name ?? "Ram" });
    this.purpose = InputState.new({
      value: this.profile?.purpose ?? "Ajude com tarefas de desenvolvimento.",
    });
    this.task = InputState.new({ placeholder: "O que este bot deve fazer?" });
    if (props()?.form && !checking()) cx.spawn(async (cx) => {
      try {
        this.agents = availableBotAgents(await knownAgents());
        if (!this.profile?.agent || !this.agents.some((agent) => agent.key === this.profile.agent)) {
          this.profile = null;
        }
      } catch (error) {
        this.error = errorText(error);
      }
      cx.notify();
    });
  }

  saveProfile() {
    const profile = {
      name: this.name.value().trim(),
      purpose: this.purpose.value().trim(),
      agent: this.profile?.agent ?? this.agents[0]?.key,
    };
    const valid = readBotProfile(JSON.stringify(profile));
    if (!valid || !this.agents.some((agent) => agent.key === valid.agent)) {
      this.error = "Preencha nome, propósito e selecione um agente instalado.";
      return false;
    }
    this.profile = valid;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(valid));
    this.error = "";
    return true;
  }

  async start(cx) {
    if (this.busy || !this.saveProfile()) {
      cx.notify();
      return;
    }
    let task;
    try {
      task = botFirstTurn(this.profile, this.task.value());
    } catch (error) {
      this.error = errorText(error);
      cx.notify();
      return;
    }
    const agent = this.agents.find((item) => item.key === this.profile.agent);
    this.busy = true;
    this.error = "";
    cx.notify();
    try {
      await run("tab.new", {
        name: this.profile.name,
        argv: agent.run,
        task,
        focus: true,
      });
      this.task.set_value("");
    } catch (error) {
      this.error = errorText(error);
    } finally {
      this.busy = false;
      cx.notify();
    }
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.form) {
      return v_flex().w(420).gap(12).p(18).bg(t.surface).text_color(t.foreground)
        .child(h_flex().gap(10).items_center()
          .child(svg("mods/herdr-bot/assets/ram.svg").w(40).h(40))
          .child(div().text_size(16).font_semibold().child("Configurar Ram")))
        .child(div().text_size(12).text_color(t.muted).child("Perfil salvo neste mod; cada tarefa abre uma nova aba nativa do Herdr."))
        .child(div().text_size(12).child("Nome"))
        .child(Input.new(this.name).h(34).px(8).rounded(6).border_1().border_color(t.input))
        .child(div().text_size(12).child("Propósito"))
        .child(Input.new(this.purpose).h(34).px(8).rounded(6).border_1().border_color(t.input))
        .child(div().text_size(12).child("Modelo de agente"))
        .child(h_flex().gap(6).children(this.agents.map((agent) =>
          div().id(`bot-agent-${agent.key}`).px(9).py(6).rounded(6)
            .bg(this.profile?.agent === agent.key ? t.selected : t.raised)
            .child(agent.name).on_click((_event, cx) => {
              this.profile = { ...(this.profile ?? {}), agent: agent.key };
              cx.notify();
            }),
        )))
        .child(div().text_size(12).child("Primeira tarefa"))
        .child(Input.new(this.task).h(38).px(8).rounded(6).border_1().border_color(t.input))
        .child(this.error ? div().text_color(t.blocked).child(this.error) : div())
        .child(h_flex().justify_between()
          .child(div().px(10).py(7).rounded(6).bg(t.raised).child("Salvar perfil").on_click((_event, cx) => {
            this.saveProfile();
            cx.notify();
          }))
          .child(div().px(10).py(7).rounded(6).bg(t.accent).text_color(t.accent_foreground)
            .child(this.busy ? "Iniciando…" : "Iniciar bot")
            .on_click((_event, cx) => this.start(cx))));
    }
    return div().px(10).py(8).h(46).items_center().text_color(t.foreground)
      .hover((s) => s.bg(t.hover))
      .child(h_flex().gap(8).items_center()
        .child(svg("mods/herdr-bot/assets/ram.svg").w(30).h(30))
        .child("Ram"))
      .on_click(() => openOverlay({ mod: "herdr-bot", props: { form: true }, kind: "dialog" }));
  }
}
