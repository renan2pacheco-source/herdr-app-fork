// Opt-in Desktop->Mobile pairing overlay (disabled by default).
// Shows disabled state & setup guidance unless mobile_bridge.enabled is true and
// a valid loopback (QA) or private wss:// (Tailscale) transport is configured.
// Never logs tokens/QR, never creates a LAN/relay bind, and never claims a phone is connected.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, closeOverlay, exec, settings, theme, window } from "herdr";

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

function normalizeEndpoint(ep) {
  if (typeof ep !== "string") return "";
  try {
    const url = new URL(ep.trim());
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function readBridgeConfig() {
  const s = settings() || {};
  const cfg = s.mobile_bridge || { enabled: false, mode: "loopback" };
  const enabled = cfg.enabled === true;
  const mode = cfg.mode || "loopback";
  const modeOk = mode === "loopback" || mode === "private_wss";
  const endpointOk = modeOk && (mode === "loopback" || isPrivateWss(cfg.private_endpoint));
  const normalizedEndpoint = mode === "private_wss" && endpointOk ? normalizeEndpoint(cfg.private_endpoint) : "";
  const fingerprint = `${enabled ? 1 : 0}:${modeOk ? mode : "invalid"}:${normalizedEndpoint}`;
  return { cfg, enabled, mode, modeOk, endpointOk, normalizedEndpoint, fingerprint };
}

async function readBridgeMeta(mode, privateEndpoint) {
  try {
    const out = await exec("sh", [
      "-c",
      'dir="${HERDR_MOBILE_BRIDGE_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/herdr-mobile-bridge}"; [ -n "$dir" ] || exit 1; cdir=$(cd -P "$dir" 2>/dev/null && pwd -P) || exit 1; [ -O "$cdir" ] && [ -f "$cdir/meta.json" ] && [ ! -L "$cdir/meta.json" ] && [ -O "$cdir/meta.json" ] || exit 1; printf "%s\n" "$cdir"; cat "$cdir/meta.json"',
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
      if (typeof meta.inviteExpiresAt !== "number" || !Number.isFinite(meta.inviteExpiresAt) || Date.now() >= meta.inviteExpiresAt) {
        return { ...meta, hasActiveInvite: false, qrPath: null };
      }
      if (meta.qrPath !== `${stateDir}/qr.svg`) {
        return { ...meta, hasActiveInvite: false, qrPath: null };
      }
      const qrCheck = await exec("sh", [
        "-c",
        '[ ! -L "$1" ] && [ -f "$1" ] && [ -O "$1" ]',
        "sh",
        meta.qrPath,
      ]);
      if (!qrCheck || qrCheck.code !== 0) {
        return { ...meta, hasActiveInvite: false, qrPath: null };
      }
    }
    return meta;
  } catch {
    return null;
  }
}

export default class MobilePair extends View {
  init(_props, cx) {
    this.meta = null;
    this.metaFingerprint = null;
    this.metaEpoch = 0;
    this.refreshing = false;
    this.closed = false;
    this.timer = null;
    if (typeof checking === "function" && checking()) return;
    cx.spawn(async (cx) => {
      await this.refreshMeta();
      if (!this.closed) cx.notify();
    });
    this.timer = cx.timer.every(3000, (cx) => {
      if (this.closed || this.refreshing || !window()?.visible) return;
      const current = readBridgeConfig();
      if (!current.enabled || !current.endpointOk) {
        if (this.meta !== null || this.metaFingerprint !== null) {
          this.meta = null;
          this.metaFingerprint = null;
          cx.notify();
        }
        return;
      }
      cx.spawn(async (cx) => {
        await this.refreshMeta();
        if (!this.closed) cx.notify();
      });
    });
  }

  close() {
    this.closed = true;
    this.timer?.cancel?.();
  }

  async refreshMeta() {
    const epoch = (this.metaEpoch = (this.metaEpoch || 0) + 1);
    const current = readBridgeConfig();
    if (!current.enabled || !current.endpointOk) {
      this.meta = null;
      this.metaFingerprint = null;
      return;
    }
    this.refreshing = true;
    try {
      const meta = await readBridgeMeta(current.mode, current.cfg.private_endpoint);
      if (this.closed) return;
      const after = readBridgeConfig();
      if (
        this.metaEpoch !== epoch ||
        !after.enabled ||
        !after.endpointOk ||
        after.fingerprint !== current.fingerprint
      ) {
        if (this.metaEpoch === epoch) {
          this.meta = null;
          this.metaFingerprint = null;
        }
        return;
      }
      this.meta = meta;
      this.metaFingerprint = meta ? current.fingerprint : null;
    } finally {
      this.refreshing = false;
    }
  }

  render() {
    const t = theme();
    const current = readBridgeConfig();
    const { cfg, enabled, mode, endpointOk, fingerprint } = current;
    const meta = enabled && endpointOk && this.metaFingerprint === fingerprint ? (this.meta ?? null) : null;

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

    const inviteExpiresAt = meta?.inviteExpiresAt;
    const inviteExpired =
      meta?.hasActiveInvite === true &&
      typeof inviteExpiresAt === "number" &&
      (!Number.isFinite(inviteExpiresAt) || Date.now() >= inviteExpiresAt);

    if (meta && meta.hasActiveInvite && meta.qrPath && !inviteExpired) {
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
            inviteExpired
              ? `QR invite expired — run 'herdr-mobile-bridge pair' to issue a new one-time QR. Paired devices: ${meta.devicesCount || 0}.`
              : `Bridge running (${mode === "private_wss" ? meta.advertisedEndpoint : meta.endpoint}). No active invite — run 'herdr-mobile-bridge pair' to issue a one-time QR. Paired devices: ${meta.devicesCount || 0}.`,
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
