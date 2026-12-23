// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-relay-pairing-offer.ts
import * as z2 from "zod";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits.ts
var PAIRING_CODE_MAX_CHARACTERS = 128 * 1024;
var PAIRING_INPUT_MAX_CHARACTERS = PAIRING_CODE_MAX_CHARACTERS + 1024;
var PAIRING_ENDPOINT_MAX_CHARACTERS = 16 * 1024;
var PAIRING_DEVICE_TOKEN_MAX_CHARACTERS = 64 * 1024;
var PAIRING_PUBLIC_KEY_MAX_CHARACTERS = 4 * 1024;
var PAIRING_RELAY_URL_MAX_CHARACTERS = 2048;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/host-status/runtime-host-descriptor.ts
import * as z from "zod";
var RuntimeHostDescriptorSchema = z.object({
  installationId: z.string().regex(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
  machineBinding: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional()
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/schema/lazy-zod-schema.ts
import { globalRegistry } from "zod";
var lazyResolvers = new WeakMap;
function lazyZodSchema(factory) {
  let materialized;
  let maskedInternals;
  const resolve = () => {
    if (materialized === undefined) {
      materialized = factory();
      const meta = globalRegistry.get(materialized);
      if (meta !== undefined) {
        globalRegistry.add(proxy, meta);
      }
    }
    return materialized;
  };
  const internals = (schema) => {
    if (maskedInternals === undefined) {
      maskedInternals = new Proxy(schema._zod, {
        get(target, prop) {
          if (prop === "processJSONSchema") {
            return;
          }
          return target[prop];
        },
        has(target, prop) {
          return prop === "processJSONSchema" ? false : Reflect.has(target, prop);
        }
      });
    }
    return maskedInternals;
  };
  const proxy = new Proxy({}, {
    get(_target, prop) {
      const schema = resolve();
      if (prop === "_zod") {
        return internals(schema);
      }
      const value = schema[prop];
      return typeof value === "function" ? value.bind(schema) : value;
    },
    has(_target, prop) {
      return Reflect.has(resolve(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(resolve());
    },
    getOwnPropertyDescriptor(_target, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(resolve(), prop);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(resolve());
    }
  });
  lazyResolvers.set(proxy, resolve);
  return proxy;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-relay-pairing-offer.ts
var PAIRING_OFFER_VERSION = 2;
var PairingScopeSchema = lazyZodSchema(() => z2.enum(["mobile", "runtime"]));
var BASE64URL_16_PATTERN = /^[A-Za-z0-9_-]{16}$/;
var BASE64URL_43_PATTERN = /^[A-Za-z0-9_-]{43}$/;
var MAX_INVITE_TTL_MS = 10 * 60 * 1000;
var INVITE_EXPIRY_CLOCK_SKEW_MS = 30 * 1000;
function isCanonicalHttpsOrigin(value) {
  if (value.length > PAIRING_RELAY_URL_MAX_CHARACTERS || new TextEncoder().encode(value).length > PAIRING_RELAY_URL_MAX_CHARACTERS) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && value === parsed.origin;
  } catch {
    return false;
  }
}
function isCanonicalBase64Key(value) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    return false;
  }
  try {
    const decoded = atob(value);
    return decoded.length === 32 && btoa(decoded) === value;
  } catch {
    return false;
  }
}
var PAIRING_RELAY_OFFER_FIELDS = {
  v: lazyZodSchema(() => z2.literal(1)),
  directorUrl: lazyZodSchema(() => z2.string().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  cellUrl: lazyZodSchema(() => z2.string().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  assignmentEpoch: lazyZodSchema(() => z2.number().int().min(0).max(Number.MAX_SAFE_INTEGER)),
  relayHostId: lazyZodSchema(() => z2.string().regex(BASE64URL_16_PATTERN)),
  inviteToken: lazyZodSchema(() => z2.string().regex(BASE64URL_43_PATTERN)),
  e2eeFraming: lazyZodSchema(() => z2.literal(2))
};
function createPairingOfferSchema(now = () => Date.now()) {
  const relaySchema = z2.object({
    ...PAIRING_RELAY_OFFER_FIELDS,
    inviteExpiresAt: z2.number().int().refine((value) => {
      const currentTime = now();
      return value > currentTime && value <= currentTime + MAX_INVITE_TTL_MS + INVITE_EXPIRY_CLOCK_SKEW_MS;
    }, "Expected a future invite expiry no more than 10 minutes away")
  });
  return z2.object({
    v: z2.literal(PAIRING_OFFER_VERSION),
    endpoint: z2.string().min(1).max(PAIRING_ENDPOINT_MAX_CHARACTERS),
    deviceToken: z2.string().min(1).max(PAIRING_DEVICE_TOKEN_MAX_CHARACTERS),
    publicKeyB64: z2.string().min(1).max(PAIRING_PUBLIC_KEY_MAX_CHARACTERS),
    pairedDeviceId: z2.string().min(1).max(128).optional(),
    scope: PairingScopeSchema.optional(),
    relay: relaySchema.optional(),
    hostDescriptor: RuntimeHostDescriptorSchema.optional().catch(undefined)
  }).superRefine((offer, ctx) => {
    if (offer.relay && offer.scope === "runtime") {
      ctx.addIssue({
        code: "custom",
        path: ["relay"],
        message: "Relay is invalid for runtime scope"
      });
    }
    if (offer.relay && !isCanonicalBase64Key(offer.publicKeyB64)) {
      ctx.addIssue({
        code: "custom",
        path: ["publicKeyB64"],
        message: "Relay offers require a canonical 32-byte public key"
      });
    }
  });
}
var PairingOfferSchema = lazyZodSchema(() => createPairingOfferSchema());
export {
  PAIRING_OFFER_VERSION,
  PAIRING_RELAY_OFFER_FIELDS,
  PairingOfferSchema,
  createPairingOfferSchema
};
