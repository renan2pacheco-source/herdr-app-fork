import { randomBytes } from "node:crypto";
import nacl from "tweetnacl";
import { WebSocketServer, type WebSocket } from "ws";
import QRCode from "qrcode";
import { E2EEChannel } from "./vendor-protocol/e2ee-channel.mjs";

export const PAIRING_TICKET_EXCHANGE_CAPABILITY = "pairing.ticket-exchange.v1";
export const EXCHANGE_PAIRING_TICKET_METHOD = "pairing.exchangeTicket";

export interface LoopbackBridgeOptions {
  now?: () => number;
  ttlMs?: number;
  runHcReadOnly: (args: string[]) => Promise<unknown>;
}

export interface LoopbackMobileBridge {
  endpoint: string;
  publicKeyB64: string;
  oneTimeToken: string;
  expiresAt: number;
  pairingUrl: string;
  qrSvg: string;
  issueInvite: (ttlMs?: number) => { oneTimeToken: string; expiresAt: number; pairingUrl: string };
  listDevices: () => string[];
  revokeDevice: (deviceId: string) => boolean;
  close: () => Promise<void>;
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

export async function startLoopbackMobileBridge(
  opts: LoopbackBridgeOptions,
): Promise<LoopbackMobileBridge> {
  const now = opts.now ?? (() => Date.now());
  const defaultTtlMs = Math.min(Math.max(opts.ttlMs ?? 5 * 60_000, 1_000), 10 * 60_000);
  const keyPair = nacl.box.keyPair();
  const publicKeyB64 = Buffer.from(keyPair.publicKey).toString("base64");
  const runtimeId = `herdr-loopback-${randomBytes(6).toString("hex")}`;

  // Active one-time invite (only one unconsumed invite at a time per bridge).
  let currentInvite: { token: string; expiresAt: number; consumed: boolean } = {
    token: randomBytes(24).toString("hex"),
    expiresAt: now() + defaultTtlMs,
    consumed: false,
  };

  const deviceTokens = new Map<string, string>();
  const inviteSockets = new Set<WebSocket>();
  const deviceSockets = new Map<string, Set<WebSocket>>();
  const allSockets = new Set<WebSocket>();

  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });

  server.on("connection", (ws: WebSocket) => {
    allSockets.add(ws);
    let activeDeviceId: string | null = null;
    let authedViaInviteToken: string | null = null;

    ws.once("close", () => {
      allSockets.delete(ws);
      inviteSockets.delete(ws);
      if (activeDeviceId) {
        deviceSockets.get(activeDeviceId)?.delete(ws);
      }
    });

    const channel = new E2EEChannel(ws, {
      serverSecretKey: keyPair.secretKey,
      resolveAuthenticatedDevice: (candidate: string) => {
        const deviceId = deviceTokens.get(candidate);
        if (deviceId) {
          activeDeviceId = deviceId;
          addSocketToMap(deviceSockets, deviceId, ws);
          return {
            deviceId,
            scope: "mobile",
            clientId: candidate,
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
            clientId: candidate,
            callerFingerprint: "loopback-invite",
            credentialRevision: 0,
            deviceToken: candidate,
          };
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
              runtimeId,
              deviceScope: "mobile",
              qaLoopbackOnly: true,
              capabilities: [PAIRING_TICKET_EXCHANGE_CAPABILITY],
            },
            _meta: { runtimeId },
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
        if (
          nextToken.length < 16 ||
          nextToken.length > 256 ||
          nextToken === currentInvite.token ||
          deviceTokens.has(nextToken)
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
        const deviceId = `mobile-${randomBytes(6).toString("hex")}`;
        deviceTokens.set(nextToken, deviceId);
        activeDeviceId = deviceId;
        authedViaInviteToken = null;
        inviteSockets.delete(ws);
        addSocketToMap(deviceSockets, deviceId, ws);

        // Invalidate all other sockets still authenticated with the consumed invite.
        for (const other of [...inviteSockets]) {
          inviteSockets.delete(other);
          other.close(4003, "pairing_invite_consumed");
        }

        reply(
          JSON.stringify({
            id,
            ok: true,
            result: { variant: "ticket-exchanged", deviceId },
            _meta: { runtimeId },
          }),
        );
        return;
      }

      if (method === "herdr.ls") {
        // Invite-only connections must complete ticket exchange before reading workspace data.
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
          const result = await opts.runHcReadOnly(["ls", "--json"]);
          reply(JSON.stringify({ id, ok: true, result, _meta: { runtimeId } }));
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

  const buildOfferUrl = (token: string) =>
    `orca://pair?code=${toBase64UrlNoPad(
      JSON.stringify({
        v: 2,
        endpoint,
        deviceToken: token,
        publicKeyB64,
        scope: "mobile",
      }),
    )}`;

  const pairingUrl = buildOfferUrl(currentInvite.token);
  const qrSvg = await QRCode.toString(pairingUrl, { type: "svg", margin: 1 });

  return {
    endpoint,
    publicKeyB64,
    oneTimeToken: currentInvite.token,
    expiresAt: currentInvite.expiresAt,
    pairingUrl,
    qrSvg,
    issueInvite(ttlMs?: number) {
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
      return {
        oneTimeToken: currentInvite.token,
        expiresAt: currentInvite.expiresAt,
        pairingUrl: buildOfferUrl(currentInvite.token),
      };
    },
    listDevices() {
      return [...deviceTokens.values()];
    },
    revokeDevice(deviceId: string) {
      let removed = false;
      for (const [tok, id] of [...deviceTokens.entries()]) {
        if (id === deviceId) {
          deviceTokens.delete(tok);
          removed = true;
        }
      }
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
      for (const ws of [...allSockets]) ws.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
