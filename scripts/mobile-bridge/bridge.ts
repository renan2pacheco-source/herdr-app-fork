import { randomBytes } from "node:crypto";
import nacl from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/node_modules/tweetnacl/nacl-fast.js";
import { WebSocketServer, type WebSocket } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/node_modules/ws/index.js";
import QRCode from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/node_modules/qrcode/lib/index.js";
import { E2EEChannel } from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/e2ee-channel.ts";
import {
  EXCHANGE_PAIRING_TICKET_METHOD,
  PAIRING_TICKET_EXCHANGE_RUNTIME_CAPABILITY,
} from "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/ticket-exchange-capability.ts";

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
  close: () => Promise<void>;
}

function toBase64UrlNoPad(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export async function startLoopbackMobileBridge(
  opts: LoopbackBridgeOptions,
): Promise<LoopbackMobileBridge> {
  const now = opts.now ?? (() => Date.now());
  const ttlMs = Math.min(Math.max(opts.ttlMs ?? 5 * 60_000, 1_000), 10 * 60_000);
  const expiresAt = now() + ttlMs;
  const keyPair = nacl.box.keyPair();
  const publicKeyB64 = Buffer.from(keyPair.publicKey).toString("base64");
  const oneTimeToken = randomBytes(24).toString("hex");
  const runtimeId = `herdr-loopback-${randomBytes(6).toString("hex")}`;

  let inviteConsumed = false;
  const deviceTokens = new Map<string, string>();

  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  const sockets = new Set<WebSocket>();

  server.on("connection", (ws: WebSocket) => {
    sockets.add(ws);
    ws.once("close", () => sockets.delete(ws));

    let authedWithInvite = false;
    const channel = new E2EEChannel(ws, {
      serverSecretKey: keyPair.secretKey,
      resolveAuthenticatedDevice: (candidate) => {
        const deviceId = deviceTokens.get(candidate);
        if (deviceId) {
          return {
            deviceId,
            scope: "mobile",
            clientId: candidate,
            callerFingerprint: "loopback-device",
            credentialRevision: 1,
            deviceToken: candidate,
          };
        }
        if (!inviteConsumed && candidate === oneTimeToken && now() <= expiresAt) {
          authedWithInvite = true;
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
      onError: (code, reason) => ws.close(code, reason),
    });

    channel.onMessage(async (plaintext, reply) => {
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
              capabilities: [PAIRING_TICKET_EXCHANGE_RUNTIME_CAPABILITY],
            },
            _meta: { runtimeId },
          }),
        );
        return;
      }

      if (method === EXCHANGE_PAIRING_TICKET_METHOD) {
        const nextToken = typeof req.params?.deviceToken === "string" ? req.params.deviceToken.trim() : "";
        if (nextToken.length < 16 || nextToken.length > 256 || !authedWithInvite || inviteConsumed) {
          reply(
            JSON.stringify({
              id,
              ok: false,
              error: { code: "invalid_ticket_exchange", message: "cannot exchange pairing ticket" },
            }),
          );
          return;
        }
        inviteConsumed = true;
        const deviceId = `mobile-${randomBytes(6).toString("hex")}`;
        deviceTokens.set(nextToken, deviceId);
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
  const offer = {
    v: 2,
    endpoint,
    deviceToken: oneTimeToken,
    publicKeyB64,
    scope: "mobile",
  };
  const pairingUrl = `orca://pair?code=${toBase64UrlNoPad(JSON.stringify(offer))}`;
  const qrSvg = await QRCode.toString(pairingUrl, { type: "svg", margin: 1 });

  return {
    endpoint,
    publicKeyB64,
    oneTimeToken,
    expiresAt,
    pairingUrl,
    qrSvg,
    async close() {
      for (const ws of sockets) ws.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
