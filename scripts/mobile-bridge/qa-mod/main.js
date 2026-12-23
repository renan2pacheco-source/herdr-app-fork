// QA-only loopback QR panel. Never exposes tokens in logs and never claims a real phone is paired.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, props, theme } from "herdr";

function readMeta(stateDir) {
  try {
    const out = exec("sh", ["-c", `cat "${stateDir}/meta.json" 2>/dev/null || true`]);
    const raw = (out && out.stdout) || "";
    if (!raw.trim()) return null;
    const meta = JSON.parse(raw);
    if (!meta || meta.qaLoopbackOnly !== true || typeof meta.endpoint !== "string") return null;
    if (!meta.endpoint.startsWith("ws://127.0.0.1:")) return null;
    return meta;
  } catch {
    return null;
  }
}

export default class MobileQrQa extends View {
  render() {
    const t = theme();
    const p = props() || {};
    const bridgeDir = p.bridgeDir || "";
    const stateDir = p.stateDir || "";
    const meta = stateDir ? readMeta(stateDir) : null;

    const header = h_flex()
      .items_center()
      .justify_between()
      .gap(8)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Mobile QR Pairing"))
      .child(div().text_size(11).text_color(t.accent).child("QA LOOPBACK ONLY"));

    const notice = div()
      .text_size(11)
      .text_color(t.dim)
      .child("127.0.0.1 synthetic bridge only — not a real phone, no LAN/relay, no real sessions.");

    const body = v_flex().gap(10).p(12).child(header).child(notice);

    if (meta && meta.qrPath) {
      body
        .child(div().p(8).rounded(6).bg("#ffffff").child(svg(meta.qrPath).w(180).h(180)))
        .child(div().text_size(11).text_color(t.foreground).child(`Endpoint: ${meta.endpoint}`))
        .child(
          div()
            .px(10)
            .py(6)
            .rounded(6)
            .bg(t.surface)
            .text_size(12)
            .text_color(t.foreground)
            .on_click(() => {
              if (!stateDir) return;
              exec("sh", ["-c", `if [ -f "${stateDir}/bridge.pid" ]; then kill "$(cat "${stateDir}/bridge.pid")" 2>/dev/null || true; fi`]);
            })
            .child("Stop QA Bridge"),
        );
    } else {
      body
        .child(div().text_size(11).text_color(t.dim).child("Bridge stopped. Start loopback bridge to render one-time QA QR."))
        .child(
          div()
            .px(10)
            .py(6)
            .rounded(6)
            .bg(t.accent)
            .text_size(12)
            .text_color(t.background)
            .on_click(() => {
              if (!bridgeDir || !stateDir) return;
              exec("sh", ["-c", `nohup bun run "${bridgeDir}/qa-daemon.ts" "${stateDir}" >/dev/null 2>&1 &`]);
            })
            .child("Start QA Bridge"),
        );
    }

    return body;
  }
}
