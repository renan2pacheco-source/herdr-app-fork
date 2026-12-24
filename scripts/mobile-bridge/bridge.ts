import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";
import nacl from "tweetnacl";
import { WebSocketServer, type WebSocket } from "ws";
import QRCode from "qrcode";
import { E2EEChannel } from "./vendor-protocol/e2ee-channel.mjs";
import {
  DEFAULT_MOBILE_BRIDGE_CONFIG,
  validateBridgeConfig,
  validatePrivateWssEndpoint,
  type MobileBridgeConfig,
} from "./config.ts";

export { DEFAULT_MOBILE_BRIDGE_CONFIG, validateBridgeConfig, validatePrivateWssEndpoint } from "./config.ts";
export const PAIRING_TICKET_EXCHANGE_CAPABILITY = "pairing.ticket-exchange.v1";
export const EXCHANGE_PAIRING_TICKET_METHOD = "pairing.exchangeTicket";

const TERMINAL_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_/-]{0,63}$/;

export interface PersistedDeviceRecord {
  deviceId: string;
  tokenHash: string;
  scope: "mobile";
  createdAt: number;
}

interface PersistedBridgeState {
  version: 1;
  runtimeId: string;
  publicKeyB64: string;
  secretKeyB64: string;
  devices: PersistedDeviceRecord[];
}

export type AgentSessionReadOnlyMethod =
  | "agentSession.history"
  | "agentSession.subscribe"
  | "agentSession.subscribeStatus";

export interface AgentSessionRpcAdapter {
  call: (
    callerDeviceId: string,
    method: AgentSessionReadOnlyMethod,
    params: unknown,
    subscriptionId?: string,
  ) => Promise<{ ok: true; result: unknown } | { ok: false; error: { code: string; message: string } }>;
  pollSubscription?: (
    callerDeviceId: string,
    sessionId: string,
    subscriptionId: string,
  ) => Promise<{ ok: true; events: unknown[] } | { ok: false; error: { code: string; message: string } }>;
  unsubscribe?: (subscriptionId: string) => Promise<void> | void;
  onDeviceRevoked?: (deviceId: string) => Promise<void> | void;
}

export interface LoopbackBridgeOptions {
  config?: MobileBridgeConfig;
  stateDir?: string;
  qrSvgPath?: string;
  listenPort?: number;
  issueOnStart?: boolean;
  now?: () => number;
  ttlMs?: number;
  runHcReadOnly: (args: string[]) => Promise<unknown>;
  agentSession?: AgentSessionRpcAdapter;
}

