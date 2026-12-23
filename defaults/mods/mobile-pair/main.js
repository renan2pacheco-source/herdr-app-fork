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

function normalizeEndpoint(ep) {
  return typeof ep === "string" ? ep.trim().replace(/\/+$/, "") : "";
}

function readBridgeMeta(mode, privateEndpoint) {
  try {
    const out = exec("sh", [
      "-c",
      'dir="${HERDR_MOBILE_BRIDGE_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/herdr-mobile-bridge}"; if [ -n "$dir" ] && [ -f "$dir/meta.json" ]; then printf "%s\n" "$dir"; cat "$dir/meta.json"; fi',
    ]);
    const stdout = (out && out.stdout) || "";
    const nl = stdout.indexOf("\n");
    if (nl <= 0) return null;
    const stateDir = stdout.slice(0, nl).trim().replace(/\/+$/, "");
    const raw = stdout.slice(nl + 1).trim();
    if (!stateDir || !raw) return null;
    const meta = JSON.parse(raw);
    if (!meta || meta.running !== true || meta.mode !== mode) return null;
    if (mode === "loopback") {
      if (meta.qaLoopbackOnly !== true || typeof meta.endpoint !== "string" || !meta.endpoint.startsWith("ws://127.0.0.1:")) {
        return null;
      }
    } else if (mode === "private_wss") {
      if (meta.qaLoopbackOnly !== false || !isPrivateWss(meta.advertisedEndpoint)) return null;
      if (normalizeEndpoint(meta.advertisedEndpoint) !== normalizeEndpoint(privateEndpoint)) return null;
    } else {
      return null;
    }
    if (meta.hasActiveInvite === true) {
      if (typeof meta.inviteExpiresAt !== "number" || Date.now() > meta.inviteExpiresAt) {
        return { ...meta, hasActiveInvite: false, qrPath: null };
      }
      if (
        typeof meta.qrPath !== "string" ||
        !meta.qrPath.startsWith(`${stateDir}/`) ||
        meta.qrPath.includes("..")
      ) {
        return { ...meta, hasActiveInvite: false, qrPath: null };
      }
    }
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
    const meta = enabled && endpointOk ? readBridgeMeta(mode, cfg.private_endpoint) : null;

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

    if (meta && meta.hasActiveInvite && meta.qrPath) {
      const ttlSec = Math.max(0, Math.ceil((meta.inviteExpiresAt - Date.now()) / 1000));
      card
        .child(
          div()
            .text_size(11)
            .text_color(t.dim)
            .child(
              mode === "loopback"
                ? `QA LOOPBACK ONLY (127.0.0.1) — synthetic session, expires in ${ttlSec}s.`
                : `Private WSS (${meta.advertisedEndpoint}) — one-time QR expires in ${ttlSec}s.`,
            ),
        )
        .child(div().p(8).rounded(6).bg("#ffffff").child(svg(meta.qrPath).w(180).h(180)))
        .child(div().text_size(11).text_color(t.foreground).child(`Devices paired: ${meta.devicesCount || 0}`));
    } else if (meta) {
      card.child(
        div()
          .text_size(12)
          .text_color(t.dim)
          .child(
            `Bridge running (${mode === "private_wss" ? meta.advertisedEndpoint : meta.endpoint}). No active invite — run 'herdr-mobile-bridge pair' to issue a one-time QR. Paired devices: ${meta.devicesCount || 0}.`,
          ),
      );
    } else {
      card.child(
        div()
          .text_size(12)
          .text_color(t.dim)
          .child(
            mode === "private_wss"
              ? `Private WSS endpoint validated (${cfg.private_endpoint}). Start herdr-mobile-bridge and run 'pair' to issue a one-time QR.`
              : "QA Loopback mode enabled. Start the loopback bridge daemon and run 'pair' to render a disposable QR.",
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
