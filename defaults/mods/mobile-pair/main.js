// Opt-in Desktop->Mobile pairing overlay (disabled by default).
// Shows disabled state & setup guidance unless mobile_bridge.enabled is true and
// a valid loopback (QA) or private wss:// (Tailscale) transport is configured.
// Never logs tokens/QR, never creates a LAN/relay bind, and never claims a phone is connected.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, exec, settings, theme } from "herdr";

function isPrivateWss(ep) {
  return typeof ep === "string" && ep.startsWith("wss://") && !ep.includes("@") && !ep.includes("0.0.0.0") && !ep.includes("[::]");
}

function readLoopbackMeta() {
  try {
    const out = exec("sh", ["-c", 'dir="${HERDR_MOBILE_BRIDGE_STATE_DIR:-}"; if [ -n "$dir" ] && [ -f "$dir/meta.json" ]; then cat "$dir/meta.json"; fi']);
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

export default class MobilePair extends View {
  render() {
    const t = theme();
    const s = settings() || {};
    const cfg = s.mobile_bridge || { enabled: false, mode: "loopback" };
    const enabled = cfg.enabled === true;
    const mode = cfg.mode || "loopback";
    const endpointOk = mode === "loopback" || isPrivateWss(cfg.private_endpoint);
    const meta = enabled && mode === "loopback" ? readLoopbackMeta() : null;

    const header = h_flex()
      .items_center()
      .justify_between()
      .gap(8)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Pair Mobile"))
      .child(
        div()
          .text_size(11)
          .text_color(enabled && endpointOk ? t.accent : t.dim)
          .child(!enabled ? "Disabled (opt-in)" : !endpointOk ? "Transport not configured" : mode === "loopback" ? "QA Loopback" : "Private WSS Configured"),
      );

    const card = v_flex().gap(10).p(14).w(420).rounded(8).bg(t.surface).child(header);

    if (!enabled) {
      card
        .child(
          div()
            .text_size(12)
            .text_color(t.dim)
            .child("Mobile pairing is disabled by default. Configure opt-in mobile_bridge in settings.json with a private Tailscale/WSS endpoint (wss://<host>.ts.net:<port>) before pairing."),
        )
        .child(
          h_flex()
            .justify_between()
            .items_center()
            .child(
              div()
                .px(10)
                .py(6)
                .rounded(6)
                .bg(t.background)
                .text_size(12)
                .text_color(t.dim)
                .child("Pair Mobile (Disabled)"),
            )
            .child(
              div()
                .px(10)
                .py(6)
                .rounded(6)
                .bg(t.background)
                .text_size(12)
                .text_color(t.foreground)
                .on_click(() => closeOverlay("mod-mobile-pair"))
                .child("Close"),
            ),
        );
      return card;
    }

    if (!endpointOk) {
      card
        .child(
          div()
            .text_size(12)
            .text_color(t.dim)
            .child("Private transport not configured. Set mobile_bridge.private_endpoint to a valid wss:// Tailscale or private host URL (no 0.0.0.0, no ws://, no credentials)."),
        )
        .child(
          div()
            .px(10)
            .py(6)
            .rounded(6)
            .bg(t.background)
            .text_size(12)
            .text_color(t.foreground)
            .on_click(() => closeOverlay("mod-mobile-pair"))
            .child("Close"),
        );
      return card;
    }

    if (meta && meta.qrPath) {
      card
        .child(div().text_size(11).text_color(t.dim).child("QA LOOPBACK ONLY (127.0.0.1) — synthetic session, not a paired phone."))
        .child(div().p(8).rounded(6).bg("#ffffff").child(svg(meta.qrPath).w(180).h(180)))
        .child(div().text_size(11).text_color(t.foreground).child(`Endpoint: ${meta.endpoint}`));
    } else {
      card.child(
        div()
          .text_size(12)
          .text_color(t.dim)
          .child(
            mode === "private_wss"
              ? `Private WSS endpoint validated (${cfg.private_endpoint}). Start your TLS/Tailscale bridge to issue a one-time QR.`
              : "QA Loopback mode enabled. Start the loopback bridge daemon to render a disposable QR.",
          ),
      );
    }

    card.child(
      div()
        .px(10)
        .py(6)
        .rounded(6)
        .bg(t.background)
        .text_size(12)
        .text_color(t.foreground)
        .on_click(() => closeOverlay("mod-mobile-pair"))
        .child("Close"),
    );

    return card;
  }
}