export interface LoopbackMobileBridge {
  endpoint: string;
  advertisedEndpoint: string;
  publicKeyB64: string;
  oneTimeToken: string;
  expiresAt: number;
  pairingUrl: string;
  qrSvg: string;
  hasActiveInvite: () => boolean;
  issueInvite: (ttlMs?: number) => Promise<{ oneTimeToken: string; expiresAt: number; pairingUrl: string; qrSvg: string }>;
  expireOrCleanupQrIfNeeded: () => boolean;
  pushAgentSessionEvents: () => Promise<void>;
  listDevices: () => string[];
  revokeDevice: (deviceId: string) => boolean;
  close: () => Promise<void>;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function toBase64UrlNoPad(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function addSocketToMap(map: Map<string, Set<WebSocket>>, key: string, ws: WebSocket) {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(ws);
}

function loadOrInitState(stateDir: string | undefined): {
  runtimeId: string;
  keyPair: nacl.BoxKeyPair;
  devices: Map<string, PersistedDeviceRecord>;
  save: () => void;
} {
  const devices = new Map<string, PersistedDeviceRecord>();
  const statePath = stateDir ? join(stateDir, "mobile-bridge-state.json") : null;

  if (statePath && existsSync(statePath)) {
    const raw = JSON.parse(readFileSync(statePath, "utf8")) as PersistedBridgeState;
    if (raw.version === 1 && raw.publicKeyB64 && raw.secretKeyB64 && raw.runtimeId) {
      const publicKey = Uint8Array.from(Buffer.from(raw.publicKeyB64, "base64"));
      const secretKey = Uint8Array.from(Buffer.from(raw.secretKeyB64, "base64"));
      for (const dev of raw.devices ?? []) {
        devices.set(dev.tokenHash, dev);
      }
      const save = () => {
        if (!stateDir || !statePath) return;
        mkdirSync(stateDir, { recursive: true, mode: 0o700 });
        const payload: PersistedBridgeState = {
          version: 1,
          runtimeId: raw.runtimeId,
          publicKeyB64: raw.publicKeyB64,
          secretKeyB64: raw.secretKeyB64,
          devices: [...devices.values()],
        };
        writeFileSync(statePath, JSON.stringify(payload, null, 2), { mode: 0o600 });
        chmodSync(statePath, 0o600);
      };
      return { runtimeId: raw.runtimeId, keyPair: { publicKey, secretKey }, devices, save };
    }
  }

  const keyPair = nacl.box.keyPair();
  const runtimeId = `herdr-loopback-${randomBytes(6).toString("hex")}`;
  const publicKeyB64 = Buffer.from(keyPair.publicKey).toString("base64");
  const secretKeyB64 = Buffer.from(keyPair.secretKey).toString("base64");

  const save = () => {
    if (!stateDir || !statePath) return;
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const payload: PersistedBridgeState = {
      version: 1,
      runtimeId,
      publicKeyB64,
      secretKeyB64,
      devices: [...devices.values()],
    };
    writeFileSync(statePath, JSON.stringify(payload, null, 2), { mode: 0o600 });
    chmodSync(statePath, 0o600);
  };

  save();
  return { runtimeId, keyPair, devices, save };
}

export async function startMobileBridge(
  config: MobileBridgeConfig,
  opts: Omit<LoopbackBridgeOptions, "config">,
): Promise<LoopbackMobileBridge> {
  validateBridgeConfig(config);
  return startLoopbackMobileBridge({
    ...opts,
    config,
    stateDir: opts.stateDir ?? config.stateDir,
  });
}

export async function startLoopbackMobileBridge(
  opts: LoopbackBridgeOptions,
): Promise<LoopbackMobileBridge> {
  const cfg = opts.config ?? { enabled: true, mode: "loopback", stateDir: opts.stateDir };
  validateBridgeConfig(cfg);

  const now = opts.now ?? (() => Date.now());
  const defaultTtlMs = Math.min(Math.max(opts.ttlMs ?? 5 * 60_000, 1_000), 10 * 60_000);
  const stateDir = opts.stateDir ?? cfg.stateDir;
  const persisted = loadOrInitState(stateDir);
  const publicKeyB64 = Buffer.from(persisted.keyPair.publicKey).toString("base64");

  const issueOnStart = opts.issueOnStart ?? true;
  let currentInvite: { token: string; expiresAt: number; consumed: boolean } = issueOnStart
    ? {
        token: randomBytes(24).toString("hex"),
        expiresAt: now() + defaultTtlMs,
        consumed: false,
      }
    : {
        token: "",
        expiresAt: 0,
        consumed: true,
      };

  const inviteSockets = new Set<WebSocket>();
  const deviceSockets = new Map<string, Set<WebSocket>>();
  const allSockets = new Set<WebSocket>();
  const activeSubscriptions = new Map<
    string,
    Set<{ ws: WebSocket; subscriptionId: string; sessionId: string; send: (payload: string) => void }>
  >();
  let pollQueue: Promise<void> = Promise.resolve();

  const isDeviceSocketActive = (deviceId: string, ws: WebSocket) =>
    ws.readyState === ws.OPEN && Boolean(deviceSockets.get(deviceId)?.has(ws));

  const clearQrFile = () => {
    if (opts.qrSvgPath) {
      rmSync(opts.qrSvgPath, { force: true });
    }
  };

  const expireOrCleanupQrIfNeeded = () => {
    if (currentInvite.consumed || now() > currentInvite.expiresAt) {
      clearQrFile();
      return true;
    }
    return false;
  };

  const server = new WebSocketServer({ host: "127.0.0.1", port: opts.listenPort ?? 0 });

  server.on("connection", (ws: WebSocket) => {
    allSockets.add(ws);
    const connectionId = randomBytes(8).toString("hex");
    let activeDeviceId: string | null = null;
    let authedViaInviteToken: string | null = null;
    let socketClosed = false;

    ws.once("close", () => {
      socketClosed = true;
      allSockets.delete(ws);
      inviteSockets.delete(ws);
      if (activeDeviceId) {
        deviceSockets.get(activeDeviceId)?.delete(ws);
        const subs = activeSubscriptions.get(activeDeviceId);
        if (subs) {
          for (const sub of [...subs]) {
            if (sub.ws === ws) {
              subs.delete(sub);
              void opts.agentSession?.unsubscribe?.(sub.subscriptionId);
            }
          }
          if (subs.size === 0) activeSubscriptions.delete(activeDeviceId);
        }
      }
    });

    const channel = new E2EEChannel(ws, {
      serverSecretKey: persisted.keyPair.secretKey,
      resolveAuthenticatedDevice: (candidate: string) => {
        const rec = persisted.devices.get(sha256Hex(candidate));
        if (rec) {
          activeDeviceId = rec.deviceId;
          addSocketToMap(deviceSockets, rec.deviceId, ws);
          return {
            deviceId: rec.deviceId,
            scope: rec.scope,
            clientId: rec.deviceId,
            callerFingerprint: "loopback-device",
            credentialRevision: 1,
            deviceToken: candidate,
          };
        }
        if (
          !currentInvite.consumed &&
          candidate === currentInvite.token &&
          now() <= currentInvite.expiresAt
        ) {
          authedViaInviteToken = candidate;
          inviteSockets.add(ws);
          return {
            deviceId: "pending-pairing",
            scope: "mobile",
            clientId: "pending-pairing",
            callerFingerprint: "loopback-invite",
            credentialRevision: 0,
            deviceToken: candidate,
          };
        }
        if (now() > currentInvite.expiresAt) {
          clearQrFile();
        }
        return null;
      },
      onReady: () => {},
      onError: (code: number, reason: string) => ws.close(code, reason),
    });

    channel.onMessage(async (plaintext: string, reply: (body: string) => void) => {
      let req: { id?: unknown; method?: unknown; params?: any };
      try {
        req = JSON.parse(plaintext);
      } catch {
        reply(JSON.stringify({ id: null, ok: false, error: { code: "invalid_json", message: "invalid JSON" } }));
        return;
      }
      const id = req.id ?? null;
      const method = typeof req.method === "string" ? req.method : "";

      if (method === "status.get") {
        reply(
          JSON.stringify({
            id,
            ok: true,
            result: {
              runtimeId: persisted.runtimeId,
              deviceScope: "mobile",
              qaLoopbackOnly: cfg.mode === "loopback",
              capabilities: [PAIRING_TICKET_EXCHANGE_CAPABILITY],
            },
            _meta: { runtimeId: persisted.runtimeId },
          }),
        );
        return;
      }

      if (method === EXCHANGE_PAIRING_TICKET_METHOD) {
        const nextToken = typeof req.params?.deviceToken === "string" ? req.params.deviceToken.trim() : "";
        if (!authedViaInviteToken || activeDeviceId) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "invalid_ticket_exchange", message: "socket is not an active pairing invite" },
            }),
          );
          return;
        }
        if (currentInvite.consumed || authedViaInviteToken !== currentInvite.token) {
          clearQrFile();
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "invite_already_consumed", message: "pairing invite already consumed" },
            }),
          );
          ws.close(4003, "pairing_invite_consumed");
          return;
        }
        if (now() > currentInvite.expiresAt) {
          clearQrFile();
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "expired_invite", message: "pairing invite has expired" },
            }),
          );
          inviteSockets.delete(ws);
          ws.close(4003, "pairing_invite_expired");
          return;
        }
        const nextHash = sha256Hex(nextToken);
        if (
          nextToken.length < 16 ||
          nextToken.length > 256 ||
          nextToken === currentInvite.token ||
          persisted.devices.has(nextHash)
        ) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "invalid_device_token", message: "deviceToken must be unique and non-invite" },
            }),
          );
          return;
        }

        currentInvite.consumed = true;
        clearQrFile();

        const deviceId = `mobile-${randomBytes(6).toString("hex")}`;
        persisted.devices.set(nextHash, {
          deviceId,
          tokenHash: nextHash,
          scope: "mobile",
          createdAt: now(),
        });
        persisted.save();

        activeDeviceId = deviceId;
        authedViaInviteToken = null;
        inviteSockets.delete(ws);
        addSocketToMap(deviceSockets, deviceId, ws);

        for (const other of [...inviteSockets]) {
          inviteSockets.delete(other);
          other.close(4003, "pairing_invite_consumed");
        }

        reply(
          JSON.stringify({
            id,
            ok: true,
            result: { variant: "ticket-exchanged", deviceId },
            _meta: { runtimeId: persisted.runtimeId },
          }),
        );
        return;
      }

      if (method === "herdr.ls" || method === "herdr.get") {
        if (!activeDeviceId) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: {
                code: "ticket_exchange_required",
                message: "pairing ticket must be exchanged before accessing workspace data",
              },
            }),
          );
          return;
        }
        try {
          let result: unknown;
          if (method === "herdr.ls") {
            result = await opts.runHcReadOnly(["ls", "--json"]);
          } else {
            const terminal = typeof req.params?.terminal === "string" ? req.params.terminal : "";
            if (!TERMINAL_ID_RE.test(terminal)) {
              reply(
                JSON.stringify({
                  id,
                  ok: false,
                  error: { code: "invalid_params", message: "invalid terminal identifier" },
                }),
              );
              return;
            }
            result = await opts.runHcReadOnly(["get", "--json", terminal]);
          }
          reply(JSON.stringify({ id, ok: true, result, _meta: { runtimeId: persisted.runtimeId } }));
        } catch (err) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "hc_error", message: err instanceof Error ? err.message : String(err) },
            }),
          );
        }
        return;
      }

      if (
        method === "agentSession.history" ||
        method === "agentSession.subscribe" ||
        method === "agentSession.subscribeStatus"
      ) {
        if (!activeDeviceId) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: {
                code: "ticket_exchange_required",
                message: "pairing ticket must be exchanged before accessing agent sessions",
              },
            }),
          );
          return;
        }
        if (!opts.agentSession) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "method_not_allowed", message: `RPC method '${method}' is not enabled` },
            }),
          );
          return;
        }
        const callerDeviceId = activeDeviceId;
        const subscriptionId =
          method === "agentSession.subscribe" && typeof req.params?.session_id === "string"
            ? `${connectionId}:${req.params.session_id}`
            : undefined;
        const res = await opts.agentSession.call(callerDeviceId, method, req.params ?? {}, subscriptionId);
        // Re-validate socket + active device grant after await so revoke/disconnect never emits late replies.
        if (socketClosed || !isDeviceSocketActive(callerDeviceId, ws)) {
          if (subscriptionId) {
            void opts.agentSession.unsubscribe?.(subscriptionId);
          }
          return;
        }
        if (!res.ok) {
          reply(JSON.stringify({ id, ok: false, error: res.error }));
          return;
        }
        if (subscriptionId && typeof req.params?.session_id === "string") {
          let set = activeSubscriptions.get(callerDeviceId);
          if (!set) {
            set = new Set();
            activeSubscriptions.set(callerDeviceId, set);
          }
          set.add({
            ws,
            subscriptionId,
            sessionId: req.params.session_id,
            send: reply,
          });
        }
        reply(JSON.stringify({ id, ok: true, result: res.result, _meta: { runtimeId: persisted.runtimeId } }));
        return;
      }

      reply(
        JSON.stringify({
          id,
          ok: false,
          error: { code: "method_not_allowed", message: `RPC method '${method}' is not allowed` },
        }),
      );
    });

    ws.on("message", (data: Buffer) => {
      channel.handleRawMessage(data.toString());
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("listening", () => resolve());
    server.once("error", reject);
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  if (!port) {
    throw new Error("failed to bind loopback bridge port");
  }
  const endpoint = `ws://127.0.0.1:${port}`;
  const advertisedEndpoint =
    cfg.mode === "private_wss" && cfg.privateEndpoint
      ? validatePrivateWssEndpoint(cfg.privateEndpoint)
      : endpoint;

  const buildOfferUrl = (token: string) =>
    `orca://pair?code=${toBase64UrlNoPad(
      JSON.stringify({
        v: 2,
        endpoint: advertisedEndpoint,
        deviceToken: token,
        publicKeyB64,
        scope: "mobile",
      }),
    )}`;

  const writeQrIfConfigured = async (url: string) => {
    const svg = await QRCode.toString(url, { type: "svg", margin: 1 });
    if (opts.qrSvgPath) {
      writeFileSync(opts.qrSvgPath, svg, { mode: 0o600 });
      chmodSync(opts.qrSvgPath, 0o600);
    }
    return svg;
  };

  const pairingUrl = issueOnStart ? buildOfferUrl(currentInvite.token) : "";
  const qrSvg = issueOnStart ? await writeQrIfConfigured(pairingUrl) : "";

  return {
    endpoint,
    advertisedEndpoint,
    publicKeyB64,
    oneTimeToken: currentInvite.token,
    expiresAt: currentInvite.expiresAt,
    pairingUrl,
    qrSvg,
    hasActiveInvite() {
      return !currentInvite.consumed && currentInvite.token.length > 0 && now() <= currentInvite.expiresAt;
    },
    async issueInvite(ttlMs?: number) {
      for (const s of [...inviteSockets]) {
        inviteSockets.delete(s);
        s.close(4003, "pairing_invite_superseded");
      }
      const nextTtl = Math.min(Math.max(ttlMs ?? defaultTtlMs, 1_000), 10 * 60_000);
      currentInvite = {
        token: randomBytes(24).toString("hex"),
        expiresAt: now() + nextTtl,
        consumed: false,
      };
      const nextUrl = buildOfferUrl(currentInvite.token);
      const nextSvg = await writeQrIfConfigured(nextUrl);
      return {
        oneTimeToken: currentInvite.token,
        expiresAt: currentInvite.expiresAt,
        pairingUrl: nextUrl,
        qrSvg: nextSvg,
      };
    },
    expireOrCleanupQrIfNeeded,
    pushAgentSessionEvents() {
      const run = async () => {
        if (!opts.agentSession?.pollSubscription) return;
        for (const [deviceId, subs] of [...activeSubscriptions.entries()]) {
          for (const sub of [...subs]) {
            if (!isDeviceSocketActive(deviceId, sub.ws)) {
              subs.delete(sub);
              void opts.agentSession.unsubscribe?.(sub.subscriptionId);
              continue;
            }
            const res = await opts.agentSession.pollSubscription(deviceId, sub.sessionId, sub.subscriptionId);
            if (!subs.has(sub) || !isDeviceSocketActive(deviceId, sub.ws)) {
              subs.delete(sub);
              void opts.agentSession.unsubscribe?.(sub.subscriptionId);
              continue;
            }
            if (!res.ok) {
              subs.delete(sub);
              sub.send(JSON.stringify({ method: "agentSession.revoked", error: res.error }));
              sub.ws.close(4003, res.error.code);
              continue;
            }
            for (const event of res.events) {
              sub.send(JSON.stringify({ method: "agentSession.event", params: event }));
            }
          }
          if (subs.size === 0) activeSubscriptions.delete(deviceId);
        }
      };
      pollQueue = pollQueue.then(run, run);
      return pollQueue;
    },
    listDevices() {
      return [...persisted.devices.values()].map((d) => d.deviceId);
    },
    revokeDevice(deviceId: string) {
      let removed = false;
      for (const [hash, rec] of [...persisted.devices.entries()]) {
        if (rec.deviceId === deviceId) {
          persisted.devices.delete(hash);
          removed = true;
        }
      }
      if (removed) {
        persisted.save();
      }
      activeSubscriptions.delete(deviceId);
      void opts.agentSession?.onDeviceRevoked?.(deviceId);
      const sockets = deviceSockets.get(deviceId);
      if (sockets) {
        for (const s of [...sockets]) {
          s.close(4003, "device_revoked");
        }
        deviceSockets.delete(deviceId);
      }
      return removed;
    },
    async close() {
      clearQrFile();
      for (const ws of [...allSockets]) ws.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
