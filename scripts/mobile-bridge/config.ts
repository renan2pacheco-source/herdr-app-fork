export type MobileBridgeMode = "loopback" | "private_wss";

export interface MobileBridgeConfig {
  enabled: boolean;
  mode: MobileBridgeMode;
  /** Required when mode === "private_wss" (e.g. wss://desktop.tailnet.ts.net:8443). */
  privateEndpoint?: string;
  stateDir?: string;
}

export const DEFAULT_MOBILE_BRIDGE_CONFIG: MobileBridgeConfig = {
  enabled: false,
  mode: "loopback",
};

function isPrivateOrTailscaleHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower.endsWith(".ts.net")) return true;
  if (lower === "localhost" || lower === "127.0.0.1" || lower === "::1") return false;
  // Tailscale CGNAT 100.64.0.0/10
  const m4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(lower);
  if (m4) {
    const [a, b] = [Number(m4[1]), Number(m4[2])];
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }
  // Tailscale IPv6 fd7a:115c:a1e0::/48
  if (lower.startsWith("[fd7a:115c:a1e0:") || lower.startsWith("fd7a:115c:a1e0:")) return true;
  return false;
}

export function validatePrivateWssEndpoint(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_private_endpoint: must be a valid wss:// URL");
  }
  if (url.protocol !== "wss:") {
    throw new Error("invalid_private_endpoint: private endpoint must use wss://");
  }
  if (url.username || url.password) {
    throw new Error("invalid_private_endpoint: credentials in URL are forbidden");
  }
  if (!url.hostname || url.hostname === "0.0.0.0" || url.hostname === "[::]") {
    throw new Error("invalid_private_endpoint: wildcard bind host is forbidden");
  }
  if (!isPrivateOrTailscaleHost(url.hostname)) {
    throw new Error(
      "invalid_private_endpoint: host must be a Tailscale (.ts.net / 100.64.0.0/10 / fd7a:115c:a1e0::/48) or RFC1918 private host",
    );
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

export function validateBridgeConfig(cfg: MobileBridgeConfig): void {
  if (!cfg.enabled) {
    throw new Error("bridge_disabled: mobile bridge is opt-in and disabled by default");
  }
  if (cfg.mode === "private_wss") {
    if (!cfg.privateEndpoint) {
      throw new Error("invalid_private_endpoint: privateEndpoint is required for private_wss mode");
    }
    validatePrivateWssEndpoint(cfg.privateEndpoint);
  }
}
