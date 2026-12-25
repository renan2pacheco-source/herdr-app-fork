#!/usr/bin/env node
// Experimental / fixture-only Antigravity (agy) hook for Herdr OSC 7577 session identity.
// Note: Antigravity hook runtime behavior is NOT verified against a live `agy` installation
// in this sandboxed worktree; this adapter is fixture-only and fail-closed.
// Contract:
// - Reads hook JSON from stdin (`hookEventName`, `invocationNum`, `conversationId`, `cwd`).
// - Always writes `{}\n` to stdout (never fails the host hook runner).
// - Never reads `transcriptPath`, `brain`, or logs environment/tokens/credentials.
// - Emits OSC 7577 `["agy", "--conversation", conversationId]` ONLY on `SessionStart` or
//   `PreInvocation` with `invocationNum === 0`, and ONLY when:
//     1) `OSC7577_TOKEN` is present and valid,
//     2) `conversationId` and `cwd` are valid per Core rules,
//     3) a live `agy` ancestor PID on the same PTY is found via `/proc` (never hook's own PID),
//     4) `/dev/tty` (or injected tty sink) is writable.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { encodeOsc7577Set, isValidCwd, isValidSessionId } from "../shared/osc7577.mjs";

function parseProcStat(pid) {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const lparen = raw.indexOf("(");
    const rparen = raw.lastIndexOf(")");
    if (lparen < 0 || rparen <= lparen) return null;
    const comm = raw.slice(lparen + 1, rparen);
    const fields = raw.slice(rparen + 2).trim().split(/\s+/);
    if (fields.length < 5) return null;
    const state = fields[0];
    const ppid = Number.parseInt(fields[1], 10);
    const ttyNr = Number.parseInt(fields[4], 10);
    if (!Number.isInteger(ppid) || ppid < 0 || !Number.isInteger(ttyNr)) return null;
    return { pid, comm, state, ppid, ttyNr };
  } catch {
    return null;
  }
}

export function findLiveAgyAncestorPid(startPpid = process.ppid, selfPid = process.pid) {
  const selfStat = parseProcStat(selfPid);
  if (!selfStat || selfStat.ttyNr === 0) return null;
  const targetTty = selfStat.ttyNr;

  let current = startPpid;
  const visited = new Set([selfPid]);
  for (let depth = 0; depth < 64 && Number.isInteger(current) && current > 1; depth += 1) {
    if (visited.has(current)) return null;
    visited.add(current);
    const stat = parseProcStat(current);
    if (!stat) return null;
    if (stat.state !== "Z" && stat.state !== "X" && stat.comm === "agy" && stat.ttyNr === targetTty) {
      return stat.pid;
    }
    if (stat.ppid === current) return null;
    current = stat.ppid;
  }
  return null;
}

function defaultWriteTty(seq) {
  let fd;
  try {
    fd = fs.openSync("/dev/tty", "w");
    fs.writeSync(fd, seq, null, "utf8");
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

function defaultPrivateStateDir() {
  const uid = typeof process.getuid === "function" ? process.getuid() : 0;
  const runtimeDir = process.env.XDG_RUNTIME_DIR;
  const parent = runtimeDir && path.isAbsolute(runtimeDir) ? runtimeDir : os.tmpdir();
  return path.join(parent, `herdr-agy-${uid}`);
}

function ensurePrivateDir(dir) {
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  try {
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return false;
    if (uid !== null && st.uid !== uid) return false;
    if ((st.mode & 0o077) !== 0) return false;
    return true;
  } catch (err) {
    if (err?.code !== "ENOENT") return false;
    try {
      fs.mkdirSync(dir, { recursive: false, mode: 0o700 });
      const st = fs.lstatSync(dir);
      if (st.isSymbolicLink() || !st.isDirectory()) return false;
      if (uid !== null && st.uid !== uid) return false;
      if ((st.mode & 0o077) !== 0) return false;
      return true;
    } catch {
      return false;
    }
  }
}

function dedupFilePath(stateDir, token, ownerPid) {
  const hash = createHash("sha256").update(token, "utf8").digest("hex").slice(0, 16);
  return path.join(stateDir, `osc7577-${hash}-${ownerPid}.state`);
}

function shouldSkipDuplicate(stateDir, token, ownerPid, payloadKey) {
  if (!ensurePrivateDir(stateDir)) return false;
  const file = dedupFilePath(stateDir, token, ownerPid);
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(file, flags);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return false;
    if (uid !== null && st.uid !== uid) return false;
    if ((st.mode & 0o077) !== 0) return false;
    const buf = fs.readFileSync(fd, "utf8");
    return buf === payloadKey;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

function recordEmitted(stateDir, token, ownerPid, payloadKey) {
  if (!ensurePrivateDir(stateDir)) return;
  const file = dedupFilePath(stateDir, token, ownerPid);
  const tmpFile = `${file}.tmp-${process.pid}-${Date.now()}`;
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(tmpFile, flags, 0o600);
    fs.writeSync(fd, payloadKey, 0, "utf8");
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmpFile, file);
  } catch {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

export function processHookInput(rawStdin, options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const findOwnerPid = options.findOwnerPid ?? (() => findLiveAgyAncestorPid());
  const writeTty = options.writeTty ?? defaultWriteTty;
  const stateDir = options.stateDir ?? defaultPrivateStateDir();
  const dedupStore = options.dedupStore;

  let input;
  try {
    input = JSON.parse(rawStdin);
  } catch {
    return { emitted: false, stdout: "{}\n" };
  }
  if (!input || typeof input !== "object") {
    return { emitted: false, stdout: "{}\n" };
  }

  const eventName = input.hookEventName;
  const isTargetEvent =
    eventName === "SessionStart" || (eventName === "PreInvocation" && input.invocationNum === 0);
  if (!isTargetEvent) {
    return { emitted: false, stdout: "{}\n" };
  }

  const token = env?.OSC7577_TOKEN;
  const conversationId = input.conversationId;
  const cwd = input.cwd;
  if (typeof token !== "string" || token.length === 0) {
    return { emitted: false, stdout: "{}\n" };
  }
  if (!isValidSessionId(conversationId) || !isValidCwd(cwd)) {
    return { emitted: false, stdout: "{}\n" };
  }

  const ownerPid = findOwnerPid();
  if (!Number.isInteger(ownerPid) || ownerPid <= 0 || ownerPid === process.pid) {
    return { emitted: false, stdout: "{}\n" };
  }

  const payloadKey = `${ownerPid}\0${conversationId}\0${cwd}`;
  if (dedupStore) {
    if (dedupStore.get(ownerPid) === payloadKey) {
      return { emitted: false, stdout: "{}\n" };
    }
  } else if (shouldSkipDuplicate(stateDir, token, ownerPid, payloadKey)) {
    return { emitted: false, stdout: "{}\n" };
  }

  const time = typeof now === "function" ? now() : now;
  const seq = encodeOsc7577Set({
    pid: ownerPid,
    time,
    argv: ["agy", "--conversation", conversationId],
    cwd,
    token,
  });
  if (!seq) {
    return { emitted: false, stdout: "{}\n" };
  }

  const wrote = writeTty(seq);
  if (!wrote) {
    return { emitted: false, stdout: "{}\n" };
  }

  if (dedupStore) {
    dedupStore.set(ownerPid, payloadKey);
  } else {
    recordEmitted(stateDir, token, ownerPid, payloadKey);
  }
  return { emitted: true, stdout: "{}\n" };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    raw = "";
  }
  const { stdout } = processHookInput(raw);
  process.stdout.write(stdout);
}
