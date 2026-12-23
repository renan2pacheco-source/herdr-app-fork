// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts
import { existsSync as existsSync2 } from "node:fs";
import { join as join2 } from "node:path";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-content/node-bounded-file-reader.ts
import { closeSync, constants, fstatSync, openSync, readSync, statSync } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/text/format-bytes.ts
function formatFileSize(bytes, rounding) {
  const kilobytes = rounding === "down" ? Math.floor(bytes / 1024) : Math.ceil(bytes / 1024);
  return kilobytes < 1024 ? `${kilobytes} KB` : formatMegabytesOrLarger(bytes, rounding);
}
function formatMegabytesOrLarger(bytes, rounding) {
  const megabytes = toTenths(bytes, 1024 ** 2, rounding);
  if (Number(megabytes) < 1024) {
    return `${megabytes} MB`;
  }
  const gigabytes = toTenths(bytes, 1024 ** 3, rounding);
  return Number(gigabytes) < 1024 ? `${gigabytes} GB` : `${toTenths(bytes, 1024 ** 4, rounding)} TB`;
}
function toTenths(bytes, unitBytes, rounding) {
  if (rounding === undefined) {
    return (bytes / unitBytes).toFixed(1);
  }
  const tenths = bytes * 10 / unitBytes;
  return ((rounding === "up" ? Math.ceil(tenths) : Math.floor(tenths)) / 10).toFixed(1);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-content/node-bounded-file-reader.ts
var MIN_GROWTH_BYTES = 64 * 1024;

class NodeFileReadTooLargeError extends Error {
  observedBytes;
  maxBytes;
  constructor(observedBytes, maxBytes) {
    super(`File too large: ${formatFileSize(observedBytes)} exceeds ${formatFileSize(maxBytes)} limit`);
    this.observedBytes = observedBytes;
    this.maxBytes = maxBytes;
    this.name = "NodeFileReadTooLargeError";
  }
}

class NodeFileNotRegularError extends Error {
  constructor() {
    super("Expected a regular file");
    this.name = "NodeFileNotRegularError";
  }
}
function validateSize(size, maxBytes) {
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error("File has an invalid byte size");
  }
  if (size > maxBytes) {
    throw new NodeFileReadTooLargeError(size, maxBytes);
  }
}
function readNodeFileSyncWithinLimit(filePath, maxBytes, options = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("File read limit must be a non-negative safe integer");
  }
  if (options.regularFileOnly && !statSync(filePath).isFile()) {
    throw new NodeFileNotRegularError;
  }
  const flags = options.regularFileOnly ? constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NONBLOCK) : "r";
  const descriptor = openSync(filePath, flags);
  try {
    const stats = fstatSync(descriptor);
    if (options.regularFileOnly && !stats.isFile()) {
      throw new NodeFileNotRegularError;
    }
    validateSize(stats.size, maxBytes);
    let buffer = Buffer.allocUnsafe(stats.size || Math.min(MIN_GROWTH_BYTES, maxBytes));
    let offset = 0;
    while (true) {
      while (offset < buffer.length) {
        const bytesRead = readSync(descriptor, buffer, offset, buffer.length - offset, offset);
        if (bytesRead === 0) {
          return { buffer: buffer.subarray(0, offset), stats };
        }
        offset += bytesRead;
      }
      const probe = Buffer.allocUnsafe(1);
      const bytesRead = readSync(descriptor, probe, 0, 1, offset);
      if (bytesRead === 0) {
        return { buffer: buffer.subarray(0, offset), stats };
      }
      if (offset >= maxBytes) {
        throw new NodeFileReadTooLargeError(offset + bytesRead, maxBytes);
      }
      const nextCapacity = Math.min(maxBytes, Math.max(MIN_GROWTH_BYTES, buffer.length * 2, offset + bytesRead));
      const expanded = Buffer.allocUnsafe(nextCapacity);
      buffer.copy(expanded, 0, 0, offset);
      expanded[offset] = probe[0];
      buffer = expanded;
      offset += bytesRead;
    }
  } finally {
    closeSync(descriptor);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-file.ts
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync as closeSync2,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync as openSync2,
  rmSync as rmSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { dirname as dirname2 } from "node:path";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-write/windows-retry-file-operations.ts
import { copyFileSync, renameSync, rmSync } from "node:fs";
var DEFAULT_ATTEMPTS = 6;
function renameFileWithWindowsRetry(source, target, isCurrent = () => true, attempts = DEFAULT_ATTEMPTS) {
  for (let attempt = 1;; attempt++) {
    if (!isCurrent()) {
      return false;
    }
    try {
      renameSync(source, target);
      return true;
    } catch (error) {
      if (!shouldRetryFileOperation(error, attempt, attempts)) {
        throw error;
      }
      sleepSync(attempt * 50);
    }
  }
}
function shouldRetryFileOperation(error, attempt, attempts = DEFAULT_ATTEMPTS) {
  return process.platform === "win32" && attempt < attempts && error instanceof Error && "code" in error && (error.code === "EPERM" || error.code === "EACCES" || error.code === "EBUSY");
}
var sleepBuffer = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(sleepBuffer, 0, 0, ms);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-cache.ts
var SECURE_PATH_HARDENING_CACHE_MAX_ENTRIES = 1024;
var SECURE_PATH_HARDENING_CACHE_KEY_MAX_BYTES = 64 * 1024;
var SECURE_PATH_HARDENING_CACHE_KEYS_MAX_BYTES = 512 * 1024;
var DEFAULT_HARDENING_CACHE_BOUNDS = {
  maxEntries: SECURE_PATH_HARDENING_CACHE_MAX_ENTRIES,
  maxKeyBytes: SECURE_PATH_HARDENING_CACHE_KEY_MAX_BYTES,
  maxTotalKeyBytes: SECURE_PATH_HARDENING_CACHE_KEYS_MAX_BYTES
};

class SecurePathHardeningCache {
  bounds;
  entries = new Map;
  retainedKeyBytes = 0;
  constructor(bounds) {
    this.bounds = bounds;
  }
  get(path) {
    const retained = this.entries.get(path);
    if (!retained) {
      return;
    }
    this.entries.delete(path);
    this.entries.set(path, retained);
    return retained.value;
  }
  set(path, value) {
    const keyBytes = Buffer.byteLength(path, "utf8");
    this.delete(path);
    if (keyBytes > this.bounds.maxKeyBytes || keyBytes > this.bounds.maxTotalKeyBytes || this.bounds.maxEntries <= 0) {
      return false;
    }
    while (this.entries.size >= this.bounds.maxEntries || this.retainedKeyBytes + keyBytes > this.bounds.maxTotalKeyBytes) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) {
        return false;
      }
      this.delete(oldest);
    }
    this.entries.set(path, { value, keyBytes });
    this.retainedKeyBytes += keyBytes;
    return true;
  }
  delete(path) {
    const retained = this.entries.get(path);
    if (!retained) {
      return;
    }
    this.entries.delete(path);
    this.retainedKeyBytes -= retained.keyBytes;
  }
  clear() {
    this.entries.clear();
    this.retainedKeyBytes = 0;
  }
  state() {
    return {
      entries: this.entries.size,
      keyBytes: this.retainedKeyBytes,
      paths: [...this.entries.keys()]
    };
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-report.ts
var consoleReporter = (entry) => {
  if (entry.stage === "recovered") {
    console.info("[secure-path.windows-acl] path hardening recovered", entry);
    return;
  }
  console.warn("[secure-path.windows-acl] failed to restrict path", entry);
};
var reportEntry = consoleReporter;
function reportSecurePathHardening(targetPath, stage, detail) {
  try {
    reportEntry({ targetPath, stage, detail: detail.trim().slice(0, 500) });
  } catch {}
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-retry-budget.ts
var HARDENING_RETRY_FLOOR_MS = 60000;
var HARDENING_RETRY_CEILING_MS = 30 * 60000;
var monotonicNowMs = () => performance.now();
var HARDENING_THROTTLE_ANNOUNCE_AFTER = 3;
function hardeningRetryDelayMs(attempts) {
  return Math.min(HARDENING_RETRY_FLOOR_MS * 2 ** (attempts - 1), HARDENING_RETRY_CEILING_MS);
}
var hardeningFailures = null;
function failures() {
  hardeningFailures ??= new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
  return hardeningFailures;
}
function mayAttemptHardening(targetPath) {
  const failure = failures().get(targetPath);
  if (!failure) {
    return true;
  }
  return monotonicNowMs() - failure.at >= hardeningRetryDelayMs(failure.attempts);
}
function recordHardeningOutcome(targetPath, restricted) {
  const previous = failures().get(targetPath);
  if (restricted) {
    failures().delete(targetPath);
    if (previous && previous.attempts >= HARDENING_THROTTLE_ANNOUNCE_AFTER) {
      reportSecurePathHardening(targetPath, "recovered", `hardening succeeded again after ${previous.attempts} consecutive failures`);
    }
    return;
  }
  const attempts = (previous?.attempts ?? 0) + 1;
  failures().set(targetPath, { at: monotonicNowMs(), attempts });
  if (attempts === HARDENING_THROTTLE_ANNOUNCE_AFTER) {
    reportSecurePathHardening(targetPath, "throttled", `hardening failed ${attempts} times; backing off toward one retry per ${HARDENING_RETRY_CEILING_MS / 60000} minutes until it succeeds`);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-windows-acl.ts
import { writeFileSync } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, toNamespacedPath } from "node:path";
import { pathToFileURL } from "node:url";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/orcad-distribution/orcad-artifacts.ts
var ORCAD_WINDOWS_SECURITY_FILENAME = "windows-security.node";
var ORCAD_SERVER_TARGET_FILENAME = ".server-target";
var ORCAD_NODE_RUNTIME_MARKER_FILENAME = ".runtime-node";
var ORCAD_NODE_PTY_DIR = "node_modules/node-pty";
var ORCAD_CLI_ENTRY_FILENAME = "out/cli/index.js";
var ORCAD_CLI_PACKAGE_FILENAME = "out/package.json";
var ORCAD_NODE_PTY_JS_ARTIFACTS = [
  "package.json",
  "lib/conpty_console_list_agent.js",
  "lib/eventEmitter2.js",
  "lib/index.js",
  "lib/interfaces.js",
  "lib/shared/conout.js",
  "lib/terminal.js",
  "lib/types.js",
  "lib/unixTerminal.js",
  "lib/utils.js",
  "lib/windowsConoutConnection.js",
  "lib/windowsPtyAgent.js",
  "lib/windowsTerminal.js",
  "lib/worker/conoutSocketWorker.js"
].map((file) => `${ORCAD_NODE_PTY_DIR}/${file}`);
var ORCAD_PARCEL_WATCHER_ENTRY = "node_modules/@parcel/watcher/index.js";
var ORCAD_PARCEL_WATCHER_NATIVE = "node_modules/@parcel/watcher/watcher.node";
var ORCAD_EMOJI_SHORTCODE_DATASET = "node_modules/emojibase-data/en/shortcodes/emojibase.json";
var ORCAD_LAUNCHER_FILENAME = "orcad.js";
var ORCAD_SERVER_ENTRY_FILENAME = "orcad-server.js";
var ORCAD_FOREIGN_SQLITE_READER_ENTRY = "foreign-sqlite-reader-entry.js";
var ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY = "port-scan-command-worker-entry.js";
var ORCAD_SESSION_SCANNER_SERVICE_ENTRY = "session-scanner-service-entry.js";
var ORCAD_SESSION_SEARCH_WORKER_ENTRY = "session-search-worker-entry.js";
var ORCAD_COMPUTER_SIDECAR_ENTRY = "computer-sidecar.js";
var ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS = [
  "computer-use-linux/runtime.py",
  "computer-use-windows/runtime.ps1"
];
var ORCAD_RIPGREP_LICENSE_ARTIFACTS = [
  "ripgrep/licenses/JEMALLOC-COPYING",
  "ripgrep/licenses/LICENSE-MIT",
  "ripgrep/licenses/LLVM-LIBUNWIND-LICENSE.TXT",
  "ripgrep/licenses/MUSL-COPYRIGHT",
  "ripgrep/licenses/PCRE2-LICENCE.md",
  "ripgrep/licenses/README.md",
  "ripgrep/licenses/RUST-CRATE-NOTICES.txt",
  "ripgrep/licenses/SLJIT-LICENSE",
  "ripgrep/licenses/UNLICENSE"
];
var ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS = [
  "native-chat-visuals/.claude-plugin/plugin.json",
  "native-chat-visuals/skills/orca-chat-visuals/SKILL.md"
];
var ORCAD_MOBILE_WEB_DIR = "out/mobile-web";
var ORCAD_MOBILE_WEB_MANIFEST = `${ORCAD_MOBILE_WEB_DIR}/manifest.json`;
var ORCAD_ARTIFACTS = [
  { filename: ORCAD_CLI_ENTRY_FILENAME },
  { filename: ORCAD_CLI_PACKAGE_FILENAME },
  { filename: ORCAD_LAUNCHER_FILENAME },
  { filename: ORCAD_SERVER_ENTRY_FILENAME },
  { filename: "parcel-watcher-process-entry.js" },
  { filename: "daemon-entry.js" },
  { filename: "runtime-environment-store-worker-entry.js" },
  { filename: "profile-state-writer-worker-entry.js" },
  { filename: "profile-state-backup-worker-entry.js" },
  { filename: "command-path-directory-worker-entry.js" },
  { filename: ORCAD_FOREIGN_SQLITE_READER_ENTRY },
  { filename: "journal-sql-worker-entry.js" },
  { filename: "journal-sql-reader-entry.js" },
  { filename: "agent-identity-worker-entry.js" },
  { filename: "bots-db-worker-entry.js" },
  { filename: "codex-project-trust-worker-entry.js" },
  { filename: "codex-history-disk-usage-worker-entry.js" },
  { filename: "codex-account-copies-worker-entry.js" },
  { filename: "github-cache-writer-worker-entry.js" },
  { filename: "codex-rollout-history-references-worker-entry.js" },
  { filename: "orchestration-reader-entry.js" },
  { filename: ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY },
  { filename: ORCAD_SESSION_SCANNER_SERVICE_ENTRY },
  { filename: ORCAD_SESSION_SEARCH_WORKER_ENTRY },
  { filename: "worker-thread-child-process-entry.js" },
  { filename: "claude-profile-setup-worker-entry.js" },
  { filename: "claude-conversation-fork-worker-entry.js" },
  { filename: "usage-scan-worker-entry.js" },
  { filename: "workspace-space-scan-worker-entry.js" },
  { filename: "stt-worker.js" },
  { filename: "google-pdf-text-worker-entry.js" },
  { filename: "browser-cookie-source-sites-worker-entry.js" },
  { filename: ORCAD_COMPUTER_SIDECAR_ENTRY },
  ...ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS.map((filename) => ({ filename })),
  { filename: ORCAD_SERVER_TARGET_FILENAME },
  { filename: ORCAD_NODE_RUNTIME_MARKER_FILENAME },
  { filename: ORCAD_PARCEL_WATCHER_ENTRY },
  { filename: ORCAD_PARCEL_WATCHER_NATIVE },
  { filename: ORCAD_EMOJI_SHORTCODE_DATASET },
  ...ORCAD_NODE_PTY_JS_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_RIPGREP_LICENSE_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS.map((filename) => ({ filename })),
  { filename: ORCAD_MOBILE_WEB_MANIFEST }
];
var TARGET_ONLY_ARTIFACTS = new Set([
  ORCAD_SERVER_TARGET_FILENAME,
  ORCAD_NODE_RUNTIME_MARKER_FILENAME,
  ORCAD_PARCEL_WATCHER_NATIVE
]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/runtime/bun-compiled-executable.ts
var BUN_VIRTUAL_PATH_RE = /^(?:\/\$bunfs\/|(?:\\\\\?\\)?[A-Za-z]:[\\/](?:~BUN|\$bunfs)[\\/])/i;
function isBunVirtualPath(scriptPath) {
  return typeof scriptPath === "string" && BUN_VIRTUAL_PATH_RE.test(scriptPath);
}
function readBunMain() {
  const bun = Object.getOwnPropertyDescriptor(globalThis, "Bun")?.value;
  if (typeof bun === "object" && bun !== null && "main" in bun && typeof bun.main === "string") {
    return bun.main;
  }
  return;
}
function isBunCompiledExecutable(scriptPath) {
  if (!("bun" in process.versions)) {
    return false;
  }
  if (scriptPath !== undefined) {
    return isBunVirtualPath(scriptPath);
  }
  return isBunVirtualPath(process.argv[1]) || isBunVirtualPath(readBunMain());
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts
var __dirname = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage", __filename = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts";
var WINDOWS_FILE_ALL_ACCESS = 2032127;
var compiledExecutable = isBunCompiledExecutable();
var nativeLookupDirectory = compiledExecutable ? dirname(process.execPath) : basename(__dirname) === "secure-storage" && (basename(__filename) === "windows-security-addon.ts" || basename(__filename) === "windows-security-addon.js") ? join(__dirname, "..") : __dirname;
var requireFromHere = createRequire(compiledExecutable ? join(nativeLookupDirectory, "package.json") : nativeLookupDirectory === __dirname ? __filename : new URL(`../${basename(__filename)}`, pathToFileURL(__filename)));
var loaded = null;
function loadWindowsSecurity() {
  loaded ??= loadOnce();
  return loaded;
}
function loadOnce() {
  if (process.platform !== "win32") {
    return { error: `unsupported on ${process.platform}` };
  }
  const failures = [];
  const candidates = [
    () => join(nativeLookupDirectory, ORCAD_WINDOWS_SECURITY_FILENAME),
    ...compiledExecutable ? [] : [() => join(nativeLookupDirectory, "..", "..", ORCAD_WINDOWS_SECURITY_FILENAME)],
    () => trustedPackagePath(requireFromHere.resolve("@orca/windows-security"), appRoots())
  ];
  for (const candidate of candidates) {
    try {
      const modulePath = candidate();
      return { ...prepare(requireFromHere(modulePath)), modulePath };
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { error: failures.join("; ") };
}
function appRoots() {
  if (compiledExecutable) {
    return [nativeLookupDirectory];
  }
  const checkout = basename(nativeLookupDirectory) === "chunks" ? join(nativeLookupDirectory, "..", "..", "..") : join(nativeLookupDirectory, "..", "..");
  return "resourcesPath" in process && typeof process.resourcesPath === "string" ? [process.resourcesPath, checkout] : [checkout];
}
function trustedPackagePath(resolved, roots) {
  const real = realpathSync(resolved);
  if (roots.some((root) => isInsidePackageRoot(real, realpathSync(root)))) {
    return real;
  }
  throw new Error(`refusing @orca/windows-security outside the app: ${real}`);
}
function isInsidePackageRoot(real, root) {
  const fromRoot = relative(root, real);
  return fromRoot !== "" && !fromRoot.startsWith("..") && !isAbsolute(fromRoot);
}
function prepare(raw) {
  const writes = new Map;
  const inPathOrder = (path, write) => {
    const namespaced = toNamespacedPath(path);
    const key = namespaced.toLowerCase();
    const run = () => write(namespaced);
    const next = (writes.get(key) ?? Promise.resolve()).then(run, run);
    const settled = next.catch(() => {
      return;
    });
    writes.set(key, settled);
    settled.then(() => {
      if (writes.get(key) === settled) {
        writes.delete(key);
      }
    });
    return next;
  };
  return {
    userSid: raw.currentUserSid(),
    addon: {
      getDaclAces: (path) => raw.getDaclAces(toNamespacedPath(path)),
      setDaclSddl: (path, sddl) => raw.setDaclSddl(toNamespacedPath(path), sddl),
      setDaclSddlAsync: (path, sddl) => inPathOrder(path, (namespaced) => raw.setDaclSddlAsync(namespaced, sddl)),
      createFileWithDacl: (path, sddl, data, strict) => raw.createFileWithDacl(toNamespacedPath(path), sddl, data, strict),
      readFileWithDacl: (path, maxBytes) => raw.readFileWithDacl(toNamespacedPath(path), maxBytes),
      readGenericCredential: (target) => raw.readGenericCredential(target),
      writeGenericCredential: (target, user, data) => raw.writeGenericCredential(target, user, data),
      compareAndWriteGenericCredential: (target, user, data, expected) => {
        if (typeof raw.compareAndWriteGenericCredential !== "function") {
          throw new Error("compareAndWriteGenericCredential is unavailable in windows-security");
        }
        return raw.compareAndWriteGenericCredential(target, user, data, expected);
      },
      grantAccess: (path, sid, mask, options) => raw.grantAccess(toNamespacedPath(path), sid, mask, options),
      grantAccessAsync: (path, sid, mask, options) => inPathOrder(path, (namespaced) => raw.grantAccessAsync(namespaced, sid, mask, options)),
      clearStdHandleInheritance: () => raw.clearStdHandleInheritance(),
      spawnDetachedIsolated: (file, commandLine, cwd, environmentBlock, onExit) => raw.spawnDetachedIsolated(file, commandLine, cwd, environmentBlock, onExit),
      isolatedSpawnBreaksAwayFromJob: () => raw.isolatedSpawnBreaksAwayFromJob(),
      tcpClientOwnerAsync: (clientHost, clientPort, serverHost, serverPort) => raw.tcpClientOwnerAsync(clientHost, clientPort, serverHost, serverPort),
      dpapiUnprotectData: (blob) => {
        if (typeof raw.dpapiUnprotectData !== "function" || raw.hasNativeExport?.("dpapiUnprotectData") === false) {
          throw new Error("dpapiUnprotectData is unavailable in windows-security; rebuild the addon");
        }
        return raw.dpapiUnprotectData(blob);
      },
      dpapiProtectData: (data) => {
        if (typeof raw.dpapiProtectData !== "function" || raw.hasNativeExport?.("dpapiProtectData") === false) {
          throw new Error("dpapiProtectData is unavailable in windows-security; rebuild the addon");
        }
        return raw.dpapiProtectData(data);
      },
      hasNativeExport: (name) => typeof raw.hasNativeExport === "function" ? raw.hasNativeExport(name) : typeof Object.getOwnPropertyDescriptor(raw, name)?.value === "function"
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-secure-dacl.ts
var LOCAL_SYSTEM_SID = "S-1-5-18";
var BUILTIN_ADMINISTRATORS_SID = "S-1-5-32-544";
var ACCESS_ALLOWED_ACE_TYPE = 0;
var ACCESS_DENIED_ACE_TYPE = 1;
var OBJECT_INHERIT_ACE = 1;
var CONTAINER_INHERIT_ACE = 2;
var INHERIT_ONLY_ACE = 8;
var GENERIC_ALL = 268435456;
function hardenedDaclSddl(userSid, isDirectory) {
  const flags = isDirectory ? "OICI" : "";
  return `D:P(A;${flags};FA;;;${LOCAL_SYSTEM_SID})(A;${flags};FA;;;${BUILTIN_ADMINISTRATORS_SID})(A;${flags};FA;;;${userSid})`;
}
function findSecureDaclViolation(dacl, userSid, isDirectory) {
  const privateViolation = findPrivateDaclViolation(dacl, userSid);
  if (privateViolation || !dacl) {
    return privateViolation;
  }
  if (!dacl.protected) {
    return "DACL is not protected; the parent still propagates into it";
  }
  const inheritsToChildren = OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE;
  const usable = dacl.aces.some((ace) => ace.type === ACCESS_ALLOWED_ACE_TYPE && ace.sid === userSid && (ace.flags & INHERIT_ONLY_ACE) === 0 && ((ace.mask & GENERIC_ALL) !== 0 || (ace.mask & WINDOWS_FILE_ALL_ACCESS) === WINDOWS_FILE_ALL_ACCESS) && (!isDirectory || (ace.flags & inheritsToChildren) === inheritsToChildren));
  return usable ? null : `missing full control for ${userSid}`;
}
function findPrivateDaclViolation(dacl, userSid) {
  if (!dacl) {
    return "the path has a NULL DACL, which grants everyone everything";
  }
  const unsupported = dacl.aces.find((ace) => ace.type !== ACCESS_ALLOWED_ACE_TYPE && ace.type !== ACCESS_DENIED_ACE_TYPE);
  if (unsupported) {
    return `unsupported ACE type ${unsupported.type}`;
  }
  const allowed = new Set([userSid, LOCAL_SYSTEM_SID, BUILTIN_ADMINISTRATORS_SID]);
  const stranger = dacl.aces.find((ace) => ace.type === ACCESS_ALLOWED_ACE_TYPE && !allowed.has(ace.sid ?? ""));
  if (stranger) {
    return `unexpected rule for ${stranger.sid}`;
  }
  return null;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-windows-acl.ts
function restrictWindowsDirectory(dirPath) {
  const security = securityFor(dirPath);
  return security ? restrictAsync(security, dirPath, true) : Promise.resolve(false);
}
async function restrictAsync(security, targetPath, isDirectory) {
  if (violationOf(security, targetPath, isDirectory) === null) {
    return true;
  }
  try {
    await security.addon.setDaclSddlAsync(targetPath, hardenedDaclSddl(security.userSid, isDirectory));
  } catch (error) {
    reportSecurePathHardening(targetPath, "apply", String(error));
    return false;
  }
  return verifyAfterApply(security, targetPath, isDirectory);
}
function restrictWindowsPathSync(targetPath, isDirectory) {
  const security = securityFor(targetPath);
  if (!security) {
    return false;
  }
  if (violationOf(security, targetPath, isDirectory) === null) {
    return true;
  }
  try {
    security.addon.setDaclSddl(targetPath, hardenedDaclSddl(security.userSid, isDirectory));
  } catch (error) {
    reportSecurePathHardening(targetPath, "apply", String(error));
    return false;
  }
  return verifyAfterApply(security, targetPath, isDirectory);
}
function writeRestrictedWindowsFile(targetPath, contents, strict = false, options = {}) {
  const security = securityFor(targetPath);
  if (!security) {
    if (strict) {
      throw new Error("Private Windows credential-file protection is unavailable.");
    }
    if (!options.ownerOnly) {
      writeFileSync(targetPath, contents, { encoding: "utf-8", mode: 384 });
    }
    return false;
  }
  const data = typeof contents === "string" ? Buffer.from(contents, "utf-8") : contents;
  const sddl = hardenedDaclSddl(security.userSid, false);
  if (!options.ownerOnly) {
    security.addon.createFileWithDacl(targetPath, sddl, data, strict);
    return verifyAfterApply(security, targetPath, false);
  }
  security.addon.createFileWithDacl(targetPath, sddl, Buffer.alloc(0), strict);
  if (!verifyAfterApply(security, targetPath, false)) {
    return false;
  }
  writeFileSync(targetPath, data, { flag: "r+" });
  return true;
}
function verifyAfterApply(security, targetPath, isDirectory) {
  const invalid = violationOf(security, targetPath, isDirectory);
  if (invalid) {
    reportSecurePathHardening(targetPath, "verify", invalid);
    return false;
  }
  return true;
}
function violationOf(security, targetPath, isDirectory) {
  try {
    return findSecureDaclViolation(security.addon.getDaclAces(targetPath), security.userSid, isDirectory);
  } catch (error) {
    return String(error);
  }
}
var reportedLoadFailure = false;
function securityFor(targetPath) {
  const loaded = loadWindowsSecurity();
  if ("error" in loaded) {
    if (!reportedLoadFailure) {
      reportedLoadFailure = true;
      reportSecurePathHardening(targetPath, "addon", loaded.error);
    }
    return null;
  }
  return loaded;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-metadata-snapshot.ts
import { statSync as statSync2 } from "node:fs";
function getHardenedPathCacheEntry(targetPath, isDirectory) {
  try {
    const stats = statSync2(targetPath);
    if (stats.isDirectory() !== isDirectory) {
      return null;
    }
    return {
      isDirectory,
      dev: stats.dev,
      ino: stats.ino,
      size: stats.size,
      mode: stats.mode & 4095,
      ctimeMs: stats.ctimeMs,
      mtimeMs: stats.mtimeMs,
      birthtimeMs: stats.birthtimeMs
    };
  } catch {
    return null;
  }
}
function hardenedPathCacheEntriesMatch(a, b) {
  return a.isDirectory === b.isDirectory && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mode === b.mode && a.ctimeMs === b.ctimeMs && a.mtimeMs === b.mtimeMs && a.birthtimeMs === b.birthtimeMs;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-file.ts
var UNSUPPORTED_DIRECTORY_FSYNC_CODES = new Set(["EINVAL", "ENOTSUP", "EOPNOTSUPP"]);
var hardenedPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
var hardenedDirectoryPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
function hardenWindowsDirectoryOnce(dirPath) {
  if (hardenedDirectoryPathsThisProcess.get(dirPath) || !mayAttemptHardening(dirPath)) {
    return;
  }
  hardenedDirectoryPathsThisProcess.set(dirPath, true);
  restrictWindowsDirectory(dirPath).then((restricted) => {
    recordHardeningOutcome(dirPath, restricted);
    if (!restricted) {
      hardenedDirectoryPathsThisProcess.delete(dirPath);
    }
  });
}
function hardenSecurePathOnce(targetPath, isDirectory) {
  if (isDirectory && process.platform === "win32") {
    hardenWindowsDirectoryOnce(targetPath);
    return true;
  }
  const currentEntry = getHardenedPathCacheEntry(targetPath, isDirectory);
  if (!currentEntry) {
    hardenedPathsThisProcess.delete(targetPath);
  }
  const cachedEntry = hardenedPathsThisProcess.get(targetPath);
  if (currentEntry && cachedEntry && hardenedPathCacheEntriesMatch(currentEntry, cachedEntry)) {
    return true;
  }
  if (process.platform === "win32") {
    return hardenExistingWindowsFile(targetPath);
  }
  const mode = isDirectory ? 448 : 384;
  if (currentEntry?.mode === mode) {
    hardenedPathsThisProcess.set(targetPath, currentEntry);
    return true;
  }
  chmodSync(targetPath, mode);
  rememberHardenedPath(targetPath, isDirectory);
  return true;
}
function hardenExistingWindowsFile(targetPath) {
  if (!mayAttemptHardening(targetPath)) {
    return false;
  }
  const restricted = restrictWindowsPathSync(targetPath, false);
  recordHardeningOutcome(targetPath, restricted);
  if (restricted) {
    rememberHardenedPath(targetPath, false);
  }
  return restricted;
}
function writeSecureJsonFile(targetPath, value, options = {}) {
  return writeSecureFile(targetPath, JSON.stringify(value, null, 2), options);
}
function writeSecureFile(targetPath, contents, options = {}) {
  const dir = dirname2(targetPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 448 });
  }
  hardenSecurePathOnce(dir, true);
  const tmpFile = `${targetPath}.${process.pid}.${Date.now()}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    const restricted = process.platform === "win32" ? writeRestrictedWindowsFile(tmpFile, contents, false, { ownerOnly: options.ownerOnly }) : writeModeRestrictedFile(tmpFile, contents);
    if (options.ownerOnly && !restricted) {
      rmSync2(tmpFile, { force: true });
      return false;
    }
    if (options.durable) {
      fsyncFileSync(tmpFile);
    }
    if (!renameFileWithWindowsRetry(tmpFile, targetPath, options.shouldPublish)) {
      rmSync2(tmpFile, { force: true });
      return false;
    }
    options.onPublished?.();
    if (restricted) {
      rememberHardenedPath(targetPath, false);
      recordHardeningOutcome(targetPath, true);
    }
    if (options.durable) {
      bestEffortFsyncDirectorySync(dir);
    }
    return restricted;
  } catch (error) {
    rmSync2(tmpFile, { force: true });
    throw error;
  }
}
function writeModeRestrictedFile(tmpFile, contents) {
  writeFileSync2(tmpFile, contents, { encoding: "utf-8", mode: 384 });
  chmodSync(tmpFile, 384);
  return true;
}
function fsyncPathSync(path, flags) {
  const descriptor = openSync2(path, flags);
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync2(descriptor);
  }
}
function fsyncFileSync(path) {
  fsyncPathSync(path, process.platform === "win32" ? "r+" : "r");
}
function bestEffortFsyncDirectorySync(directory) {
  if (process.platform === "win32") {
    return;
  }
  try {
    fsyncPathSync(directory, "r");
  } catch (error) {
    if (error instanceof Error && UNSUPPORTED_DIRECTORY_FSYNC_CODES.has(error.code ?? "")) {
      return;
    }
    throw error;
  }
}
function rememberHardenedPath(targetPath, isDirectory) {
  const entry = getHardenedPathCacheEntry(targetPath, isDirectory);
  if (entry) {
    hardenedPathsThisProcess.set(targetPath, entry);
  } else {
    hardenedPathsThisProcess.delete(targetPath);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts
var REMOTE_RUNTIME_E2EE_V2_HOSTS_FILENAME = "remote-runtime-e2ee-v2-hosts.json";
var MAX_LATCHED_HOSTS = 512;
var MAX_FILE_BYTES = 64 * 1024;
var MAX_HOST_KEY_LENGTH = 128;
var configured = null;
function configureRemoteRuntimeE2EEV2HostLatch(userDataPath) {
  if (configured?.userDataPath === userDataPath) {
    return;
  }
  configured = {
    userDataPath,
    store: createNodeE2EEV2HostLatchStore(userDataPath ? join2(userDataPath, REMOTE_RUNTIME_E2EE_V2_HOSTS_FILENAME) : null)
  };
}
function remoteRuntimeE2EEV2HostLatchStore() {
  configured ??= { userDataPath: null, store: createNodeE2EEV2HostLatchStore(null) };
  return configured.store;
}
function createNodeE2EEV2HostLatchStore(filePath) {
  let latched = null;
  const load = () => {
    const current = latched ?? new Set;
    for (const key of readLatchedHosts(filePath)) {
      current.add(key);
    }
    latched = current;
    return current;
  };
  return {
    hydrate: async () => {
      load();
    },
    isLatched: (hostPublicKeyB64) => (latched ?? load()).has(hostPublicKeyB64),
    latch: (hostPublicKeyB64) => {
      const current = latched ?? load();
      if (!hostPublicKeyB64 || current.has(hostPublicKeyB64)) {
        return;
      }
      current.add(hostPublicKeyB64);
      persist(filePath, load());
    },
    unlatch: (hostPublicKeyB64) => {
      const current = load();
      if (current.delete(hostPublicKeyB64)) {
        persist(filePath, current);
      }
    }
  };
}
function persist(filePath, hosts) {
  if (!filePath) {
    return;
  }
  try {
    writeSecureJsonFile(filePath, { version: 1, hosts: [...hosts].slice(-MAX_LATCHED_HOSTS) });
  } catch (error) {
    console.warn("[remote-runtime] Could not save the E2EE v2 host list:", error);
  }
}
function readLatchedHosts(filePath) {
  if (!filePath || !existsSync2(filePath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(readNodeFileSyncWithinLimit(filePath, MAX_FILE_BYTES).buffer.toString("utf8"));
    const hosts = typeof parsed === "object" && parsed !== null && "hosts" in parsed ? parsed.hosts : null;
    return Array.isArray(hosts) ? hosts.filter((key) => typeof key === "string" && key.length > 0 && key.length <= MAX_HOST_KEY_LENGTH) : [];
  } catch {
    return [];
  }
}
export {
  REMOTE_RUNTIME_E2EE_V2_HOSTS_FILENAME,
  configureRemoteRuntimeE2EEV2HostLatch,
  createNodeE2EEV2HostLatchStore,
  remoteRuntimeE2EEV2HostLatchStore
};
