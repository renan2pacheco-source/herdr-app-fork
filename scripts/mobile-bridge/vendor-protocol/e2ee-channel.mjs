import { createRequire } from "node:module";
var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  if (mod && typeof mod === "object" || typeof mod === "function") {
    for (let key of __getOwnPropNames(mod))
      if (!__hasOwnProp.call(to, key))
        __defProp(to, key, {
          get: __accessProp.bind(mod, key),
          enumerable: true
        });
  }
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};
var __require = /* @__PURE__ */ createRequire(import.meta.url);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/windows-command-line.js
var require_windows_command_line = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.WindowsCmdLineBreakError = undefined;
  exports.quoteWindowsArgument = quoteWindowsArgument;
  exports.quoteWindowsArgumentLikeLibuv = quoteWindowsArgumentLikeLibuv;
  exports.quoteWindowsCmdArgument = quoteWindowsCmdArgument;
  exports.parseWindowsCommandLine = parseWindowsCommandLine;
  exports.validateWindowsCmdArguments = validateWindowsCmdArguments;
  exports.buildWindowsCmdShimCommandLine = buildWindowsCmdShimCommandLine;
  exports.isCmdInterpretedProgram = isCmdInterpretedProgram;
  function quoteWindows(value, escapePercent) {
    if (!(escapePercent ? /[\\"%]/ : /[\\"]/).test(value)) {
      return `"${value}"`;
    }
    let quoted = '"';
    let backslashes = 0;
    for (const char of value) {
      if (char === "\\") {
        backslashes += 1;
        continue;
      }
      if (char === '"') {
        quoted += `${"\\".repeat(backslashes * 2)}""`;
        backslashes = 0;
        continue;
      }
      if (escapePercent && char === "%") {
        quoted += `${"\\".repeat(backslashes * 2)}"^%"`;
        backslashes = 0;
        continue;
      }
      quoted += `${"\\".repeat(backslashes)}${char}`;
      backslashes = 0;
    }
    return `${quoted}${"\\".repeat(backslashes * 2)}"`;
  }
  function quoteWindowsArgument(value) {
    return quoteWindows(value, false);
  }
  function quoteWindowsArgumentLikeLibuv(value) {
    if (value === "") {
      return '""';
    }
    if (!/[ \t"]/.test(value)) {
      return value;
    }
    if (!/["\\]/.test(value)) {
      return `"${value}"`;
    }
    let quoted = '"';
    let backslashes = 0;
    for (const char of value) {
      if (char === "\\") {
        backslashes += 1;
        continue;
      }
      quoted += char === '"' ? `${"\\".repeat(backslashes * 2 + 1)}"` : `${"\\".repeat(backslashes)}${char}`;
      backslashes = 0;
    }
    return `${quoted}${"\\".repeat(backslashes * 2)}"`;
  }
  var CMD_ACTIVE_OR_NON_ASCII = /[^!-~]|[&|<>^%!(),;=]/;
  function quoteWindowsCmdArgument(value) {
    const quotes = value.split('"').length - 1;
    if (quotes > 0 && quotes % 2 === 0 && !CMD_ACTIVE_OR_NON_ASCII.test(value)) {
      return quoteWindowsArgumentLikeLibuv(value);
    }
    return quoteWindows(value, true);
  }
  function parseWindowsCommandLine(line) {
    const argv = [];
    let current = "";
    let quoted = false;
    let started = false;
    let index = 0;
    while (index < line.length) {
      const char = line.charAt(index);
      if (!started && /[ \t]/.test(char)) {
        index += 1;
        continue;
      }
      started = true;
      if (char === "\\") {
        let backslashes = 0;
        while (line[index] === "\\") {
          backslashes += 1;
          index += 1;
        }
        if (line[index] === '"') {
          current += "\\".repeat(Math.floor(backslashes / 2));
          if (backslashes % 2 === 1) {
            current += '"';
            index += 1;
          }
        } else {
          current += "\\".repeat(backslashes);
        }
        continue;
      }
      if (char === '"') {
        if (quoted && line[index + 1] === '"') {
          current += '"';
          index += 2;
          continue;
        }
        quoted = !quoted;
        index += 1;
        continue;
      }
      if (!quoted && /[ \t]/.test(char)) {
        argv.push(current);
        current = "";
        started = false;
        index += 1;
        continue;
      }
      current += char;
      index += 1;
    }
    if (started) {
      argv.push(current);
    }
    return argv;
  }

  class WindowsCmdLineBreakError extends Error {
    constructor() {
      super("cmd.exe cannot receive an argument containing a line break");
      this.name = "WindowsCmdLineBreakError";
    }
  }
  exports.WindowsCmdLineBreakError = WindowsCmdLineBreakError;
  function validateWindowsCmdArguments(values) {
    for (const value of values) {
      if (/[\r\n]/.test(value)) {
        throw new WindowsCmdLineBreakError;
      }
    }
  }
  function buildWindowsCmdShimCommandLine(program, args) {
    validateWindowsCmdArguments([program, ...args]);
    const inner = [program, ...args].map(quoteWindowsCmdArgument).join(" ");
    return `/d /v:off /s /c "${inner}"`;
  }
  var CMD_INTERPRETED_EXTENSIONS = [".cmd", ".bat"];
  function isCmdInterpretedProgram(program) {
    const lower = program.toLowerCase();
    return CMD_INTERPRETED_EXTENSIONS.some((extension) => lower.endsWith(extension));
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/windows-cmd-shim-resolution.js
var require_windows_cmd_shim_resolution = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.parseWindowsCmdShim = parseWindowsCmdShim;
  exports.resolveWindowsCmdShim = resolveWindowsCmdShim;
  var node_fs_1 = __require("node:fs");
  var node_path_1 = __require("node:path");
  var DISABLE_FLAG = "ORCA_DISABLE_CMD_SHIM_RESOLUTION";
  var MAX_SHIM_BYTES = 64 * 1024;
  var DP0 = String.raw`(?:%~dp0|%dp0%)\\?`;
  var DP0_NODE_EXE = `"${DP0}node\\.exe"`;
  var dp0Path = (group) => `"${DP0}(?<${group}>[^"\\r\\n]+)"`;
  var ECHO_OFF = String.raw`@echo off\n`;
  var FIND_DP0 = String.raw`GOTO start\n:find_dp0\nSET dp0=%~dp0\nEXIT /b\n:start\nSETLOCAL\nCALL :find_dp0\n`;
  var NODE_PATH_BLOCK = String.raw`(?:@IF NOT DEFINED NODE_PATH \(\n@SET "NODE_PATH=(?<nodePath>[^"\r\n]*)"\n\) ELSE \(\n@SET "NODE_PATH=(?<nodePathElse>[^"\r\n]*)"\n\)\n)?`;
  var PATHEXT_STRIP = String.raw`SET PATHEXT=%PATHEXT:;\.JS;=;%`;
  var NPM_PROG_NODE_SHIM = new RegExp(String.raw`^${ECHO_OFF}${FIND_DP0}IF EXIST ${DP0_NODE_EXE} \(\nSET "_prog=${DP0}node\.exe"\n\) ELSE \(\nSET "_prog=node"\n${PATHEXT_STRIP}\n\)\nendLocal & goto #_undefined_# 2>NUL \|\| title %COMSPEC% & "%_prog%" +${dp0Path("script")} +%\*$`, "i");
  var BRANCHED_NODE_SHIM = new RegExp(String.raw`^(?:@SETLOCAL\n)?${NODE_PATH_BLOCK}@?IF EXIST ${DP0_NODE_EXE} \(\n${DP0_NODE_EXE} +${dp0Path("script")} +%\*\n\) ELSE \(\n(?:@?SETLOCAL\n)?@?${PATHEXT_STRIP}\nnode +${dp0Path("scriptElse")} +%\*\n\)$`, "i");
  var NPM_DIRECT_SHIM = new RegExp(String.raw`^${ECHO_OFF}(?:${FIND_DP0})?${dp0Path("target")} +%\*$`, "i");
  var PNPM_DIRECT_SHIM = new RegExp(String.raw`^(?:@SETLOCAL\n)?@?${dp0Path("target")} +%\*$`, "i");
  var UNSAFE_SHIM_PATH = /[%^&|<>":\r\n]/;
  var DIRECT_TARGET_EXTENSIONS = [".exe", ".com"];
  function isPlainRelativePath(spelled) {
    return !UNSAFE_SHIM_PATH.test(spelled) && !node_path_1.win32.isAbsolute(spelled);
  }
  function canonicalize(contents) {
    return contents.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0).join(`
`);
  }
  function parseWindowsCmdShim(contents) {
    const canonical = canonicalize(contents);
    const prog = NPM_PROG_NODE_SHIM.exec(canonical)?.groups;
    if (prog?.script) {
      return isPlainRelativePath(prog.script) ? { kind: "node", script: prog.script } : null;
    }
    const branched = BRANCHED_NODE_SHIM.exec(canonical)?.groups;
    if (branched?.script) {
      if (branched.script !== branched.scriptElse || !isPlainRelativePath(branched.script)) {
        return null;
      }
      const nodePath = branched.nodePath;
      if (nodePath === undefined) {
        return { kind: "node", script: branched.script };
      }
      if (nodePath.includes("%") || branched.nodePathElse !== `${nodePath};%NODE_PATH%`) {
        return null;
      }
      return { kind: "node", script: branched.script, nodePathPrefix: nodePath };
    }
    for (const pattern of [NPM_DIRECT_SHIM, PNPM_DIRECT_SHIM]) {
      const target = pattern.exec(canonical)?.groups?.target;
      if (target) {
        return isPlainRelativePath(target) ? { kind: "direct", target } : null;
      }
    }
    return null;
  }
  var parseCache = new Map;
  var PARSE_CACHE_LIMIT = 256;
  var nodeCache = new Map;
  var NODE_CACHE_LIMIT = 256;
  function statFile(path) {
    try {
      const stats = (0, node_fs_1.statSync)(path);
      return stats.isFile() ? stats : null;
    } catch {
      return null;
    }
  }
  function readParsedShim(program) {
    const stats = statFile(program);
    if (!stats || stats.size > MAX_SHIM_BYTES) {
      return null;
    }
    const cached = parseCache.get(program);
    if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
      return cached.parsed;
    }
    let contents;
    try {
      contents = (0, node_fs_1.readFileSync)(program, "utf8");
    } catch {
      return null;
    }
    const parsed = parseWindowsCmdShim(contents);
    if (parseCache.size >= PARSE_CACHE_LIMIT) {
      parseCache.clear();
    }
    parseCache.set(program, { mtimeMs: stats.mtimeMs, size: stats.size, parsed });
    return parsed;
  }
  function firstEnvKey(env, name) {
    const lower = name.toLowerCase();
    return Object.keys(env).find((key) => key.toLowerCase() === lower && env[key] !== undefined);
  }
  var DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC";
  function resolveShimNode(directory, env) {
    const pathKey = firstEnvKey(env, "PATH");
    const pathValue = (pathKey ? env[pathKey] : undefined) ?? "";
    const pathExtKey = firstEnvKey(env, "PATHEXT");
    const pathExtValue = (pathExtKey ? env[pathExtKey] : undefined) || DEFAULT_PATHEXT;
    const key = `${directory}
${pathValue}
${pathExtValue}`;
    const cached = nodeCache.get(key);
    if (cached !== undefined && (cached === null || statFile(cached))) {
      return cached;
    }
    const resolved = probeShimNode(directory, pathValue, pathExtValue);
    if (nodeCache.size >= NODE_CACHE_LIMIT) {
      nodeCache.clear();
    }
    nodeCache.set(key, resolved);
    return resolved;
  }
  function probeShimNode(directory, pathValue, pathExtValue) {
    const sibling = node_path_1.win32.join(directory, "node.exe");
    if (statFile(sibling)) {
      return sibling;
    }
    const extensions = pathExtValue.split(";").map((extension) => extension.trim().toLowerCase()).filter((extension) => extension.startsWith("."));
    for (const entry of pathValue.split(";")) {
      const trimmed = entry.trim().replace(/^"(.*)"$/, "$1");
      if (!trimmed || !node_path_1.win32.isAbsolute(trimmed)) {
        continue;
      }
      for (const extension of extensions) {
        const candidate = node_path_1.win32.join(trimmed, `node${extension}`);
        if (!statFile(candidate)) {
          continue;
        }
        return extension === ".exe" ? candidate : null;
      }
    }
    return null;
  }
  function withNodePath(env, prefix) {
    const key = firstEnvKey(env, "NODE_PATH") ?? "NODE_PATH";
    const existing = env[key];
    return { ...env, [key]: existing ? `${prefix};${existing}` : prefix };
  }
  function resolveWindowsCmdShim(program, env) {
    const disableKey = firstEnvKey(env, DISABLE_FLAG);
    if (disableKey && env[disableKey]) {
      return null;
    }
    if (!node_path_1.win32.isAbsolute(program)) {
      return null;
    }
    const parsed = readParsedShim(program);
    if (!parsed) {
      return null;
    }
    const directory = node_path_1.win32.dirname(program);
    if (parsed.kind === "direct") {
      const target = node_path_1.win32.resolve(directory, parsed.target);
      const lower = target.toLowerCase();
      if (!DIRECT_TARGET_EXTENSIONS.some((extension) => lower.endsWith(extension))) {
        return null;
      }
      return statFile(target) ? { program: target, prefixArgs: [] } : null;
    }
    const script = node_path_1.win32.resolve(directory, parsed.script);
    if (!statFile(script)) {
      return null;
    }
    const node = resolveShimNode(directory, env);
    if (!node) {
      return null;
    }
    return {
      program: node,
      prefixArgs: [script],
      ...parsed.nodePathPrefix ? { env: withNodePath(env, parsed.nodePathPrefix) } : {}
    };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/windows-system-binary.js
var require_windows_system_binary = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.windowsSystemRoot = windowsSystemRoot;
  exports.windowsComSpec = windowsComSpec;
  exports.windowsPowerShellPath = windowsPowerShellPath;
  exports.windowsSystem32Binary = windowsSystem32Binary;
  var node_path_1 = __require("node:path");
  var WINDOWS_DRIVE_PREFIX = /^[a-z]:[\\/]/i;
  function readCaseInsensitiveEnv(env, lowerKey) {
    if (!env) {
      return;
    }
    for (const [key, value] of Object.entries(env)) {
      if (key.toLowerCase() === lowerKey && typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed) {
          return trimmed;
        }
      }
    }
    return;
  }
  function driveRootedOrUndefined(value) {
    const trimmed = value?.trim();
    return trimmed && WINDOWS_DRIVE_PREFIX.test(trimmed) ? trimmed : undefined;
  }
  function windowsSystemRoot(env = process.env, fallbackEnv) {
    return driveRootedOrUndefined(readCaseInsensitiveEnv(env, "systemroot")) ?? driveRootedOrUndefined(readCaseInsensitiveEnv(env, "windir")) ?? driveRootedOrUndefined(readCaseInsensitiveEnv(fallbackEnv, "systemroot")) ?? driveRootedOrUndefined(readCaseInsensitiveEnv(fallbackEnv, "windir")) ?? "C:\\Windows";
  }
  function windowsComSpec(env = process.env, fallbackEnv) {
    const candidate = readCaseInsensitiveEnv(env, "comspec") ?? readCaseInsensitiveEnv(fallbackEnv, "comspec");
    if (candidate && WINDOWS_DRIVE_PREFIX.test(candidate)) {
      return candidate;
    }
    return node_path_1.win32.join(windowsSystemRoot(env, fallbackEnv), "System32", "cmd.exe");
  }
  function windowsPowerShellPath(env = process.env) {
    return node_path_1.win32.join(windowsSystemRoot(env), "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  }
  function windowsSystem32Binary(fileName, env = process.env) {
    return node_path_1.win32.join(windowsSystemRoot(env), "System32", fileName);
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/windows-path-executable.js
var require_windows_path_executable = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.clearWindowsPathExecutableCache = clearWindowsPathExecutableCache;
  exports.isBareWindowsExecutable = isBareWindowsExecutable;
  exports.resolveWindowsPathExecutableIfPresent = resolveWindowsPathExecutableIfPresent;
  exports.resolveWindowsPathExecutable = resolveWindowsPathExecutable;
  var node_fs_1 = __require("node:fs");
  var node_path_1 = __require("node:path");
  var windows_system_binary_1 = require_windows_system_binary();
  var LIBUV_WINDOWS_EXTENSIONS = [".com", ".exe"];
  var CMD_SHIM_EXTENSIONS = [".cmd", ".bat"];
  var CACHE_LIMIT = 256;
  var POSITIVE_CACHE_TTL_MS = 5000;
  var NEGATIVE_CACHE_TTL_MS = 5000;
  var executableCache = new Map;
  function clearWindowsPathExecutableCache() {
    executableCache.clear();
  }
  function pruneExecutableCache(now) {
    for (const [key, entry] of executableCache) {
      if (now >= entry.expiresAt) {
        executableCache.delete(key);
      }
    }
    if (executableCache.size >= CACHE_LIMIT) {
      executableCache.clear();
    }
  }
  function firstEnvKey(env, name) {
    const lower = name.toLowerCase();
    return Object.keys(env).find((key) => key.toLowerCase() === lower && env[key] !== undefined);
  }
  function defaultIsFile(filePath) {
    try {
      return (0, node_fs_1.statSync)(filePath).isFile();
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      if (code === "ENOENT" || code === "ENOTDIR") {
        return false;
      }
      try {
        return !(0, node_fs_1.lstatSync)(filePath).isDirectory();
      } catch {
        return false;
      }
    }
  }
  function isBareWindowsExecutable(program) {
    return program.length > 0 && !program.includes("/") && !program.includes("\\") && !program.includes(":") && !program.includes("\x00");
  }
  function candidateNames(program) {
    const lower = program.toLowerCase();
    if ([...LIBUV_WINDOWS_EXTENSIONS, ...CMD_SHIM_EXTENSIONS].some((ext) => lower.endsWith(ext))) {
      return [program];
    }
    return LIBUV_WINDOWS_EXTENSIONS.map((ext) => `${program}${ext}`);
  }
  function probeWindowsPath(program, pathValue, env, isFile) {
    const names = candidateNames(program);
    for (const rawEntry of pathValue.split(";")) {
      const trimmed = rawEntry.trim().replace(/^"(.*)"$/, "$1");
      if (!trimmed || !node_path_1.win32.isAbsolute(trimmed)) {
        continue;
      }
      for (const name of names) {
        const candidate = node_path_1.win32.join(trimmed, name);
        if (isFile(candidate)) {
          return candidate;
        }
      }
    }
    for (const name of names) {
      const candidate = (0, windows_system_binary_1.windowsSystem32Binary)(name, env);
      if (isFile(candidate)) {
        return candidate;
      }
    }
    return null;
  }
  function resolveWindowsPathExecutableIfPresent(program, env = process.env, platform = process.platform, isFile = defaultIsFile, options) {
    if (platform !== "win32" || !isBareWindowsExecutable(program)) {
      return program;
    }
    const pathKey = firstEnvKey(env, "PATH");
    const fallbackPathKey = pathKey ? undefined : firstEnvKey(process.env, "PATH");
    const pathValue = (pathKey ? env[pathKey] : fallbackPathKey ? process.env[fallbackPathKey] : undefined) ?? "";
    const systemRootValue = (0, windows_system_binary_1.windowsSystemRoot)(env);
    const useCache = options?.cache ?? isFile === defaultIsFile;
    const now = useCache ? options?.now ? options.now() : Date.now() : 0;
    const cacheKey = useCache ? `${program}\x00${pathValue}\x00${systemRootValue}` : "";
    if (useCache) {
      const cached = executableCache.get(cacheKey);
      if (cached !== undefined) {
        if (now < cached.expiresAt) {
          if (cached.resolved === null) {
            return null;
          }
          if (isFile(cached.resolved)) {
            return cached.resolved;
          }
        }
        executableCache.delete(cacheKey);
      }
    }
    const resolved = probeWindowsPath(program, pathValue, env, isFile);
    if (useCache) {
      if (executableCache.size >= CACHE_LIMIT) {
        pruneExecutableCache(now);
      }
      executableCache.set(cacheKey, {
        resolved,
        expiresAt: now + (resolved !== null ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS)
      });
    }
    return resolved;
  }
  function resolveWindowsPathExecutable(program, env = process.env, platform = process.platform, isFile = defaultIsFile, options) {
    const resolved = resolveWindowsPathExecutableIfPresent(program, env, platform, isFile, options);
    return resolved ?? (0, windows_system_binary_1.windowsSystem32Binary)(program, env);
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/wsl-distro-allowlist.js
var require_wsl_distro_allowlist = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.WSL_DISTRO_NOT_ALLOWLISTED_CODE = exports.WSL_DISTRO_ALLOWLIST_ENV = undefined;
  exports.parseWslDistroAllowlist = parseWslDistroAllowlist;
  exports.assertWslDistroAllowed = assertWslDistroAllowed;
  exports.WSL_DISTRO_ALLOWLIST_ENV = "ORCA_INTERNAL_WSL_DISTRO_ALLOWLIST";
  exports.WSL_DISTRO_NOT_ALLOWLISTED_CODE = "ORCA_WSL_DISTRO_NOT_ALLOWLISTED";
  var EXEMPT_FLAGS = new Set([
    "-l",
    "--list",
    "-v",
    "--verbose",
    "-q",
    "--quiet",
    "--running",
    "--all",
    "-o",
    "--online",
    "--status",
    "--version",
    "--help"
  ]);
  var DISTRO_FLAGS = new Set([
    "-d",
    "--distribution",
    "--distribution-id",
    "-t",
    "--terminate",
    "--unregister"
  ]);
  var VALUE_FLAGS = new Set(["-u", "--user", "--cd", "--shell-type"]);
  var COMMAND_START = new Set(["--exec", "-e", "--"]);
  var DISTRO_NAME = /^[A-Za-z0-9._-]+$/;
  var parsedFor;
  var parsedAllowlist = null;
  var warnedMalformed = false;
  function parseWslDistroAllowlist(value) {
    const names = value.split(",").map((name) => name.trim());
    if (names.some((name) => !DISTRO_NAME.test(name))) {
      return null;
    }
    return new Set(names.map((name) => name.toLowerCase()));
  }
  function isWslProgram(program) {
    const base = program.slice(Math.max(program.lastIndexOf("/"), program.lastIndexOf("\\")) + 1);
    const lower = base.toLowerCase();
    return lower === "wsl" || lower === "wsl.exe";
  }
  function refusalReason(args, allowlist) {
    const targets = [];
    let exemptOnly = true;
    for (let index = 0;index < args.length; index++) {
      const arg = args[index];
      if (COMMAND_START.has(arg) || !arg.startsWith("-")) {
        exemptOnly = false;
        break;
      }
      if (DISTRO_FLAGS.has(arg)) {
        exemptOnly = false;
        const name = args[index + 1];
        targets.push(arg === "--distribution-id" ? "" : name ?? "");
        index++;
        continue;
      }
      if (arg === "--shutdown") {
        return "wsl --shutdown stops every distro";
      }
      if (VALUE_FLAGS.has(arg)) {
        index++;
      }
      if (!EXEMPT_FLAGS.has(arg)) {
        exemptOnly = false;
      }
    }
    if (exemptOnly) {
      return null;
    }
    if (allowlist === null) {
      return `${exports.WSL_DISTRO_ALLOWLIST_ENV} is malformed, so no distro is allowed`;
    }
    if (targets.length === 0) {
      return "the call does not name a distro";
    }
    const refused = targets.find((name) => !allowlist.has(name.toLowerCase()));
    return refused === undefined ? null : `distro "${refused}" is not on the allowlist`;
  }
  function readAllowlist(value) {
    if (parsedFor !== value) {
      parsedFor = value;
      parsedAllowlist = parseWslDistroAllowlist(value);
      if (parsedAllowlist === null && !warnedMalformed) {
        warnedMalformed = true;
        console.warn(`[process-host] ${exports.WSL_DISTRO_ALLOWLIST_ENV} is malformed; refusing every WSL distro exec`);
      }
    }
    return parsedAllowlist;
  }
  function assertWslDistroAllowed(program, args) {
    const value = process.env[exports.WSL_DISTRO_ALLOWLIST_ENV];
    if (value === undefined) {
      return;
    }
    if (!isWslProgram(program)) {
      return;
    }
    const argv = typeof args === "string" ? args.split(/\s+/).filter(Boolean) : args;
    const reason = refusalReason(argv, readAllowlist(value));
    if (reason !== null) {
      throw Object.assign(new Error(`WSL exec refused: ${reason}`), {
        code: exports.WSL_DISTRO_NOT_ALLOWLISTED_CODE
      });
    }
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/wsl-not-installed-latch.js
var require_wsl_not_installed_latch = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.WSL_NOT_INSTALLED_CODE = undefined;
  exports.latchWslNotInstalled = latchWslNotInstalled;
  exports.isWslNotInstalledLatched = isWslNotInstalledLatched;
  exports.assertWslNotLatchedAbsent = assertWslNotLatchedAbsent;
  exports.WSL_NOT_INSTALLED_CODE = "ENOENT";
  var wslNotInstalled = false;
  function isWslProgram(program) {
    const base = program.slice(Math.max(program.lastIndexOf("/"), program.lastIndexOf("\\")) + 1);
    const lower = base.toLowerCase();
    return lower === "wsl" || lower === "wsl.exe";
  }
  function latchWslNotInstalled() {
    wslNotInstalled = true;
  }
  function isWslNotInstalledLatched() {
    return wslNotInstalled;
  }
  function assertWslNotLatchedAbsent(program) {
    if (wslNotInstalled && isWslProgram(program)) {
      throw Object.assign(new Error("wsl.exe not spawned: WSL is not installed"), {
        code: exports.WSL_NOT_INSTALLED_CODE
      });
    }
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/spawn-resolution.js
var require_spawn_resolution = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.resolveSpawn = resolveSpawn;
  var windows_command_line_1 = require_windows_command_line();
  var windows_cmd_shim_resolution_1 = require_windows_cmd_shim_resolution();
  var windows_path_executable_1 = require_windows_path_executable();
  var windows_system_binary_1 = require_windows_system_binary();
  var wsl_distro_allowlist_1 = require_wsl_distro_allowlist();
  var wsl_not_installed_latch_1 = require_wsl_not_installed_latch();
  function resolveSpawn(spec, platform) {
    const args = spec.args ?? [];
    (0, wsl_not_installed_latch_1.assertWslNotLatchedAbsent)(spec.program);
    (0, wsl_distro_allowlist_1.assertWslDistroAllowed)(spec.program, args);
    const base = {
      cwd: spec.cwd,
      env: spec.env,
      stdio: spec.stdio ?? ["pipe", "pipe", "pipe"],
      serialization: spec.serialization,
      windowsHide: true,
      detached: spec.detached,
      windowsVerbatimArguments: spec.windowsVerbatimArguments,
      shell: false,
      ...spec.terminationBarrier && platform !== "win32" ? { detached: true } : {}
    };
    const program = (0, windows_path_executable_1.resolveWindowsPathExecutable)(spec.program, spec.env ?? process.env, platform);
    if (platform !== "win32" || !(0, windows_command_line_1.isCmdInterpretedProgram)(program)) {
      return { file: program, args, options: base };
    }
    const shim = (0, windows_cmd_shim_resolution_1.resolveWindowsCmdShim)(program, spec.env ?? process.env);
    if (shim) {
      return {
        file: shim.program,
        args: [...shim.prefixArgs, ...args],
        options: {
          ...base,
          ...shim.env ? { env: shim.env } : {},
          windowsVerbatimArguments: undefined
        }
      };
    }
    const comSpec = (0, windows_system_binary_1.windowsComSpec)(spec.env ?? process.env, process.env);
    return {
      file: comSpec,
      args: [(0, windows_command_line_1.buildWindowsCmdShimCommandLine)(program, args)],
      options: { ...base, windowsVerbatimArguments: true }
    };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/spawn-observer.js
var require_spawn_observer = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.E2E_USER_DATA_DIR_ENV = exports.E2E_SPAWN_LOG_ENV = undefined;
  exports.setSpawnObserver = setSpawnObserver;
  exports.notifySpawnObserver = notifySpawnObserver;
  exports.hasSpawnObserver = hasSpawnObserver;
  var node_fs_1 = __require("node:fs");
  var observer = null;
  exports.E2E_SPAWN_LOG_ENV = "ORCA_E2E_SPAWN_LOG";
  exports.E2E_USER_DATA_DIR_ENV = "ORCA_E2E_USER_DATA_DIR";
  function e2eSpawnLog() {
    return process.env[exports.E2E_USER_DATA_DIR_ENV] && process.env[exports.E2E_SPAWN_LOG_ENV] || undefined;
  }
  function setSpawnObserver(next) {
    observer = next;
  }
  function notifySpawnObserver(command, args, blockMs) {
    observer?.(command, args, blockMs);
    const log = e2eSpawnLog();
    if (log) {
      try {
        const limit = Error.stackTraceLimit;
        Error.stackTraceLimit = 60;
        const raw = new Error("spawn-log caller").stack ?? "";
        Error.stackTraceLimit = limit;
        const stack = raw.split(`
`).slice(2).map((line) => line.trim()).filter((line) => !/\((node:|<anonymous>)|^at (new Promise|process\.)/.test(line)).slice(0, 30);
        (0, node_fs_1.appendFileSync)(log, `${JSON.stringify({ file: command, args, at: Date.now(), stack })}
`);
      } catch {}
    }
  }
  function hasSpawnObserver() {
    return observer !== null || e2eSpawnLog() !== undefined;
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/native-executable-resolution.js
var require_native_executable_resolution = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.nativeExecutableResolver = exports.NativeExecutableResolver = undefined;
  var node_fs_1 = __require("node:fs");
  var promises_1 = __require("node:fs/promises");
  var node_path_1 = __require("node:path");
  var NATIVE_LOOKUP = Symbol("native lookup required");
  function stamp(stats) {
    return [stats.dev, stats.ino, stats.size, stats.mtimeMs, stats.ctimeMs, stats.mode].join(":");
  }
  function statFailure(error) {
    return error && typeof error === "object" && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR") ? null : NATIVE_LOOKUP;
  }
  function probeSync(file) {
    let stats;
    try {
      stats = (0, node_fs_1.statSync)(file);
    } catch (error) {
      return statFailure(error);
    }
    if (!stats.isFile()) {
      return NATIVE_LOOKUP;
    }
    try {
      (0, node_fs_1.accessSync)(file, node_fs_1.constants.X_OK);
      return stamp(stats);
    } catch {
      return NATIVE_LOOKUP;
    }
  }
  async function probeAsync(file) {
    let stats;
    try {
      stats = await (0, promises_1.stat)(file);
    } catch (error) {
      return statFailure(error);
    }
    if (!stats.isFile()) {
      return NATIVE_LOOKUP;
    }
    try {
      await (0, promises_1.access)(file, node_fs_1.constants.X_OK);
      return stamp(stats);
    } catch {
      return NATIVE_LOOKUP;
    }
  }

  class NativeExecutableResolver {
    platform;
    now;
    entries = new Map;
    pending = new Map;
    constructor(platform = process.platform, now = () => performance.now()) {
      this.platform = platform;
      this.now = now;
    }
    key(program, env) {
      const path = env.PATH;
      return this.platform === "darwin" && program.length > 0 && !program.includes("/") && !program.includes("\x00") && typeof path === "string" && path.length > 0 && path.split(":").every((entry) => node_path_1.posix.isAbsolute(entry)) ? JSON.stringify([program, path]) : null;
    }
    store(key, entry) {
      if (!this.entries.has(key) && this.entries.size >= 512) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) {
          this.entries.delete(oldest);
        }
      }
      this.entries.set(key, entry);
    }
    *lookup(program, path, key) {
      const native = { program, file: program };
      if (key === null) {
        return native;
      }
      let previous = this.entries.get(key);
      if (previous && previous.expiresAt <= this.now()) {
        this.entries.delete(key);
        previous = undefined;
      }
      if (previous?.file === null) {
        return native;
      }
      if (previous?.file) {
        const validated = yield previous.file;
        if (this.entries.get(key) !== previous || previous.file === null) {
          return native;
        }
        if (validated === previous.stamp) {
          return { program, file: previous.file, key, entry: previous };
        }
        this.entries.delete(key);
        previous = undefined;
      }
      for (const directory of path.split(":")) {
        const file = `${directory}/${program}`;
        const found = yield file;
        if (found === NATIVE_LOOKUP) {
          return native;
        }
        if (found !== null) {
          if (this.entries.get(key) !== previous) {
            return native;
          }
          const entry = { file, stamp: found, expiresAt: this.now() + 30000 };
          this.store(key, entry);
          return { program, file, key, entry };
        }
      }
      if (this.entries.get(key) === previous) {
        this.entries.delete(key);
      }
      return native;
    }
    resolve(program, env = process.env) {
      const walk = this.lookup(program, env.PATH, this.key(program, env));
      let step = walk.next();
      while (!step.done) {
        step = walk.next(probeSync(step.value));
      }
      return step.value;
    }
    resolveAsync(program, env = process.env) {
      const key = this.key(program, env);
      const path = env.PATH;
      if (key !== null) {
        const pending = this.pending.get(key);
        if (pending) {
          return pending;
        }
      }
      const lookup = async () => {
        const walk = this.lookup(program, path, key);
        let step = walk.next();
        while (!step.done) {
          step = walk.next(await probeAsync(step.value));
        }
        return step.value;
      };
      const result = lookup();
      if (key !== null) {
        if (this.pending.size >= 512) {
          const oldest = this.pending.keys().next().value;
          if (oldest !== undefined) {
            this.pending.delete(oldest);
          }
        }
        this.pending.set(key, result);
        const cleanup = () => {
          if (this.pending.get(key) === result) {
            this.pending.delete(key);
          }
        };
        result.then(cleanup, cleanup);
      }
      return result;
    }
    file(selection, env = process.env) {
      const { key, entry } = selection;
      return key && entry && (key !== JSON.stringify([selection.program, env.PATH]) || entry.expiresAt <= this.now() || this.entries.get(key) !== entry || entry.file === null) ? selection.program : selection.file;
    }
    nativeFallbackStarted(selection) {
      if (selection.key && this.entries.get(selection.key) === selection.entry && selection.entry) {
        selection.entry.file = null;
      }
    }
  }
  exports.NativeExecutableResolver = NativeExecutableResolver;
  exports.nativeExecutableResolver = new NativeExecutableResolver;
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/native-process-spawn.js
var require_native_process_spawn = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.dropInheritedNiceBoost = dropInheritedNiceBoost;
  exports.spawnNativeProcess = spawnNativeProcess;
  exports.spawnNativeProcessSync = spawnNativeProcessSync;
  exports.execNativeFileSync = execNativeFileSync;
  var node_child_process_1 = __require("node:child_process");
  var node_os_1 = __require("node:os");
  var native_executable_resolution_1 = require_native_executable_resolution();
  var windows_path_executable_1 = require_windows_path_executable();
  function eligible(options) {
    const stdio = options.stdio;
    return !options.shell && options.uid === undefined && options.gid === undefined && (stdio === undefined || typeof stdio === "string" || stdio.every((value) => value == null || typeof value === "number" || value === "pipe" || value === "ignore" || value === "inherit" || value === "overlapped"));
  }
  function spawnFailure(error) {
    return error instanceof Error && "syscall" in error && typeof error.syscall === "string" && /^spawn(?:Sync)?(?: |$)/.test(error.syscall);
  }
  var CHROMIUM_UI_THREAD_NICE = -8;
  function dropInheritedNiceBoost(pid) {
    if (process.platform !== "linux" || !pid) {
      return;
    }
    try {
      if ((0, node_os_1.getPriority)(pid) === CHROMIUM_UI_THREAD_NICE) {
        (0, node_os_1.setPriority)(pid, node_os_1.constants.priority.PRIORITY_NORMAL);
      }
    } catch {}
  }
  function spawnNativeProcess(program, args, options, selection, observe) {
    let startedAt = performance.now();
    const safeProgram = options.shell ? program : (0, windows_path_executable_1.resolveWindowsPathExecutable)(program, options.env);
    const selected = eligible(options) && options.timeout === undefined && options.signal === undefined ? selection ?? native_executable_resolution_1.nativeExecutableResolver.resolve(safeProgram, options.env) : { program: safeProgram, file: safeProgram };
    const file = native_executable_resolution_1.nativeExecutableResolver.file(selected, options.env);
    const launch = (binary) => {
      try {
        const child = (0, node_child_process_1.spawn)(binary, [...args], {
          ...options,
          ...binary !== safeProgram ? { argv0: options.argv0 || safeProgram } : {}
        });
        dropInheritedNiceBoost(child.pid);
        return child;
      } finally {
        observe?.(binary, args, performance.now() - startedAt);
        startedAt = performance.now();
      }
    };
    let child;
    try {
      child = launch(file);
    } catch (error) {
      if (file === safeProgram || !spawnFailure(error)) {
        throw error;
      }
      const fallback = launch(safeProgram);
      if (fallback.pid && fallback.pid > 0) {
        native_executable_resolution_1.nativeExecutableResolver.nativeFallbackStarted(selected);
      }
      return fallback;
    }
    if (file === safeProgram || child.pid && child.pid > 0) {
      return child;
    }
    child.on("error", () => {});
    const fallback = launch(safeProgram);
    if (fallback.pid && fallback.pid > 0) {
      native_executable_resolution_1.nativeExecutableResolver.nativeFallbackStarted(selected);
    }
    return fallback;
  }
  function noChildSyncFailure(result) {
    if (result === null || typeof result !== "object") {
      return false;
    }
    const value = result;
    return value.pid === 0 && value.status === null && value.signal === null && spawnFailure(value.error ?? result);
  }
  function logicalError(error, file, program) {
    if (!(error instanceof Error) || file === program) {
      return;
    }
    for (const prefix of ["Command failed: ", "spawnSync ", "spawn "]) {
      if (error.message.startsWith(`${prefix}${file}`)) {
        error.message = `${prefix}${program}${error.message.slice(prefix.length + file.length)}`;
        break;
      }
    }
  }
  function runNativeSync(program, args, options, run, started, observe) {
    let startedAt = performance.now();
    const safeProgram = options.shell ? program : (0, windows_path_executable_1.resolveWindowsPathExecutable)(program, options.env);
    const deadline = options.timeout && options.timeout > 0 ? startedAt + options.timeout : null;
    const selected = eligible(options) ? native_executable_resolution_1.nativeExecutableResolver.resolve(safeProgram, options.env) : { program: safeProgram, file: safeProgram };
    const file = native_executable_resolution_1.nativeExecutableResolver.file(selected, options.env);
    const launch = (binary) => {
      try {
        return run(binary, {
          ...options,
          ...binary !== safeProgram ? { argv0: options.argv0 || safeProgram } : {},
          ...deadline ? { timeout: Math.max(1, Math.ceil(deadline - performance.now())) } : {}
        });
      } catch (error) {
        logicalError(error, binary, program);
        throw error;
      } finally {
        observe?.(binary, args, performance.now() - startedAt);
        startedAt = performance.now();
      }
    };
    let result;
    try {
      result = launch(file);
    } catch (error) {
      if (file === safeProgram || !noChildSyncFailure(error) || deadline && performance.now() >= deadline) {
        throw error;
      }
      try {
        const fallback = launch(safeProgram);
        if (started(fallback)) {
          native_executable_resolution_1.nativeExecutableResolver.nativeFallbackStarted(selected);
        }
        return fallback;
      } catch (fallbackError) {
        if (fallbackError && typeof fallbackError === "object" && "pid" in fallbackError && typeof fallbackError.pid === "number" && fallbackError.pid > 0) {
          native_executable_resolution_1.nativeExecutableResolver.nativeFallbackStarted(selected);
        }
        throw fallbackError;
      }
    }
    if (file !== safeProgram && noChildSyncFailure(result) && (!deadline || performance.now() < deadline)) {
      result = launch(safeProgram);
      if (started(result)) {
        native_executable_resolution_1.nativeExecutableResolver.nativeFallbackStarted(selected);
      }
    }
    if (result && typeof result === "object" && "error" in result) {
      logicalError(result.error, file, program);
    }
    return result;
  }
  function spawnNativeProcessSync(program, args, options, observe) {
    return runNativeSync(program, args, options, (file, opts) => (0, node_child_process_1.spawnSync)(file, [...args], { ...opts, encoding: null }), (result) => result.pid > 0, observe);
  }
  function execNativeFileSync(program, args, options, observe) {
    return runNativeSync(program, args, options, (file, opts) => (0, node_child_process_1.execFileSync)(file, [...args], opts), () => true, observe);
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/spawn-process.js
var require_spawn_process = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.spawnProcess = spawnProcess;
  exports.setDefaultProcessLauncher = setDefaultProcessLauncher;
  exports.launchWithDefaultProcessLauncher = launchWithDefaultProcessLauncher;
  exports.terminateChild = terminateChild;
  var spawn_resolution_1 = require_spawn_resolution();
  var spawn_observer_1 = require_spawn_observer();
  var native_process_spawn_1 = require_native_process_spawn();
  function spawnProcess(spec, selection) {
    const resolved = (0, spawn_resolution_1.resolveSpawn)(spec, process.platform);
    return (0, native_process_spawn_1.spawnNativeProcess)(resolved.file, resolved.args, resolved.options, selection?.program === resolved.file ? selection : undefined, (0, spawn_observer_1.hasSpawnObserver)() ? spawn_observer_1.notifySpawnObserver : undefined);
  }
  var defaultLauncher = null;
  function setDefaultProcessLauncher(next) {
    defaultLauncher = next;
  }
  function launchWithDefaultProcessLauncher(spec, outputCapture = "head") {
    return spec.launch ? spec.launch(spec, outputCapture) : defaultLauncher?.(spec, outputCapture) ?? null;
  }
  function terminateChild(child, signal) {
    try {
      child.kill(signal);
    } catch {}
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/process-tree-kill-gate.js
var require_process_tree_kill_gate = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.setProcessTreeKillGate = setProcessTreeKillGate;
  exports.admitProcessTreeKill = admitProcessTreeKill;
  var gate = null;
  function setProcessTreeKillGate(next) {
    gate = next;
  }
  function admitProcessTreeKill(kill) {
    try {
      return gate?.(kill) ?? true;
    } catch {
      return true;
    }
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/windows-tree-kill.js
var require_windows_tree_kill = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.WINDOWS_TASKKILL_AFTER_ROOT_EXIT_MS = exports.WINDOWS_TASKKILL_DEADLINE_MS = exports.WINDOWS_TASKKILL_WAIT_MS = undefined;
  exports.trackedWindowsTreeKill = trackedWindowsTreeKill;
  exports.windowsTreeKillFor = windowsTreeKillFor;
  exports.inFlightWindowsTreeKill = inFlightWindowsTreeKill;
  exports.startWindowsTreeKill = startWindowsTreeKill;
  exports.waitForWindowsTreeKill = waitForWindowsTreeKill;
  exports._setWindowsTaskkillLauncherForTests = _setWindowsTaskkillLauncherForTests;
  var node_child_process_1 = __require("node:child_process");
  var node_os_1 = __require("node:os");
  var windows_system_binary_1 = require_windows_system_binary();
  exports.WINDOWS_TASKKILL_WAIT_MS = 5000;
  exports.WINDOWS_TASKKILL_DEADLINE_MS = 30000;
  exports.WINDOWS_TASKKILL_AFTER_ROOT_EXIT_MS = 2000;
  var launchSystemTaskkill = (rootPid) => (0, node_child_process_1.spawn)((0, windows_system_binary_1.windowsSystem32Binary)("taskkill.exe"), ["/pid", String(rootPid), "/t", "/f"], {
    stdio: "ignore",
    windowsHide: true,
    shell: false
  });
  var launchTaskkill = launchSystemTaskkill;
  var treeKills = new WeakMap;
  function trackedWindowsTreeKill(child) {
    const kill = treeKills.get(child);
    return kill && kill.verdict() !== "unverifiable" ? kill : undefined;
  }
  function windowsTreeKillFor(child) {
    return treeKills.get(child);
  }
  function inFlightWindowsTreeKill(child) {
    const kill = treeKills.get(child);
    return kill?.verdict() === "live" ? kill.settled : undefined;
  }
  function startWindowsTreeKill(child, rootPid, killRoot) {
    const existing = trackedWindowsTreeKill(child);
    if (existing) {
      return existing;
    }
    let verdict = "live";
    let resolveSettled = () => {};
    const settled = new Promise((resolve) => {
      resolveSettled = resolve;
    });
    const kill = { verdict: () => verdict, settled };
    treeKills.set(child, kill);
    let killer;
    let deadline;
    let afterRootExit;
    const abandon = () => {
      try {
        killer?.kill();
      } catch {}
      finish("unverifiable");
    };
    const onRootExit = () => {
      afterRootExit ??= setTimeout(abandon, exports.WINDOWS_TASKKILL_AFTER_ROOT_EXIT_MS);
      afterRootExit.unref?.();
    };
    function finish(next) {
      if (verdict !== "live") {
        return;
      }
      verdict = next;
      clearTimeout(deadline);
      clearTimeout(afterRootExit);
      child.off("exit", onRootExit);
      if (next === "unverifiable") {
        killRoot();
      }
      resolveSettled(next);
    }
    try {
      killer = launchTaskkill(rootPid);
    } catch {
      finish("unverifiable");
      return kill;
    }
    if (process.platform === "win32" && killer.pid !== undefined) {
      try {
        if ((0, node_os_1.getPriority)(killer.pid) > node_os_1.constants.priority.PRIORITY_NORMAL) {
          (0, node_os_1.setPriority)(killer.pid, node_os_1.constants.priority.PRIORITY_NORMAL);
        }
      } catch {}
    }
    killer.once("error", () => finish("unverifiable"));
    killer.once("close", (code) => finish(code === 0 ? "exited" : "unverifiable"));
    deadline = setTimeout(abandon, exports.WINDOWS_TASKKILL_DEADLINE_MS);
    deadline.unref?.();
    child.once("exit", onRootExit);
    if (childProcessExited(child)) {
      onRootExit();
    }
    return kill;
  }
  function waitForWindowsTreeKill(kill, waitMs = exports.WINDOWS_TASKKILL_WAIT_MS) {
    if (kill.verdict() !== "live") {
      return Promise.resolve(kill.verdict() === "exited");
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), waitMs);
      timer.unref?.();
      kill.settled.then((verdict) => {
        clearTimeout(timer);
        resolve(verdict === "exited");
      });
    });
  }
  function childProcessExited(child) {
    return (child.exitCode ?? null) !== null || (child.signalCode ?? null) !== null;
  }
  function _setWindowsTaskkillLauncherForTests(launcher) {
    launchTaskkill = launcher ?? launchSystemTaskkill;
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/process-tree-termination.js
var require_process_tree_termination = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.signalProcessTree = signalProcessTree;
  exports.forceTerminateProcessTree = forceTerminateProcessTree;
  exports.childProcessHasExited = childProcessHasExited;
  exports.posixProcessGroupQuiet = posixProcessGroupQuiet;
  exports.processGroupExists = processGroupExists;
  var node_child_process_1 = __require("node:child_process");
  var process_tree_kill_gate_1 = require_process_tree_kill_gate();
  var windows_tree_kill_1 = require_windows_tree_kill();
  var PROBE_INTERVAL_MS = 25;
  var SUBPROCESS_TIMEOUT_MS = 2000;
  var MAX_PS_OUTPUT_BYTES = 8 * 1024 * 1024;
  function signalProcessTree(child, signal) {
    if (!child.pid) {
      killRoot(child, signal);
      return Promise.resolve(true);
    }
    if (process.platform === "win32") {
      const tracked = (0, windows_tree_kill_1.trackedWindowsTreeKill)(child);
      if (tracked) {
        return (0, windows_tree_kill_1.waitForWindowsTreeKill)(tracked);
      }
      if (childProcessHasExited(child)) {
        killRoot(child, signal);
        return Promise.resolve(false);
      }
      return taskkillTree(child, child.pid, signal);
    }
    if (!(0, process_tree_kill_gate_1.admitProcessTreeKill)({
      pid: child.pid,
      site: "run-process-tree",
      scope: "posix-process-group"
    })) {
      killRoot(child, signal);
      return Promise.resolve(false);
    }
    try {
      process.kill(-child.pid, signal);
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(!processGroupExists(child.pid));
    }
  }
  async function forceTerminateProcessTree(child) {
    const signaled = await signalProcessTree(child, "SIGKILL");
    if (!signaled) {
      return false;
    }
    if (process.platform !== "win32" && child.pid) {
      return waitForPosixProcessGroupQuiescence(child.pid);
    }
    return true;
  }
  function childProcessHasExited(child) {
    return (child.exitCode ?? null) !== null || (child.signalCode ?? null) !== null;
  }
  function taskkillTree(child, rootPid, signal) {
    if (!(0, process_tree_kill_gate_1.admitProcessTreeKill)({ pid: rootPid, site: "run-process-tree", scope: "win-taskkill-tree" })) {
      killRoot(child, signal);
      return Promise.resolve(false);
    }
    return (0, windows_tree_kill_1.waitForWindowsTreeKill)((0, windows_tree_kill_1.startWindowsTreeKill)(child, rootPid, () => killRoot(child, signal)));
  }
  async function posixProcessGroupQuiet(processGroupId) {
    if (!processGroupExists(processGroupId)) {
      return true;
    }
    const states = await readPosixProcessGroupStates(processGroupId);
    return states !== null && states.every((state) => state.startsWith("Z"));
  }
  async function waitForPosixProcessGroupQuiescence(processGroupId) {
    const deadline = Date.now() + SUBPROCESS_TIMEOUT_MS;
    while (true) {
      if (!processGroupExists(processGroupId)) {
        return true;
      }
      const states = await readPosixProcessGroupStates(processGroupId);
      if (states ? states.every((state) => state.startsWith("Z")) : !processGroupExists(processGroupId)) {
        return true;
      }
      if (Date.now() >= deadline) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, PROBE_INTERVAL_MS));
    }
  }
  var runningTableRead;
  var queuedTableRead;
  function indexGroupStates(output) {
    if (output === null) {
      return null;
    }
    const groups = new Map;
    for (const line of output.split(`
`)) {
      const match = line.trim().match(/^(\d+)\s+(\S+)/);
      if (match) {
        const id = Number(match[1]);
        const states = groups.get(id);
        if (states) {
          states.push(match[2]);
        } else {
          groups.set(id, [match[2]]);
        }
      }
    }
    return groups;
  }
  function startTableRead() {
    runningTableRead = readPosixProcessTable().then(indexGroupStates).finally(() => {
      runningTableRead = undefined;
    });
    return runningTableRead;
  }
  function readTableAfterNow() {
    if (!runningTableRead) {
      return startTableRead();
    }
    queuedTableRead ??= runningTableRead.then(() => {
      queuedTableRead = undefined;
      return startTableRead();
    });
    return queuedTableRead;
  }
  function readPosixProcessGroupStates(processGroupId) {
    return readTableAfterNow().then((groups) => groups ? groups.get(processGroupId) ?? [] : null);
  }
  function readPosixProcessTable() {
    return new Promise((resolve) => {
      let probe;
      try {
        probe = (0, node_child_process_1.spawn)("ps", ["-axo", "pgid=,state="], {
          stdio: ["ignore", "pipe", "ignore"],
          windowsHide: true,
          shell: false
        });
      } catch {
        resolve(null);
        return;
      }
      let output = "";
      let truncated = false;
      let settled = false;
      const finish = (table) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(table);
      };
      probe.stdout?.on("data", (chunk) => {
        const text = chunk.toString();
        if (output.length + text.length > MAX_PS_OUTPUT_BYTES) {
          truncated = true;
          return;
        }
        output += text;
      });
      probe.stdout?.on("error", () => {});
      probe.once("error", () => finish(null));
      probe.once("close", (code) => {
        if (code !== 0 || truncated) {
          finish(null);
          return;
        }
        finish(output);
      });
      const timer = setTimeout(() => {
        probe.kill();
        finish(null);
      }, SUBPROCESS_TIMEOUT_MS);
      timer.unref?.();
    });
  }
  function processGroupExists(processGroupId) {
    try {
      process.kill(-processGroupId, 0);
      return true;
    } catch (error) {
      return !(typeof error === "object" && error !== null && ("code" in error) && error.code === "ESRCH");
    }
  }
  function killRoot(child, signal) {
    try {
      child.kill(signal);
    } catch {}
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/posix-group-termination.js
var require_posix_group_termination = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.PROCESS_EXIT_GRACE_MS = undefined;
  exports.createPosixGroupTermination = createPosixGroupTermination;
  var promises_1 = __require("node:timers/promises");
  var process_tree_termination_1 = require_process_tree_termination();
  exports.PROCESS_EXIT_GRACE_MS = 2000;
  function createPosixGroupTermination(child, onTerminated, waitForGroup = false) {
    let stopping = false;
    let reported = false;
    let attempt;
    let grace;
    let resolveAttempt;
    const report = () => {
      if (reported) {
        return;
      }
      reported = true;
      clearTimeout(grace);
      onTerminated();
      resolveAttempt?.(true);
    };
    const absent = () => !child.pid || !(0, process_tree_termination_1.processGroupExists)(child.pid);
    return {
      stop() {
        if (attempt) {
          return attempt;
        }
        stopping = true;
        attempt = new Promise((resolve) => {
          resolveAttempt = resolve;
        });
        if (reported || absent()) {
          report();
          resolveAttempt?.(true);
          return attempt;
        }
        (0, process_tree_termination_1.signalProcessTree)(child).catch(() => false);
        if (absent()) {
          report();
          return attempt;
        }
        grace = setTimeout(() => {
          (0, process_tree_termination_1.forceTerminateProcessTree)(child).catch(() => false).then(async (verified) => {
            if (verified) {
              report();
            } else {
              try {
                child.kill("SIGKILL");
              } catch {}
              if (waitForGroup && child.pid) {
                while (!reported && !await (0, process_tree_termination_1.posixProcessGroupQuiet)(child.pid)) {
                  await (0, promises_1.setTimeout)(1000);
                }
                report();
              }
            }
            resolveAttempt?.(verified);
          });
        }, exports.PROCESS_EXIT_GRACE_MS);
        if (!waitForGroup) {
          grace.unref?.();
        }
        return attempt;
      },
      close() {
        if (!stopping || absent()) {
          report();
        }
      }
    };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/growing-byte-buffer.js
var require_growing_byte_buffer = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.GrowingByteBuffer = undefined;

  class GrowingByteBuffer {
    storage = Buffer.alloc(0);
    start = 0;
    length = 0;
    get byteLength() {
      return this.length;
    }
    append(bytes) {
      if (bytes.byteLength === 0) {
        return;
      }
      const required = this.length + bytes.byteLength;
      if (this.start + required > this.storage.byteLength) {
        this.reclaimHeadRoom(required);
      }
      const source = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      source.copy(this.storage, this.start + this.length);
      this.length = required;
    }
    appendRetainedSuffix(bytes, maxBytes) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
        throw new RangeError("Retained suffix limit must be a non-negative safe integer");
      }
      if (maxBytes === 0) {
        this.clear();
        return;
      }
      const source = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (source.byteLength >= maxBytes) {
        this.storage = Buffer.from(source.subarray(source.byteLength - maxBytes));
        this.start = 0;
        this.length = maxBytes;
        return;
      }
      this.retainSuffix(maxBytes - source.byteLength);
      this.append(source);
    }
    indexOfByte(value, byteOffset = 0) {
      return this.storage.subarray(this.start, this.start + this.length).indexOf(value, byteOffset);
    }
    takePrefixString(byteLength, encoding = "utf8") {
      if (!Number.isSafeInteger(byteLength) || byteLength < 0 || byteLength > this.length) {
        throw new RangeError("Prefix length exceeds retained bytes");
      }
      const value = this.storage.toString(encoding, this.start, this.start + byteLength);
      this.discardPrefix(byteLength);
      return value;
    }
    discardPrefix(byteLength) {
      if (!Number.isSafeInteger(byteLength) || byteLength < 0 || byteLength > this.length) {
        throw new RangeError("Prefix length exceeds retained bytes");
      }
      this.start += byteLength;
      this.length -= byteLength;
      if (this.length === 0) {
        this.start = 0;
      }
    }
    retainSuffix(maxBytes) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
        throw new RangeError("Suffix limit must be a non-negative safe integer");
      }
      if (this.length <= maxBytes) {
        return;
      }
      this.start += this.length - maxBytes;
      this.length = maxBytes;
      if (this.length === 0) {
        this.start = 0;
      }
    }
    toString(encoding = "utf8") {
      return this.storage.toString(encoding, this.start, this.start + this.length);
    }
    toBuffer() {
      return Buffer.from(this.storage.subarray(this.start, this.start + this.length));
    }
    takeString(encoding = "utf8") {
      const value = this.toString(encoding);
      this.clear();
      return value;
    }
    takeBuffer() {
      const value = this.storage.subarray(this.start, this.start + this.length);
      this.clear();
      return value;
    }
    clear() {
      this.storage = Buffer.alloc(0);
      this.start = 0;
      this.length = 0;
    }
    reclaimHeadRoom(required) {
      if (required * 2 <= this.storage.byteLength) {
        this.storage.copy(this.storage, 0, this.start, this.start + this.length);
      } else {
        const capacity = Math.max(required, Math.max(256, this.storage.byteLength * 2));
        const next = Buffer.allocUnsafe(capacity);
        this.storage.copy(next, 0, this.start, this.start + this.length);
        this.storage = next;
      }
      this.start = 0;
    }
  }
  exports.GrowingByteBuffer = GrowingByteBuffer;
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/bounded-output-sink.js
var require_bounded_output_sink = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.createOutputSink = createOutputSink;
  var node_buffer_1 = __require("node:buffer");
  var growing_byte_buffer_1 = require_growing_byte_buffer();
  function createOutputSink(maxBytes, outputCapture = "head") {
    const chunks = [];
    const tail = outputCapture === "tail" ? new growing_byte_buffer_1.GrowingByteBuffer : undefined;
    let bytes = 0;
    const buffer = () => tail ? tail.toBuffer() : chunks.length === 0 ? node_buffer_1.Buffer.alloc(0) : chunks.length === 1 ? chunks[0] : node_buffer_1.Buffer.concat(chunks);
    return {
      buffer,
      write(raw) {
        const chunk = node_buffer_1.Buffer.isBuffer(raw) ? raw : node_buffer_1.Buffer.from(raw);
        const remaining = maxBytes - bytes;
        bytes += chunk.length;
        if (tail) {
          tail.appendRetainedSuffix(chunk, maxBytes);
          return;
        }
        if (remaining <= 0) {
          return;
        }
        chunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
      },
      text: () => tail?.toString() ?? buffer().toString("utf8"),
      truncated: () => bytes > maxBytes
    };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/child-termination-reporter.js
var require_child_termination_reporter = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.createChildTerminationReporter = createChildTerminationReporter;
  function createChildTerminationReporter(callback, secondary) {
    let reported = false;
    const report = () => {
      if (reported) {
        return;
      }
      reported = true;
      callback?.();
      secondary?.();
    };
    return { report, reportIf: (confirmed) => confirmed ? report() : undefined };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/process-spec.js
var require_process_spec = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.DEFAULT_MAX_OUTPUT_BYTES = exports.DEFAULT_PROCESS_TIMEOUT_MS = undefined;
  exports.DEFAULT_PROCESS_TIMEOUT_MS = 30000;
  exports.DEFAULT_MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/run-process-sync.js
var require_run_process_sync = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.runProcessSync = runProcessSync;
  var spawn_resolution_1 = require_spawn_resolution();
  var native_process_spawn_1 = require_native_process_spawn();
  var spawn_observer_1 = require_spawn_observer();
  var process_spec_1 = require_process_spec();
  function runProcessSync(spec) {
    const resolved = (0, spawn_resolution_1.resolveSpawn)(spec, process.platform);
    return runResolvedProcessSync(spec, resolved);
  }
  function runResolvedProcessSync(spec, resolved) {
    const result = (0, native_process_spawn_1.spawnNativeProcessSync)(resolved.file, resolved.args, {
      ...resolved.options,
      input: spec.input,
      timeout: spec.timeoutMs === null ? undefined : spec.timeoutMs ?? process_spec_1.DEFAULT_PROCESS_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: spec.maxOutputBytes ?? process_spec_1.DEFAULT_MAX_OUTPUT_BYTES,
      encoding: null
    }, (0, spawn_observer_1.hasSpawnObserver)() ? spawn_observer_1.notifySpawnObserver : undefined);
    const timedOut = result.error ? "code" in result.error && result.error.code === "ETIMEDOUT" : false;
    if (result.error && !timedOut) {
      throw result.error;
    }
    return {
      code: result.status,
      signal: result.signal,
      stdout: spec.captureStdoutAsBytes ? "" : result.stdout?.toString("utf8") ?? "",
      ...spec.captureStdoutAsBytes ? { stdoutBytes: result.stdout ?? Buffer.alloc(0) } : {},
      stderr: spec.captureStderrAsBytes ? "" : result.stderr?.toString("utf8") ?? "",
      ...spec.captureStderrAsBytes ? { stderrBytes: result.stderr ?? Buffer.alloc(0) } : {},
      outputTruncated: false,
      timedOut
    };
  }
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/packages/process-host/dist/run-process.js
var require_run_process = __commonJS(function(exports) {
  Object.defineProperty(exports, "__esModule", { value: true });
  exports.spawnProcess = exports.setDefaultProcessLauncher = exports.runProcessSync = undefined;
  exports.runProcess = runProcess;
  var spawn_process_1 = require_spawn_process();
  var posix_group_termination_1 = require_posix_group_termination();
  var process_tree_termination_1 = require_process_tree_termination();
  var windows_tree_kill_1 = require_windows_tree_kill();
  var bounded_output_sink_1 = require_bounded_output_sink();
  var child_termination_reporter_1 = require_child_termination_reporter();
  var process_spec_1 = require_process_spec();
  var BARRIER_UNVERIFIED_EXIT_GRACE_MS = 1e4;
  function runProcess(spec, outputCapture = "head") {
    if (spec.signal?.aborted) {
      spec.onChildTerminated?.();
      spec.onTreeTerminationVerified?.();
      return Promise.resolve({ code: null, signal: null, stdout: "", stderr: "", timedOut: false });
    }
    const waitForPosixGroup = spec.terminationBarrier === "wait-for-posix-group";
    const maxOutputBytes = spec.maxOutputBytes ?? process_spec_1.DEFAULT_MAX_OUTPUT_BYTES;
    return new Promise((resolve, reject) => {
      const terminationReporter = (0, child_termination_reporter_1.createChildTerminationReporter)(spec.onChildTerminated);
      const treeTerminationReporter = (0, child_termination_reporter_1.createChildTerminationReporter)(spec.onTreeTerminationVerified, terminationReporter.report);
      let child;
      let launched = null;
      try {
        launched = (0, spawn_process_1.launchWithDefaultProcessLauncher)(spec, outputCapture);
        child = launched?.child ?? (0, spawn_process_1.spawnProcess)(spec);
      } catch (error) {
        treeTerminationReporter.report();
        return reject(error);
      }
      const stdout = (0, bounded_output_sink_1.createOutputSink)(maxOutputBytes, outputCapture);
      const stderr = (0, bounded_output_sink_1.createOutputSink)(maxOutputBytes, outputCapture);
      let timedOut = false;
      let settled = false;
      let barrierStopping = false;
      let barrierAttemptComplete = false;
      let barrierTerminationVerified = false;
      let initialBarrierTermination;
      let deferredExit = null;
      let deferredClose = null;
      let deferredError = null;
      let rootExitedBeforeBarrier = false;
      const onGroupTerminated = () => {
        treeTerminationReporter.report();
        if (barrierStopping) {
          markBarrierTerminationVerified();
        }
      };
      launched?.ownedGroup?.onTerminated(onGroupTerminated);
      const nativeGroupTermination = launched?.ownedGroup ?? ((spec.terminationBarrier === true || waitForPosixGroup) && process.platform !== "win32" ? (0, posix_group_termination_1.createPosixGroupTermination)(child, onGroupTerminated, waitForPosixGroup) : undefined);
      const settle = (act) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        clearTimeout(graceTimer);
        clearTimeout(barrierDeadlineTimer);
        spec.signal?.removeEventListener("abort", onAbort);
        act();
      };
      child.stdout?.on("data", (chunk) => {
        stdout.write(chunk);
        if (spec.killOnOutputLimit && stdout.truncated()) {
          stopAndSettle();
        }
      });
      child.stderr?.on("data", (chunk) => {
        stderr.write(chunk);
        spec.onStderr?.(chunk);
        if (spec.killOnOutputLimit && stderr.truncated()) {
          stopAndSettle();
        }
        if (typeof spec.terminationBarrier === "object") {
          spec.terminationBarrier.observeStderr?.(chunk);
        }
      });
      for (const stream of [child.stdin, child.stdout, child.stderr]) {
        stream?.on("error", () => {});
      }
      let graceTimer;
      let barrierDeadlineTimer;
      const signalBarrierTree = (signal) => (typeof spec.terminationBarrier === "object" ? spec.terminationBarrier.signal(child, signal) : (0, process_tree_termination_1.signalProcessTree)(child, signal)).catch(() => false);
      const forceBarrierTree = () => (typeof spec.terminationBarrier === "object" ? spec.terminationBarrier.force(child) : (0, process_tree_termination_1.forceTerminateProcessTree)(child)).catch(() => false);
      const resolveFromClose = (code, signal) => settle(() => resolve({
        code,
        signal,
        stdout: spec.captureStdoutAsBytes ? "" : stdout.text(),
        ...spec.captureStdoutAsBytes ? { stdoutBytes: stdout.buffer() } : {},
        stderr: spec.captureStderrAsBytes ? "" : stderr.text(),
        ...spec.captureStderrAsBytes ? { stderrBytes: stderr.buffer() } : {},
        timedOut,
        outputTruncated: stdout.truncated() || stderr.truncated(),
        stdoutTruncated: stdout.truncated(),
        stderrTruncated: stderr.truncated()
      }));
      const settleBarrierOutcome = () => {
        const rootExit = deferredClose ?? deferredExit;
        if (deferredError) {
          return settle(() => reject(deferredError));
        }
        resolveFromClose(rootExit?.code ?? null, rootExit?.signal ?? null);
      };
      const markBarrierTerminationVerified = () => {
        barrierAttemptComplete = true;
        barrierTerminationVerified = true;
        treeTerminationReporter.report();
        resolveBarrierIfSafe();
      };
      const killRootUnlessTreeKillInFlight = () => {
        if (!(0, windows_tree_kill_1.inFlightWindowsTreeKill)(child)) {
          (0, spawn_process_1.terminateChild)(child, "SIGKILL");
        }
      };
      const resolveBarrierIfSafe = () => {
        const rootExit = deferredClose ?? deferredExit;
        if (barrierTerminationVerified || !nativeGroupTermination && rootExitedBeforeBarrier && rootExit) {
          return settleBarrierOutcome();
        }
        if (!barrierAttemptComplete) {
          return;
        }
        barrierDeadlineTimer ??= setTimeout(settleBarrierOutcome, BARRIER_UNVERIFIED_EXIT_GRACE_MS);
        barrierDeadlineTimer.unref?.();
      };
      const stopAndSettle = () => {
        if (nativeGroupTermination) {
          if (barrierStopping) {
            return;
          }
          barrierStopping = true;
          nativeGroupTermination.stop().then((verified) => {
            barrierAttemptComplete = true;
            barrierTerminationVerified = verified;
            resolveBarrierIfSafe();
          });
          return;
        }
        if (spec.terminationBarrier) {
          barrierStopping = true;
          initialBarrierTermination ??= signalBarrierTree();
          if (process.platform === "win32") {
            (0, windows_tree_kill_1.inFlightWindowsTreeKill)(child)?.then((verdict) => verdict === "exited" && markBarrierTerminationVerified());
            initialBarrierTermination.then((terminated) => terminated && markBarrierTerminationVerified());
          }
        } else {
          (0, spawn_process_1.terminateChild)(child);
        }
        graceTimer ??= setTimeout(() => {
          if (spec.terminationBarrier) {
            const initialTermination = initialBarrierTermination ?? Promise.resolve(false);
            if (process.platform === "win32") {
              if (typeof spec.terminationBarrier === "object") {
                Promise.all([initialTermination, forceBarrierTree()]).then(([initialTerminated, forceTerminated]) => {
                  barrierAttemptComplete = true;
                  barrierTerminationVerified = initialTerminated || forceTerminated;
                  treeTerminationReporter.reportIf(barrierTerminationVerified);
                  if (!barrierTerminationVerified) {
                    killRootUnlessTreeKillInFlight();
                  }
                  resolveBarrierIfSafe();
                });
                return;
              }
              initialTermination.then((terminated) => {
                if (!terminated) {
                  killRootUnlessTreeKillInFlight();
                }
                barrierAttemptComplete = true;
                barrierTerminationVerified = terminated;
                treeTerminationReporter.reportIf(barrierTerminationVerified);
                resolveBarrierIfSafe();
              });
              return;
            }
            Promise.all([initialTermination, forceBarrierTree()]).then(([_initialTerminated, forceTerminated]) => {
              barrierAttemptComplete = true;
              barrierTerminationVerified = forceTerminated;
              treeTerminationReporter.reportIf(barrierTerminationVerified);
              if (!barrierTerminationVerified) {
                (0, spawn_process_1.terminateChild)(child, "SIGKILL");
              }
              resolveBarrierIfSafe();
            });
            return;
          }
          (0, spawn_process_1.terminateChild)(child, "SIGKILL");
          resolveFromClose(null, null);
        }, posix_group_termination_1.PROCESS_EXIT_GRACE_MS);
        graceTimer.unref?.();
      };
      let awaitingPid = launched !== null && child.pid === undefined;
      let stopDeferred = false;
      const requestStop = () => {
        if (!awaitingPid) {
          stopAndSettle();
          return;
        }
        if (stopDeferred) {
          return;
        }
        stopDeferred = true;
        launched?.withdrawPendingLaunch();
        graceTimer ??= setTimeout(() => resolveFromClose(null, null), posix_group_termination_1.PROCESS_EXIT_GRACE_MS);
        graceTimer.unref?.();
      };
      if (awaitingPid) {
        child.once("spawn", () => {
          awaitingPid = false;
          if (stopDeferred) {
            clearTimeout(graceTimer);
            graceTimer = undefined;
            stopAndSettle();
          }
        });
      }
      const timer = spec.timeoutMs === null ? undefined : setTimeout(() => {
        timedOut = true;
        requestStop();
      }, spec.timeoutMs ?? process_spec_1.DEFAULT_PROCESS_TIMEOUT_MS);
      timer?.unref?.();
      const onAbort = () => requestStop();
      spec.signal?.addEventListener("abort", onAbort, { once: true });
      if (spec.signal?.aborted) {
        onAbort();
      }
      child.once("error", (error) => {
        treeTerminationReporter.reportIf(!child.pid);
        if (barrierStopping) {
          deferredError = error;
          resolveBarrierIfSafe();
          return;
        }
        settle(() => reject(error));
      });
      child.once("exit", (code, signal) => {
        if (!barrierStopping) {
          rootExitedBeforeBarrier = true;
        }
        deferredExit = { code, signal };
        if (barrierStopping) {
          resolveBarrierIfSafe();
        }
      });
      child.once("close", (code, signal) => {
        deferredClose = { code, signal };
        if (nativeGroupTermination) {
          nativeGroupTermination.close();
        } else {
          (barrierStopping ? terminationReporter : treeTerminationReporter).report();
        }
        if (!barrierStopping) {
          rootExitedBeforeBarrier = true;
          return resolveFromClose(code, signal);
        }
        resolveBarrierIfSafe();
      });
      child.stdin?.end(spec.input);
    });
  }
  var run_process_sync_1 = require_run_process_sync();
  Object.defineProperty(exports, "runProcessSync", { enumerable: true, get: function() {
    return run_process_sync_1.runProcessSync;
  } });
  var spawn_process_2 = require_spawn_process();
  Object.defineProperty(exports, "setDefaultProcessLauncher", { enumerable: true, get: function() {
    return spawn_process_2.setDefaultProcessLauncher;
  } });
  Object.defineProperty(exports, "spawnProcess", { enumerable: true, get: function() {
    return spawn_process_2.spawnProcess;
  } });
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/error-tracking/modifiers/module.node.mjs
import { dirname as dirname2, posix, sep } from "path";
function createModulerModifier() {
  const getModuleFromFileName = createGetModuleFromFilename();
  return async (frames) => {
    for (const frame of frames)
      frame.module = getModuleFromFileName(frame.filename);
    return frames;
  };
}
function createGetModuleFromFilename(basePath = process.argv[1] ? dirname2(process.argv[1]) : process.cwd(), isWindows = sep === "\\") {
  const normalizedBase = isWindows ? normalizeWindowsPath(basePath) : basePath;
  return (filename) => {
    if (!filename)
      return;
    const normalizedFilename = isWindows ? normalizeWindowsPath(filename) : filename;
    let { dir, base: file, ext } = posix.parse(normalizedFilename);
    if (ext === ".js" || ext === ".mjs" || ext === ".cjs")
      file = file.slice(0, -1 * ext.length);
    const decodedFile = decodeURIComponent(file);
    if (!dir)
      dir = ".";
    const n = dir.lastIndexOf("/node_modules");
    if (n > -1)
      return `${dir.slice(n + 14).replace(/\//g, ".")}:${decodedFile}`;
    if (dir.startsWith(normalizedBase)) {
      const moduleName = dir.slice(normalizedBase.length + 1).replace(/\//g, ".");
      return moduleName ? `${moduleName}:${decodedFile}` : decodedFile;
    }
    return decodedFile;
  };
}
function normalizeWindowsPath(path) {
  return path.replace(/^[A-Z]:/, "").replace(/\\/g, "/");
}
var init_module_node = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/types.mjs
var types_PostHogPersistedProperty, FeatureFlagError;
var init_types = __esm(() => {
  types_PostHogPersistedProperty = /* @__PURE__ */ function(PostHogPersistedProperty) {
    PostHogPersistedProperty["AnonymousId"] = "anonymous_id";
    PostHogPersistedProperty["DistinctId"] = "distinct_id";
    PostHogPersistedProperty["Props"] = "props";
    PostHogPersistedProperty["EnablePersonProcessing"] = "enable_person_processing";
    PostHogPersistedProperty["PersonMode"] = "person_mode";
    PostHogPersistedProperty["FeatureFlagDetails"] = "feature_flag_details";
    PostHogPersistedProperty["FeatureFlags"] = "feature_flags";
    PostHogPersistedProperty["FeatureFlagPayloads"] = "feature_flag_payloads";
    PostHogPersistedProperty["BootstrapFeatureFlagDetails"] = "bootstrap_feature_flag_details";
    PostHogPersistedProperty["BootstrapFeatureFlags"] = "bootstrap_feature_flags";
    PostHogPersistedProperty["BootstrapFeatureFlagPayloads"] = "bootstrap_feature_flag_payloads";
    PostHogPersistedProperty["OverrideFeatureFlags"] = "override_feature_flags";
    PostHogPersistedProperty["Queue"] = "queue";
    PostHogPersistedProperty["AiQueue"] = "ai_queue";
    PostHogPersistedProperty["AiCaptureQueue"] = "ai_capture_queue";
    PostHogPersistedProperty["LogsQueue"] = "logs_queue";
    PostHogPersistedProperty["OptedOut"] = "opted_out";
    PostHogPersistedProperty["SessionId"] = "session_id";
    PostHogPersistedProperty["SessionStartTimestamp"] = "session_start_timestamp";
    PostHogPersistedProperty["SessionLastTimestamp"] = "session_timestamp";
    PostHogPersistedProperty["PersonProperties"] = "person_properties";
    PostHogPersistedProperty["GroupProperties"] = "group_properties";
    PostHogPersistedProperty["InstalledAppBuild"] = "installed_app_build";
    PostHogPersistedProperty["InstalledAppVersion"] = "installed_app_version";
    PostHogPersistedProperty["SessionReplay"] = "session_replay";
    PostHogPersistedProperty["PushRegistered"] = "push_registered";
    PostHogPersistedProperty["SessionReplayEventTriggerActivatedSession"] = "session_replay_event_trigger_activated_session";
    PostHogPersistedProperty["SurveyLastSeenDate"] = "survey_last_seen_date";
    PostHogPersistedProperty["SurveysInProgress"] = "surveys_in_progress";
    PostHogPersistedProperty["SurveysSeen"] = "surveys_seen";
    PostHogPersistedProperty["Surveys"] = "surveys";
    PostHogPersistedProperty["RemoteConfig"] = "remote_config";
    PostHogPersistedProperty["FlagsEndpointWasHit"] = "flags_endpoint_was_hit";
    PostHogPersistedProperty["DeviceId"] = "device_id";
    return PostHogPersistedProperty;
  }({});
  FeatureFlagError = {
    ERRORS_WHILE_COMPUTING: "errors_while_computing_flags",
    FLAG_MISSING: "flag_missing",
    QUOTA_LIMITED: "quota_limited",
    TIMEOUT: "timeout",
    CONNECTION_ERROR: "connection_error",
    UNKNOWN_ERROR: "unknown_error",
    apiError: (status) => `api_error_${status}`
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/string-utils.mjs
function safeJsonStringify(value) {
  const ancestors = [];
  return JSON.stringify(value, function(_key, replacementValue) {
    if (typeof replacementValue == "bigint")
      return replacementValue.toString();
    if (typeof replacementValue == "function" || typeof replacementValue == "symbol")
      return;
    if (replacementValue instanceof Error)
      return {
        name: replacementValue.name,
        message: replacementValue.message,
        stack: replacementValue.stack
      };
    if (replacementValue && typeof replacementValue == "object") {
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this)
        ancestors.pop();
      if (ancestors.includes(replacementValue))
        return "[Circular]";
      ancestors.push(replacementValue);
    }
    return replacementValue;
  }) ?? "null";
}
var init_string_utils = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/type-utils.mjs
function isPrimitive(value) {
  return value === null || typeof value != "object";
}
function isBuiltin(candidate, className) {
  return Object.prototype.toString.call(candidate) === `[object ${className}]`;
}
function isError(candidate) {
  switch (Object.prototype.toString.call(candidate)) {
    case "[object Error]":
    case "[object Exception]":
    case "[object DOMException]":
    case "[object DOMError]":
    case "[object WebAssembly.Exception]":
      return true;
    default:
      return isInstanceOf(candidate, Error);
  }
}
function isEvent(candidate) {
  return "u" > typeof Event && isInstanceOf(candidate, Event);
}
function isPlainObject2(candidate) {
  return isBuiltin(candidate, "Object");
}
function isInstanceOf(candidate, base) {
  try {
    return candidate instanceof base;
  } catch {
    return false;
  }
}
var nativeIsArray, ObjProto, type_utils_hasOwnProperty, type_utils_toString, isArray, isObject2 = (x) => x === Object(x) && !isArray(x), isUndefined = (x) => x === undefined, isString = (x) => type_utils_toString.call(x) == "[object String]", isEmptyString = (x) => isString(x) && x.trim().length === 0, isNull = (x) => x === null, isNullish = (x) => isUndefined(x) || isNull(x), isNumber = (x) => type_utils_toString.call(x) == "[object Number]" && x === x, isBoolean = (x) => type_utils_toString.call(x) === "[object Boolean]";
var init_type_utils = __esm(() => {
  init_types();
  init_string_utils();
  nativeIsArray = Array.isArray;
  ObjProto = Object.prototype;
  type_utils_hasOwnProperty = ObjProto.hasOwnProperty;
  type_utils_toString = ObjProto.toString;
  isArray = nativeIsArray || function(obj) {
    return type_utils_toString.call(obj) === "[object Array]";
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/bot-detection.mjs
var DEFAULT_BLOCKED_UA_STRS, isBlockedUA = function(ua, customBlockedUserAgents = []) {
  if (!ua)
    return false;
  const uaLower = ua.toLowerCase();
  return DEFAULT_BLOCKED_UA_STRS.concat(customBlockedUserAgents).some((blockedUA) => {
    const blockedUaLower = blockedUA.toLowerCase();
    return uaLower.indexOf(blockedUaLower) !== -1;
  });
};
var init_bot_detection = __esm(() => {
  DEFAULT_BLOCKED_UA_STRS = [
    "amazonbot",
    "amazonproductbot",
    "app.hypefactors.com",
    "applebot",
    "archive.org_bot",
    "awariobot",
    "backlinksextendedbot",
    "baiduspider",
    "bingbot",
    "bingpreview",
    "chrome-lighthouse",
    "dataforseobot",
    "deepscan",
    "duckduckbot",
    "facebookexternal",
    "facebookcatalog",
    "http://yandex.com/bots",
    "hubspot",
    "ia_archiver",
    "leikibot",
    "linkedinbot",
    "meta-externalagent",
    "mj12bot",
    "msnbot",
    "nessus",
    "petalbot",
    "pinterestbot",
    "prerender",
    "rogerbot",
    "screaming frog",
    "sebot-wa",
    "sitebulb",
    "slackbot",
    "slurp",
    "trendictionbot",
    "turnitin",
    "twitterbot",
    "vercel-screenshot",
    "vercelbot",
    "yahoo! slurp",
    "yandexbot",
    "zoombot",
    "bot.htm",
    "bot.php",
    "(bot;",
    "bot/",
    "crawler",
    "ahrefsbot",
    "ahrefssiteaudit",
    "semrushbot",
    "siteauditbot",
    "splitsignalbot",
    "gptbot",
    "oai-searchbot",
    "chatgpt-user",
    "perplexitybot",
    "better uptime bot",
    "sentryuptimebot",
    "uptimerobot",
    "headlesschrome",
    "cypress",
    "google-hoteladsverifier",
    "adsbot-google",
    "apis-google",
    "duplexweb-google",
    "feedfetcher-google",
    "google favicon",
    "google web preview",
    "google-read-aloud",
    "googlebot",
    "googleother",
    "google-cloudvertexbot",
    "googleweblight",
    "mediapartners-google",
    "storebot-google",
    "google-inspectiontool",
    "bytespider"
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/browser-utils.mjs
var init_browser_utils = __esm(() => {
  init_string_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/number-utils.mjs
function clampToRange(value, min, max, logger, fallbackValue) {
  if (min > max) {
    logger.warn("min cannot be greater than max.");
    min = max;
  }
  if (isNumber(value))
    if (value > max) {
      logger.warn(" cannot be  greater than max: " + max + ". Using max value instead.");
      return max;
    } else {
      if (!(value < min))
        return value;
      logger.warn(" cannot be less than min: " + min + ". Using min value instead.");
      return min;
    }
  logger.warn(" must be a number. using max or fallback. max: " + max + ", fallback: " + fallbackValue);
  return clampToRange(fallbackValue ?? max, min, max, logger);
}
var init_number_utils = __esm(() => {
  init_type_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/bucketed-rate-limiter.mjs
function resolveExceptionRateLimiterConfig(config = {}) {
  return {
    refillRate: config.exceptionRateLimiterRefillRate ?? config.__exceptionRateLimiterRefillRate ?? DEFAULT_EXCEPTION_RATE_LIMITER_REFILL_RATE,
    bucketSize: config.exceptionRateLimiterBucketSize ?? config.__exceptionRateLimiterBucketSize ?? DEFAULT_EXCEPTION_RATE_LIMITER_BUCKET_SIZE
  };
}

class BucketedRateLimiter {
  constructor(options) {
    this._buckets = {};
    this._onBucketRateLimited = options._onBucketRateLimited;
    this._bucketSize = clampToRange(options.bucketSize, 0, 100, options._logger);
    this._refillRate = clampToRange(options.refillRate, 0, this._bucketSize, options._logger);
    this._refillInterval = clampToRange(options.refillInterval, 0, ONE_DAY_IN_MS, options._logger);
  }
  _applyRefill(bucket, now) {
    const elapsedMs = now - bucket.lastAccess;
    const refillIntervals = Math.floor(elapsedMs / this._refillInterval);
    if (refillIntervals > 0) {
      const tokensToAdd = refillIntervals * this._refillRate;
      bucket.tokens = Math.min(bucket.tokens + tokensToAdd, this._bucketSize);
      bucket.lastAccess = bucket.lastAccess + refillIntervals * this._refillInterval;
    }
  }
  consumeRateLimit(key) {
    const now = Date.now();
    const keyStr = String(key);
    let bucket = this._buckets[keyStr];
    if (bucket)
      this._applyRefill(bucket, now);
    else {
      bucket = {
        tokens: this._bucketSize,
        lastAccess: now
      };
      this._buckets[keyStr] = bucket;
    }
    if (bucket.tokens === 0)
      return true;
    bucket.tokens--;
    if (bucket.tokens === 0)
      this._onBucketRateLimited?.(key);
    return bucket.tokens === 0;
  }
  stop() {
    this._buckets = {};
  }
}
var ONE_DAY_IN_MS = 86400000, DEFAULT_EXCEPTION_RATE_LIMITER_REFILL_RATE = 1, DEFAULT_EXCEPTION_RATE_LIMITER_BUCKET_SIZE = 10;
var init_bucketed_rate_limiter = __esm(() => {
  init_number_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/vendor/uuidv7.mjs
class UUID {
  constructor(bytes) {
    this.bytes = bytes;
  }
  static ofInner(bytes) {
    if (bytes.length === 16)
      return new UUID(bytes);
    throw new TypeError("not 128-bit length");
  }
  static fromFieldsV7(unixTsMs, randA, randBHi, randBLo) {
    if (!Number.isInteger(unixTsMs) || !Number.isInteger(randA) || !Number.isInteger(randBHi) || !Number.isInteger(randBLo) || unixTsMs < 0 || randA < 0 || randBHi < 0 || randBLo < 0 || unixTsMs > 281474976710655 || randA > 4095 || randBHi > 1073741823 || randBLo > 4294967295)
      throw new RangeError("invalid field value");
    const bytes = new Uint8Array(16);
    bytes[0] = unixTsMs / 2 ** 40;
    bytes[1] = unixTsMs / 2 ** 32;
    bytes[2] = unixTsMs / 2 ** 24;
    bytes[3] = unixTsMs / 2 ** 16;
    bytes[4] = unixTsMs / 256;
    bytes[5] = unixTsMs;
    bytes[6] = 112 | randA >>> 8;
    bytes[7] = randA;
    bytes[8] = 128 | randBHi >>> 24;
    bytes[9] = randBHi >>> 16;
    bytes[10] = randBHi >>> 8;
    bytes[11] = randBHi;
    bytes[12] = randBLo >>> 24;
    bytes[13] = randBLo >>> 16;
    bytes[14] = randBLo >>> 8;
    bytes[15] = randBLo;
    return new UUID(bytes);
  }
  static parse(uuid) {
    let hex;
    switch (uuid.length) {
      case 32:
        hex = /^[0-9a-f]{32}$/i.exec(uuid)?.[0];
        break;
      case 36:
        hex = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i.exec(uuid)?.slice(1, 6).join("");
        break;
      case 38:
        hex = /^\{([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\}$/i.exec(uuid)?.slice(1, 6).join("");
        break;
      case 45:
        hex = /^urn:uuid:([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i.exec(uuid)?.slice(1, 6).join("");
        break;
      default:
        break;
    }
    if (hex) {
      const inner = new Uint8Array(16);
      for (let i = 0;i < 16; i += 4) {
        const n = parseInt(hex.substring(2 * i, 2 * i + 8), 16);
        inner[i + 0] = n >>> 24;
        inner[i + 1] = n >>> 16;
        inner[i + 2] = n >>> 8;
        inner[i + 3] = n;
      }
      return new UUID(inner);
    }
    throw new SyntaxError("could not parse UUID string");
  }
  toString() {
    let text = "";
    for (let i = 0;i < this.bytes.length; i++) {
      text += DIGITS.charAt(this.bytes[i] >>> 4);
      text += DIGITS.charAt(15 & this.bytes[i]);
      if (i === 3 || i === 5 || i === 7 || i === 9)
        text += "-";
    }
    return text;
  }
  toHex() {
    let text = "";
    for (let i = 0;i < this.bytes.length; i++) {
      text += DIGITS.charAt(this.bytes[i] >>> 4);
      text += DIGITS.charAt(15 & this.bytes[i]);
    }
    return text;
  }
  toJSON() {
    return this.toString();
  }
  getVariant() {
    const n = this.bytes[8] >>> 4;
    if (n < 0)
      throw new Error("unreachable");
    if (n <= 7)
      return this.bytes.every((e) => e === 0) ? "NIL" : "VAR_0";
    if (n <= 11)
      return "VAR_10";
    if (n <= 13)
      return "VAR_110";
    if (n <= 15)
      return this.bytes.every((e) => e === 255) ? "MAX" : "VAR_RESERVED";
    else
      throw new Error("unreachable");
  }
  getVersion() {
    return this.getVariant() === "VAR_10" ? this.bytes[6] >>> 4 : undefined;
  }
  clone() {
    return new UUID(this.bytes.slice(0));
  }
  equals(other) {
    return this.compareTo(other) === 0;
  }
  compareTo(other) {
    for (let i = 0;i < 16; i++) {
      const diff = this.bytes[i] - other.bytes[i];
      if (diff !== 0)
        return Math.sign(diff);
    }
    return 0;
  }
}

class V7Generator {
  constructor(randomNumberGenerator) {
    this.timestamp = 0;
    this.counter = 0;
    this.random = randomNumberGenerator ?? getDefaultRandom();
  }
  generate() {
    return this.generateOrResetCore(Date.now(), 1e4);
  }
  generateOrAbort() {
    return this.generateOrAbortCore(Date.now(), 1e4);
  }
  generateOrResetCore(unixTsMs, rollbackAllowance) {
    let value = this.generateOrAbortCore(unixTsMs, rollbackAllowance);
    if (value === undefined) {
      this.timestamp = 0;
      value = this.generateOrAbortCore(unixTsMs, rollbackAllowance);
    }
    return value;
  }
  generateOrAbortCore(unixTsMs, rollbackAllowance) {
    const MAX_COUNTER = 4398046511103;
    if (!Number.isInteger(unixTsMs) || unixTsMs < 1 || unixTsMs > 281474976710655)
      throw new RangeError("`unixTsMs` must be a 48-bit positive integer");
    if (rollbackAllowance < 0 || rollbackAllowance > 281474976710655)
      throw new RangeError("`rollbackAllowance` out of reasonable range");
    if (unixTsMs > this.timestamp) {
      this.timestamp = unixTsMs;
      this.resetCounter();
    } else {
      if (!(unixTsMs + rollbackAllowance >= this.timestamp))
        return;
      this.counter++;
      if (this.counter > MAX_COUNTER) {
        this.timestamp++;
        this.resetCounter();
      }
    }
    return UUID.fromFieldsV7(this.timestamp, Math.trunc(this.counter / 2 ** 30), this.counter & 2 ** 30 - 1, this.random.nextUint32());
  }
  resetCounter() {
    this.counter = 1024 * this.random.nextUint32() + (1023 & this.random.nextUint32());
  }
  generateV4() {
    const bytes = new Uint8Array(Uint32Array.of(this.random.nextUint32(), this.random.nextUint32(), this.random.nextUint32(), this.random.nextUint32()).buffer);
    bytes[6] = 64 | bytes[6] >>> 4;
    bytes[8] = 128 | bytes[8] >>> 2;
    return UUID.ofInner(bytes);
  }
}
var DIGITS = "0123456789abcdef", getDefaultRandom = () => ({
  nextUint32: () => 65536 * Math.trunc(65536 * Math.random()) + Math.trunc(65536 * Math.random()) >>> 0
}), defaultGenerator, uuidv7 = () => uuidv7obj().toString(), uuidv7obj = () => (defaultGenerator || (defaultGenerator = new V7Generator)).generate();
var init_uuidv7 = __esm(() => {
  /*! LICENSE: uuidv7.mjs.LICENSE.txt */
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/promise-queue.mjs
class PromiseQueue {
  add(promise) {
    const promiseUUID = uuidv7();
    const id = ++this.nextId;
    this.promiseByIds[promiseUUID] = {
      id,
      promise
    };
    promise.catch(() => {}).finally(() => {
      delete this.promiseByIds[promiseUUID];
    });
    return promise;
  }
  async join() {
    let promises = Object.values(this.promiseByIds).map((item) => item.promise);
    let length = promises.length;
    while (length > 0) {
      await Promise.all(promises);
      promises = Object.values(this.promiseByIds).map((item) => item.promise);
      length = promises.length;
    }
  }
  getPromises(ignoredPromises = [], maxId = this.nextId) {
    const ignoredPromiseSet = new Set(ignoredPromises);
    return Object.values(this.promiseByIds).filter((item) => item.id <= maxId && !ignoredPromiseSet.has(item.promise)).map((item) => item.promise);
  }
  get maxId() {
    return this.nextId;
  }
  get length() {
    return Object.keys(this.promiseByIds).length;
  }
  constructor() {
    this.promiseByIds = {};
    this.nextId = 0;
  }
}
var init_promise_queue = __esm(() => {
  init_uuidv7();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/logger.mjs
function createConsole(consoleLike = console) {
  const lockedMethods = {
    log: consoleLike.log.bind(consoleLike),
    warn: consoleLike.warn.bind(consoleLike),
    error: consoleLike.error.bind(consoleLike),
    debug: consoleLike.debug.bind(consoleLike)
  };
  return lockedMethods;
}
function createLogger(prefix, maybeCall = passThrough) {
  return _createLogger(prefix, maybeCall, createConsole());
}
var _createLogger = (prefix, maybeCall, consoleLike) => {
  function _log(level, ...args) {
    maybeCall(() => {
      const consoleMethod = consoleLike[level];
      consoleMethod(prefix, ...args);
    });
  }
  const logger = {
    debug: (...args) => {
      _log("debug", ...args);
    },
    info: (...args) => {
      _log("log", ...args);
    },
    warn: (...args) => {
      _log("warn", ...args);
    },
    error: (...args) => {
      _log("error", ...args);
    },
    critical: (...args) => {
      consoleLike["error"](prefix, ...args);
    },
    createLogger: (additionalPrefix) => _createLogger(`${prefix} ${additionalPrefix}`, maybeCall, consoleLike)
  };
  return logger;
}, passThrough = (fn) => fn();
var init_logger = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/user-agent-utils.mjs
var MOBILE = "Mobile", IOS = "iOS", ANDROID = "Android", TABLET = "Tablet", ANDROID_TABLET, APPLE = "Apple", APPLE_WATCH, SAFARI = "Safari", BLACKBERRY = "BlackBerry", SAMSUNG = "Samsung", SAMSUNG_BROWSER, SAMSUNG_INTERNET, CHROME = "Chrome", CHROME_OS, CHROME_IOS, INTERNET_EXPLORER = "Internet Explorer", INTERNET_EXPLORER_MOBILE, OPERA = "Opera", OPERA_MINI, EDGE = "Edge", MICROSOFT_EDGE, FIREFOX = "Firefox", FIREFOX_IOS, NINTENDO = "Nintendo", PLAYSTATION = "PlayStation", XBOX = "Xbox", ANDROID_MOBILE, MOBILE_SAFARI, WINDOWS = "Windows", WINDOWS_PHONE, GENERIC = "Generic", GENERIC_MOBILE, GENERIC_TABLET, KONQUEROR = "Konqueror", OCULUS_BROWSER = "Oculus Browser", VIVALDI = "Vivaldi", YANDEX = "Yandex", WHALE = "Whale", DUCKDUCKGO = "DuckDuckGo", PALE_MOON = "Pale Moon", WATERFOX = "Waterfox", BRAVE = "Brave", CLAUDE = "Claude", CODEX = "Codex", CHATGPT = "ChatGPT", GOOGLE_SEARCH_APP = "Google Search App", BROWSER_VERSION_REGEX_SUFFIX = "(\\d+(\\.\\d+)?)", DEFAULT_BROWSER_VERSION_REGEX, AI_APP_VERSION_REGEX, XBOX_REGEX, PLAYSTATION_REGEX, NINTENDO_REGEX, BLACKBERRY_REGEX, windowsVersionMap, versionRegexes, osMatchers;
var init_user_agent_utils = __esm(() => {
  init_string_utils();
  init_type_utils();
  ANDROID_TABLET = ANDROID + " " + TABLET;
  APPLE_WATCH = APPLE + " Watch";
  SAMSUNG_BROWSER = SAMSUNG + "Browser";
  SAMSUNG_INTERNET = SAMSUNG + " Internet";
  CHROME_OS = CHROME + " OS";
  CHROME_IOS = CHROME + " " + IOS;
  INTERNET_EXPLORER_MOBILE = INTERNET_EXPLORER + " " + MOBILE;
  OPERA_MINI = OPERA + " Mini";
  MICROSOFT_EDGE = "Microsoft " + EDGE;
  FIREFOX_IOS = FIREFOX + " " + IOS;
  ANDROID_MOBILE = ANDROID + " " + MOBILE;
  MOBILE_SAFARI = MOBILE + " " + SAFARI;
  WINDOWS_PHONE = WINDOWS + " Phone";
  GENERIC_MOBILE = GENERIC + " " + MOBILE.toLowerCase();
  GENERIC_TABLET = GENERIC + " " + TABLET.toLowerCase();
  DEFAULT_BROWSER_VERSION_REGEX = new RegExp("Version/" + BROWSER_VERSION_REGEX_SUFFIX);
  AI_APP_VERSION_REGEX = new RegExp("(" + CLAUDE + "|" + CODEX + "|" + CHATGPT + ")\\/" + BROWSER_VERSION_REGEX_SUFFIX);
  XBOX_REGEX = new RegExp(XBOX, "i");
  PLAYSTATION_REGEX = new RegExp(PLAYSTATION + " \\w+", "i");
  NINTENDO_REGEX = new RegExp(NINTENDO + " \\w+", "i");
  BLACKBERRY_REGEX = new RegExp(BLACKBERRY + "|PlayBook|BB10", "i");
  windowsVersionMap = {
    "NT3.51": "NT 3.11",
    "NT4.0": "NT 4.0",
    "5.0": "2000",
    "5.1": "XP",
    "5.2": "XP",
    "6.0": "Vista",
    "6.1": "7",
    "6.2": "8",
    "6.3": "8.1",
    "6.4": "10",
    "10.0": "10"
  };
  versionRegexes = {
    [INTERNET_EXPLORER_MOBILE]: [
      new RegExp("rv:" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [MICROSOFT_EDGE]: [
      new RegExp(EDGE + "?\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [CHROME]: [
      new RegExp("(" + CHROME + "|CrMo)\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [CHROME_IOS]: [
      new RegExp("CriOS\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    "UC Browser": [
      new RegExp("(UCBrowser|UCWEB)\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [SAFARI]: [
      DEFAULT_BROWSER_VERSION_REGEX
    ],
    [MOBILE_SAFARI]: [
      DEFAULT_BROWSER_VERSION_REGEX
    ],
    [OPERA]: [
      new RegExp("(" + OPERA + "|OPR)\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [FIREFOX]: [
      new RegExp(FIREFOX + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [FIREFOX_IOS]: [
      new RegExp("FxiOS\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [KONQUEROR]: [
      new RegExp("Konqueror[:/]?" + BROWSER_VERSION_REGEX_SUFFIX, "i")
    ],
    [BLACKBERRY]: [
      new RegExp(BLACKBERRY + " " + BROWSER_VERSION_REGEX_SUFFIX),
      DEFAULT_BROWSER_VERSION_REGEX
    ],
    [ANDROID_MOBILE]: [
      new RegExp("android\\s" + BROWSER_VERSION_REGEX_SUFFIX, "i")
    ],
    [SAMSUNG_INTERNET]: [
      new RegExp(SAMSUNG_BROWSER + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [OCULUS_BROWSER]: [
      new RegExp("OculusBrowser\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [VIVALDI]: [
      new RegExp(VIVALDI + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [YANDEX]: [
      new RegExp("YaBrowser\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [WHALE]: [
      new RegExp(WHALE + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [BRAVE]: [
      new RegExp(BRAVE + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [CLAUDE]: [
      AI_APP_VERSION_REGEX
    ],
    [CODEX]: [
      AI_APP_VERSION_REGEX
    ],
    [CHATGPT]: [
      AI_APP_VERSION_REGEX
    ],
    [DUCKDUCKGO]: [
      new RegExp("(DuckDuckGo|Ddg)\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [PALE_MOON]: [
      new RegExp("PaleMoon\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [WATERFOX]: [
      new RegExp(WATERFOX + "\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [GOOGLE_SEARCH_APP]: [
      new RegExp("GSA\\/" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    [INTERNET_EXPLORER]: [
      new RegExp("(rv:|MSIE )" + BROWSER_VERSION_REGEX_SUFFIX)
    ],
    Mozilla: [
      new RegExp("rv:" + BROWSER_VERSION_REGEX_SUFFIX)
    ]
  };
  osMatchers = [
    [
      new RegExp(XBOX + "; " + XBOX + " (.*?)[);]", "i"),
      (match) => [
        XBOX,
        match && match[1] || ""
      ]
    ],
    [
      new RegExp(NINTENDO, "i"),
      [
        NINTENDO,
        ""
      ]
    ],
    [
      new RegExp(PLAYSTATION, "i"),
      [
        PLAYSTATION,
        ""
      ]
    ],
    [
      BLACKBERRY_REGEX,
      [
        BLACKBERRY,
        ""
      ]
    ],
    [
      new RegExp(WINDOWS, "i"),
      (_, user_agent) => {
        if (/Phone/.test(user_agent) || /WPDesktop/.test(user_agent))
          return [
            WINDOWS_PHONE,
            ""
          ];
        if (new RegExp(MOBILE).test(user_agent) && !/IEMobile\b/.test(user_agent))
          return [
            WINDOWS + " " + MOBILE,
            ""
          ];
        const match = /Windows NT ([0-9.]+)/i.exec(user_agent);
        if (match && match[1]) {
          const version = match[1];
          let osVersion = windowsVersionMap[version] || "";
          if (/arm/i.test(user_agent))
            osVersion = "RT";
          return [
            WINDOWS,
            osVersion
          ];
        }
        return [
          WINDOWS,
          ""
        ];
      }
    ],
    [
      /((iPhone|iPad|iPod).*?OS (\d+)_(\d+)_?(\d+)?|iPhone)/,
      (match) => {
        if (match && match[3]) {
          const versionParts = [
            match[3],
            match[4],
            match[5] || "0"
          ];
          return [
            IOS,
            versionParts.join(".")
          ];
        }
        return [
          IOS,
          ""
        ];
      }
    ],
    [
      /(watch.*\/(\d+\.\d+\.\d+)|watch os,(\d+\.\d+),)/i,
      (match) => {
        let version = "";
        if (match && match.length >= 3)
          version = isUndefined(match[2]) ? match[3] : match[2];
        return [
          "watchOS",
          version
        ];
      }
    ],
    [
      new RegExp("(" + ANDROID + " (\\d+)\\.(\\d+)\\.?(\\d+)?|" + ANDROID + ")", "i"),
      (match) => {
        if (match && match[2]) {
          const versionParts = [
            match[2],
            match[3],
            match[4] || "0"
          ];
          return [
            ANDROID,
            versionParts.join(".")
          ];
        }
        return [
          ANDROID,
          ""
        ];
      }
    ],
    [
      /Mac OS X (\d+)[_.](\d+)[_.]?(\d+)?/i,
      (match) => {
        const result = [
          "Mac OS X",
          ""
        ];
        if (match && match[1]) {
          const versionParts = [
            match[1],
            match[2],
            match[3] || "0"
          ];
          result[1] = versionParts.join(".");
        }
        return result;
      }
    ],
    [
      /Mac/i,
      [
        "Mac OS X",
        ""
      ]
    ],
    [
      /CrOS/,
      [
        CHROME_OS,
        ""
      ]
    ],
    [
      /Linux|debian/i,
      [
        "Linux",
        ""
      ]
    ]
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/webview-app-utils.mjs
var init_webview_app_utils = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/json-utils.mjs
function sanitizeString(value) {
  let output = "";
  for (let index = 0;index < value.length; index++) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 55296 && codeUnit <= 56319) {
      const nextCodeUnit = value.charCodeAt(index + 1);
      if (nextCodeUnit >= 56320 && nextCodeUnit <= 57343) {
        output += value[index] + value[index + 1];
        index++;
      } else
        output += "�";
    } else
      output += codeUnit >= 56320 && codeUnit <= 57343 ? "�" : value[index];
  }
  return output;
}
function assignUserAttributes(target, source) {
  if (!source)
    return target;
  let keys = [];
  try {
    keys = Object.keys(source);
  } catch {
    keys = [];
  }
  for (const key of keys) {
    let value;
    try {
      value = source[key];
    } catch {
      value = UNSERIALIZABLE_VALUE;
    }
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return target;
}
var MAX_JSON_SAFE_VALUE_DEPTH = 20, MAX_JSON_SAFE_VALUE_ITEMS = 1000, MAX_JSON_SAFE_VALUE_NODES = 1e4, CIRCULAR_VALUE = "[Circular]", TRUNCATED_VALUE = "[Truncated]", UNSERIALIZABLE_VALUE = "[Unserializable]", FUNCTION_VALUE = "[Function]", dateGetTime, dateToISOString;
var init_json_utils = __esm(() => {
  dateGetTime = Date.prototype.getTime;
  dateToISOString = Date.prototype.toISOString;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/retry-after.mjs
function parseRetryAfterMs(value, now = Date.now()) {
  if (typeof value != "string" || !value)
    return;
  const raw = value.trim();
  const trimmed = /^\d+\s*,/.test(raw) ? raw.slice(0, raw.indexOf(",")).trim() : raw;
  if (/^\d+$/.test(trimmed)) {
    const ms = 1000 * Math.min(Number(trimmed), MAX_RETRY_AFTER_MS / 1000);
    return ms > 0 ? ms : undefined;
  }
  if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[ ,]/.test(trimmed))
    return;
  const date = /^\w{3} \w{3} /.test(trimmed) ? trimmed + " GMT" : trimmed;
  const ms = Date.parse(date) - now;
  if (!Number.isFinite(ms) || ms <= 0)
    return;
  return Math.min(ms, MAX_RETRY_AFTER_MS);
}

class RetryAfterWindow {
  record(outcome) {
    if (outcome.kind === "too-large")
      return;
    if (outcome.kind !== "retry-later")
      return void this.reset();
    if (!outcome.retryAfterMs)
      return;
    const open = this.isOpen();
    const now = Date.now();
    const asked = Math.min(outcome.retryAfterMs, MAX_RETRY_AFTER_MS);
    if (!open) {
      this._installedAt = now;
      this._until = now + asked;
      return;
    }
    this._until = Math.max(this._until, Math.min(now + asked, this._installedAt + MAX_RETRY_AFTER_MS));
  }
  remainingMs() {
    const now = Date.now();
    if (now < this._installedAt - CLOCK_STEP_TOLERANCE_MS) {
      this.reset();
      return 0;
    }
    const remaining = Math.min(MAX_RETRY_AFTER_MS, Math.max(0, this._until - now));
    if (remaining === 0)
      this.reset();
    return remaining;
  }
  isOpen() {
    return this.remainingMs() > 0;
  }
  reset() {
    this._until = 0;
    this._installedAt = 0;
  }
  constructor() {
    this._until = 0;
    this._installedAt = 0;
  }
}
var MAX_RETRY_AFTER_MS = 300000, CLOCK_STEP_TOLERANCE_MS = 5000;
var init_retry_after = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/index.mjs
function isValidUUID(value) {
  return typeof value == "string" && UUID_REGEX.test(value);
}
function getEventUuid(uuid, generateUuid) {
  return isValidUUID(uuid) ? uuid : generateUuid();
}
function createNamedError(name, message) {
  const error = new Error(message);
  try {
    Object.defineProperty(error, "name", {
      value: name,
      writable: true,
      enumerable: true,
      configurable: true
    });
  } catch {}
  return error;
}
function removeTrailingSlash(url) {
  return url?.replace(/\/+$/, "");
}
function stripUrlHash(url) {
  if (!url)
    return url;
  return url.split("#")[0];
}
async function retriable(fn, props) {
  let lastError = null;
  for (let i = 0;i < props.retryCount + 1; i++) {
    if (i > 0)
      await new Promise((r) => setTimeout(r, props.retryDelay));
    try {
      const res = await fn();
      return res;
    } catch (e) {
      lastError = e;
      if (!props.retryCheck(e))
        throw e;
    }
  }
  throw lastError;
}
function currentISOTime() {
  return new Date().toISOString();
}
function safeSetTimeout(fn, timeout) {
  const t = setTimeout(fn, timeout);
  t?.unref && t?.unref();
  return t;
}
async function raceWithTimeout(promise, timeoutMs, onTimeout) {
  let timeoutHandle;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve, reject) => {
        timeoutHandle = safeSetTimeout(() => {
          try {
            onTimeout?.();
            resolve();
          } catch (error) {
            reject(error);
          }
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timeoutHandle);
  }
}
function allSettled(promises) {
  return Promise.all(promises.map((p) => (p ?? Promise.resolve()).then((value) => ({
    status: "fulfilled",
    value
  }), (reason) => ({
    status: "rejected",
    reason
  }))));
}
var STRING_FORMAT = "utf8", UUID_REGEX, isPromise = (obj) => obj && typeof obj.then == "function";
var init_utils = __esm(() => {
  init_type_utils();
  init_json_utils();
  init_retry_after();
  init_bot_detection();
  init_browser_utils();
  init_bucketed_rate_limiter();
  init_number_utils();
  init_string_utils();
  init_type_utils();
  init_promise_queue();
  init_logger();
  init_user_agent_utils();
  init_webview_app_utils();
  UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/chunk-ids.mjs
function getFilenameToChunkIdMap(stackParser) {
  const chunkIdMap = globalThis._posthogChunkIds;
  if (!chunkIdMap)
    return;
  const chunkIdKeys = Object.keys(chunkIdMap);
  if (cachedFilenameChunkIds && chunkIdKeys.length === lastKeysCount)
    return cachedFilenameChunkIds;
  lastKeysCount = chunkIdKeys.length;
  cachedFilenameChunkIds = chunkIdKeys.reduce((acc, stackKey) => {
    if (!parsedStackResults)
      parsedStackResults = {};
    const result = parsedStackResults[stackKey];
    if (result)
      acc[result[0]] = result[1];
    else {
      const parsedStack = stackParser(stackKey);
      for (let i = parsedStack.length - 1;i >= 0; i--) {
        const stackFrame = parsedStack[i];
        const filename = stackFrame?.filename;
        const chunkId = chunkIdMap[stackKey];
        if (filename && chunkId) {
          acc[filename] = chunkId;
          parsedStackResults[stackKey] = [
            filename,
            chunkId
          ];
          break;
        }
      }
    }
    return acc;
  }, {});
  return cachedFilenameChunkIds;
}
var parsedStackResults, lastKeysCount, cachedFilenameChunkIds;
var init_chunk_ids = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/error-properties-builder.mjs
class ErrorPropertiesBuilder {
  constructor(coercers, stackParser, modifiers = []) {
    this.coercers = coercers;
    this.stackParser = stackParser;
    this.modifiers = modifiers;
  }
  buildFromUnknown(input, hint = {}) {
    const providedMechanism = hint && hint.mechanism;
    const mechanism = providedMechanism || {
      handled: true,
      type: "generic"
    };
    const coercingContext = this.buildCoercingContext(mechanism, hint, 0);
    const exceptionWithCause = coercingContext.apply(input);
    const parsingContext = this.buildParsingContext(hint);
    const exceptionWithStack = this.parseStacktrace(exceptionWithCause, parsingContext);
    const exceptionList = this.convertToExceptionList(exceptionWithStack, mechanism);
    return {
      $exception_list: exceptionList,
      $exception_level: "error"
    };
  }
  async modifyFrames(exceptionList) {
    for (const exc of exceptionList)
      if (exc.stacktrace && exc.stacktrace.frames && isArray(exc.stacktrace.frames))
        exc.stacktrace.frames = await this.applyModifiers(exc.stacktrace.frames);
    return exceptionList;
  }
  coerceFallback(ctx) {
    return {
      type: "Error",
      value: "Unknown error",
      stack: ctx.syntheticException?.stack,
      synthetic: true
    };
  }
  parseStacktrace(err, ctx) {
    let cause;
    if (err.cause != null)
      cause = this.parseStacktrace(err.cause, ctx);
    let stack;
    if (err.stack != "" && err.stack != null)
      try {
        stack = this.applyChunkIds(this.stackParser(err.stack, err.synthetic ? ctx.skipFirstLines : 0), ctx.chunkIdMap);
      } catch {}
    return {
      ...err,
      cause,
      stack,
      errors: err.errors?.map((child) => this.parseStacktrace(child, ctx))
    };
  }
  applyChunkIds(frames, chunkIdMap) {
    return frames.map((frame) => {
      if (frame.filename && chunkIdMap)
        frame.chunk_id = chunkIdMap[frame.filename];
      return frame;
    });
  }
  applyCoercers(input, ctx) {
    for (const adapter of this.coercers)
      if (adapter.match(input))
        return adapter.coerce(input, ctx);
    return this.coerceFallback(ctx);
  }
  async applyModifiers(frames) {
    let newFrames = frames;
    for (const modifier of this.modifiers)
      newFrames = await modifier(newFrames);
    return newFrames;
  }
  convertToExceptionList(exceptionWithStack, mechanism) {
    const exceptionList = [];
    const append = (exception, parentId, source) => {
      const exceptionId = exceptionList.length;
      const entryMechanism = parentId === undefined ? {
        type: typeof mechanism.type == "string" && mechanism.type.length > 0 ? mechanism.type : "generic",
        ...typeof mechanism.handled == "boolean" ? {
          handled: mechanism.handled
        } : mechanism.handled === undefined ? {
          handled: true
        } : {},
        synthetic: typeof mechanism.synthetic == "boolean" ? mechanism.synthetic : exception.synthetic,
        exception_id: exceptionId
      } : {
        type: "chained",
        source,
        synthetic: exception.synthetic,
        exception_id: exceptionId,
        parent_id: parentId
      };
      const currentException = {
        type: exception.type,
        value: exception.value,
        mechanism: entryMechanism
      };
      if (exception.stack)
        currentException.stacktrace = {
          type: "raw",
          frames: exception.stack
        };
      exceptionList.push(currentException);
      if (exception.cause)
        append(exception.cause, exceptionId, "cause");
      for (const child of exception.errors ?? [])
        append(child, exceptionId, "member");
    };
    append(exceptionWithStack);
    return exceptionList;
  }
  buildParsingContext(hint) {
    const context = {
      chunkIdMap: getFilenameToChunkIdMap(this.stackParser),
      skipFirstLines: hint.skipFirstLines ?? 1
    };
    return context;
  }
  getAggregateErrors(input) {
    try {
      if (isError(input)) {
        let prototype = Object.getPrototypeOf(input);
        for (let depth = 0;prototype && depth < MAX_ERROR_PROTOTYPE_DEPTH; depth++) {
          const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor")?.value;
          if (typeof constructor == "function" && constructor.name === "AggregateError") {
            const errors = input.errors;
            return isArray(errors) ? errors : undefined;
          }
          prototype = Object.getPrototypeOf(prototype);
        }
      }
    } catch {}
  }
  buildCoercingContext(mechanism, hint, depth = 0) {
    let count = 0;
    let memberInspections = 0;
    let hasAggregate = false;
    const seen = new Set;
    const wrappers = [];
    const skipped = {};
    const coerce = (input, depth, wrapperDepth = 0) => {
      const ctx = createContext(depth, wrapperDepth);
      const forward = ctx.apply;
      ctx.apply = (nextInput) => {
        wrappers.push(input);
        try {
          return forward(nextInput);
        } finally {
          wrappers.pop();
        }
      };
      if (wrapperDepth > MAX_WRAPPER_RECURSION || wrapperDepth > 0 && wrappers.indexOf(input) !== -1)
        return this.coerceFallback(ctx);
      const isReference = typeof input == "object" && input !== null || typeof input == "function";
      if (wrapperDepth === 0 && count >= MAX_EXCEPTIONS || isReference && seen.has(input))
        return;
      if (isReference)
        seen.add(input);
      if (wrapperDepth === 0)
        count++;
      const errors = this.getAggregateErrors(input);
      hasAggregate ||= !!errors;
      let exception;
      try {
        exception = this.applyCoercers(input, ctx);
        if (!exception)
          throw skipped;
      } catch (error) {
        if (error === skipped) {
          if (wrapperDepth === 0)
            count--;
          return;
        }
        if (!hasAggregate)
          throw error;
        exception = this.coerceFallback(ctx);
      }
      if (!errors || count >= MAX_EXCEPTIONS)
        return exception;
      let length;
      try {
        length = errors.length;
      } catch {
        return exception;
      }
      if (!Number.isInteger(length) || length < 0 || length > 4294967295)
        return exception;
      const children = [];
      for (let index = 0;count < MAX_EXCEPTIONS && memberInspections < MAX_AGGREGATE_MEMBER_INSPECTIONS && index < length; index++) {
        memberInspections++;
        let child;
        try {
          child = ctx.next(errors[index]);
        } catch {
          count++;
          child = this.coerceFallback(createContext(depth + 1));
        }
        if (child)
          children.push(child);
      }
      return {
        ...exception,
        errors: children
      };
    };
    const createContext = (depth, wrapperDepth = 0) => ({
      ...hint,
      syntheticException: depth == 0 ? hint.syntheticException : undefined,
      mechanism: depth == 0 ? mechanism : {},
      apply: (input) => {
        const exception = coerce(input, depth, wrapperDepth + 1);
        if (!exception)
          throw skipped;
        return exception;
      },
      next: (input) => coerce(input, depth + 1)
    });
    const context = createContext(depth);
    return {
      ...context,
      apply: (input) => coerce(input, depth) ?? this.coerceFallback(context)
    };
  }
}
var MAX_EXCEPTIONS = 50, MAX_AGGREGATE_MEMBER_INSPECTIONS = 1000, MAX_ERROR_PROTOTYPE_DEPTH = 100, MAX_WRAPPER_RECURSION = 4;
var init_error_properties_builder = __esm(() => {
  init_utils();
  init_chunk_ids();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/base.mjs
function isAppFilename(filename) {
  if (!filename || filename === ANONYMOUS_FILENAME)
    return false;
  const scheme = URL_SCHEME.exec(filename);
  return !scheme || APP_URL_SCHEMES.includes(scheme[1].toLowerCase());
}
function createFrame(platform, filename, func, lineno, colno) {
  const frame = {
    platform,
    filename,
    function: func === "<anonymous>" ? UNKNOWN_FUNCTION : func,
    in_app: isAppFilename(filename)
  };
  if (!isUndefined(lineno))
    frame.lineno = lineno;
  if (!isUndefined(colno))
    frame.colno = colno;
  return frame;
}
var UNKNOWN_FUNCTION = "?", ANONYMOUS_FILENAME = "<anonymous>", URL_SCHEME, APP_URL_SCHEMES;
var init_base = __esm(() => {
  init_utils();
  URL_SCHEME = /^([a-z][a-z0-9.+-]+):/i;
  APP_URL_SCHEMES = [
    "http",
    "https",
    "file",
    "blob",
    "app",
    "capacitor",
    "ionic",
    "webpack",
    "webpack-internal",
    "ng"
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/safari.mjs
var extractSafariExtensionDetails = (func, filename) => {
  const isSafariExtension = func.indexOf("safari-extension") !== -1;
  const isSafariWebExtension = func.indexOf("safari-web-extension") !== -1;
  return isSafariExtension || isSafariWebExtension ? [
    func.indexOf("@") !== -1 ? func.split("@")[0] : UNKNOWN_FUNCTION,
    isSafariExtension ? `safari-extension:${filename}` : `safari-web-extension:${filename}`
  ] : [
    func,
    filename
  ];
};
var init_safari = __esm(() => {
  init_base();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/chrome.mjs
var chromeRegexNoFnName, chromeRegex, chromeEvalRegex, chromeStackLineParser = (line, platform) => {
  const noFnParts = chromeRegexNoFnName.exec(line);
  if (noFnParts) {
    const [, filename, line, col] = noFnParts;
    return createFrame(platform, filename, UNKNOWN_FUNCTION, +line, +col);
  }
  const parts = chromeRegex.exec(line);
  if (parts) {
    const isEval = parts[2] && parts[2].indexOf("eval") === 0;
    if (isEval) {
      const subMatch = chromeEvalRegex.exec(parts[2]);
      if (subMatch) {
        parts[2] = subMatch[1];
        parts[3] = subMatch[2];
        parts[4] = subMatch[3];
      }
    }
    const [func, filename] = extractSafariExtensionDetails(parts[1] || UNKNOWN_FUNCTION, parts[2]);
    return createFrame(platform, filename, func, parts[3] ? +parts[3] : undefined, parts[4] ? +parts[4] : undefined);
  }
};
var init_chrome = __esm(() => {
  init_base();
  init_safari();
  chromeRegexNoFnName = /^\s*at (\S+?)(?::(\d+))(?::(\d+))\s*$/i;
  chromeRegex = /^\s*at (?:(.+?\)(?: \[.+\])?|.*?) ?\((?:address at )?)?(?:async )?((?:<anonymous>|[-a-z]+:|.*bundle|\/)?.*?)(?::(\d+))?(?::(\d+))?\)?\s*$/i;
  chromeEvalRegex = /\((\S*)(?::(\d+))(?::(\d+))\)/;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/gecko.mjs
var geckoREgex, geckoEvalRegex, geckoStackLineParser = (line, platform) => {
  const parts = geckoREgex.exec(line);
  if (parts) {
    const isEval = parts[3] && parts[3].indexOf(" > eval") > -1;
    if (isEval) {
      const subMatch = geckoEvalRegex.exec(parts[3]);
      if (subMatch) {
        parts[1] = parts[1] || "eval";
        parts[3] = subMatch[1];
        parts[4] = subMatch[2];
        parts[5] = "";
      }
    }
    let filename = parts[3];
    let func = parts[1] || UNKNOWN_FUNCTION;
    [func, filename] = extractSafariExtensionDetails(func, filename);
    return createFrame(platform, filename, func, parts[4] ? +parts[4] : undefined, parts[5] ? +parts[5] : undefined);
  }
};
var init_gecko = __esm(() => {
  init_base();
  init_safari();
  geckoREgex = /^\s*(.*?)(?:\((.*?)\))?(?:^|@)?((?:[-a-z]+)?:\/.*?|\[native code\]|[^@]*(?:bundle|\d+\.js)|\/[\w\-. /=]+)(?::(\d+))?(?::(\d+))?\s*$/i;
  geckoEvalRegex = /(\S+) line (\d+)(?: > eval line \d+)* > eval/i;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/winjs.mjs
var init_winjs = __esm(() => {
  init_base();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/opera.mjs
var init_opera = __esm(() => {
  init_base();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/node.mjs
function filenameIsInApp(filename, isNative = false) {
  const isInternal = isNative || filename && !filename.startsWith("/") && !filename.match(/^[A-Z]:/) && !filename.startsWith(".") && !filename.match(/^[a-zA-Z]([a-zA-Z0-9.\-+])*:\/\//);
  return !isInternal && filename !== undefined && !filename.includes("node_modules/");
}
function _parseIntOrUndefined(input) {
  return parseInt(input || "", 10) || undefined;
}
var FILENAME_MATCH, FULL_MATCH, PROMISE_COMBINATOR, PROMISE_INDEX, PROMISE_FRAME_FILENAME = "node:internal/promise", nodeStackLineParser = (line, platform) => {
  const lineMatch = line.match(FULL_MATCH);
  if (lineMatch) {
    let object;
    let method;
    let functionName;
    let typeName;
    let methodName;
    if (lineMatch[1]) {
      functionName = lineMatch[1];
      let methodStart = functionName.lastIndexOf(".");
      if (functionName[methodStart - 1] === ".")
        methodStart--;
      if (methodStart > 0) {
        object = functionName.slice(0, methodStart);
        method = functionName.slice(methodStart + 1);
        const objectEnd = object.indexOf(".Module");
        if (objectEnd > 0) {
          functionName = functionName.slice(objectEnd + 1);
          object = object.slice(0, objectEnd);
        }
      }
      typeName = undefined;
    }
    if (method) {
      typeName = object;
      methodName = method;
    }
    if (method === "<anonymous>") {
      methodName = undefined;
      functionName = undefined;
    }
    if (functionName === undefined) {
      methodName = methodName || UNKNOWN_FUNCTION;
      functionName = typeName ? `${typeName}.${methodName}` : methodName;
    }
    let filename = lineMatch[2]?.startsWith("file://") ? lineMatch[2].slice(7) : lineMatch[2];
    const isNative = lineMatch[5] === "native";
    if (filename?.match(/\/[A-Z]:/))
      filename = filename.slice(1);
    if (!filename && lineMatch[5] && !isNative)
      filename = lineMatch[5];
    if (PROMISE_COMBINATOR.test(functionName) && PROMISE_INDEX.test(filename || ""))
      filename = PROMISE_FRAME_FILENAME;
    return {
      filename: filename ? decodeURI(filename) : undefined,
      module: undefined,
      function: functionName,
      lineno: _parseIntOrUndefined(lineMatch[3]),
      colno: _parseIntOrUndefined(lineMatch[4]),
      in_app: filenameIsInApp(filename || "", isNative),
      platform
    };
  }
  if (line.match(FILENAME_MATCH))
    return {
      filename: line,
      platform
    };
};
var init_node = __esm(() => {
  init_base();
  FILENAME_MATCH = /^\s*[-]{4,}$/;
  FULL_MATCH = /at (?:async )?(?:(.+?)\s+\()?(?:(.+):(\d+):(\d+)?|([^)]+))\)?/;
  PROMISE_COMBINATOR = /^Promise\.(?:all|any)$/;
  PROMISE_INDEX = /^index \d+$/;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/parsers/index.mjs
function isSameFrame(a, b) {
  return a.filename === b.filename && a.function === b.function && a.module === b.module && a.lineno === b.lineno && a.colno === b.colno;
}
function collapseRepeatedCycle(frames) {
  for (let length = 1;length <= MAX_REPEATED_CYCLE_LENGTH; length++) {
    const start = frames.length - 2 * length;
    if (start < 0)
      break;
    let isCycle = true;
    for (let offset = 0;offset < length; offset++) {
      const inner = frames[start + offset];
      if (!isSameFrame(inner, frames[start + length + offset])) {
        isCycle = false;
        break;
      }
    }
    if (isCycle) {
      for (let offset = 0;offset < length; offset++)
        frames[start + offset] = frames[start + length + offset];
      frames.length = start + length;
      return {
        start,
        length
      };
    }
  }
}
function trimPartialCycle(frames, cycle) {
  const copyEnd = cycle.start + cycle.length;
  const partialLength = partialCycleLength(frames, cycle);
  if (partialLength)
    frames.splice(copyEnd + partialLength === frames.length ? copyEnd : cycle.start, partialLength);
}
function innermostPartialCycleLength(frames, cycle) {
  let partialStart = cycle.start;
  while (partialStart > 0 && isSameFrame(frames[partialStart - 1], frames[partialStart - 1 + cycle.length]))
    partialStart--;
  return cycle.start - partialStart;
}
function partialCycleLength(frames, cycle) {
  const copyEnd = cycle.start + cycle.length;
  let partialEnd = copyEnd;
  while (partialEnd < frames.length && isSameFrame(frames[partialEnd], frames[partialEnd - cycle.length]))
    partialEnd++;
  return partialEnd - copyEnd;
}
function survivingFrameCount(frames, cycles) {
  const innermostCycle = cycles[0];
  let count = frames.length - (innermostCycle ? innermostPartialCycleLength(frames, innermostCycle) : 0);
  for (const cycle of cycles)
    count -= partialCycleLength(frames, cycle);
  return count;
}
function canonicalizeCycleRotation(frames) {
  const keys = frames.map((frame) => `${frame.function}|${frame.filename}|${frame.lineno}|${frame.colno}|${frame.module}`);
  let first = 0;
  for (let i = 1;i < keys.length; i++)
    if (isSmallerRotation(keys, i, first))
      first = i;
  frames.push(...frames.splice(0, first));
}
function isSmallerRotation(keys, candidate, best) {
  for (let offset = 0;offset < keys.length; offset++) {
    const left = keys[(candidate + offset) % keys.length];
    const right = keys[(best + offset) % keys.length];
    if (left !== right)
      return left < right;
  }
  return false;
}
function reverseAndStripFrames(stack) {
  if (!stack.length)
    return [];
  const localStack = Array.from(stack);
  localStack.reverse();
  return localStack.slice(0, STACKTRACE_FRAME_LIMIT).map((frame) => ({
    ...frame,
    filename: frame.filename || getLastStackFrame(localStack).filename,
    function: frame.function || UNKNOWN_FUNCTION
  }));
}
function getLastStackFrame(arr) {
  return arr[arr.length - 1] || {};
}
function createDefaultStackParser() {
  return createStackParser("web:javascript", chromeStackLineParser, geckoStackLineParser);
}
function createStackParser(platform, ...parsers) {
  return (stack, skipFirstLines = 0) => {
    const frames = [];
    const lines = stack.split(`
`);
    const endLine = Math.min(lines.length, skipFirstLines + STACKTRACE_LINE_LIMIT);
    const repeatedCycles = [];
    for (let i = skipFirstLines;i < endLine; i++) {
      const line = lines[i];
      if (line.length > 1024)
        continue;
      const cleanedLine = WEBPACK_ERROR_REGEXP.test(line) ? line.replace(WEBPACK_ERROR_REGEXP, "$1") : line;
      if (!cleanedLine.match(/\S*Error: /)) {
        for (const parser of parsers) {
          const frame = parser(cleanedLine, platform);
          if (frame) {
            frames.push(frame);
            const cycle = collapseRepeatedCycle(frames);
            if (cycle) {
              for (let i = repeatedCycles.length - 1;i >= 0; i--) {
                const previous = repeatedCycles[i];
                if (previous.start + previous.length <= cycle.start)
                  break;
                repeatedCycles.pop();
              }
              repeatedCycles.push(cycle);
            }
            break;
          }
        }
        if (survivingFrameCount(frames, repeatedCycles) >= STACKTRACE_FRAME_LIMIT)
          break;
      }
    }
    const sections = [
      ...repeatedCycles
    ].sort((a, b) => b.start - a.start);
    const innermostSection = sections[sections.length - 1];
    if (innermostSection) {
      const trimmed = innermostPartialCycleLength(frames, innermostSection);
      frames.splice(innermostSection.start - trimmed, trimmed);
      for (const cycle of sections)
        cycle.start -= trimmed;
    }
    for (const cycle of sections)
      trimPartialCycle(frames, cycle);
    if (repeatedCycles.some((cycle) => cycle.start === 0 && frames.length === cycle.length))
      canonicalizeCycleRotation(frames);
    return reverseAndStripFrames(frames);
  };
}
var WEBPACK_ERROR_REGEXP, STACKTRACE_FRAME_LIMIT = 50, MAX_REPEATED_CYCLE_LENGTH = 10, STACKTRACE_LINE_LIMIT = 1000;
var init_parsers = __esm(() => {
  init_base();
  init_chrome();
  init_gecko();
  init_winjs();
  init_opera();
  init_node();
  WEBPACK_ERROR_REGEXP = /\(error: (.*)\)/;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/dom-exception-coercer.mjs
var init_dom_exception_coercer = __esm(() => {
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/error-coercer.mjs
class ErrorCoercer {
  match(err) {
    return isError(err);
  }
  coerce(err, ctx) {
    const stack = this.getStack(err);
    const replacementStack = stack === undefined ? ctx.syntheticException?.stack : undefined;
    const synthetic = !!replacementStack;
    return {
      type: this.getType(err),
      value: this.getMessage(err, ctx),
      stack: stack ?? replacementStack,
      cause: err.cause ? ctx.next(err.cause) : undefined,
      synthetic
    };
  }
  getType(err) {
    return err.name || err.constructor.name;
  }
  getMessage(err, _ctx) {
    const message = err.message;
    if (message.error && typeof message.error.message == "string")
      return String(message.error.message);
    return String(message);
  }
  getStack(err) {
    try {
      const stacktrace = err.stacktrace;
      if (typeof stacktrace == "string" && stacktrace.length > 0)
        return stacktrace;
      const stack = err.stack;
      return typeof stack == "string" && stack.length > 0 ? stack : undefined;
    } catch {
      return;
    }
  }
}
var init_error_coercer = __esm(() => {
  init_type_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/error-event-coercer.mjs
var init_error_event_coercer = __esm(() => {
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/string-coercer.mjs
class StringCoercer {
  match(input) {
    return typeof input == "string";
  }
  coerce(input, ctx) {
    const [type, value] = this.getInfos(input);
    return {
      type: type ?? "Error",
      value: value ?? input,
      stack: ctx.syntheticException?.stack,
      synthetic: true
    };
  }
  getInfos(candidate) {
    let type = "Error";
    let value = candidate;
    const groups = candidate.match(ERROR_TYPES_PATTERN);
    if (groups) {
      type = groups[1];
      value = groups[2];
    }
    return [
      type,
      value
    ];
  }
}
var ERROR_TYPES_PATTERN;
var init_string_coercer = __esm(() => {
  ERROR_TYPES_PATTERN = /^(?:[Uu]ncaught (?:exception: )?)?(?:((?:Eval|Internal|Range|Reference|Syntax|Type|URI|)Error): )?(.*)$/i;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/types.mjs
var severityLevels;
var init_types2 = __esm(() => {
  severityLevels = [
    "fatal",
    "error",
    "warning",
    "log",
    "info",
    "debug"
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/utils.mjs
function extractExceptionKeysForMessage(err, maxLength = 40) {
  const keys = Object.keys(err);
  keys.sort();
  if (!keys.length)
    return "[object has no keys]";
  for (let i = keys.length;i > 0; i--) {
    const serialized = keys.slice(0, i).join(", ");
    if (!(serialized.length > maxLength)) {
      if (i === keys.length)
        return serialized;
      return serialized.length <= maxLength ? serialized : `${serialized.slice(0, maxLength)}...`;
    }
  }
  return "";
}
var init_utils2 = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/object-coercer.mjs
class ObjectCoercer {
  match(candidate) {
    return typeof candidate == "object" && candidate !== null;
  }
  coerce(candidate, ctx) {
    const errorProperty = this.getErrorPropertyFromObject(candidate);
    if (errorProperty)
      return ctx.apply(errorProperty);
    return {
      type: this.getType(candidate),
      value: this.getValue(candidate),
      stack: this.getStack(candidate) ?? ctx.syntheticException?.stack,
      level: this.isSeverityLevel(candidate.level) ? candidate.level : "error",
      synthetic: true
    };
  }
  getType(err) {
    if (isEvent(err))
      return err.constructor.name;
    const name = "name" in err ? err.name : undefined;
    return isString(name) && !isEmptyString(name) ? name : "Error";
  }
  getValue(err) {
    if ("name" in err && typeof err.name == "string") {
      let message = `'${err.name}' captured as exception`;
      if ("message" in err && typeof err.message == "string")
        message += ` with message: '${err.message}'`;
      return message;
    }
    if ("message" in err && typeof err.message == "string")
      return err.message;
    const className = this.getObjectClassName(err);
    const keys = extractExceptionKeysForMessage(err);
    return `${className && className !== "Object" ? `'${className}'` : "Object"} captured as exception with keys: ${keys}`;
  }
  isSeverityLevel(x) {
    return isString(x) && !isEmptyString(x) && severityLevels.indexOf(x) >= 0;
  }
  getStack(candidate) {
    try {
      if (isString(candidate.stacktrace) && candidate.stacktrace.length > 0)
        return candidate.stacktrace;
      return isString(candidate.stack) && candidate.stack.length > 0 ? candidate.stack : undefined;
    } catch {
      return;
    }
  }
  getErrorPropertyFromObject(obj) {
    for (const prop in obj)
      if (Object.prototype.hasOwnProperty.call(obj, prop)) {
        const value = obj[prop];
        if (isError(value))
          return value;
      }
  }
  getObjectClassName(obj) {
    try {
      const prototype = Object.getPrototypeOf(obj);
      return prototype ? prototype.constructor.name : undefined;
    } catch (e) {
      return;
    }
  }
}
var init_object_coercer = __esm(() => {
  init_utils();
  init_types2();
  init_utils2();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/event-coercer.mjs
class EventCoercer {
  match(err) {
    return isEvent(err);
  }
  coerce(evt, ctx) {
    const constructorName = evt.constructor.name;
    return {
      type: constructorName,
      value: `${constructorName} captured as exception with keys: ${extractExceptionKeysForMessage(evt)}`,
      stack: ctx.syntheticException?.stack,
      synthetic: true
    };
  }
}
var init_event_coercer = __esm(() => {
  init_utils();
  init_utils2();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/primitive-coercer.mjs
class PrimitiveCoercer {
  match(candidate) {
    return isPrimitive(candidate);
  }
  coerce(value, ctx) {
    return {
      type: "Error",
      value: `Primitive value captured as exception: ${String(value)}`,
      stack: ctx.syntheticException?.stack,
      synthetic: true
    };
  }
}
var init_primitive_coercer = __esm(() => {
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/promise-rejection-event.mjs
var init_promise_rejection_event = __esm(() => {
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/coercers/index.mjs
var init_coercers = __esm(() => {
  init_dom_exception_coercer();
  init_error_coercer();
  init_error_event_coercer();
  init_string_coercer();
  init_object_coercer();
  init_event_coercer();
  init_primitive_coercer();
  init_promise_rejection_event();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/utils.mjs
class ReduceableCache {
  constructor(_maxSize) {
    this._maxSize = _maxSize;
    this._cache = new Map;
  }
  get(key) {
    const value = this._cache.get(key);
    if (value === undefined)
      return;
    this._cache.delete(key);
    this._cache.set(key, value);
    return value;
  }
  set(key, value) {
    this._cache.set(key, value);
  }
  reduce() {
    while (this._cache.size >= this._maxSize) {
      const value = this._cache.keys().next().value;
      if (value)
        this._cache.delete(value);
    }
  }
}
var init_utils3 = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/exception-steps.mjs
var EXCEPTION_STEP_INTERNAL_FIELDS, RESERVED_EXCEPTION_STEP_KEYS;
var init_exception_steps = __esm(() => {
  init_utils();
  EXCEPTION_STEP_INTERNAL_FIELDS = {
    MESSAGE: "$message",
    TIMESTAMP: "$timestamp"
  };
  RESERVED_EXCEPTION_STEP_KEYS = new Set([
    EXCEPTION_STEP_INTERNAL_FIELDS.MESSAGE,
    EXCEPTION_STEP_INTERNAL_FIELDS.TIMESTAMP
  ]);
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/release.mjs
function getInjectedReleaseId() {
  const injected = globalThis._posthogReleaseId;
  return typeof injected == "string" && injected.length > 0 ? injected : undefined;
}
var init_release = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/error-tracking/index.mjs
var init_error_tracking = __esm(() => {
  init_error_properties_builder();
  init_parsers();
  init_coercers();
  init_utils3();
  init_exception_steps();
  init_release();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/cookie.mjs
function cookieStoreFromHeader(cookieHeader) {
  const cookies = {};
  if (cookieHeader)
    for (const pair of cookieHeader.split(";")) {
      const [key, ...valueParts] = pair.trim().split("=");
      if (key) {
        const raw = valueParts.join("=").trim();
        try {
          cookies[key.trim()] = decodeURIComponent(raw);
        } catch {
          cookies[key.trim()] = raw;
        }
      }
    }
  return {
    get: (name) => (name in cookies) ? {
      value: cookies[name]
    } : undefined
  };
}
function getPostHogCookieName(apiKey) {
  const sanitized = apiKey.replace(/\+/g, "PL").replace(/\//g, "SL").replace(/=/g, "EQ");
  return `${COOKIE_PREFIX}${sanitized}${COOKIE_SUFFIX}`;
}
function serializePostHogCookie(anonymousId) {
  const now = Date.now();
  const sessionId = uuidv7();
  return JSON.stringify({
    distinct_id: anonymousId,
    $device_id: anonymousId,
    $user_state: "anonymous",
    $sesid: [
      now,
      sessionId,
      now
    ]
  });
}
function readPostHogCookie(cookies, apiKey) {
  const cookieName = getPostHogCookieName(apiKey);
  const cookie = cookies.get(cookieName);
  return cookie ? parsePostHogCookie(cookie.value) : null;
}
function cookieStateToProperties(state) {
  if (!state)
    return;
  const props = {};
  if (state.sessionId)
    props.$session_id = state.sessionId;
  if (state.deviceId)
    props.$device_id = state.deviceId;
  return Object.keys(props).length > 0 ? props : undefined;
}
function parsePostHogCookie(cookieValue) {
  if (!cookieValue)
    return null;
  try {
    const parsed = JSON.parse(cookieValue);
    if (!parsed || typeof parsed != "object" || !parsed.distinct_id)
      return null;
    const sesid = isArray(parsed.$sesid) ? parsed.$sesid[1] : undefined;
    return {
      distinctId: String(parsed.distinct_id),
      isIdentified: parsed.$user_state === "identified",
      sessionId: typeof sesid == "string" ? sesid : undefined,
      deviceId: typeof parsed.$device_id == "string" ? parsed.$device_id : undefined
    };
  } catch {
    return null;
  }
}
var COOKIE_PREFIX = "ph_", COOKIE_SUFFIX = "_posthog";
var init_cookie = __esm(() => {
  init_utils();
  init_uuidv7();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/featureFlagUtils.mjs
function getFlagDetailFromFlagAndPayload(key, value, payload) {
  return {
    key,
    enabled: typeof value == "string" ? true : value,
    variant: typeof value == "string" ? value : undefined,
    reason: undefined,
    metadata: {
      id: undefined,
      version: undefined,
      payload: payload ? JSON.stringify(payload) : undefined,
      description: undefined
    }
  };
}
var normalizeFlagsResponse = (flagsResponse) => {
  if ("flags" in flagsResponse) {
    const featureFlags = getFlagValuesFromFlags(flagsResponse.flags);
    const featureFlagPayloads = getPayloadsFromFlags(flagsResponse.flags);
    return {
      ...flagsResponse,
      featureFlags,
      featureFlagPayloads
    };
  }
  {
    const featureFlags = flagsResponse.featureFlags ?? {};
    const featureFlagPayloads = Object.fromEntries(Object.entries(flagsResponse.featureFlagPayloads || {}).map(([k, v]) => [
      k,
      parsePayload(v)
    ]));
    const flags = Object.fromEntries(Object.entries(featureFlags).map(([key, value]) => [
      key,
      getFlagDetailFromFlagAndPayload(key, value, featureFlagPayloads[key])
    ]));
    return {
      ...flagsResponse,
      featureFlags,
      featureFlagPayloads,
      flags
    };
  }
}, getFlagValuesFromFlags = (flags) => Object.fromEntries(Object.entries(flags ?? {}).map(([key, detail]) => [
  key,
  getFeatureFlagValue(detail)
]).filter(([, value]) => value !== undefined)), getPayloadsFromFlags = (flags) => {
  const safeFlags = flags ?? {};
  return Object.fromEntries(Object.keys(safeFlags).filter((flag) => {
    const details = safeFlags[flag];
    return details.enabled && details.metadata && details.metadata.payload !== undefined;
  }).map((flag) => {
    const payload = safeFlags[flag].metadata?.payload;
    return [
      flag,
      payload ? parsePayload(payload) : undefined
    ];
  }));
}, getFeatureFlagValue = (detail) => detail === undefined ? undefined : detail.variant ?? detail.enabled, parsePayload = (response) => {
  if (typeof response != "string")
    return response;
  try {
    return JSON.parse(response);
  } catch {
    return response;
  }
}, MINIMAL_FLAG_CALLED_EVENT_CAMPAIGN_PROPERTIES, MINIMAL_FLAG_CALLED_EVENT_PROPERTIES, minimizeFlagCalledEventProperties = (properties, transportKeys = []) => {
  const minimal = {};
  const copyKey = (key) => {
    if (properties[key] !== undefined)
      minimal[key] = properties[key];
  };
  MINIMAL_FLAG_CALLED_EVENT_PROPERTIES.forEach(copyKey);
  transportKeys.forEach(copyKey);
  return minimal;
};
var init_featureFlagUtils = __esm(() => {
  MINIMAL_FLAG_CALLED_EVENT_CAMPAIGN_PROPERTIES = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "gad_source",
    "mc_cid",
    "gclid",
    "gclsrc",
    "dclid",
    "gbraid",
    "wbraid",
    "fbclid",
    "msclkid",
    "twclid",
    "li_fat_id",
    "igshid",
    "ttclid",
    "rdt_cid",
    "epik",
    "qclid",
    "sccid",
    "irclid",
    "_kx"
  ];
  MINIMAL_FLAG_CALLED_EVENT_PROPERTIES = [
    "$feature_flag",
    "$feature_flag_response",
    "$feature_flag_has_experiment",
    "$feature_flag_id",
    "$feature_flag_version",
    "$feature_flag_reason",
    "$feature_flag_request_id",
    "$feature_flag_evaluated_at",
    "$feature_flag_error",
    "locally_evaluated",
    "$groups",
    "$process_person_profile",
    "$geoip_disable",
    "$current_url",
    "$pathname",
    "$referring_domain",
    ...MINIMAL_FLAG_CALLED_EVENT_CAMPAIGN_PROPERTIES,
    "$session_id",
    "$window_id",
    "$lib",
    "$lib_version",
    "$device_id",
    "$is_server"
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/eventemitter.mjs
class SimpleEventEmitter {
  constructor() {
    this.events = {};
    this.events = {};
  }
  on(event, listener) {
    if (!this.events[event])
      this.events[event] = [];
    this.events[event].push(listener);
    return () => {
      this.events[event] = this.events[event].filter((x) => x !== listener);
    };
  }
  emit(event, payload) {
    for (const listener of this.events[event] || [])
      listener(payload);
    for (const listener of this.events["*"] || [])
      listener(event, payload);
  }
}
var init_eventemitter = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/gzip.mjs
function isGzipSupported() {
  return "CompressionStream" in globalThis && "TextEncoder" in globalThis && "Response" in globalThis && typeof Response.prototype.blob == "function";
}
async function gzipCompress(input, isDebug = true, options) {
  try {
    const inputBytes = new TextEncoder().encode(input);
    const compressedStream = new globalThis.CompressionStream("gzip");
    const writer = compressedStream.writable.getWriter();
    const writePromise = writer.write(inputBytes).then(() => writer.close()).catch(async (err) => {
      try {
        await writer.abort(err);
      } catch {}
      throw err;
    });
    const responsePromise = new Response(compressedStream.readable).blob();
    const [compressed] = await Promise.all([
      responsePromise,
      writePromise
    ]);
    await validateNativeGzip(compressed, inputBytes);
    return compressed;
  } catch (error) {
    if (options?.rethrow)
      throw error;
    if (isDebug)
      console.error("Failed to gzip compress data", error);
    return null;
  }
}
var NATIVE_GZIP_VALIDATION_ERROR = "NativeGzipValidationError", GZIP_MAGIC_FIRST_BYTE = 31, GZIP_MAGIC_SECOND_BYTE = 139, GZIP_DEFLATE_METHOD = 8, hasGzipMagic = (bytes) => bytes.length >= 2 && bytes[0] === GZIP_MAGIC_FIRST_BYTE && bytes[1] === GZIP_MAGIC_SECOND_BYTE, crc32Table, getCrc32Table = () => {
  if (crc32Table)
    return crc32Table;
  crc32Table = [];
  for (let i = 0;i < 256; i++) {
    let crc = i;
    for (let j = 0;j < 8; j++)
      crc = 1 & crc ? 3988292384 ^ crc >>> 1 : crc >>> 1;
    crc32Table[i] = crc >>> 0;
  }
  return crc32Table;
}, crc32 = (bytes) => {
  const table = getCrc32Table();
  let crc = 4294967295;
  for (let i = 0;i < bytes.length; i++)
    crc = table[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
  return (4294967295 ^ crc) >>> 0;
}, throwNativeGzipValidationError = (reason) => {
  throw createNamedError(NATIVE_GZIP_VALIDATION_ERROR, `Native gzip produced invalid output: ${reason}`);
}, validateNativeGzip = async (compressed, inputBytes) => {
  if (compressed.size < 18)
    throwNativeGzipValidationError("too-short");
  const header = new Uint8Array(await compressed.slice(0, 10).arrayBuffer());
  if (!hasGzipMagic(header) || header[2] !== GZIP_DEFLATE_METHOD)
    throwNativeGzipValidationError("invalid-header");
  const trailer = new DataView(await compressed.slice(compressed.size - 8).arrayBuffer());
  if (trailer.getUint32(0, true) !== crc32(inputBytes))
    throwNativeGzipValidationError("invalid-crc");
  const inputSize = inputBytes.length >>> 0;
  if (trailer.getUint32(4, true) !== inputSize)
    throwNativeGzipValidationError("invalid-size");
};
var init_gzip = __esm(() => {
  init_types();
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/posthog-core-stateless.mjs
async function logFlushError(err) {
  if (err instanceof PostHogFetchHttpError) {
    let text = "";
    try {
      text = await err.text;
    } catch {
      if (err.bodyReadTimedOut)
        text = "<response body read timed out>";
    }
    console.error(`Error while flushing PostHog: message=${err.message}, response body=${text}`, err);
  } else
    console.error("Error while flushing PostHog", err);
  return Promise.resolve();
}
function isPostHogFetchError(err) {
  return typeof err == "object" && (err instanceof PostHogFetchHttpError || isPostHogFetchNetworkError(err));
}
function isPostHogFetchNetworkError(err) {
  return err instanceof PostHogFetchNetworkError;
}
function isRetryableFlagsFetchError(err) {
  if (err instanceof PostHogFetchHttpError)
    return err.status === 502 || err.status === 504;
  if (!(err instanceof PostHogFetchNetworkError))
    return false;
  const cause = err.error;
  const code = cause?.code ?? cause?.cause?.code;
  return code !== "ECONNREFUSED";
}
function byteLengthOf(body) {
  try {
    if (typeof body != "string")
      return body instanceof Uint8Array ? body.byteLength : body.size;
    if ("u" > typeof Buffer)
      return Buffer.byteLength(body, STRING_FORMAT);
    return new TextEncoder().encode(body).length;
  } catch {
    return 0;
  }
}
function isPostHogFetchContentTooLargeError(err) {
  return typeof err == "object" && err instanceof PostHogFetchHttpError && err.status === 413;
}
function isPostHogFetchRetryableError(err) {
  if (err instanceof PostHogFetchHttpError)
    return err.status === 408 || err.status === 429 || err.status >= 500;
  return isPostHogFetchNetworkError(err);
}
function isPostHogEventProperties(value) {
  return value !== null && typeof value == "object" && !Array.isArray(value);
}

class PostHogCoreStateless {
  getErrorPropertiesBuilder() {
    if (!this._errorPropertiesBuilder)
      this._errorPropertiesBuilder = this.createErrorPropertiesBuilder();
    return this._errorPropertiesBuilder;
  }
  createErrorPropertiesBuilder() {
    return new ErrorPropertiesBuilder([
      new ErrorCoercer,
      new ObjectCoercer,
      new StringCoercer,
      new PrimitiveCoercer
    ], createDefaultStackParser());
  }
  getEvaluationRuntime() {}
  constructor(apiKey, options = {}) {
    this.flushPromise = null;
    this.pendingFlushPromise = null;
    this.flushPromises = new Set;
    this._dequeuedMessagesCount = 0;
    this.shutdownPromise = null;
    this.promiseQueue = new PromiseQueue;
    this._events = new SimpleEventEmitter;
    this._isInitialized = false;
    const normalizedApiKey = typeof apiKey == "string" ? apiKey.trim() : "";
    const normalizedHost = typeof options.host == "string" ? options.host.trim() : "";
    const missingApiKey = !normalizedApiKey;
    this._logger = createLogger("[PostHog]", this.logMsgIfDebug.bind(this));
    if (missingApiKey)
      this._logger.error("You must pass your PostHog project's api key. The client will be disabled.");
    this.apiKey = normalizedApiKey;
    this.host = removeTrailingSlash(normalizedHost || "https://us.i.posthog.com");
    this.flushAt = options.flushAt ? Math.max(options.flushAt, 1) : 20;
    this.maxBatchSize = Math.max(this.flushAt, options.maxBatchSize ?? 100);
    this.maxQueueSize = Math.max(this.flushAt, options.maxQueueSize ?? 1000);
    this.flushInterval = options.flushInterval ?? 1e4;
    this.preloadFeatureFlags = options.preloadFeatureFlags ?? true;
    this.defaultOptIn = options.defaultOptIn ?? true;
    this.disableSurveys = options.disableSurveys ?? false;
    this._retryOptions = {
      retryCount: options.fetchRetryCount ?? 3,
      retryDelay: options.fetchRetryDelay ?? 3000,
      retryCheck: isPostHogFetchRetryableError
    };
    this.requestTimeout = options.requestTimeout ?? 1e4;
    this.featureFlagsRequestTimeoutMs = options.featureFlagsRequestTimeoutMs ?? 3000;
    this.featureFlagsRequestMaxRetries = options.featureFlagsRequestMaxRetries ?? 1;
    this.remoteConfigRequestTimeoutMs = options.remoteConfigRequestTimeoutMs ?? 3000;
    this.disableGeoip = options.disableGeoip ?? true;
    this.disabled = (options.disabled ?? false) || missingApiKey;
    this.historicalMigration = options?.historicalMigration ?? false;
    this._initPromise = Promise.resolve();
    this._isInitialized = true;
    this.evaluationContexts = options?.evaluationContexts ?? options?.evaluationEnvironments;
    if (options?.evaluationEnvironments && !options?.evaluationContexts)
      this._logger.warn("evaluationEnvironments is deprecated. Use evaluationContexts instead. This property will be removed in a future version.");
    this.disableCompression = !isGzipSupported() || (options?.disableCompression ?? false);
  }
  logMsgIfDebug(fn) {
    if (this.isDebug)
      fn();
  }
  wrap(fn) {
    if (this.disabled)
      return void this._logger.warn("The client is disabled");
    if (this._isInitialized)
      return fn();
    this._initPromise.then(() => fn());
  }
  getCommonEventProperties() {
    return {
      $lib: this.getLibraryId(),
      $lib_version: this.getLibraryVersion()
    };
  }
  get optedOut() {
    return this.getPersistedProperty(types_PostHogPersistedProperty.OptedOut) ?? !this.defaultOptIn;
  }
  async optIn() {
    this.wrap(() => {
      this.setPersistedProperty(types_PostHogPersistedProperty.OptedOut, false);
    });
  }
  async optOut() {
    this.wrap(() => {
      this.setPersistedProperty(types_PostHogPersistedProperty.OptedOut, true);
    });
  }
  on(event, cb) {
    return this._events.on(event, cb);
  }
  debug(enabled = true) {
    this.removeDebugCallback?.();
    if (enabled) {
      const removeDebugCallback = this.on("*", (event, payload) => this._logger.info(event, payload));
      this.removeDebugCallback = () => {
        removeDebugCallback();
        this.removeDebugCallback = undefined;
      };
    }
  }
  get isDebug() {
    return !!this.removeDebugCallback;
  }
  get isDisabled() {
    return this.disabled;
  }
  buildPayload(payload) {
    const userProperties = payload.properties || {};
    let properties = {
      ...userProperties,
      ...this.getCommonEventProperties()
    };
    applyCallerFeatureFlagOverrides(properties, userProperties);
    if (payload.event === "$feature_flag_called" && properties.$feature_flag_has_experiment === false && this.isMinimalFlagCalledEventsEnabled())
      properties = minimizeFlagCalledEventProperties(properties);
    return {
      distinct_id: payload.distinct_id,
      event: payload.event,
      properties
    };
  }
  isMinimalFlagCalledEventsEnabled() {
    return false;
  }
  addPendingPromise(promise) {
    return this.promiseQueue.add(promise);
  }
  identifyStateless(distinctId, properties, options) {
    this.wrap(() => {
      const payload = {
        ...this.buildPayload({
          distinct_id: distinctId,
          event: "$identify",
          properties
        })
      };
      this.enqueue("identify", payload, options);
    });
  }
  async identifyStatelessImmediate(distinctId, properties, options) {
    const payload = {
      ...this.buildPayload({
        distinct_id: distinctId,
        event: "$identify",
        properties
      })
    };
    await this.sendImmediate("identify", payload, options);
  }
  captureStateless(distinctId, event, properties, options) {
    this.wrap(() => {
      const payload = this.buildPayload({
        distinct_id: distinctId,
        event,
        properties
      });
      this.enqueue("capture", payload, options);
    });
  }
  async captureStatelessImmediate(distinctId, event, properties, options) {
    const payload = this.buildPayload({
      distinct_id: distinctId,
      event,
      properties
    });
    await this.sendImmediate("capture", payload, options);
  }
  aliasStateless(alias, distinctId, properties, options) {
    this.wrap(() => {
      const payload = this.buildPayload({
        event: "$create_alias",
        distinct_id: distinctId,
        properties: {
          ...properties || {},
          distinct_id: distinctId,
          alias
        }
      });
      this.enqueue("alias", payload, options);
    });
  }
  async aliasStatelessImmediate(alias, distinctId, properties, options) {
    const payload = this.buildPayload({
      event: "$create_alias",
      distinct_id: distinctId,
      properties: {
        ...properties || {},
        distinct_id: distinctId,
        alias
      }
    });
    await this.sendImmediate("alias", payload, options);
  }
  groupIdentifyStateless(groupType, groupKey, groupProperties, options, distinctId, eventProperties) {
    this.wrap(() => {
      const payload = this.buildPayload({
        distinct_id: distinctId || `$${groupType}_${groupKey}`,
        event: "$groupidentify",
        properties: {
          $group_type: groupType,
          $group_key: groupKey,
          $group_set: groupProperties || {},
          ...eventProperties || {}
        }
      });
      this.enqueue("capture", payload, options);
    });
  }
  async groupIdentifyStatelessImmediate(groupType, groupKey, groupProperties, options, distinctId, eventProperties) {
    const payload = this.buildPayload({
      distinct_id: distinctId || `$${groupType}_${groupKey}`,
      event: "$groupidentify",
      properties: {
        $group_type: groupType,
        $group_key: groupKey,
        $group_set: groupProperties || {},
        ...eventProperties || {}
      }
    });
    await this.sendImmediate("capture", payload, options);
  }
  async getRemoteConfig() {
    await this._initPromise;
    let host = this.host;
    if (host === "https://us.i.posthog.com")
      host = "https://us-assets.i.posthog.com";
    else if (host === "https://eu.i.posthog.com")
      host = "https://eu-assets.i.posthog.com";
    const url = `${host}/array/${this.apiKey}/config`;
    const fetchOptions = {
      method: "GET",
      headers: {
        ...this.getCustomHeaders(),
        "Content-Type": "application/json"
      }
    };
    return this.fetchWithRetry(url, fetchOptions, {
      type: "required",
      consume: (response) => response.json()
    }, {
      retryCount: 0
    }, this.remoteConfigRequestTimeoutMs).catch((error) => {
      this._logger.error("Remote config could not be loaded", error);
      this._events.emit("error", error);
    });
  }
  async getFlags(distinctId, groups = {}, personProperties = {}, groupProperties = {}, extraPayload = {}, fetchConfig = false) {
    await this._initPromise;
    const configParam = fetchConfig ? "&config=true" : "";
    const url = `${this.host}/flags/?v=2${configParam}`;
    const requestData = {
      token: this.apiKey,
      distinct_id: distinctId,
      groups,
      person_properties: personProperties,
      group_properties: groupProperties,
      ...extraPayload
    };
    if (personProperties.$device_id)
      requestData.$device_id = personProperties.$device_id;
    if (this.evaluationContexts && this.evaluationContexts.length > 0)
      requestData.evaluation_contexts = this.evaluationContexts;
    const evaluationRuntime = this.getEvaluationRuntime();
    if (evaluationRuntime)
      requestData.evaluation_runtime = evaluationRuntime;
    const fetchOptions = {
      method: "POST",
      headers: {
        ...this.getCustomHeaders(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestData)
    };
    this._logger.info("Flags URL", url);
    return this.fetchWithRetry(url, fetchOptions, {
      type: "required",
      consume: (response) => response.json()
    }, {
      retryCount: this.featureFlagsRequestMaxRetries,
      retryCheck: isRetryableFlagsFetchError
    }, this.featureFlagsRequestTimeoutMs).then((response) => ({
      success: true,
      response: normalizeFlagsResponse(response)
    })).catch((error) => {
      this._events.emit("error", error);
      return {
        success: false,
        error: this.categorizeRequestError(error)
      };
    });
  }
  categorizeRequestError(error) {
    if (error instanceof PostHogFetchHttpError)
      return {
        type: "api_error",
        statusCode: error.status
      };
    if (error instanceof PostHogFetchNetworkError) {
      const cause = error.error;
      if (cause instanceof Error && (cause.name === "AbortError" || cause.name === "TimeoutError"))
        return {
          type: "timeout"
        };
      return {
        type: "connection_error"
      };
    }
    return {
      type: "unknown_error"
    };
  }
  async getFeatureFlagStateless(key, distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip) {
    await this._initPromise;
    const flagDetailResponse = await this.getFeatureFlagDetailStateless(key, distinctId, groups, personProperties, groupProperties, disableGeoip);
    if (flagDetailResponse === undefined)
      return {
        response: undefined,
        requestId: undefined
      };
    let response = getFeatureFlagValue(flagDetailResponse.response);
    if (response === undefined)
      response = false;
    return {
      response,
      requestId: flagDetailResponse.requestId
    };
  }
  async getFeatureFlagDetailStateless(key, distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip) {
    await this._initPromise;
    const flagsResponse = await this.getFeatureFlagDetailsStateless(distinctId, groups, personProperties, groupProperties, disableGeoip, [
      key
    ]);
    if (flagsResponse === undefined)
      return;
    const featureFlags = flagsResponse.flags;
    const flagDetail = featureFlags[key];
    return {
      response: flagDetail,
      requestId: flagsResponse.requestId,
      evaluatedAt: flagsResponse.evaluatedAt
    };
  }
  async getFeatureFlagPayloadStateless(key, distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip) {
    await this._initPromise;
    const payloads = await this.getFeatureFlagPayloadsStateless(distinctId, groups, personProperties, groupProperties, disableGeoip, [
      key
    ]);
    if (!payloads)
      return;
    const response = payloads[key];
    if (response === undefined)
      return null;
    return response;
  }
  async getFeatureFlagPayloadsStateless(distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip, flagKeysToEvaluate) {
    await this._initPromise;
    const payloads = (await this.getFeatureFlagsAndPayloadsStateless(distinctId, groups, personProperties, groupProperties, disableGeoip, flagKeysToEvaluate)).payloads;
    return payloads;
  }
  async getFeatureFlagsStateless(distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip, flagKeysToEvaluate) {
    await this._initPromise;
    return await this.getFeatureFlagsAndPayloadsStateless(distinctId, groups, personProperties, groupProperties, disableGeoip, flagKeysToEvaluate);
  }
  async getFeatureFlagsAndPayloadsStateless(distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip, flagKeysToEvaluate) {
    await this._initPromise;
    const featureFlagDetails = await this.getFeatureFlagDetailsStateless(distinctId, groups, personProperties, groupProperties, disableGeoip, flagKeysToEvaluate);
    if (!featureFlagDetails)
      return {
        flags: undefined,
        payloads: undefined,
        requestId: undefined
      };
    return {
      flags: featureFlagDetails.featureFlags,
      payloads: featureFlagDetails.featureFlagPayloads,
      requestId: featureFlagDetails.requestId
    };
  }
  async getFeatureFlagDetailsStateless(distinctId, groups = {}, personProperties = {}, groupProperties = {}, disableGeoip, flagKeysToEvaluate) {
    await this._initPromise;
    const extraPayload = {
      geoip_disable: disableGeoip ?? this.disableGeoip
    };
    if (flagKeysToEvaluate)
      extraPayload["flag_keys_to_evaluate"] = flagKeysToEvaluate;
    const result = await this.getFlags(distinctId, groups, personProperties, groupProperties, extraPayload);
    if (!result.success)
      return;
    const flagsResponse = result.response;
    if (flagsResponse.errorsWhileComputingFlags)
      console.error("[FEATURE FLAGS] Error while computing feature flags, some flags may be missing or incorrect. Learn more at https://posthog.com/docs/feature-flags/best-practices");
    if (flagsResponse.quotaLimited?.includes("feature_flags")) {
      console.warn("[FEATURE FLAGS] Feature flags quota limit exceeded - feature flags unavailable. Learn more about billing limits at https://posthog.com/docs/billing/limits-alerts");
      return {
        flags: {},
        featureFlags: {},
        featureFlagPayloads: {},
        requestId: flagsResponse?.requestId,
        quotaLimited: flagsResponse.quotaLimited
      };
    }
    return flagsResponse;
  }
  async getSurveysStateless() {
    await this._initPromise;
    if (this.disabled)
      return [];
    if (this.disableSurveys === true) {
      this._logger.info("Loading surveys is disabled.");
      return [];
    }
    const url = `${this.host}/api/surveys/?token=${this.apiKey}`;
    const fetchOptions = {
      method: "GET",
      headers: {
        ...this.getCustomHeaders(),
        "Content-Type": "application/json"
      }
    };
    const response = await this.fetchWithRetry(url, fetchOptions, {
      type: "required",
      consume: (response) => {
        if (response.status !== 200 || !response.json) {
          const msg = `Surveys API could not be loaded: ${response.status}`;
          const error = new Error(msg);
          this._logger.error(error);
          this._events.emit("error", new Error(msg));
          return Promise.resolve(undefined);
        }
        return response.json();
      }
    }).catch((error) => {
      this._logger.error("Surveys API could not be loaded", error);
      this._events.emit("error", error);
    });
    const newSurveys = response?.surveys;
    if (newSurveys)
      this._logger.info("Surveys fetched from API: ", JSON.stringify(newSurveys));
    return newSurveys ?? [];
  }
  get props() {
    if (!this._props)
      this._props = this.getPersistedProperty(types_PostHogPersistedProperty.Props);
    return this._props || {};
  }
  set props(val) {
    this._props = val;
  }
  async register(properties) {
    this.wrap(() => {
      this.props = {
        ...this.props,
        ...properties
      };
      this.setPersistedProperty(types_PostHogPersistedProperty.Props, this.props);
    });
  }
  async unregister(property) {
    this.wrap(() => {
      delete this.props[property];
      this.setPersistedProperty(types_PostHogPersistedProperty.Props, this.props);
    });
  }
  processBeforeEnqueue(message) {
    return message;
  }
  async flushStorage() {}
  getQueueRouteKey(_message) {
    return DEFAULT_QUEUE_ROUTE;
  }
  persistedQueueKeyForRoute(_route) {
    return types_PostHogPersistedProperty.Queue;
  }
  getActiveQueueRoutes() {
    return [
      DEFAULT_QUEUE_ROUTE
    ];
  }
  getRouteQueue(route) {
    return this.getPersistedProperty(this.persistedQueueKeyForRoute(route)) || [];
  }
  enqueue(type, _message, options, explicitRoute) {
    this.wrap(() => {
      if (this.optedOut)
        return void this._events.emit(type, "Library is disabled. Not sending event. To re-enable, call posthog.optIn()");
      let message = this.prepareMessage(_message, options);
      message = this.processBeforeEnqueue(message);
      if (message === null)
        return;
      message = this.normalizeMessage(message);
      const queueKey = this.persistedQueueKeyForRoute(explicitRoute ?? this.getQueueRouteKey(message));
      const queue = this.getPersistedProperty(queueKey) || [];
      if (queue.length >= this.maxQueueSize) {
        queue.shift();
        this._logger.warn("Queue is full, the oldest event is dropped.");
      }
      queue.push({
        message
      });
      this.setPersistedProperty(queueKey, queue);
      this._events.emit(type, message);
      if (queue.length >= this.flushAt)
        this.flushBackground();
      if (this.flushInterval && !this._flushTimer)
        this._flushTimer = safeSetTimeout(() => this.flushBackground(), this.flushInterval);
    });
  }
  async sendImmediate(type, _message, options, explicitRoute) {
    if (this.disabled)
      return void this._logger.warn("The client is disabled");
    if (!this._isInitialized)
      await this._initPromise;
    if (this.optedOut)
      return void this._events.emit(type, "Library is disabled. Not sending event. To re-enable, call posthog.optIn()");
    let message = this.prepareMessage(_message, options);
    message = this.processBeforeEnqueue(message);
    if (message === null)
      return;
    message = this.normalizeMessage(message);
    try {
      await this.sendBatch([
        message
      ], undefined, explicitRoute ?? this.getQueueRouteKey(message));
    } catch (err) {
      this._events.emit("error", err);
    }
  }
  normalizeMessage(message) {
    const { type: _type, library, library_version, ...sanitizedMessage } = message;
    let properties = isPostHogEventProperties(sanitizedMessage.properties) ? sanitizedMessage.properties : undefined;
    if (library !== undefined && properties?.$lib === undefined)
      properties = {
        ...properties || {},
        $lib: library
      };
    if (library_version !== undefined && properties?.$lib_version === undefined)
      properties = {
        ...properties || {},
        $lib_version: library_version
      };
    if (properties)
      sanitizedMessage.properties = properties;
    sanitizedMessage.uuid = getEventUuid(sanitizedMessage.uuid, uuidv7);
    return sanitizedMessage;
  }
  normalizeTimestampForWire(timestamp) {
    const parsedTimestamp = timestamp instanceof Date ? timestamp : typeof timestamp == "string" ? new Date(timestamp) : null;
    if (!parsedTimestamp || Number.isNaN(parsedTimestamp.getTime()))
      return timestamp;
    const normalized = parsedTimestamp.toISOString();
    const fractionalSeconds = typeof timestamp == "string" ? timestamp.match(/\.(\d+)(?:Z|[+-]\d{2}:?\d{2})?$/i)?.[1] : undefined;
    return fractionalSeconds && fractionalSeconds.length > 3 ? normalized.replace(/\.\d{3}Z$/, `.${fractionalSeconds}Z`) : normalized;
  }
  prepareMessage(_message, options) {
    const message = {
      ..._message,
      timestamp: options?.timestamp ? options?.timestamp : currentISOTime(),
      uuid: getEventUuid(options?.uuid, uuidv7)
    };
    const addGeoipDisableProperty = options?.disableGeoip ?? this.disableGeoip;
    if (addGeoipDisableProperty) {
      if (!isPostHogEventProperties(message.properties))
        message.properties = {};
      message.properties["$geoip_disable"] = true;
    }
    if (message.distinctId) {
      message.distinct_id = message.distinctId;
      delete message.distinctId;
    }
    return message;
  }
  clearFlushTimer() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = undefined;
    }
  }
  flushBackground() {
    if (this.pendingFlushPromise)
      return;
    this.flushAutomatic().catch(async (err) => {
      await logFlushError(err);
    });
  }
  flushAutomatic() {
    return this.flush();
  }
  async waitForPendingPromises(maxPromiseId, ignoredPromises = []) {
    const ignoredPendingPromises = ignoredPromises.filter((promise) => !!promise);
    let iteration = 0;
    while (true) {
      const promises = this.promiseQueue.getPromises([
        ...ignoredPendingPromises,
        ...this.flushPromises
      ], maxPromiseId);
      if (promises.length === 0)
        return;
      if (iteration > 0)
        this._logger.debug(`flush() re-checking ${promises.length} pending promise(s) before flushing`);
      await Promise.all(promises.map((promise) => promise.catch(() => {})));
      iteration++;
    }
  }
  flushWithPendingPromises() {
    return this.flushInternal(true);
  }
  flush() {
    return this.flushInternal(false);
  }
  flushInternal(waitForPendingPromises) {
    if (this.disabled)
      return Promise.resolve();
    if (!waitForPendingPromises && this.pendingFlushPromise)
      return this.pendingFlushPromise;
    const previousFlushPromise = this.flushPromise;
    const maxPromiseId = this.promiseQueue.maxId;
    const nextFlushPromise = Promise.resolve().then(() => {
      if (waitForPendingPromises)
        return this.waitForPendingPromises(maxPromiseId, [
          previousFlushPromise,
          nextFlushPromise
        ]);
    }).then(() => allSettled([
      previousFlushPromise
    ])).then(() => {
      if (this.pendingFlushPromise === nextFlushPromise)
        this.pendingFlushPromise = null;
      return this._flush();
    });
    this.pendingFlushPromise = nextFlushPromise;
    this.flushPromise = nextFlushPromise;
    this.flushPromises.add(nextFlushPromise);
    this.addPendingPromise(nextFlushPromise);
    allSettled([
      nextFlushPromise
    ]).then(() => {
      this.flushPromises.delete(nextFlushPromise);
      if (this.pendingFlushPromise === nextFlushPromise)
        this.pendingFlushPromise = null;
      if (this.flushPromise === nextFlushPromise)
        this.flushPromise = null;
    });
    return nextFlushPromise;
  }
  getCustomHeaders() {
    const customUserAgent = this.getCustomUserAgent();
    const headers = {};
    if (customUserAgent && customUserAgent !== "")
      headers["User-Agent"] = customUserAgent;
    return headers;
  }
  compressPayload(payload) {
    return gzipCompress(payload, this.isDebug);
  }
  getBatchEndpointPath(_route) {
    return "/batch/";
  }
  async sendBatch(batchMessages, retryOptions, route = DEFAULT_QUEUE_ROUTE) {
    const data = {
      api_key: this.apiKey,
      batch: batchMessages.map((message) => {
        if (!message)
          return message;
        const timestamp = this.normalizeTimestampForWire(message.timestamp);
        return timestamp === message.timestamp ? message : {
          ...message,
          timestamp
        };
      }),
      sent_at: currentISOTime()
    };
    if (this.historicalMigration)
      data.historical_migration = true;
    const payload = safeJsonStringify(data);
    const url = `${this.host}${this.getBatchEndpointPath(route)}`;
    const gzippedPayload = this.disableCompression ? null : await this.compressPayload(payload);
    const fetchOptions = {
      method: "POST",
      headers: {
        ...this.getCustomHeaders(),
        "Content-Type": "application/json",
        ...gzippedPayload !== null && {
          "Content-Encoding": "gzip"
        }
      },
      body: gzippedPayload || payload
    };
    await this.fetchWithRetry(url, fetchOptions, {
      type: "successful-write"
    }, retryOptions);
  }
  async _flush() {
    this.clearFlushTimer();
    await this._initPromise;
    const routes = this.getActiveQueueRoutes();
    if (!routes.some((route) => this.getRouteQueue(route).length > 0))
      return;
    const sentMessages = [];
    let firstError;
    for (const route of routes)
      try {
        await this._flushRoute(route, sentMessages);
      } catch (err) {
        if (firstError === undefined)
          firstError = err;
      }
    if (firstError !== undefined)
      throw firstError;
    this._events.emit("flush", sentMessages);
  }
  async _flushRoute(route, sentMessages) {
    const queueKey = this.persistedQueueKeyForRoute(route);
    let queue = this.getPersistedProperty(queueKey) || [];
    if (!queue.length)
      return;
    const originalQueueLength = queue.length;
    let sentFromRoute = 0;
    while (queue.length > 0 && sentFromRoute < originalQueueLength) {
      const batchItems = queue.slice(0, this.maxBatchSize);
      const batchMessages = batchItems.map((item) => item.message === undefined ? item.message : this.normalizeMessage(item.message));
      const persistQueueChange = async () => {
        const refreshedQueue = this.getPersistedProperty(queueKey) || [];
        const remainingBatchItems = [
          ...batchItems
        ];
        const newQueue = refreshedQueue.filter((item) => {
          const itemUuid = item.message?.uuid;
          const batchItemIndex = remainingBatchItems.findIndex((batchItem) => batchItem === item || typeof itemUuid == "string" && itemUuid.length > 0 && batchItem.message?.uuid === itemUuid);
          if (batchItemIndex === -1)
            return true;
          remainingBatchItems.splice(batchItemIndex, 1);
          return false;
        });
        this.setPersistedProperty(queueKey, newQueue);
        queue = newQueue;
        this._dequeuedMessagesCount += batchItems.length;
        await this.flushStorage();
      };
      const retryOptions = {
        retryCheck: (err) => {
          if (isPostHogFetchContentTooLargeError(err))
            return false;
          return isPostHogFetchRetryableError(err);
        }
      };
      try {
        await this.sendBatch(batchMessages, retryOptions, route);
      } catch (err) {
        if (isPostHogFetchContentTooLargeError(err) && batchMessages.length > 1) {
          this.maxBatchSize = Math.max(1, Math.floor(batchMessages.length / 2));
          this._logger.warn(`Received 413 when sending batch of size ${batchMessages.length}, reducing batch size to ${this.maxBatchSize}`);
          continue;
        }
        if (!(err instanceof PostHogFetchNetworkError))
          await persistQueueChange();
        this._events.emit("error", err);
        throw err;
      }
      await persistQueueChange();
      sentMessages.push(...batchMessages);
      sentFromRoute += batchMessages.length;
    }
  }
  async _sendOtlpBatch({ path, auth, payload }) {
    if (this.disabled)
      return {
        kind: "fatal",
        error: new Error("The client is disabled")
      };
    let serialized;
    try {
      serialized = JSON.stringify(payload);
    } catch (error) {
      this.logMsgIfDebug(() => console.warn(`[PostHog] Could not serialize a ${path} batch; reporting it as too large`, error));
      return {
        kind: "too-large",
        measuredLocally: true
      };
    }
    const payloadBytes = byteLengthOf(serialized);
    if (payloadBytes > OTLP_MAX_BODY_BYTES) {
      this.logMsgIfDebug(() => console.warn(`[PostHog] Not sending a ${path} batch of ${payloadBytes} bytes: the endpoint accepts at most ${OTLP_MAX_BODY_BYTES}`));
      return {
        kind: "too-large",
        measuredLocally: true
      };
    }
    const url = auth === "bearer" ? `${this.host}/i/v1/${path}` : `${this.host}/i/v1/${path}?token=${encodeURIComponent(this.apiKey)}`;
    const gzippedPayload = this.disableCompression ? null : await this.compressPayload(serialized);
    const body = gzippedPayload || serialized;
    const fetchOptions = {
      method: "POST",
      headers: {
        ...this.getCustomHeaders(),
        "Content-Type": "application/json",
        ...auth === "bearer" && {
          Authorization: `Bearer ${this.apiKey}`
        },
        ...gzippedPayload !== null && {
          "Content-Encoding": "gzip"
        }
      },
      body
    };
    try {
      await this.fetchWithRetry(url, fetchOptions, {
        type: "successful-write"
      }, {
        retryCheck: (err) => {
          if (isPostHogFetchContentTooLargeError(err))
            return false;
          if (err instanceof PostHogFetchHttpError && err.retryAfterMs !== undefined)
            return false;
          return isPostHogFetchRetryableError(err);
        }
      });
      return {
        kind: "ok"
      };
    } catch (err) {
      if (isPostHogFetchContentTooLargeError(err))
        return {
          kind: "too-large"
        };
      if (isPostHogFetchRetryableError(err)) {
        const retryAfterMs = err instanceof PostHogFetchHttpError ? err.retryAfterMs : undefined;
        return {
          kind: "retry-later",
          error: err,
          ...retryAfterMs !== undefined && {
            retryAfterMs
          }
        };
      }
      return {
        kind: "fatal",
        error: err
      };
    }
  }
  async _sendLogsBatch(payload) {
    return this._sendOtlpBatch({
      path: "logs",
      auth: "query-token",
      payload
    });
  }
  async _sendMetricsBatch(payload) {
    return this._sendOtlpBatch({
      path: "metrics",
      auth: "query-token",
      payload
    });
  }
  async _sendTracesBatch(payload) {
    return this._sendOtlpBatch({
      path: "traces",
      auth: "bearer",
      payload
    });
  }
  async fetchWithRetry(url, options, responseHandling, retryOptions, requestTimeout) {
    const body = options.body ? options.body : "";
    const reqByteLength = byteLengthOf(body);
    const retriableOptions = {
      ...this._retryOptions,
      ...retryOptions
    };
    let attempt = 0;
    return await retriable(async () => {
      attempt++;
      const ctrl = new AbortController;
      const timeoutMs = requestTimeout ?? this.requestTimeout;
      const requestDeadline = Date.now() + timeoutMs;
      let timer;
      const deadline = new Promise((_resolve, reject) => {
        timer = safeSetTimeout(() => {
          const timeoutError = createNamedError("AbortError", `Request timed out after ${timeoutMs}ms`);
          reject(timeoutError);
          ctrl.abort(timeoutError);
        }, timeoutMs);
      });
      let res;
      let responseAccepted = false;
      let cancellation;
      const cancelBody = () => cancellation ??= (async () => {
        try {
          await res?.body?.cancel();
        } catch {}
      })();
      try {
        let fetchPromise;
        try {
          fetchPromise = this.fetch(url, {
            signal: ctrl.signal,
            ...options
          });
        } catch (e) {
          throw new PostHogFetchNetworkError(e);
        }
        fetchPromise.then((lateResponse) => {
          if (ctrl.signal.aborted && !responseAccepted)
            Promise.resolve(lateResponse.body?.cancel()).catch(() => {});
        }).catch(() => {});
        try {
          res = await Promise.race([
            fetchPromise,
            deadline
          ]);
          responseAccepted = true;
        } catch (e) {
          throw new PostHogFetchNetworkError(e);
        }
        const isNoCors = options.mode === "no-cors";
        const maxSuccessStatus = responseHandling.type === "successful-write" ? 300 : 400;
        if (!isNoCors && (res.status < 200 || res.status >= maxSuccessStatus))
          throw new PostHogFetchHttpError(res, reqByteLength, requestDeadline, ctrl);
        if (responseHandling.type === "successful-write") {
          try {
            await Promise.race([
              cancelBody(),
              deadline
            ]);
          } catch {}
          return;
        }
        try {
          return await Promise.race([
            responseHandling.consume(res),
            deadline
          ]);
        } catch (e) {
          if (ctrl.signal.aborted)
            throw new PostHogFetchNetworkError(e);
          throw e;
        }
      } finally {
        clearTimeout(timer);
        if (ctrl.signal.aborted && res)
          cancelBody();
      }
    }, {
      ...retriableOptions,
      retryCheck: (error) => {
        const shouldRetry = retriableOptions.retryCheck(error);
        if (shouldRetry && attempt <= retriableOptions.retryCount && error instanceof PostHogFetchHttpError)
          error.cancelResponseBody();
        return shouldRetry;
      }
    });
  }
  async _shutdown(shutdownTimeoutMs = 30000) {
    await this._initPromise;
    let hasTimedOut = false;
    this.clearFlushTimer();
    if (this.disabled)
      return;
    const doShutdown = async () => {
      try {
        await this.promiseQueue.join();
        while (true) {
          const hasQueuedEvents = this.getActiveQueueRoutes().some((route) => this.getRouteQueue(route).length > 0);
          if (!hasQueuedEvents)
            break;
          const dequeuedBeforeFlush = this._dequeuedMessagesCount;
          await this.flush();
          if (hasTimedOut)
            break;
          if (this._dequeuedMessagesCount === dequeuedBeforeFlush) {
            this._logger.warn("Shutdown flush completed but did not send any queued events. Stopping drain to avoid a loop.");
            break;
          }
        }
      } catch (e) {
        if (!isPostHogFetchError(e))
          throw e;
        await logFlushError(e);
      }
    };
    return raceWithTimeout(doShutdown(), shutdownTimeoutMs, () => {
      this._logger.critical("Timeout while shutting down PostHog. Some events may not have been sent.", {
        shutdownTimeoutMs
      });
      hasTimedOut = true;
    });
  }
  async shutdown(shutdownTimeoutMs = 30000) {
    if (this.shutdownPromise)
      this._logger.warn("shutdown() called while already shutting down. shutdown() is meant to be called once before process exit - use flush() for per-request cleanup");
    else
      this.shutdownPromise = this._shutdown(shutdownTimeoutMs).finally(() => {
        this.shutdownPromise = null;
      });
    return this.shutdownPromise;
  }
}
var PostHogFetchHttpError, PostHogFetchNetworkError, applyCallerFeatureFlagOverrides = (target, callerProperties) => {
  for (const key of Object.keys(callerProperties))
    if (key.startsWith("$feature/") || key === "$active_feature_flags")
      target[key] = callerProperties[key];
}, OTLP_MAX_BODY_BYTES = 10485760, DEFAULT_QUEUE_ROUTE = "default";
var init_posthog_core_stateless = __esm(() => {
  init_eventemitter();
  init_featureFlagUtils();
  init_gzip();
  init_types();
  init_utils();
  init_retry_after();
  init_uuidv7();
  init_error_tracking();
  PostHogFetchHttpError = class PostHogFetchHttpError extends Error {
    constructor(response, reqByteLength, responseBodyDeadline, abortController) {
      super("HTTP error while fetching PostHog: status=" + response.status + ", reqByteLength=" + reqByteLength), this.response = response, this.reqByteLength = reqByteLength, this.responseBodyDeadline = responseBodyDeadline, this.abortController = abortController, this.name = "PostHogFetchHttpError", this._bodyReadTimedOut = false;
    }
    get status() {
      return this.response.status;
    }
    get retryAfterMs() {
      try {
        return parseRetryAfterMs(this.response.headers?.get("retry-after"));
      } catch {
        return;
      }
    }
    get bodyReadTimedOut() {
      return this._bodyReadTimedOut;
    }
    get text() {
      if (!this.responseBodyTextPromise)
        if (Date.now() >= this.responseBodyDeadline) {
          this._bodyReadTimedOut = true;
          const timeoutError = createNamedError("AbortError", "Response body read timed out");
          this.cancelResponseBody(timeoutError);
          this.responseBodyTextPromise = Promise.reject(timeoutError);
        } else {
          const responseBodyTimeout = new Promise((_resolve, reject) => {
            this.responseBodyTimer = safeSetTimeout(() => {
              this._bodyReadTimedOut = true;
              const timeoutError = createNamedError("AbortError", "Response body read timed out");
              reject(timeoutError);
              this.cancelResponseBody(timeoutError);
            }, this.responseBodyDeadline - Date.now());
          });
          let responseBodyText;
          try {
            responseBodyText = Promise.resolve(this.response.text());
          } catch (error) {
            responseBodyText = Promise.reject(error);
          }
          this.responseBodyTextPromise = Promise.race([
            responseBodyText,
            responseBodyTimeout
          ]).finally(() => clearTimeout(this.responseBodyTimer));
        }
      return this.responseBodyTextPromise;
    }
    get json() {
      return this.text.then((text) => JSON.parse(text));
    }
    cancelResponseBody(reason) {
      clearTimeout(this.responseBodyTimer);
      if (!this.abortController.signal.aborted)
        this.abortController.abort(reason);
      (async () => {
        try {
          await this.response.body?.cancel();
        } catch {}
      })();
    }
  };
  PostHogFetchNetworkError = class PostHogFetchNetworkError extends Error {
    constructor(error) {
      super("Network error while fetching PostHog", error instanceof Error ? {
        cause: error
      } : {}), this.error = error, this.name = "PostHogFetchNetworkError";
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/posthog-core.mjs
var init_posthog_core = __esm(() => {
  init_featureFlagUtils();
  init_types();
  init_posthog_core_stateless();
  init_uuidv7();
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/tracing-headers.mjs
var init_tracing_headers = __esm(() => {
  init_type_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/featureFlagLocalEvaluation.mjs
function isTruthyOrFalsyPropertyValue(value) {
  if (typeof value == "boolean")
    return true;
  if (typeof value == "string") {
    const lowercaseValue = value.toLowerCase();
    return lowercaseValue === "true" || lowercaseValue === "false";
  }
  if (!Array.isArray(value))
    return false;
  for (let index = 0;index < value.length; index++)
    if (!isTruthyOrFalsyPropertyValue(index in value ? value[index] : null))
      return false;
  return true;
}
function isTruthyPropertyValue(value) {
  if (typeof value == "boolean")
    return value;
  if (typeof value == "string")
    return value.toLowerCase() === "true";
  if (!Array.isArray(value))
    return false;
  for (let index = 0;index < value.length; index++)
    if (!isTruthyPropertyValue(index in value ? value[index] : null))
      return false;
  return true;
}
function assertUnicodeScalarString(value) {
  for (let index = 0;index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 55296 && unit <= 56319) {
      const next = value.charCodeAt(index + 1);
      if (index + 1 >= value.length || next < 56320 || next > 57343)
        throw new InconclusiveMatchError("Cannot stringify an unpaired surrogate like the flags service");
      index++;
    } else if (unit >= 56320 && unit <= 57343)
      throw new InconclusiveMatchError("Cannot stringify an unpaired surrogate like the flags service");
  }
}
function assertJsonRepresentable(value, seen = new Set) {
  if (value === null || typeof value == "boolean")
    return;
  if (typeof value == "string")
    return void assertUnicodeScalarString(value);
  if (typeof value == "number") {
    if (!Number.isFinite(value))
      throw new InconclusiveMatchError(`Cannot represent non-finite number ${value} like the flags service`);
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value))
      throw new InconclusiveMatchError("Cannot represent a circular array during local evaluation");
    seen.add(value);
    try {
      for (let index = 0;index < value.length; index++)
        if (index in value)
          assertJsonRepresentable(value[index], seen);
    } finally {
      seen.delete(value);
    }
    return;
  }
  if (typeof value == "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null)
      throw new InconclusiveMatchError("Cannot represent a non-JSON object like the flags service");
    if (seen.has(value))
      throw new InconclusiveMatchError("Cannot represent a circular object during local evaluation");
    seen.add(value);
    try {
      for (const key of Object.keys(value)) {
        assertUnicodeScalarString(key);
        assertJsonRepresentable(value[key], seen);
      }
    } finally {
      seen.delete(value);
    }
    return;
  }
  throw new InconclusiveMatchError(`Cannot represent ${typeof value} like the flags service`);
}
function compareJsonObjectKeys(left, right) {
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    const leftUnit = left.charCodeAt(leftIndex);
    const rightUnit = right.charCodeAt(rightIndex);
    const leftIsHighSurrogate = leftUnit >= 55296 && leftUnit <= 56319;
    const rightIsHighSurrogate = rightUnit >= 55296 && rightUnit <= 56319;
    const leftNext = leftIsHighSurrogate ? left.charCodeAt(leftIndex + 1) : 0;
    const rightNext = rightIsHighSurrogate ? right.charCodeAt(rightIndex + 1) : 0;
    const leftCodePoint = leftIsHighSurrogate ? (leftUnit - 55296) * 1024 + leftNext - 56320 + 65536 : leftUnit;
    const rightCodePoint = rightIsHighSurrogate ? (rightUnit - 55296) * 1024 + rightNext - 56320 + 65536 : rightUnit;
    if (leftCodePoint !== rightCodePoint)
      return leftCodePoint - rightCodePoint;
    leftIndex += leftIsHighSurrogate ? 2 : 1;
    rightIndex += rightIsHighSurrogate ? 2 : 1;
  }
  return left.length - right.length;
}
function serializeJsonValue(value, seen = new Set) {
  if (value === null)
    return "null";
  if (typeof value == "string") {
    assertUnicodeScalarString(value);
    return JSON.stringify(value);
  }
  if (typeof value == "boolean")
    return value ? "true" : "false";
  if (typeof value == "number") {
    if (!Number.isFinite(value))
      throw new InconclusiveMatchError(`Cannot stringify non-finite number ${value} like the flags service`);
    if (Number.isInteger(value))
      throw new InconclusiveMatchError(`Cannot distinguish integer ${value} from an integral JSON float during local evaluation`);
    return String(value);
  }
  if (Array.isArray(value)) {
    if (seen.has(value))
      throw new InconclusiveMatchError("Cannot stringify a circular array during local evaluation");
    seen.add(value);
    try {
      const items = [];
      for (let index = 0;index < value.length; index++)
        items.push(index in value ? serializeJsonValue(value[index], seen) : "null");
      return `[${items.join(",")}]`;
    } finally {
      seen.delete(value);
    }
  }
  if (typeof value == "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null)
      throw new InconclusiveMatchError("Cannot stringify a non-JSON object like the flags service");
    if (seen.has(value))
      throw new InconclusiveMatchError("Cannot stringify a circular object during local evaluation");
    seen.add(value);
    try {
      const keys = Object.keys(value);
      keys.forEach(assertUnicodeScalarString);
      return `{${keys.sort(compareJsonObjectKeys).map((key) => `${JSON.stringify(key)}:${serializeJsonValue(value[key], seen)}`).join(",")}}`;
    } finally {
      seen.delete(value);
    }
  }
  throw new InconclusiveMatchError(`Cannot stringify ${typeof value} like the flags service`);
}
function exactMatchString(value) {
  if (typeof value == "string") {
    assertUnicodeScalarString(value);
    return value;
  }
  return serializeJsonValue(value);
}
function isValidRegex(regex) {
  try {
    new RegExp(regex);
    return true;
  } catch {
    return false;
  }
}
function asciiLowercase(value) {
  return String(value).replace(/[A-Z]/g, (character) => character.toLowerCase());
}
function parseSemverNumericIdentifier(part, raw, parsingPolicy) {
  if (!/^\d+$/.test(part) || parsingPolicy === "strict" && part.length > 1 && part[0] === "0")
    throw new InconclusiveMatchError(`Invalid semver: ${raw}`);
  return parseInt(part, 10);
}
function parseFeatureFlagSemver(value, parsingPolicy = "strict") {
  const text = String(value).trim().replace(/^[vV]/, "");
  const baseVersion = text.split("-")[0].split("+")[0];
  if (!baseVersion || baseVersion.startsWith("."))
    throw new InconclusiveMatchError(`Invalid semver: ${value}`);
  const parts = baseVersion.split(".");
  const parsePart = (part) => {
    if (part === undefined || part === "")
      return 0;
    return parseSemverNumericIdentifier(part, value, parsingPolicy);
  };
  return [
    parsePart(parts[0]),
    parsePart(parts[1]),
    parsePart(parts[2])
  ];
}
function compareSemverTuples(a, b) {
  for (let i = 0;i < 3; i++) {
    if (a[i] < b[i])
      return -1;
    if (a[i] > b[i])
      return 1;
  }
  return 0;
}
function computeTildeBounds(value, parsingPolicy) {
  const parsed = parseFeatureFlagSemver(value, parsingPolicy);
  return {
    lower: [
      parsed[0],
      parsed[1],
      parsed[2]
    ],
    upper: [
      parsed[0],
      parsed[1] + 1,
      0
    ]
  };
}
function computeCaretBounds(value, parsingPolicy) {
  const [major, minor, patch] = parseFeatureFlagSemver(value, parsingPolicy);
  const lower = [
    major,
    minor,
    patch
  ];
  let upper;
  upper = major > 0 ? [
    major + 1,
    0,
    0
  ] : minor > 0 ? [
    0,
    minor + 1,
    0
  ] : [
    0,
    0,
    patch + 1
  ];
  return {
    lower,
    upper
  };
}
function computeWildcardBounds(value, parsingPolicy) {
  const text = String(value).trim().replace(/^[vV]/, "");
  const cleanedText = text.replace(/\.\*$/, "").replace(/\*$/, "");
  if (!cleanedText)
    throw new InconclusiveMatchError(`Invalid wildcard semver: ${value}`);
  const parts = cleanedText.split(".");
  const parseWildcardPart = (part) => {
    if (parsingPolicy === "legacy-permissive") {
      const parsed = parseInt(part, 10);
      if (!isNaN(parsed))
        return parsed;
    } else
      try {
        return parseSemverNumericIdentifier(part, value, parsingPolicy);
      } catch {}
    throw new InconclusiveMatchError(`Invalid wildcard semver: ${value}`);
  };
  const major = parseWildcardPart(parts[0]);
  if (parts.length === 1)
    return {
      lower: [
        major,
        0,
        0
      ],
      upper: [
        major + 1,
        0,
        0
      ]
    };
  const minor = parseWildcardPart(parts[1]);
  return {
    lower: [
      major,
      minor,
      0
    ],
    upper: [
      major,
      minor + 1,
      0
    ]
  };
}
function convertToDateTime(value) {
  if (value instanceof Date)
    return value;
  if (typeof value == "string" || typeof value == "number") {
    const date = new Date(value);
    if (!isNaN(date.valueOf()))
      return date;
    throw new InconclusiveMatchError(`${value} is in an invalid date format`);
  }
  throw new InconclusiveMatchError(`The date provided ${value} must be a string, number, or date object`);
}
function relativeDateParseForFeatureFlagMatching(value) {
  const regex = /^-?(?<number>[0-9]+)(?<interval>[a-z])$/;
  const match = value.match(regex);
  const parsedDt = new Date(new Date().toISOString());
  if (!match || !match.groups)
    return null;
  const number = parseInt(match.groups["number"]);
  if (number >= 1e4)
    return null;
  const interval = match.groups["interval"];
  if (interval === "h")
    parsedDt.setUTCHours(parsedDt.getUTCHours() - number);
  else if (interval === "d")
    parsedDt.setUTCDate(parsedDt.getUTCDate() - number);
  else if (interval === "w")
    parsedDt.setUTCDate(parsedDt.getUTCDate() - 7 * number);
  else if (interval === "m")
    parsedDt.setUTCMonth(parsedDt.getUTCMonth() - number);
  else {
    if (interval !== "y")
      return null;
    parsedDt.setUTCFullYear(parsedDt.getUTCFullYear() - number);
  }
  return parsedDt;
}
function matchFeatureFlagProperty(property, propertyValues, options = {}) {
  const key = property.key;
  const value = property.value;
  const operator = property.operator || "exact";
  const parsingPolicy = options.semverParsingPolicy ?? "strict";
  const hasProperty = Object.prototype.hasOwnProperty.call(propertyValues, key);
  if (hasProperty) {
    if (operator === "is_not_set")
      return false;
    else if (operator === "is_set")
      return true;
  } else
    throw new InconclusiveMatchError(`Property ${key} not found in propertyValues`);
  const overrideValue = propertyValues[key];
  if (overrideValue === undefined) {
    options.warnFunction?.(`Property ${key} cannot have a value of undefined with the ${operator} operator`);
    return operator === "is_not";
  }
  if (overrideValue === null && !NULL_VALUES_ALLOWED_OPERATORS.includes(operator) && operator !== "exact" && operator !== "is_not") {
    options.warnFunction?.(`Property ${key} cannot have a value of null with the ${operator} operator`);
    return false;
  }
  const computeExactMatch = (target, actual) => {
    if (options.propertyMatchingVersion !== 2 && isTruthyOrFalsyPropertyValue(target) || Array.isArray(target) && target.length === 0) {
      assertJsonRepresentable(actual);
      return isTruthyPropertyValue(target) === isTruthyPropertyValue(actual);
    }
    if (options.propertyMatchingVersion === 2 && typeof actual == "number" && isTruthyOrFalsyPropertyValue(target)) {
      assertJsonRepresentable(actual);
      return false;
    }
    if (Array.isArray(target)) {
      const actualString = exactMatchString(actual).toLowerCase();
      return target.some((item) => exactMatchString(item).toLowerCase() === actualString);
    }
    return exactMatchString(target).toLowerCase() === exactMatchString(actual).toLowerCase();
  };
  const compare = (lhs, rhs, comparisonOperator) => {
    if (comparisonOperator === "gt")
      return lhs > rhs;
    if (comparisonOperator === "gte")
      return lhs >= rhs;
    if (comparisonOperator === "lt")
      return lhs < rhs;
    if (comparisonOperator === "lte")
      return lhs <= rhs;
    throw new Error(`Invalid operator: ${comparisonOperator}`);
  };
  switch (operator) {
    case "exact":
      return computeExactMatch(value, overrideValue);
    case "is_not":
      return !computeExactMatch(value, overrideValue);
    case "is_set":
      return true;
    case "icontains":
      return asciiLowercase(overrideValue).includes(asciiLowercase(value));
    case "not_icontains":
      return !asciiLowercase(overrideValue).includes(asciiLowercase(value));
    case "starts_with":
      return asciiLowercase(overrideValue).startsWith(asciiLowercase(value));
    case "not_starts_with":
      return !asciiLowercase(overrideValue).startsWith(asciiLowercase(value));
    case "ends_with":
      return asciiLowercase(overrideValue).endsWith(asciiLowercase(value));
    case "not_ends_with":
      return !asciiLowercase(overrideValue).endsWith(asciiLowercase(value));
    case "regex":
      return isValidRegex(String(value)) && String(overrideValue).match(String(value)) !== null;
    case "not_regex":
      return isValidRegex(String(value)) && String(overrideValue).match(String(value)) === null;
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const parsedValue = typeof value == "number" ? value : parseFloat(String(value));
      const parsedOverride = typeof overrideValue == "number" ? overrideValue : overrideValue != null ? parseFloat(String(overrideValue)) : 0 / 0;
      if (Number.isFinite(parsedValue) && Number.isFinite(parsedOverride))
        return compare(parsedOverride, parsedValue, operator);
      return compare(String(overrideValue), String(value), operator);
    }
    case "is_date_after":
    case "is_date_before": {
      if (typeof value == "boolean")
        throw new InconclusiveMatchError("Date operations cannot be performed on boolean values");
      let parsedDate = relativeDateParseForFeatureFlagMatching(String(value));
      if (parsedDate == null)
        parsedDate = convertToDateTime(value);
      const overrideDate = convertToDateTime(overrideValue);
      return operator === "is_date_before" ? overrideDate < parsedDate : overrideDate > parsedDate;
    }
    case "semver_eq":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) === 0;
    case "semver_neq":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) !== 0;
    case "semver_gt":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) > 0;
    case "semver_gte":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) >= 0;
    case "semver_lt":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) < 0;
    case "semver_lte":
      return compareSemverTuples(parseFeatureFlagSemver(String(overrideValue), parsingPolicy), parseFeatureFlagSemver(String(value), parsingPolicy)) <= 0;
    case "semver_tilde": {
      const overrideParsed = parseFeatureFlagSemver(String(overrideValue), parsingPolicy);
      const { lower, upper } = computeTildeBounds(String(value), parsingPolicy);
      return compareSemverTuples(overrideParsed, lower) >= 0 && compareSemverTuples(overrideParsed, upper) < 0;
    }
    case "semver_caret": {
      const overrideParsed = parseFeatureFlagSemver(String(overrideValue), parsingPolicy);
      const { lower, upper } = computeCaretBounds(String(value), parsingPolicy);
      return compareSemverTuples(overrideParsed, lower) >= 0 && compareSemverTuples(overrideParsed, upper) < 0;
    }
    case "semver_wildcard": {
      const overrideParsed = parseFeatureFlagSemver(String(overrideValue), parsingPolicy);
      const { lower, upper } = computeWildcardBounds(String(value), parsingPolicy);
      return compareSemverTuples(overrideParsed, lower) >= 0 && compareSemverTuples(overrideParsed, upper) < 0;
    }
    default:
      throw new InconclusiveMatchError(`Unknown operator: ${operator}`);
  }
}
async function hashSHA1(text) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle)
    throw new Error("SubtleCrypto API not available");
  const hashBuffer = await subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hashBuffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function getFeatureFlagHash(key, bucketingValue, salt = "") {
  const hashString = await hashSHA1(`${key}.${bucketingValue}${salt}`);
  return parseInt(hashString.slice(0, 15), 16) / LONG_SCALE;
}
function getFeatureFlagVariantLookupTable(variants) {
  const table = [];
  let valueMin = 0;
  for (const variant of variants) {
    const valueMax = valueMin + variant.rollout_percentage / 100;
    table.push({
      valueMin,
      valueMax,
      key: variant.key
    });
    valueMin = valueMax;
  }
  return table;
}
async function getFeatureFlagVariant(key, bucketingValue, variants) {
  const hashValue = await getFeatureFlagHash(key, bucketingValue, "variant");
  return getFeatureFlagVariantLookupTable(variants).find((variant) => hashValue >= variant.valueMin && hashValue < variant.valueMax)?.key;
}
function resolveFeatureFlagPayload(payloads, flagValue) {
  if (flagValue === false || flagValue == null || !payloads)
    return null;
  const payloadKey = typeof flagValue == "boolean" ? flagValue.toString() : flagValue;
  const payload = payloads[payloadKey] || null;
  return payload == null ? null : parsePayload(payload);
}
var NULL_VALUES_ALLOWED_OPERATORS, LONG_SCALE = 1152921504606847000, InconclusiveMatchError;
var init_featureFlagLocalEvaluation = __esm(() => {
  init_featureFlagUtils();
  NULL_VALUES_ALLOWED_OPERATORS = [
    "is_not",
    "is_set"
  ];
  InconclusiveMatchError = class InconclusiveMatchError extends Error {
    constructor(message) {
      super(message);
      this.name = this.constructor.name;
      Object.setPrototypeOf(this, InconclusiveMatchError.prototype);
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/otlp-any-value.mjs
function newState() {
  return {
    ancestors: new WeakSet,
    remainingNodes: MAX_JSON_SAFE_VALUE_NODES
  };
}
function toOtlpKeyValueList(attrs, logger) {
  try {
    return encodeKeyValueList(attrs, logger, newState(), 0);
  } catch {
    return [];
  }
}
function encodeBigInt(value, logger) {
  const decimal = value.toString();
  const limit = BigInt(INT64_RANGE_LIMIT_DECIMAL);
  if (value >= limit || value < -limit) {
    logger?.debug(`Attribute ${decimal} is outside the int64 range; encoding it as a string`);
    return {
      stringValue: decimal
    };
  }
  return {
    intValue: decimal
  };
}
function encodeAnyValue(value, logger, state, depth) {
  if (state.remainingNodes <= 0)
    return {
      stringValue: TRUNCATED_VALUE
    };
  state.remainingNodes--;
  if (isBoolean(value))
    return {
      boolValue: value
    };
  if (typeof value == "bigint")
    return encodeBigInt(value, logger);
  if (typeof value == "number") {
    if (!Number.isFinite(value))
      return {
        stringValue: String(value)
      };
    if (Number.isInteger(value)) {
      if (Number.isSafeInteger(value))
        return {
          intValue: String(value)
        };
      if ("u" < typeof BigInt)
        return {
          stringValue: String(value)
        };
      const decimal = BigInt(value).toString();
      if (value >= INT64_RANGE_LIMIT || value < -INT64_RANGE_LIMIT) {
        logger?.debug(`Attribute ${decimal} is outside the int64 range; encoding it as a string`);
        return {
          stringValue: decimal
        };
      }
      return {
        intValue: decimal
      };
    }
    return {
      doubleValue: value
    };
  }
  if (typeof value == "string")
    return {
      stringValue: sanitizeString(value)
    };
  if (typeof value == "function")
    return {
      stringValue: FUNCTION_VALUE
    };
  if (typeof value == "symbol")
    return {
      stringValue: String(value)
    };
  if (typeof value == "object" && value !== null) {
    if (state.ancestors.has(value))
      return {
        stringValue: CIRCULAR_VALUE
      };
    if (depth >= MAX_JSON_SAFE_VALUE_DEPTH)
      return {
        stringValue: TRUNCATED_VALUE
      };
    if (value instanceof Date) {
      const time = value.getTime();
      const iso = Number.isFinite(time) ? value.toISOString() : String(value);
      return {
        stringValue: typeof iso == "string" ? sanitizeString(iso) : String(iso)
      };
    }
    state.ancestors.add(value);
    try {
      try {
        const toJSON = value.toJSON;
        if (typeof toJSON == "function")
          return encodeAnyValue(toJSON.call(value), logger, state, depth + 1);
      } catch {}
      if (isArray(value))
        return {
          arrayValue: {
            values: encodeArrayValues(value, logger, state, depth + 1)
          }
        };
      return {
        kvlistValue: {
          values: encodeKeyValueList(value, logger, state, depth + 1)
        }
      };
    } finally {
      state.ancestors.delete(value);
    }
  }
  return {
    stringValue: sanitizeString(String(value))
  };
}
function encodeArrayValues(values, logger, state, depth) {
  const result = [];
  const itemCount = Math.min(values.length, MAX_JSON_SAFE_VALUE_ITEMS);
  let index = 0;
  for (;index < itemCount && state.remainingNodes > 0; index++)
    try {
      const element = index in values ? values[index] : undefined;
      if (isNullish(element))
        continue;
      result.push(encodeAnyValue(element, logger, state, depth));
    } catch {
      result.push({
        stringValue: UNSERIALIZABLE_VALUE
      });
    }
  if (values.length > index)
    result.push({
      stringValue: TRUNCATED_VALUE
    });
  return result;
}
function encodeKeyValueList(attrs, logger, state, depth) {
  const result = [];
  for (const key in attrs)
    if (propertyIsEnumerable.call(attrs, key)) {
      if (!key) {
        logger?.debug("Dropping an attribute with an empty key");
        continue;
      }
      if (result.length >= MAX_JSON_SAFE_VALUE_ITEMS || state.remainingNodes <= 0) {
        logger?.debug("Attributes truncated: the value exceeds the OTLP encoder budget");
        break;
      }
      try {
        const value = attrs[key];
        if (isNull(value) || isUndefined(value))
          continue;
        result.push({
          key: sanitizeString(key),
          value: encodeAnyValue(value, logger, state, depth)
        });
      } catch {
        result.push({
          key: sanitizeString(key),
          value: {
            stringValue: UNSERIALIZABLE_VALUE
          }
        });
      }
    }
  return result;
}
var INT64_RANGE_LIMIT = 9223372036854776000, INT64_RANGE_LIMIT_DECIMAL = "9223372036854775808", propertyIsEnumerable;
var init_otlp_any_value = __esm(() => {
  init_type_utils();
  init_json_utils();
  propertyIsEnumerable = Object.prototype.propertyIsEnumerable;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/otlp-resource.mjs
function buildOtlpResourceAttributes(config, sdkName, sdkVersion) {
  return {
    ...assignUserAttributes({}, config.resourceAttributes),
    "service.name": config.serviceName || "unknown_service",
    ...config.environment && {
      "deployment.environment": config.environment
    },
    ...config.serviceVersion && {
      "service.version": config.serviceVersion
    },
    "telemetry.sdk.name": sdkName,
    "telemetry.sdk.version": sdkVersion
  };
}
function toOtlpResourceKeyValueList(attributes, logger) {
  const user = assignUserAttributes({}, attributes);
  const sdk = {};
  for (const key of SDK_RESOURCE_KEYS)
    if (Object.prototype.hasOwnProperty.call(user, key)) {
      sdk[key] = user[key];
      delete user[key];
    }
  return [
    ...toOtlpKeyValueList(user, logger),
    ...toOtlpKeyValueList(sdk, logger)
  ];
}
function normalizeOsName(name) {
  if (!name)
    return;
  return Object.prototype.hasOwnProperty.call(OS_NAMES, name) ? OS_NAMES[name] : name;
}
function osResourceAttributes(name, version) {
  const osName = normalizeOsName(name);
  return {
    ...osName ? {
      "os.name": osName
    } : {},
    ...version ? {
      "os.version": version
    } : {}
  };
}
var SDK_RESOURCE_KEYS, OS_NAMES;
var init_otlp_resource = __esm(() => {
  init_json_utils();
  init_otlp_any_value();
  SDK_RESOURCE_KEYS = [
    "service.name",
    "deployment.environment",
    "service.version",
    "telemetry.sdk.name",
    "telemetry.sdk.version"
  ];
  OS_NAMES = {
    darwin: "macOS",
    win32: "Windows",
    cygwin: "Windows",
    linux: "Linux",
    android: "Android",
    freebsd: "FreeBSD",
    openbsd: "OpenBSD",
    netbsd: "NetBSD",
    sunos: "SunOS",
    aix: "AIX",
    haiku: "Haiku",
    "Mac OS X": "macOS"
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/logs/logs-utils.mjs
var OTLP_SEVERITY_MAP, DEFAULT_OTLP_SEVERITY;
var init_logs_utils = __esm(() => {
  init_utils();
  init_json_utils();
  init_otlp_any_value();
  init_otlp_resource();
  OTLP_SEVERITY_MAP = {
    trace: {
      text: "TRACE",
      number: 1
    },
    debug: {
      text: "DEBUG",
      number: 5
    },
    info: {
      text: "INFO",
      number: 9
    },
    warn: {
      text: "WARN",
      number: 13
    },
    error: {
      text: "ERROR",
      number: 17
    },
    fatal: {
      text: "FATAL",
      number: 21
    }
  };
  DEFAULT_OTLP_SEVERITY = OTLP_SEVERITY_MAP.info;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/flush-timer.mjs
class FlushTimer {
  constructor(_onFire) {
    this._onFire = _onFire;
    this._firesAt = 0;
  }
  get pending() {
    return !!this._timer;
  }
  arm(delayMs) {
    this.clear();
    this._firesAt = Date.now() + delayMs;
    this._timer = safeSetTimeout(() => {
      this._timer = undefined;
      this._onFire();
    }, delayMs);
  }
  armNoEarlierThan(delayMs) {
    if (this._timer && Date.now() + delayMs <= this._firesAt)
      return;
    this.arm(delayMs);
  }
  clear() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = undefined;
    }
  }
}
var init_flush_timer = __esm(() => {
  init_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/utils/backoff.mjs
function drawJitter() {
  return 1 - JITTER + Math.random() * JITTER * 2;
}
function backoffDelayMs(baseMs, failures, jitter, maxMs) {
  const exponent = Math.min(Math.max(0, failures - 1), MAX_FLUSH_BACKOFF_EXPONENT);
  const delay = baseMs * 2 ** exponent;
  const capped = maxMs === undefined ? delay : Math.min(delay, Math.max(maxMs, baseMs));
  return Math.round(capped * jitter);
}
var MAX_FLUSH_BACKOFF_EXPONENT = 6, MAX_FLUSH_BACKOFF_MS = 30000, JITTER = 0.25, NO_JITTER = 1;
var init_backoff = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/logs/index.mjs
var init_logs = __esm(() => {
  init_logs_utils();
  init_types();
  init_utils();
  init_flush_timer();
  init_retry_after();
  init_backoff();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/metrics/metrics-utils.mjs
function msToUnixNano(ms) {
  return String(ms) + "000000";
}
function seriesKey(type, name, unit, attributes) {
  let attrsKey = "";
  if (attributes) {
    const keys = Object.keys(attributes).sort();
    attrsKey = keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(attributes[k])}`).join(",");
  }
  return `${type}\x00${name}\x00${unit ?? ""}\x00${attrsKey}`;
}
function bucketIndexFor(value, bounds) {
  for (let i = 0;i < bounds.length; i++)
    if (value <= bounds[i])
      return i;
  return bounds.length;
}
function buildMetricsResourceAttributes(config, scopeName, scopeVersion) {
  return buildOtlpResourceAttributes(config, scopeName, scopeVersion);
}
function buildOtlpMetricsPayload(metrics, resourceAttributes, scopeName, scopeVersion) {
  return {
    resourceMetrics: [
      {
        resource: {
          attributes: toOtlpResourceKeyValueList(resourceAttributes)
        },
        scopeMetrics: [
          {
            scope: {
              name: scopeName,
              version: scopeVersion
            },
            metrics
          }
        ]
      }
    ]
  };
}
var DEFAULT_HISTOGRAM_BOUNDS;
var init_metrics_utils = __esm(() => {
  init_otlp_resource();
  DEFAULT_HISTOGRAM_BOUNDS = [
    0,
    5,
    10,
    25,
    50,
    75,
    100,
    250,
    500,
    750,
    1000,
    2500,
    5000,
    7500,
    1e4
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/metrics/config.mjs
function resolveMetricsConfig(config) {
  const resourceAttributes = config?.resourceAttributes;
  return {
    serviceName: resourceAttributes?.["service.name"] ?? config?.serviceName,
    serviceVersion: resourceAttributes?.["service.version"] ?? config?.serviceVersion,
    environment: resourceAttributes?.["deployment.environment"] ?? config?.environment,
    resourceAttributes,
    beforeSend: config?.beforeSend,
    flushIntervalMs: config?.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS,
    maxSeriesPerFlush: config?.maxSeriesPerFlush ?? DEFAULT_MAX_SERIES_PER_FLUSH
  };
}
var DEFAULT_FLUSH_INTERVAL_MS = 1e4, DEFAULT_MAX_SERIES_PER_FLUSH = 1000;
var init_config = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/metrics/index.mjs
class PostHogMetrics {
  constructor(_instance, _config, _logger) {
    this._instance = _instance;
    this._config = _config;
    this._logger = _logger;
    this._series = new Map;
    this._flushTimer = new FlushTimer(() => this.flush().catch((e) => {
      this._logger.error("Metrics flush failed:", e);
    }));
    this._flushPromise = null;
    this._seriesCapWarned = false;
    this._typeByName = new Map;
    this._typeCollisionWarned = new Set;
    this._retryAfter = new RetryAfterWindow;
    this._consecutiveFlushFailures = 0;
    this._flushJitter = NO_JITTER;
    this._generation = 0;
  }
  count(name, value = 1, options) {
    this._capture({
      name,
      type: "count",
      value,
      unit: options?.unit,
      attributes: options?.attributes
    });
  }
  gauge(name, value, options) {
    this._capture({
      name,
      type: "gauge",
      value,
      unit: options?.unit,
      attributes: options?.attributes
    });
  }
  histogram(name, value, options) {
    this._capture({
      name,
      type: "histogram",
      value,
      unit: options?.unit,
      attributes: options?.attributes
    });
  }
  flush() {
    const prev = this._flushPromise;
    const run = async () => {
      if (prev)
        await prev.catch(() => {});
      await this._doFlush();
    };
    const p = run().finally(() => {
      if (this._flushPromise === p)
        this._flushPromise = null;
    });
    this._flushPromise = p;
    return p;
  }
  drainWindow() {
    if (this._series.size === 0)
      return null;
    const window = this._series;
    this._series = new Map;
    this._seriesCapWarned = false;
    this._typeByName = new Map;
    this._typeCollisionWarned = new Set;
    return this._buildPayload(window);
  }
  reset() {
    this._generation++;
    this._retryAfter.reset();
    this._consecutiveFlushFailures = 0;
    this._flushJitter = NO_JITTER;
    this._flushTimer.clear();
    this._series = new Map;
    this._flushPromise = null;
    this._seriesCapWarned = false;
    this._typeByName = new Map;
    this._typeCollisionWarned = new Set;
  }
  _capture(sample) {
    if (this._instance.isDisabled || this._instance.optedOut)
      return;
    const filtered = this._runBeforeSend(sample);
    if (filtered === null)
      return;
    if (!filtered.name || typeof filtered.name != "string")
      return void this._logger.warn("Dropping metric with empty name");
    if (typeof filtered.value != "number" || !Number.isFinite(filtered.value))
      return void this._logger.warn(`Dropping metric '${filtered.name}': value must be a finite number`);
    if (filtered.type === "count" && filtered.value < 0)
      return void this._logger.warn(`Dropping count '${filtered.name}': counters are monotonic, value must be >= 0`);
    let attributes;
    let key;
    try {
      attributes = filtered.attributes ? {
        ...filtered.attributes
      } : undefined;
      key = seriesKey(filtered.type, filtered.name, filtered.unit, attributes);
    } catch (e) {
      this._logger.warn(`Dropping metric '${filtered.name}': attributes could not be serialized`, e);
      return;
    }
    let state = this._series.get(key);
    if (!state) {
      if (!this._admitNewSeries())
        return;
      state = {
        name: filtered.name,
        type: filtered.type,
        unit: filtered.unit,
        attributes,
        windowStartMs: Date.now()
      };
      this._series.set(key, state);
    }
    const seenType = this._typeByName.get(filtered.name);
    if (seenType === undefined)
      this._typeByName.set(filtered.name, filtered.type);
    else if (seenType !== filtered.type && !this._typeCollisionWarned.has(filtered.name)) {
      this._typeCollisionWarned.add(filtered.name);
      this._logger.warn(`Metric name '${filtered.name}' is already used as a ${seenType}; recording it as a ${filtered.type} too will blend both series in charts. Use a distinct name.`);
    }
    this._fold(state, filtered.value);
    this._armFlushTimer();
  }
  _admitNewSeries() {
    if (this._series.size < this._config.maxSeriesPerFlush)
      return true;
    if (!this._seriesCapWarned) {
      this._seriesCapWarned = true;
      this._logger.warn(`Metric series cap reached (${this._config.maxSeriesPerFlush} per flush window); dropping new series until the next flush. Reduce attribute cardinality.`);
    }
    return false;
  }
  _fold(state, value) {
    switch (state.type) {
      case "count":
        state.total = (state.total ?? 0) + value;
        break;
      case "gauge":
        state.last = value;
        break;
      case "histogram": {
        if (!state.hist)
          state.hist = {
            count: 0,
            sum: 0,
            min: value,
            max: value,
            bucketCounts: new Array(DEFAULT_HISTOGRAM_BOUNDS.length + 1).fill(0)
          };
        const hist = state.hist;
        hist.count += 1;
        hist.sum += value;
        hist.min = Math.min(hist.min, value);
        hist.max = Math.max(hist.max, value);
        hist.bucketCounts[bucketIndexFor(value, DEFAULT_HISTOGRAM_BOUNDS)] += 1;
        break;
      }
    }
  }
  _runBeforeSend(sample) {
    const beforeSend = this._config.beforeSend;
    if (!beforeSend)
      return sample;
    const fns = isArray(beforeSend) ? beforeSend : [
      beforeSend
    ];
    let result = sample;
    for (const fn of fns)
      try {
        const next = fn(result);
        if (!next) {
          this._logger.info("Metric was rejected in beforeSend function");
          return null;
        }
        result = next;
      } catch (e) {
        this._logger.error("Error in beforeSend function for metric:", e);
        return null;
      }
    return result;
  }
  _armFlushTimer() {
    if (this._flushTimer.pending)
      return;
    this._flushTimer.arm(this._nextFlushDelay());
  }
  _nextFlushDelay() {
    return Math.max(backoffDelayMs(this._config.flushIntervalMs, this._consecutiveFlushFailures, this._flushJitter, MAX_FLUSH_BACKOFF_MS), this._retryAfter.remainingMs());
  }
  async _doFlush() {
    this._flushTimer.clear();
    if (this._series.size === 0)
      return;
    const window = this._series;
    this._series = new Map;
    this._seriesCapWarned = false;
    this._typeByName = new Map;
    this._typeCollisionWarned = new Set;
    const generation = this._generation;
    const outcome = await this._instance._sendMetricsBatch(this._buildPayload(window));
    if (generation !== this._generation)
      return;
    this._retryAfter.record(outcome);
    if (outcome.kind === "retry-later") {
      this._consecutiveFlushFailures++;
      this._flushJitter = drawJitter();
    } else {
      this._consecutiveFlushFailures = 0;
      this._flushJitter = NO_JITTER;
    }
    if (this._flushTimer.pending)
      this._flushTimer.arm(this._nextFlushDelay());
    switch (outcome.kind) {
      case "ok":
        return;
      case "retry-later":
        this._mergeWindowBack(window);
        this._flushTimer.armNoEarlierThan(this._nextFlushDelay());
        return;
      case "too-large":
        this._logger.warn("Metrics batch exceeded the server size limit and was dropped");
        return;
      case "fatal":
        this._logger.error("Failed to send metrics batch:", outcome.error);
        return;
    }
  }
  _buildPayload(window) {
    return buildOtlpMetricsPayload(this._buildMetrics(window), buildMetricsResourceAttributes(this._config, this._instance.getLibraryId(), this._instance.getLibraryVersion()), this._instance.getLibraryId(), this._instance.getLibraryVersion());
  }
  _buildMetrics(window) {
    const nowNano = msToUnixNano(Date.now());
    const byMetric = new Map;
    for (const state of window.values()) {
      const metricKey = seriesKey(state.type, state.name, state.unit, undefined);
      let metric = byMetric.get(metricKey);
      if (!metric) {
        metric = {
          name: state.name,
          ...state.unit && {
            unit: state.unit
          }
        };
        if (state.type === "count")
          metric.sum = {
            aggregationTemporality: OTLP_TEMPORALITY_DELTA,
            isMonotonic: true,
            dataPoints: []
          };
        else if (state.type === "gauge")
          metric.gauge = {
            dataPoints: []
          };
        else
          metric.histogram = {
            aggregationTemporality: OTLP_TEMPORALITY_DELTA,
            dataPoints: []
          };
        byMetric.set(metricKey, metric);
      }
      const attributes = toOtlpKeyValueList(state.attributes ?? {}, this._logger);
      const startNano = msToUnixNano(state.windowStartMs);
      if (state.type === "count") {
        const dp = {
          attributes,
          startTimeUnixNano: startNano,
          timeUnixNano: nowNano,
          asDouble: state.total ?? 0
        };
        metric.sum.dataPoints.push(dp);
      } else if (state.type === "gauge") {
        const dp = {
          attributes,
          timeUnixNano: nowNano,
          asDouble: state.last ?? 0
        };
        metric.gauge.dataPoints.push(dp);
      } else if (state.hist) {
        const dp = {
          attributes,
          startTimeUnixNano: startNano,
          timeUnixNano: nowNano,
          count: state.hist.count,
          sum: state.hist.sum,
          min: state.hist.min,
          max: state.hist.max,
          bucketCounts: state.hist.bucketCounts,
          explicitBounds: DEFAULT_HISTOGRAM_BOUNDS
        };
        metric.histogram.dataPoints.push(dp);
      }
    }
    return Array.from(byMetric.values());
  }
  _mergeWindowBack(window) {
    for (const [key, old] of window) {
      const current = this._series.get(key);
      if (!current) {
        if (this._admitNewSeries())
          this._series.set(key, old);
        continue;
      }
      current.windowStartMs = Math.min(current.windowStartMs, old.windowStartMs);
      switch (current.type) {
        case "count":
          current.total = (current.total ?? 0) + (old.total ?? 0);
          break;
        case "gauge":
          break;
        case "histogram":
          if (old.hist)
            if (current.hist) {
              current.hist.count += old.hist.count;
              current.hist.sum += old.hist.sum;
              current.hist.min = Math.min(current.hist.min, old.hist.min);
              current.hist.max = Math.max(current.hist.max, old.hist.max);
              for (let i = 0;i < current.hist.bucketCounts.length; i++)
                current.hist.bucketCounts[i] += old.hist.bucketCounts[i];
            } else
              current.hist = old.hist;
          break;
      }
    }
  }
}
var OTLP_TEMPORALITY_DELTA = 1;
var init_metrics = __esm(() => {
  init_utils();
  init_flush_timer();
  init_retry_after();
  init_backoff();
  init_otlp_any_value();
  init_metrics_utils();
  init_config();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/ids.mjs
function getRandomBytes(byteLength) {
  const bytes = new Uint8Array(byteLength);
  const cryptoLike = globalThis.crypto;
  if (cryptoLike && typeof cryptoLike.getRandomValues == "function")
    try {
      cryptoLike.getRandomValues(bytes);
      return bytes;
    } catch {}
  for (let i = 0;i < byteLength; i++)
    bytes[i] = Math.floor(256 * Math.random());
  return bytes;
}
function bytesToHex(bytes) {
  let hex = "";
  for (let i = 0;i < bytes.length; i++)
    hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}
function randomHexId(byteLength) {
  const hex = bytesToHex(getRandomBytes(byteLength));
  return /[^0]/.test(hex) ? hex : hex.slice(0, -1) + "1";
}
function newTraceId() {
  return randomHexId(TRACE_ID_BYTES);
}
function newSpanId() {
  return randomHexId(SPAN_ID_BYTES);
}
function isValidHexId(value, length, invalid) {
  return typeof value == "string" && value.length === length && value !== invalid && HEX_RE.test(value);
}
function isValidTraceId(value) {
  return isValidHexId(value, TRACE_ID_HEX, INVALID_TRACE_ID);
}
function isValidSpanId(value) {
  return isValidHexId(value, SPAN_ID_HEX, INVALID_SPAN_ID);
}
var TRACE_ID_BYTES = 16, SPAN_ID_BYTES = 8, TRACE_ID_HEX, SPAN_ID_HEX, INVALID_TRACE_ID, INVALID_SPAN_ID, HEX_RE;
var init_ids = __esm(() => {
  TRACE_ID_HEX = 2 * TRACE_ID_BYTES;
  SPAN_ID_HEX = 2 * SPAN_ID_BYTES;
  INVALID_TRACE_ID = "0".repeat(TRACE_ID_HEX);
  INVALID_SPAN_ID = "0".repeat(SPAN_ID_HEX);
  HEX_RE = /^[0-9a-f]+$/;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/traceparent.mjs
function parseTraceparent(value) {
  const fields = matchTraceparent(value);
  return fields && {
    traceId: fields.traceId,
    spanId: fields.spanId,
    flags: definedFlags(fields.flags)
  };
}
function definedFlags(flags) {
  return 1 & parseInt(flags, 16) ? TRACE_FLAGS_SAMPLED : TRACE_FLAGS_UNSAMPLED;
}
function matchTraceparent(value) {
  if (typeof value != "string")
    return;
  const match = TRACEPARENT_RE.exec(value.trim());
  if (!match)
    return;
  const [, version, traceId, spanId, flags, trailing] = match;
  if (version === "ff")
    return;
  if (version === "00" && trailing)
    return;
  if (!isValidTraceId(traceId) || !isValidSpanId(spanId))
    return;
  return {
    version,
    traceId,
    spanId,
    flags
  };
}
function normalizeTraceparent(value) {
  return matchTraceparent(value) && value.trim();
}
function traceparentHeader(value) {
  return Array.isArray(value) && value.length === 1 ? value[0] : value;
}
function formatTraceparent(traceId, spanId, flags = TRACE_FLAGS_SAMPLED) {
  return `00-${traceId}-${spanId}-${flags}`;
}
function sanitizeTracestate(value) {
  if (typeof value != "string")
    return;
  const trimmed = value.trim();
  if (!trimmed)
    return;
  if (/[^\x20-\x7e\t]/.test(trimmed))
    return;
  const members = trimmed.split(",");
  if (members.length > TRACESTATE_MAX_MEMBERS)
    return;
  for (const member of members)
    if (member.trim() && !member.includes("="))
      return;
  if (trimmed.length <= TRACESTATE_MAX_LENGTH)
    return trimmed;
  return trimToLength(members);
}
function trimToLength(members) {
  const kept = [
    ...members
  ];
  const joinedLength = () => kept.reduce((total, member) => total + member.length, 0) + kept.length - 1;
  for (let index = kept.length - 1;index >= 0 && joinedLength() > TRACESTATE_MAX_LENGTH; index--)
    if (kept[index].length > TRACESTATE_LARGE_MEMBER_LENGTH)
      kept.splice(index, 1);
  while (kept.length && joinedLength() > TRACESTATE_MAX_LENGTH)
    kept.pop();
  return kept.length ? kept.join(",") : undefined;
}
var TRACEPARENT_RE, TRACE_FLAGS_SAMPLED = "01", TRACE_FLAGS_UNSAMPLED = "00", TRACESTATE_MAX_MEMBERS = 32, TRACESTATE_MAX_LENGTH = 512, TRACESTATE_LARGE_MEMBER_LENGTH = 128;
var init_traceparent = __esm(() => {
  init_ids();
  TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(-.*)?$/;
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/sanitize.mjs
function sanitizeName(name, label, maxLength, logger) {
  if (typeof name == "string" && name.trim())
    return name.length > maxLength ? name.slice(0, maxLength) : name;
  logger?.debug(`${label} must be a non-empty string; using "${FALLBACK_SPAN_NAME}"`);
  return FALLBACK_SPAN_NAME;
}
function toEpochMs(value) {
  if (value == null)
    return;
  let ms = value;
  if (value instanceof Date)
    try {
      ms = value.getTime();
    } catch {
      return;
    }
  if (typeof ms != "number" || !Number.isFinite(ms))
    return;
  if (ms < MIN_TIMESTAMP_MS || ms > MAX_TIMESTAMP_MS)
    return;
  return ms;
}
function resolveStartTime(value, now, logger) {
  const supplied = toEpochMs(value);
  if (supplied === undefined) {
    if (value !== undefined)
      logger?.debug("Span startTime is out of range or not a valid time; using the current time");
    return now;
  }
  if (now - supplied > DEEP_BACKDATE_WARNING_MS)
    logger?.debug("Span startTime is more than 24 hours in the past; the server will clamp it to receive time and keep the original in $originalTimestamp");
  else if (supplied > now)
    logger?.debug("Span startTime is in the future; the span may export with a zero duration");
  return supplied;
}
function clampEndTime(endTime, startTime) {
  return endTime < startTime ? startTime : endTime;
}
function resolveSuppliedTime(value, derived, label, logger) {
  const supplied = toEpochMs(value);
  if (supplied === undefined) {
    if (value !== undefined)
      logger?.debug(`Span ${label} is out of range or not a valid time; using the derived time`);
    return derived;
  }
  return supplied;
}
var FALLBACK_SPAN_NAME = "unknown", MAX_TIMESTAMP_MS = 9223372036854, MIN_TIMESTAMP_MS = 0, DEEP_BACKDATE_WARNING_MS = 86400000;
var init_sanitize = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/span.mjs
function monotonicNow() {
  const perf = globalThis.performance;
  return typeof perf?.now == "function" ? perf.now() : undefined;
}

class PostHogSpan {
  constructor(init, _onEnd, _logger) {
    this._onEnd = _onEnd;
    this._logger = _logger;
    this._events = [];
    this._ended = false;
    this._userAttributeCount = 0;
    this._userEventCount = 0;
    this._droppedAttributes = 0;
    this._droppedEvents = 0;
    this._traceId = init.traceId;
    this._spanId = init.spanId;
    this._parentSpanId = init.parentSpanId;
    this._traceState = init.traceState;
    this._traceFlags = init.traceFlags ?? TRACE_FLAGS_SAMPLED;
    this._parentIsRemote = init.parentIsRemote ?? false;
    this._name = init.name;
    this._kind = init.kind;
    this._autoKeys = new Set(init.autoAttributeKeys);
    this._maxAttributes = init.maxAttributes;
    this._maxEvents = init.maxEvents;
    this._maxAttributesPerEvent = init.maxAttributesPerEvent;
    this._maxAttributeValueLength = init.maxAttributeValueLength;
    this._attributes = Object.create(null);
    for (const key of Object.keys(init.attributes))
      this._writeAttribute(key, init.attributes[key]);
    this._startMono = init.backdated ? undefined : monotonicNow();
    this._startTime = init.clockAnchor && this._startMono !== undefined ? init.clockAnchor.wall + (this._startMono - init.clockAnchor.mono) : init.startTime;
    if (this._startMono !== undefined)
      this._clockAnchor = init.clockAnchor ?? {
        wall: this._startTime,
        mono: this._startMono
      };
  }
  _now() {
    if (this._startMono !== undefined) {
      const mono = monotonicNow();
      if (mono !== undefined)
        return this._startTime + Math.max(0, mono - this._startMono);
    }
    return Date.now();
  }
  _mutable(operation) {
    if (this._ended) {
      this._logger?.debug(`Ignoring ${operation} on a span that has already ended`);
      return false;
    }
    return true;
  }
  _writeAttribute(key, value) {
    if (isNullish(value)) {
      if (key in this._attributes && !this._autoKeys.has(key))
        this._userAttributeCount--;
      delete this._attributes[key];
      return;
    }
    if (!this._autoKeys.has(key) && !(key in this._attributes)) {
      if (this._userAttributeCount >= this._maxAttributes)
        return void this._droppedAttributes++;
      this._userAttributeCount++;
    }
    this._attributes[key] = truncateAttributeValue(value, this._maxAttributeValueLength);
  }
  setAttribute(key, value) {
    if (this._mutable("setAttribute"))
      this._writeAttribute(key, value);
    return this;
  }
  setAttributes(attributes) {
    if (this._mutable("setAttributes")) {
      const safe = assignUserAttributes({}, attributes);
      for (const key of Object.keys(safe))
        this._writeAttribute(key, safe[key]);
    }
    return this;
  }
  addEvent(name, attributes, timestamp) {
    if (this._mutable("addEvent")) {
      if (this._userEventCount >= this._maxEvents) {
        this._droppedEvents++;
        return this;
      }
      this._userEventCount++;
      const bounded = attributes && boundAttributes(attributes, this._maxAttributesPerEvent, this._maxAttributeValueLength);
      this._events.push({
        name: sanitizeName(name, "Span event name", this._maxAttributeValueLength, this._logger),
        timestamp: resolveSuppliedTime(timestamp, this._now(), "event timestamp", this._logger),
        ...bounded && {
          attributes: bounded.attributes,
          ...bounded.dropped && {
            droppedAttributesCount: bounded.dropped
          }
        }
      });
    }
    return this;
  }
  setStatus(status, message) {
    if (this._mutable("setStatus")) {
      if (status !== "ok" && status !== "error") {
        this._logger?.debug(`Ignoring unknown span status "${String(status)}"; expected "ok" or "error"`);
        return this;
      }
      this._status = {
        code: status,
        ...message && {
          message: truncateString(message, this._maxAttributeValueLength)
        }
      };
    }
    return this;
  }
  get statusIsExplicitlyOk() {
    return this._status?.code === "ok";
  }
  recordException(error) {
    if (!this._mutable("recordException"))
      return this;
    const { type, message, stack } = describeError(error);
    this.addEvent(EXCEPTION_EVENT_NAME, {
      "exception.type": type,
      "exception.message": message,
      ...stack && {
        "exception.stacktrace": stack
      }
    });
    return this.setStatus("error", message);
  }
  updateName(name) {
    if (this._mutable("updateName"))
      this._name = sanitizeName(name, "Span name", this._maxAttributeValueLength, this._logger);
    return this;
  }
  traceparent() {
    return formatTraceparent(this._traceId, this._spanId, this._traceFlags);
  }
  tracestate() {
    return this._traceState ?? null;
  }
  childContext() {
    return {
      traceId: this._traceId,
      parentSpanId: this._spanId,
      traceState: this._traceState,
      traceFlags: this._traceFlags,
      clockAnchor: this._clockAnchor
    };
  }
  end(endTime) {
    if (this._ended)
      return void this._logger?.debug("Ignoring end() on a span that has already ended");
    this._ended = true;
    const derived = this._now();
    const resolved = resolveSuppliedTime(endTime, derived, "end time", this._logger);
    this._onEnd({
      traceId: this._traceId,
      spanId: this._spanId,
      ...this._parentSpanId && {
        parentSpanId: this._parentSpanId
      },
      ...this._traceState && {
        traceState: this._traceState
      },
      traceFlags: this._traceFlags,
      parentIsRemote: this._parentIsRemote,
      name: this._name,
      kind: this._kind,
      ...this._status && {
        status: this._status
      },
      attributes: {
        ...this._attributes
      },
      events: this._events,
      startTime: this._startTime,
      endTime: clampEndTime(resolved, this._startTime),
      ...this._droppedAttributes && {
        droppedAttributesCount: this._droppedAttributes
      },
      ...this._droppedEvents && {
        droppedEventsCount: this._droppedEvents
      }
    }, this._autoKeys);
  }
}
function safeString(value) {
  try {
    return typeof value == "string" ? value : String(value);
  } catch {
    return UNSERIALIZABLE_VALUE;
  }
}
function nonNegativeCount(value) {
  if (typeof value != "number" || !Number.isFinite(value) || value <= 0)
    return 0;
  return Math.min(Math.floor(value), MAX_UINT32);
}
function orderedKeys(attributes, keysBeforeHook) {
  if (!keysBeforeHook.length)
    return Object.keys(attributes);
  const beforeHook = keysBeforeHook.filter((key) => Object.prototype.propertyIsEnumerable.call(attributes, key));
  const seen = new Set(beforeHook);
  return [
    ...beforeHook,
    ...Object.keys(attributes).filter((key) => !seen.has(key))
  ];
}
function applySpanLimits(record, autoKeys, maxAttributes, maxEvents, maxAttributesPerEvent, maxAttributeValueLength, keysBeforeHook = []) {
  let kept = 0;
  let droppedAttributes = 0;
  const attributes = {};
  for (const key of orderedKeys(record.attributes, keysBeforeHook)) {
    const value = record.attributes[key];
    if (!isNullish(value)) {
      if (!autoKeys.has(key)) {
        if (kept >= maxAttributes) {
          droppedAttributes++;
          continue;
        }
        kept++;
      }
      Object.defineProperty(attributes, key, {
        value: truncateAttributeValue(value, maxAttributeValueLength),
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  }
  record.attributes = attributes;
  if (droppedAttributes)
    record.droppedAttributesCount = nonNegativeCount(record.droppedAttributesCount) + droppedAttributes;
  let keptEvents = 0;
  let droppedEvents = 0;
  const events = [];
  for (const event of record.events) {
    if (keptEvents >= maxEvents) {
      droppedEvents++;
      continue;
    }
    keptEvents++;
    if (event.attributes) {
      const bounded = boundAttributes(event.attributes, maxAttributesPerEvent, maxAttributeValueLength);
      event.attributes = bounded.attributes;
      if (bounded.dropped)
        event.droppedAttributesCount = nonNegativeCount(event.droppedAttributesCount) + bounded.dropped;
    }
    events.push(event);
  }
  record.events = events;
  if (droppedEvents)
    record.droppedEventsCount = nonNegativeCount(record.droppedEventsCount) + droppedEvents;
  if (record.status?.message)
    record.status = {
      ...record.status,
      message: truncateString(safeString(record.status.message), maxAttributeValueLength)
    };
}

class NoopSpan {
  setAttribute() {
    return this;
  }
  setAttributes() {
    return this;
  }
  addEvent() {
    return this;
  }
  setStatus() {
    return this;
  }
  recordException() {
    return this;
  }
  updateName() {
    return this;
  }
  traceparent() {
    return null;
  }
  tracestate() {
    return null;
  }
  end() {}
}
function readStack(error) {
  try {
    const stack = error.stack;
    return typeof stack == "string" && stack ? {
      stack
    } : {};
  } catch {
    return {};
  }
}
function inertSpan(options, active) {
  const parent = traceparentHeader(options?.parent) ?? active;
  const inbound = typeof parent == "string" || parent == null ? parent : readHandle(parent, "traceparent");
  const traceparent = normalizeTraceparent(inbound);
  if (!traceparent)
    return NOOP_SPAN;
  const tracestate = typeof parent == "string" || parent == null ? options?.tracestate : readHandle(parent, "tracestate");
  return new PassThroughSpan(traceparent, sanitizeTracestate(tracestate));
}
function readHandle(parent, method) {
  try {
    const fn = parent[method];
    return typeof fn == "function" ? fn.call(parent) : undefined;
  } catch {
    return;
  }
}
function truncateString(value, maxLength) {
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}
function truncateAttributeValue(value, maxLength) {
  return truncateValue(value, maxLength, {
    ancestors: new WeakSet,
    remainingNodes: MAX_JSON_SAFE_VALUE_NODES
  }, 0);
}
function truncateValue(value, maxLength, state, depth) {
  if (value === null || typeof value != "object") {
    if (isNullish(value))
      return value;
    if (state.remainingNodes <= 0)
      return value;
    state.remainingNodes--;
    return typeof value == "string" ? truncateString(value, maxLength) : value;
  }
  if (state.ancestors.has(value))
    return CIRCULAR_VALUE;
  if (state.remainingNodes <= 0 || depth >= MAX_JSON_SAFE_VALUE_DEPTH)
    return value;
  state.remainingNodes--;
  state.ancestors.add(value);
  try {
    if (value instanceof Date)
      return value;
    const resolved = resolveToJson(value);
    if (resolved.selfDescribed)
      return isNullish(resolved.value) ? String(resolved.value) : truncateValue(resolved.value, maxLength, state, depth + 1);
    if (isArray(value)) {
      const walked = Math.min(value.length, MAX_JSON_SAFE_VALUE_ITEMS);
      const boundedItems = [];
      for (let index = 0;index < walked; index++)
        try {
          boundedItems.push(truncateValue(value[index], maxLength, state, depth + 1));
        } catch {
          boundedItems.push(UNSERIALIZABLE_VALUE);
        }
      if (value.length > walked)
        boundedItems.length = value.length;
      return boundedItems;
    }
    const bounded = {};
    let emittable = 0;
    for (const key of Object.keys(value)) {
      if (emittable >= MAX_JSON_SAFE_VALUE_ITEMS)
        break;
      let boundedItem;
      try {
        boundedItem = truncateValue(value[key], maxLength, state, depth + 1);
      } catch {
        boundedItem = UNSERIALIZABLE_VALUE;
      }
      if (key && !isNullish(boundedItem))
        emittable++;
      Object.defineProperty(bounded, key, {
        value: boundedItem,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
    return bounded;
  } catch {
    return value;
  } finally {
    state.ancestors.delete(value);
  }
}
function resolveToJson(value) {
  try {
    const toJSON = value.toJSON;
    if (typeof toJSON == "function")
      return {
        selfDescribed: true,
        value: toJSON.call(value)
      };
  } catch {}
  return {
    selfDescribed: false
  };
}
function boundAttributes(source, max, maxLength) {
  let keys;
  try {
    keys = Object.keys(source);
  } catch {
    return {
      attributes: {},
      dropped: 0
    };
  }
  const attributes = {};
  let kept = 0;
  let dropped = 0;
  for (const key of keys) {
    if (kept >= max) {
      dropped++;
      continue;
    }
    let value;
    try {
      value = truncateAttributeValue(source[key], maxLength);
    } catch {
      value = UNSERIALIZABLE_VALUE;
    }
    if (!isNullish(value)) {
      kept++;
      Object.defineProperty(attributes, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  }
  return {
    attributes,
    dropped
  };
}
function truncateAttributes(attributes, maxLength) {
  for (const key of Object.keys(attributes))
    attributes[key] = truncateAttributeValue(attributes[key], maxLength);
  return attributes;
}
function runWithActiveSpan(contextManager, span, fn) {
  return span === NOOP_SPAN ? fn(span) : contextManager.with(span, () => fn(span));
}
function describeError(error) {
  try {
    const stack = readStack(error);
    if (isError(error))
      return {
        type: error.name || "Error",
        message: error.message || "",
        ...stack
      };
    if (typeof error == "string")
      return {
        type: "string",
        message: error
      };
    if (error && typeof error == "object") {
      const maybe = error;
      if (typeof maybe.message == "string")
        return {
          type: typeof maybe.name == "string" ? maybe.name : "Object",
          message: maybe.message,
          ...stack
        };
    }
    return {
      type: typeof error,
      message: String(error)
    };
  } catch {
    return {
      type: typeof error,
      message: ""
    };
  }
}
var EXCEPTION_EVENT_NAME = "exception", MAX_UINT32 = 4294967295, NOOP_SPAN, PassThroughSpan;
var init_span = __esm(() => {
  init_traceparent();
  init_sanitize();
  init_utils();
  init_json_utils();
  NOOP_SPAN = /* @__PURE__ */ new NoopSpan;
  PassThroughSpan = class PassThroughSpan extends NoopSpan {
    constructor(_traceparent, _tracestate) {
      super(), this._traceparent = _traceparent, this._tracestate = _tracestate;
    }
    traceparent() {
      return this._traceparent;
    }
    tracestate() {
      return this._tracestate ?? null;
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/otlp.mjs
function spanFlags(record) {
  const traceFlags = parseInt(record.traceFlags, 16);
  const w3c = Number.isFinite(traceFlags) ? 255 & traceFlags : TRACE_FLAGS_SAMPLED2;
  return w3c | SPAN_FLAGS_CONTEXT_HAS_IS_REMOTE | (record.parentIsRemote ? SPAN_FLAGS_CONTEXT_IS_REMOTE : 0);
}
function wireString(value) {
  if (typeof value == "string")
    return sanitizeString(value);
  try {
    return sanitizeString(String(value));
  } catch {
    return UNSERIALIZABLE_VALUE;
  }
}
function spanKindToOtlp(kind) {
  if (kind && Object.prototype.hasOwnProperty.call(SPAN_KIND_TO_OTLP, kind))
    return SPAN_KIND_TO_OTLP[kind];
  return SPAN_KIND_TO_OTLP.internal;
}
function msToUnixNanoString(ms) {
  let whole = Math.floor(ms);
  let fractionalNanos = Math.round((ms - whole) * 1e6);
  if (fractionalNanos >= 1e6) {
    whole += 1;
    fractionalNanos = 0;
  }
  return String(whole) + String(fractionalNanos).padStart(6, "0");
}
function toOtlpEvent(event, logger) {
  const encoded = {
    name: wireString(event.name),
    timeUnixNano: msToUnixNanoString(event.timestamp)
  };
  if (event.attributes) {
    const attributes = toOtlpKeyValueList(event.attributes, logger);
    if (attributes.length)
      encoded.attributes = attributes;
  }
  const dropped = nonNegativeCount(event.droppedAttributesCount);
  if (dropped)
    encoded.droppedAttributesCount = dropped;
  return encoded;
}
function buildOtlpSpan(record, logger) {
  const span = {
    traceId: record.traceId,
    spanId: record.spanId,
    name: wireString(record.name),
    kind: spanKindToOtlp(record.kind),
    startTimeUnixNano: msToUnixNanoString(record.startTime),
    endTimeUnixNano: msToUnixNanoString(record.endTime),
    flags: spanFlags(record)
  };
  if (record.parentSpanId)
    span.parentSpanId = record.parentSpanId;
  if (record.traceState)
    span.traceState = wireString(record.traceState);
  const attributes = toOtlpKeyValueList(record.attributes, logger);
  if (attributes.length)
    span.attributes = attributes;
  if (record.events.length)
    span.events = record.events.map((event) => toOtlpEvent(event, logger));
  const droppedAttributes = nonNegativeCount(record.droppedAttributesCount);
  if (droppedAttributes)
    span.droppedAttributesCount = droppedAttributes;
  const droppedEvents = nonNegativeCount(record.droppedEventsCount);
  if (droppedEvents)
    span.droppedEventsCount = droppedEvents;
  if (record.status)
    span.status = {
      code: SPAN_STATUS_TO_OTLP[record.status.code],
      ...record.status.message && {
        message: wireString(record.status.message)
      }
    };
  return span;
}
function buildTracesResourceAttributes(config, sdkName, sdkVersion) {
  return buildOtlpResourceAttributes(config, sdkName, sdkVersion);
}
function buildOtlpTracesPayload(spans, resourceAttributes, scopeName, scopeVersion, logger) {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: toOtlpResourceKeyValueList(resourceAttributes, logger)
        },
        scopeSpans: [
          {
            scope: {
              name: scopeName,
              version: scopeVersion
            },
            spans
          }
        ]
      }
    ]
  };
}
var SPAN_KIND_TO_OTLP, SPAN_STATUS_TO_OTLP, TRACE_FLAGS_SAMPLED2 = 1, SPAN_FLAGS_CONTEXT_HAS_IS_REMOTE = 256, SPAN_FLAGS_CONTEXT_IS_REMOTE = 512;
var init_otlp = __esm(() => {
  init_span();
  init_otlp_any_value();
  init_json_utils();
  init_otlp_resource();
  SPAN_KIND_TO_OTLP = {
    internal: 1,
    server: 2,
    client: 3,
    producer: 4,
    consumer: 5
  };
  SPAN_STATUS_TO_OTLP = {
    ok: 1,
    error: 2
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/index.mjs
function clockNow() {
  return monotonicNow() ?? Date.now();
}
function isOwnSpan(value) {
  try {
    return value instanceof PostHogSpan;
  } catch {
    return false;
  }
}
function remoteContext(header, tracestate) {
  const remote = parseTraceparent(header);
  if (!remote)
    return;
  return {
    traceId: remote.traceId,
    parentSpanId: remote.spanId,
    traceState: sanitizeTracestate(tracestate),
    traceFlags: remote.flags,
    isRemote: true
  };
}
function looksLikeSpan(value) {
  try {
    return typeof value.traceparent == "function";
  } catch {
    return false;
  }
}
function isSpanRecordShape(record) {
  return !!record.attributes && typeof record.attributes == "object" && !Array.isArray(record.attributes) && Array.isArray(record.events) && record.name !== undefined && record.kind !== undefined && record.startTime !== undefined && record.endTime !== undefined;
}
function restoreField(record, field, value) {
  if (record[field] !== value)
    record[field] = value;
}
function withRestoredIdentity(hooked, original) {
  try {
    const descriptors = Object.getOwnPropertyDescriptors(hooked);
    for (const field of [
      "traceId",
      "spanId",
      "parentSpanId",
      "traceState"
    ])
      descriptors[field] = {
        value: original[field],
        enumerable: true,
        writable: true,
        configurable: true
      };
    return Object.create(Object.getPrototypeOf(hooked), descriptors);
  } catch {
    return hooked;
  }
}

class PostHogTraces {
  constructor(_instance, _config, _logger, _getContext, _contextManager, _onSpanQueued) {
    this._instance = _instance;
    this._config = _config;
    this._logger = _logger;
    this._getContext = _getContext;
    this._contextManager = _contextManager;
    this._onSpanQueued = _onSpanQueued;
    this._queue = [];
    this._flushTimer = new FlushTimer(() => this._flushInBackground());
    this._flushPromise = null;
    this._droppedSinceWarning = 0;
    this._lastDropWarningAt = 0;
    this._dropReasons = new Set;
    this._consecutiveFlushFailures = 0;
    this._flushJitter = NO_JITTER;
    this._retryAfter = new RetryAfterWindow;
    this._headBatchFailures = 0;
    this._headBatchSize = 0;
    this._headBatchChargeableAt = 0;
    this._generation = 0;
    this._liveSpans = new Map;
    this._maxExportBatchSize = _config.maxExportBatchSize;
  }
  startSpan(name, options) {
    if (this._instance.isDisabled || this._instance.optedOut)
      return inertSpan(options, this._contextManager.active());
    const explicitParent = traceparentHeader(options?.parent);
    if (explicitParent && typeof explicitParent != "string" && !isOwnSpan(explicitParent)) {
      if (looksLikeSpan(explicitParent)) {
        this._logger.debug("Span parent is not a span from this SDK; returning an inert span");
        return inertSpan(options, this._contextManager.active());
      }
      this._logger.debug("Ignoring an unusable span parent");
    }
    const parent = this._resolveParent(explicitParent, options);
    if (this._liveSpans.size >= this._config.maxLiveSpans)
      this._evictAgedSpans();
    if (this._liveSpans.size >= this._config.maxLiveSpans) {
      this._recordDrop(1, `the live-span limit (${this._config.maxLiveSpans}) was reached — spans are being started and never ended`);
      return inertSpan(options, this._contextManager.active());
    }
    const now = Date.now();
    const startTime = resolveStartTime(options?.startTime, now, this._logger);
    const spanId = newSpanId();
    this._liveSpans.set(spanId, clockNow());
    const autoAttributes = this._autoContextAttributes();
    return new PostHogSpan({
      traceId: parent?.traceId ?? newTraceId(),
      spanId,
      parentSpanId: parent?.parentSpanId,
      traceState: parent?.traceState,
      traceFlags: parent?.traceFlags,
      parentIsRemote: parent?.isRemote,
      name: sanitizeName(name, "Span name", this._config.maxAttributeValueLength, this._logger),
      kind: options?.kind ?? "internal",
      attributes: assignUserAttributes({
        ...autoAttributes
      }, options?.attributes),
      autoAttributeKeys: Object.keys(autoAttributes),
      maxAttributes: this._config.maxAttributesPerSpan,
      maxEvents: this._config.maxEventsPerSpan,
      maxAttributesPerEvent: this._config.maxAttributesPerEvent,
      maxAttributeValueLength: this._config.maxAttributeValueLength,
      startTime,
      backdated: startTime !== now,
      clockAnchor: toEpochMs(options?.startTime) === undefined ? parent?.clockAnchor : undefined
    }, (record, autoKeys) => this._onSpanEnd(record, autoKeys), this._logger);
  }
  withSpan(name, optionsOrFn, maybeFn) {
    const options = typeof optionsOrFn == "function" ? undefined : optionsOrFn;
    const fn = typeof optionsOrFn == "function" ? optionsOrFn : maybeFn;
    const span = this.startSpan(name, options);
    try {
      const result = runWithActiveSpan(this._contextManager, span, fn);
      if (isPromise(result))
        return result.then((value) => {
          span.end();
          return value;
        }, (error) => {
          this._recordCallbackError(span, error);
          span.end();
          throw error;
        });
      span.end();
      return result;
    } catch (error) {
      this._recordCallbackError(span, error);
      span.end();
      throw error;
    }
  }
  getActiveSpan() {
    return this._contextManager.active() ?? null;
  }
  get throttled() {
    return this._retryAfter.isOpen();
  }
  async flush() {
    for (;; ) {
      if (!this._queue.length)
        return;
      const inFlight = this._flushPromise;
      const removed = await (inFlight ?? this._startFlush());
      if (!removed)
        return;
    }
  }
  _startFlush() {
    this._flushTimer.clear();
    const startedAtGeneration = this._generation;
    const promise = Promise.resolve().then(() => startedAtGeneration === this._generation ? this._flushInner() : 0).finally(() => {
      if (this._flushPromise === promise)
        this._flushPromise = null;
      this._armFlushTimerIfQueuedNoEarlierThan();
    });
    this._flushPromise = promise;
    return promise;
  }
  reset() {
    this._flushTimer.clear();
    if (this._queue.length)
      this._logger.critical(`Discarding ${this._queue.length} span(s) that were still queued when tracing was shut down. Raise the shutdown timeout or flush earlier if they matter.`);
    this._queue = [];
    this._liveSpans.clear();
    this._flushPromise = null;
    this._generation++;
    this._maxExportBatchSize = this._config.maxExportBatchSize;
    this._droppedSinceWarning = 0;
    this._dropReasons.clear();
    this._lastDropWarningAt = 0;
    this._consecutiveFlushFailures = 0;
    this._flushJitter = NO_JITTER;
    this._retryAfter.reset();
    this._resetHeadBatchBudget();
  }
  _resetHeadBatchBudget() {
    this._headBatchFailures = 0;
    this._headBatchChargeableAt = 0;
  }
  _resolveParent(explicit, options) {
    if (typeof explicit == "string") {
      const remote = remoteContext(explicit, options?.tracestate);
      if (!remote)
        this._logger.debug("Ignoring malformed traceparent; starting a new trace");
      return remote;
    }
    if (isOwnSpan(explicit))
      return explicit.childContext();
    const active = this._contextManager.active();
    if (isOwnSpan(active))
      return active.childContext();
    if (active instanceof PassThroughSpan)
      return remoteContext(active.traceparent(), active.tracestate() ?? undefined);
  }
  _autoContextAttributes() {
    let context;
    try {
      context = this._getContext();
    } catch (error) {
      this._logger.debug("Failed to read tracing context; span will carry no PostHog attributes", error);
      return {};
    }
    const attributes = {};
    if (context.distinctId)
      attributes.posthogDistinctId = context.distinctId;
    if (context.sessionId)
      attributes.sessionId = context.sessionId;
    if (context.currentUrl)
      attributes["url.full"] = context.currentUrl;
    if (context.screenName)
      attributes["screen.name"] = context.screenName;
    if (context.appState)
      attributes["app.state"] = context.appState;
    return attributes;
  }
  _recordCallbackError(span, error) {
    if (!(span instanceof PostHogSpan))
      return;
    const { type, message, stack } = describeError(error);
    span.addEvent("exception", {
      "exception.type": type,
      "exception.message": message,
      ...stack && {
        "exception.stacktrace": stack
      }
    });
    if (!span.statusIsExplicitlyOk)
      span.setStatus("error", message);
  }
  _evictAgedSpans() {
    const cutoff = clockNow() - this._config.maxSpanAgeMs;
    let evicted = 0;
    for (const [spanId, startedAt] of this._liveSpans) {
      if (startedAt > cutoff)
        break;
      this._liveSpans.delete(spanId);
      evicted++;
    }
    if (evicted)
      this._recordDrop(evicted, `they were still live after ${this._config.maxSpanAgeMs}ms`);
  }
  _onSpanEnd(incoming, autoKeys) {
    if (!this._liveSpans.delete(incoming.spanId))
      return;
    if (this._instance.isDisabled || this._instance.optedOut)
      return void this._recordDrop(1, "the user has opted out");
    const record = this._runBeforeSpanSend(incoming, autoKeys);
    if (!record)
      return;
    this._reportLimitDrops(record);
    if (this._queue.length >= this._config.maxQueueSize)
      return void this._recordDrop(1, `the queue is full (${this._config.maxQueueSize}) — raise the flush frequency or reduce span volume`);
    this._queue.push(record);
    try {
      this._onSpanQueued?.();
    } catch (error) {
      this._logger.debug("Span queue notification failed", error);
    }
    if (!(this._queue.length >= this._maxExportBatchSize) || this._consecutiveFlushFailures || this._retryAfter.isOpen())
      this._armFlushTimerIfQueued();
    else
      this._flushInBackground();
  }
  _reportLimitDrops(record) {
    const attributes = record.droppedAttributesCount ?? 0;
    const events = record.droppedEventsCount ?? 0;
    let eventAttributes = 0;
    for (const event of record.events)
      eventAttributes += event.droppedAttributesCount ?? 0;
    if (attributes || events || eventAttributes)
      this._logger.debug(`Span limits discarded data from "${record.name}": ${attributes} attributes, ${events} events, ${eventAttributes} event attributes`);
  }
  _runBeforeSpanSend(record, autoKeys) {
    if (!this._config.beforeSpanSend.length)
      return record;
    const identity = {
      traceId: record.traceId,
      spanId: record.spanId,
      parentSpanId: record.parentSpanId,
      traceState: record.traceState
    };
    const originalTimes = {
      startTime: record.startTime,
      endTime: record.endTime
    };
    const originalDropped = {
      attributes: record.droppedAttributesCount,
      events: record.droppedEventsCount
    };
    const keysBeforeHook = Object.keys(record.attributes);
    const originalPropagation = {
      traceFlags: record.traceFlags,
      parentIsRemote: record.parentIsRemote
    };
    const originalStatus = record.status && {
      ...record.status
    };
    let hooked = record;
    let current = record;
    try {
      for (const hook of this._config.beforeSpanSend) {
        const result = hook(hooked);
        if (!result) {
          this._recordDrop(1, "beforeSpanSend dropped it");
          return null;
        }
        hooked = this._keepSpanIdentity(result, identity);
      }
      const rebuilt = {
        traceId: identity.traceId,
        spanId: identity.spanId,
        parentSpanId: identity.parentSpanId,
        traceState: identity.traceState,
        name: hooked.name,
        kind: hooked.kind,
        status: hooked.status,
        attributes: hooked.attributes,
        events: hooked.events,
        startTime: hooked.startTime,
        endTime: hooked.endTime,
        traceFlags: originalPropagation.traceFlags,
        parentIsRemote: originalPropagation.parentIsRemote,
        droppedAttributesCount: originalDropped.attributes,
        droppedEventsCount: originalDropped.events
      };
      current = rebuilt;
      if (!isSpanRecordShape(current)) {
        this._logger.debug("beforeSpanSend did not return a span record; dropping the span");
        this._recordDrop(1, "beforeSpanSend returned an unusable record");
        return null;
      }
      current.name = sanitizeName(current.name, "Span name", this._config.maxAttributeValueLength, this._logger);
      if (current.status && current.status.code !== "ok" && current.status.code !== "error") {
        this._logger.debug("beforeSpanSend set an unknown span status; keeping the original");
        current.status = originalStatus;
      }
      current.startTime = toEpochMs(current.startTime) ?? originalTimes.startTime;
      current.endTime = clampEndTime(toEpochMs(current.endTime) ?? originalTimes.endTime, current.startTime);
      const sanitizedEvents = [];
      for (const event of current.events)
        try {
          sanitizedEvents.push({
            ...event,
            name: sanitizeName(event.name, "Span event name", this._config.maxAttributeValueLength, this._logger),
            timestamp: resolveSuppliedTime(event.timestamp, current.startTime, "event timestamp", this._logger)
          });
        } catch {
          this._logger.debug("beforeSpanSend left an unreadable span event; dropping it");
        }
      current.events = sanitizedEvents;
      applySpanLimits(current, autoKeys, this._config.maxAttributesPerSpan, this._config.maxEventsPerSpan, this._config.maxAttributesPerEvent, this._config.maxAttributeValueLength, keysBeforeHook);
      return current;
    } catch (error) {
      this._logger.debug("beforeSpanSend failed; dropping the span rather than exporting it unscrubbed", error);
      this._recordDrop(1, "beforeSpanSend failed");
      return null;
    }
  }
  _keepSpanIdentity(hooked, original) {
    if (hooked.traceId !== original.traceId || hooked.spanId !== original.spanId || hooked.parentSpanId !== original.parentSpanId)
      this._logger.debug("beforeSpanSend changed a span identity field; keeping the original ids");
    try {
      restoreField(hooked, "traceId", original.traceId);
      restoreField(hooked, "spanId", original.spanId);
      restoreField(hooked, "parentSpanId", original.parentSpanId);
      restoreField(hooked, "traceState", original.traceState);
    } catch {
      return withRestoredIdentity(hooked, original);
    }
    return hooked;
  }
  _recordDrop(count, reason) {
    this._droppedSinceWarning += count;
    this._dropReasons.add(reason);
    if (Date.now() - this._lastDropWarningAt >= this._config.flushIntervalMs)
      this._warnAboutDrops();
  }
  _warnAboutDrops() {
    if (!this._droppedSinceWarning)
      return;
    this._lastDropWarningAt = Date.now();
    this._logger.warn(`Dropping ${this._droppedSinceWarning} span(s): ${[
      ...this._dropReasons
    ].join("; ")}`);
    this._droppedSinceWarning = 0;
    this._dropReasons.clear();
  }
  _encodeBatch(batch) {
    const encoded = [];
    for (const record of batch)
      try {
        encoded.push(buildOtlpSpan(record, this._logger));
      } catch (error) {
        this._logger.debug("Failed to encode a span; dropping it", error);
        this._recordDrop(1, "its attributes could not be encoded");
      }
    return encoded;
  }
  _discardQueueIfConsentWithdrawn() {
    if (!this._instance.isDisabled && !this._instance.optedOut)
      return 0;
    const discarded = this._queue.length;
    this._queue = [];
    this._resetHeadBatchBudget();
    this._recordDrop(discarded, "the user has opted out");
    this._warnAboutDrops();
    return discarded;
  }
  async _flushInner() {
    if (!this._queue.length)
      return 0;
    const discardedBeforeDrain = this._discardQueueIfConsentWithdrawn();
    if (discardedBeforeDrain)
      return discardedBeforeDrain;
    const resourceAttributes = truncateAttributes(buildTracesResourceAttributes(this._config, this._instance.getLibraryId(), this._instance.getLibraryVersion()), this._config.maxAttributeValueLength);
    const scopeName = this._instance.getLibraryId();
    const scopeVersion = this._instance.getLibraryVersion();
    let remaining = this._queue.length;
    let removed = 0;
    let localCap = 1 / 0;
    const generation = this._generation;
    try {
      while (remaining > 0 && this._queue.length > 0) {
        const discardedMidDrain = this._discardQueueIfConsentWithdrawn();
        if (discardedMidDrain)
          return removed + discardedMidDrain;
        const cap = this._headBatchFailures > 0 ? Math.min(this._maxExportBatchSize, this._headBatchSize) : this._maxExportBatchSize;
        const size = Math.max(1, Math.min(cap, localCap, remaining, this._queue.length));
        const batch = this._queue.slice(0, size);
        const spans = this._encodeBatch(batch);
        if (!spans.length) {
          this._queue.splice(0, size);
          remaining -= size;
          removed += size;
          this._resetHeadBatchBudget();
          continue;
        }
        const chargeable = clockNow() >= this._headBatchChargeableAt && !this._retryAfter.isOpen();
        const outcome = await this._instance._sendTracesBatch(buildOtlpTracesPayload(spans, resourceAttributes, scopeName, scopeVersion, this._logger));
        if (generation !== this._generation)
          break;
        this._retryAfter.record(outcome);
        if (outcome.kind === "ok") {
          this._consecutiveFlushFailures = 0;
          this._flushJitter = NO_JITTER;
          this._resetHeadBatchBudget();
          this._queue.splice(0, size);
          remaining -= size;
          removed += size;
          if (this._maxExportBatchSize < this._config.maxExportBatchSize)
            this._maxExportBatchSize++;
          continue;
        }
        if (outcome.kind === "too-large") {
          if (size === 1) {
            this._queue.splice(0, 1);
            remaining -= 1;
            removed += 1;
            this._recordDrop(1, "it is too large for the ingestion endpoint");
            this._consecutiveFlushFailures = 0;
            this._flushJitter = NO_JITTER;
            this._resetHeadBatchBudget();
            continue;
          }
          const halved = Math.max(1, Math.floor(size / 2));
          if (outcome.measuredLocally)
            localCap = halved;
          else
            this._maxExportBatchSize = halved;
          this._resetHeadBatchBudget();
          this._logger.debug(`Batch too large; retrying the same spans in batches of ${halved}`);
          continue;
        }
        if (outcome.kind === "retry-later") {
          this._consecutiveFlushFailures++;
          this._flushJitter = drawJitter();
          this._headBatchSize = size;
          if (chargeable) {
            this._headBatchFailures++;
            this._headBatchChargeableAt = clockNow() + this._nextFlushDelay();
          }
          if (this._headBatchFailures < MAX_RETRIES_PER_BATCH) {
            this._logger.debug("Span export failed; retrying on the next flush", outcome.error);
            return removed;
          }
          this._queue.splice(0, size);
          remaining -= size;
          removed += size;
          this._consecutiveFlushFailures = 0;
          this._flushJitter = NO_JITTER;
          this._resetHeadBatchBudget();
          this._recordDrop(size, `the ingestion endpoint failed ${MAX_RETRIES_PER_BATCH} times in a row`);
          if (this._retryAfter.isOpen())
            return removed;
          continue;
        }
        this._logger.debug("Dropping a span batch the ingestion endpoint rejected", outcome.error);
        this._queue.splice(0, size);
        remaining -= size;
        removed += size;
        this._consecutiveFlushFailures = 0;
        this._flushJitter = NO_JITTER;
        this._resetHeadBatchBudget();
        this._recordDrop(size, "the ingestion endpoint rejected the batch");
      }
      return removed;
    } finally {
      this._warnAboutDrops();
    }
  }
  _flushInBackground() {
    if (this._backgroundFlush)
      return;
    this._backgroundFlush = this.flush().catch((error) => {
      this._logger.debug("Background span flush failed", error);
    }).finally(() => {
      this._backgroundFlush = undefined;
      this._armFlushTimerIfQueuedNoEarlierThan();
    });
  }
  _armFlushTimerIfQueued() {
    if (this._flushTimer.pending || !this._queue.length)
      return;
    this._flushTimer.arm(this._nextFlushDelay());
  }
  _armFlushTimerIfQueuedNoEarlierThan() {
    if (!this._queue.length)
      return;
    this._flushTimer.armNoEarlierThan(this._nextFlushDelay());
  }
  _nextFlushDelay() {
    return Math.max(backoffDelayMs(this._config.flushIntervalMs, this._consecutiveFlushFailures, this._flushJitter, MAX_FLUSH_BACKOFF_MS), this._retryAfter.remainingMs());
  }
}
var MAX_RETRIES_PER_BATCH = 8;
var init_traces = __esm(() => {
  init_span();
  init_ids();
  init_traceparent();
  init_sanitize();
  init_json_utils();
  init_otlp();
  init_utils();
  init_flush_timer();
  init_retry_after();
  init_backoff();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/context.mjs
class SyncSpanContextManager {
  active() {
    return this._active;
  }
  with(span, fn) {
    const previous = this._active;
    this._active = span;
    try {
      return fn();
    } finally {
      this._active = previous;
    }
  }
}
var init_context = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/traces/config.mjs
function positiveInteger(value, fallback) {
  return typeof value == "number" && Number.isInteger(value) && value >= 1 ? value : fallback;
}
function withUsableIdentityKeys(attributes) {
  if (!attributes || typeof attributes != "object" || Array.isArray(attributes))
    return;
  try {
    if (IDENTITY_KEYS.every((key) => !(key in attributes) || typeof attributes[key] == "string"))
      return attributes;
    const usable = {
      ...attributes
    };
    for (const key of IDENTITY_KEYS)
      if (key in usable && typeof usable[key] != "string")
        delete usable[key];
    return usable;
  } catch {
    return;
  }
}
function resolveBeforeSpanSend(beforeSpanSend, logger) {
  if (!beforeSpanSend)
    return [];
  const supplied = [
    beforeSpanSend
  ].flat().filter((hook) => Boolean(hook));
  const hooks = supplied.filter((hook) => typeof hook == "function");
  if (hooks.length !== supplied.length)
    logger?.critical(`beforeSpanSend: ignoring ${supplied.length - hooks.length} of ${supplied.length} entries that are not functions. Spans export without them, so whatever they were redacting is not redacted.`);
  return hooks;
}
function resolveTracesConfig(config, hostResourceAttributes, logger) {
  const resourceAttributes = assignUserAttributes({
    ...hostResourceAttributes
  }, withUsableIdentityKeys(config?.resourceAttributes));
  const maxExportBatchSize = positiveInteger(config?.maxExportBatchSize, DEFAULT_MAX_EXPORT_BATCH_SIZE);
  return {
    serviceName: resourceAttributes?.["service.name"] ?? config?.serviceName,
    serviceVersion: resourceAttributes?.["service.version"] ?? config?.serviceVersion,
    environment: resourceAttributes?.["deployment.environment"] ?? config?.environment,
    resourceAttributes,
    beforeSpanSend: resolveBeforeSpanSend(config?.beforeSpanSend, logger),
    maxAttributesPerSpan: positiveInteger(config?.maxAttributesPerSpan, DEFAULT_MAX_ATTRIBUTES_PER_SPAN),
    maxEventsPerSpan: positiveInteger(config?.maxEventsPerSpan, DEFAULT_MAX_EVENTS_PER_SPAN),
    maxAttributesPerEvent: DEFAULT_MAX_ATTRIBUTES_PER_EVENT,
    maxAttributeValueLength: positiveInteger(config?.maxAttributeValueLength, DEFAULT_MAX_ATTRIBUTE_VALUE_LENGTH),
    flushIntervalMs: positiveInteger(config?.flushIntervalMs, DEFAULT_FLUSH_INTERVAL_MS2),
    maxExportBatchSize,
    maxQueueSize: Math.max(positiveInteger(config?.maxQueueSize, DEFAULT_MAX_QUEUE_SIZE), maxExportBatchSize),
    maxLiveSpans: positiveInteger(config?.maxLiveSpans, DEFAULT_MAX_LIVE_SPANS),
    maxSpanAgeMs: positiveInteger(config?.maxSpanAgeMs, DEFAULT_MAX_SPAN_AGE_MS)
  };
}
var DEFAULT_FLUSH_INTERVAL_MS2 = 5000, DEFAULT_MAX_EXPORT_BATCH_SIZE = 512, DEFAULT_MAX_QUEUE_SIZE = 2048, DEFAULT_MAX_ATTRIBUTES_PER_SPAN = 128, DEFAULT_MAX_EVENTS_PER_SPAN = 128, DEFAULT_MAX_ATTRIBUTES_PER_EVENT = 128, DEFAULT_MAX_ATTRIBUTE_VALUE_LENGTH = 8192, DEFAULT_MAX_LIVE_SPANS = 1e4, DEFAULT_MAX_SPAN_AGE_MS = 3600000, IDENTITY_KEYS;
var init_config2 = __esm(() => {
  init_json_utils();
  IDENTITY_KEYS = [
    "service.name",
    "service.version",
    "deployment.environment"
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/surveys/validation.mjs
var init_validation = __esm(() => {
  init_types();
});

// ../../../../.local/share/pnpm/store/v11/links/@posthog/core/1.55.1/3f53cd31440a48fadfe606886d8fc873f382426b3d7e515dfce6a8124aac097f/node_modules/@posthog/core/dist/index.mjs
var init_dist = __esm(() => {
  init_error_tracking();
  init_featureFlagUtils();
  init_featureFlagLocalEvaluation();
  init_gzip();
  init_logs_utils();
  init_otlp_any_value();
  init_otlp_resource();
  init_logs();
  init_metrics();
  init_traces();
  init_context();
  init_span();
  init_config2();
  init_uuidv7();
  init_validation();
  init_utils();
  init_cookie();
  init_posthog_core();
  init_posthog_core_stateless();
  init_tracing_headers();
  init_types();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/error-tracking/modifiers/context-lines.node.mjs
import { constants } from "node:fs";
import { open as promises_open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
async function addSourceContext(frames, openSourceFile = promises_open, logger) {
  const filesToLines = {};
  let basePath;
  try {
    basePath = process.cwd();
  } catch {}
  for (let i = frames.length - 1;i >= 0; i--) {
    const frame = frames[i];
    const filename = frame?.filename;
    if (!frame || typeof filename != "string" || typeof frame.lineno != "number" || shouldSkipContextLinesForFile(filename) || shouldSkipContextLinesForFrame(frame))
      continue;
    if (!isAbsolute(filename) && basePath === undefined)
      continue;
    const filesToLinesOutput = filesToLines[filename];
    if (!filesToLinesOutput)
      filesToLines[filename] = [];
    filesToLines[filename].push(frame.lineno);
  }
  const files = Object.keys(filesToLines);
  if (files.length == 0)
    return frames;
  const readlinePromises = [];
  for (const file of files) {
    const cacheKey = makeSourceCacheKey(file, basePath);
    if (cacheKey === undefined)
      continue;
    if (LRU_FILE_CONTENTS_FS_READ_FAILED.get(cacheKey))
      continue;
    const filesToLineRanges = filesToLines[file];
    if (!filesToLineRanges)
      continue;
    filesToLineRanges.sort((a, b) => a - b);
    const ranges = makeLineReaderRanges(filesToLineRanges);
    if (ranges.every((r) => rangeExistsInContentCache(cacheKey, r)))
      continue;
    const cache = emplace(LRU_FILE_CONTENTS_CACHE, cacheKey, {});
    readlinePromises.push(getContextLinesFromFile(file, ranges, cache, cacheKey, openSourceFile, logger));
  }
  await Promise.all(readlinePromises).catch(() => {});
  if (frames && frames.length > 0)
    addSourceContextToFrames(frames, LRU_FILE_CONTENTS_CACHE, basePath);
  LRU_FILE_CONTENTS_CACHE.reduce();
  return frames;
}
async function openRegularSourceFile(path, openSourceFile, logger) {
  let fileHandle;
  let isValid = false;
  try {
    fileHandle = await openSourceFile(path, constants.O_RDONLY | constants.O_NONBLOCK);
    const fileStat = await fileHandle.stat();
    if (!fileStat.isFile())
      return;
    if (fileStat.size > MAX_CONTEXTLINES_FILE_SIZE)
      return void logger?.debug(`Skipping source context for oversized file ${path}: ${fileStat.size} bytes exceeds ${MAX_CONTEXTLINES_FILE_SIZE}`);
    isValid = true;
    return fileHandle;
  } catch {
    return;
  } finally {
    if (fileHandle && !isValid)
      await fileHandle.close().catch(() => {});
  }
}
async function getContextLinesFromFile(path, ranges, output, cacheKey, openSourceFile, logger) {
  const fileHandle = await openRegularSourceFile(path, openSourceFile, logger);
  if (fileHandle === undefined)
    return void LRU_FILE_CONTENTS_FS_READ_FAILED.set(cacheKey, 1);
  const openedFileHandle = fileHandle;
  return new Promise((resolve) => {
    let finished = false;
    function destroyStreamAndResolve(stream) {
      if (finished)
        return;
      finished = true;
      stream?.destroy();
      openedFileHandle.close().then(resolve, resolve);
    }
    let stream;
    try {
      stream = openedFileHandle.createReadStream({
        autoClose: false,
        start: 0,
        end: MAX_CONTEXTLINES_FILE_SIZE - 1
      });
    } catch {
      LRU_FILE_CONTENTS_FS_READ_FAILED.set(cacheKey, 1);
      destroyStreamAndResolve();
      return;
    }
    let lineReaded;
    try {
      lineReaded = createInterface({
        input: stream
      });
    } catch {
      LRU_FILE_CONTENTS_FS_READ_FAILED.set(cacheKey, 1);
      destroyStreamAndResolve(stream);
      return;
    }
    let lineNumber = 0;
    let currentRangeIndex = 0;
    const range = ranges[currentRangeIndex];
    if (range === undefined)
      return void destroyStreamAndResolve(stream);
    let rangeStart = range[0];
    let rangeEnd = range[1];
    function onStreamError() {
      LRU_FILE_CONTENTS_FS_READ_FAILED.set(cacheKey, 1);
      lineReaded.close();
      lineReaded.removeAllListeners();
      destroyStreamAndResolve(stream);
    }
    stream.on("error", onStreamError);
    lineReaded.on("error", onStreamError);
    lineReaded.on("close", () => destroyStreamAndResolve(stream));
    lineReaded.on("line", (line) => {
      lineNumber++;
      if (lineNumber < rangeStart)
        return;
      output[lineNumber] = snipLine(line, 0);
      if (lineNumber >= rangeEnd) {
        if (currentRangeIndex === ranges.length - 1) {
          lineReaded.close();
          lineReaded.removeAllListeners();
          return;
        }
        currentRangeIndex++;
        const range = ranges[currentRangeIndex];
        if (range === undefined) {
          lineReaded.close();
          lineReaded.removeAllListeners();
          return;
        }
        rangeStart = range[0];
        rangeEnd = range[1];
      }
    });
  });
}
function addSourceContextToFrames(frames, cache, basePath) {
  for (const frame of frames)
    if (frame.filename && frame.context_line === undefined && typeof frame.lineno == "number") {
      const cacheKey = makeSourceCacheKey(frame.filename, basePath);
      const contents = cacheKey === undefined ? undefined : cache.get(cacheKey);
      if (contents === undefined)
        continue;
      addContextToFrame(frame.lineno, frame, contents);
    }
}
function addContextToFrame(lineno, frame, contents) {
  if (frame.lineno === undefined || contents === undefined)
    return;
  frame.pre_context = [];
  for (let i = makeRangeStart(lineno);i < lineno; i++) {
    const line = contents[i];
    if (line === undefined)
      return void clearLineContext(frame);
    frame.pre_context.push(line);
  }
  if (contents[lineno] === undefined)
    return void clearLineContext(frame);
  frame.context_line = contents[lineno];
  const end = makeRangeEnd(lineno);
  frame.post_context = [];
  for (let i = lineno + 1;i <= end; i++) {
    const line = contents[i];
    if (line === undefined)
      break;
    frame.post_context.push(line);
  }
}
function clearLineContext(frame) {
  delete frame.pre_context;
  delete frame.context_line;
  delete frame.post_context;
}
function shouldSkipContextLinesForFile(path) {
  return path.startsWith("node:") || path.endsWith(".min.js") || path.endsWith(".min.cjs") || path.endsWith(".min.mjs") || path.startsWith("data:");
}
function shouldSkipContextLinesForFrame(frame) {
  if (frame.lineno !== undefined && frame.lineno > MAX_CONTEXTLINES_LINENO)
    return true;
  if (frame.colno !== undefined && frame.colno > MAX_CONTEXTLINES_COLNO)
    return true;
  return false;
}
function makeSourceCacheKey(path, basePath) {
  if (isAbsolute(path))
    return JSON.stringify([
      null,
      path
    ]);
  return basePath === undefined ? undefined : JSON.stringify([
    basePath,
    path
  ]);
}
function rangeExistsInContentCache(cacheKey, range) {
  const contents = LRU_FILE_CONTENTS_CACHE.get(cacheKey);
  if (contents === undefined)
    return false;
  for (let i = range[0];i <= range[1]; i++)
    if (contents[i] === undefined)
      return false;
  return true;
}
function makeLineReaderRanges(lines) {
  if (!lines.length)
    return [];
  let i = 0;
  const line = lines[0];
  if (typeof line != "number")
    return [];
  let current = makeContextRange(line);
  const out = [];
  while (true) {
    if (i === lines.length - 1) {
      out.push(current);
      break;
    }
    const next = lines[i + 1];
    if (typeof next != "number")
      break;
    if (next <= current[1])
      current[1] = next + DEFAULT_LINES_OF_CONTEXT;
    else {
      out.push(current);
      current = makeContextRange(next);
    }
    i++;
  }
  return out;
}
function makeContextRange(line) {
  return [
    makeRangeStart(line),
    makeRangeEnd(line)
  ];
}
function makeRangeStart(line) {
  return Math.max(1, line - DEFAULT_LINES_OF_CONTEXT);
}
function makeRangeEnd(line) {
  return line + DEFAULT_LINES_OF_CONTEXT;
}
function emplace(map, key, contents) {
  const value = map.get(key);
  if (value === undefined) {
    map.set(key, contents);
    return contents;
  }
  return value;
}
function snipLine(line, colno) {
  let newLine = line;
  const lineLength = newLine.length;
  if (lineLength <= 150)
    return newLine;
  if (colno > lineLength)
    colno = lineLength;
  let start = Math.max(colno - 60, 0);
  if (start < 5)
    start = 0;
  let end = Math.min(start + 140, lineLength);
  if (end > lineLength - 5)
    end = lineLength;
  if (end === lineLength)
    start = Math.max(end - 140, 0);
  newLine = newLine.slice(start, end);
  if (start > 0)
    newLine = `...${newLine}`;
  if (end < lineLength)
    newLine += "...";
  return newLine;
}
var LRU_FILE_CONTENTS_CACHE, LRU_FILE_CONTENTS_FS_READ_FAILED, DEFAULT_LINES_OF_CONTEXT = 7, MAX_CONTEXTLINES_COLNO = 1000, MAX_CONTEXTLINES_LINENO = 1e4, MAX_CONTEXTLINES_FILE_SIZE = 10485760;
var init_context_lines_node = __esm(() => {
  init_dist();
  LRU_FILE_CONTENTS_CACHE = new ReduceableCache(25);
  LRU_FILE_CONTENTS_FS_READ_FAILED = new ReduceableCache(20);
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/error-tracking/modifiers/relative-path.node.mjs
import { isAbsolute as isAbsolute2, relative, sep as sep2 } from "path";
function createRelativePathModifier(basePath = process.cwd()) {
  const isWindows = sep2 === "\\";
  const toUnix = (p) => isWindows ? p.replace(/\\/g, "/") : p;
  const normalizedBase = toUnix(basePath);
  return async (frames) => {
    for (const frame of frames)
      if (!(!frame.filename || frame.filename.startsWith("node:") || frame.filename.startsWith("data:"))) {
        if (isAbsolute2(frame.filename))
          frame.filename = toUnix(relative(normalizedBase, toUnix(frame.filename)));
      }
    return frames;
  };
}
var init_relative_path_node = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/version.mjs
var version2 = "5.52.5";
var init_version = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/types.mjs
var FeatureFlagError2;
var init_types3 = __esm(() => {
  FeatureFlagError2 = {
    ERRORS_WHILE_COMPUTING: "errors_while_computing_flags",
    FLAG_MISSING: "flag_missing",
    QUOTA_LIMITED: "quota_limited",
    UNKNOWN_ERROR: "unknown_error"
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/feature-flag-evaluations.mjs
class FeatureFlagEvaluations {
  constructor(init) {
    this._host = init.host;
    this._distinctId = init.distinctId;
    this._groups = init.groups;
    this._disableGeoip = init.disableGeoip;
    this._flags = init.flags;
    this._requestId = init.requestId;
    this._evaluatedAt = init.evaluatedAt;
    this._flagDefinitionsLoadedAt = init.flagDefinitionsLoadedAt;
    this._errorsWhileComputing = init.errorsWhileComputing ?? false;
    this._quotaLimited = init.quotaLimited ?? false;
    this._accessed = init.accessed ?? new Set;
    this._isSlice = init.isSlice ?? false;
  }
  isEnabled(key, options = {}) {
    const flag = this._flags[key];
    this._recordAccess(key);
    return flag?.enabled ?? options.defaultValue ?? false;
  }
  getFlag(key) {
    const flag = this._flags[key];
    this._recordAccess(key);
    if (!flag)
      return;
    if (!flag.enabled)
      return false;
    return flag.variant ?? true;
  }
  getFlagPayload(key) {
    return this._flags[key]?.payload;
  }
  onlyAccessed() {
    const filtered = {};
    for (const key of this._accessed) {
      const flag = this._flags[key];
      if (flag)
        filtered[key] = flag;
    }
    return this._cloneWith(filtered);
  }
  only(keys) {
    const filtered = {};
    const missing = [];
    for (const key of keys) {
      const flag = this._flags[key];
      if (flag)
        filtered[key] = flag;
      else
        missing.push(key);
    }
    if (missing.length > 0)
      this._host.logWarning(`FeatureFlagEvaluations.only() was called with flag keys that are not in the evaluation set and will be dropped: ${missing.join(", ")}`);
    return this._cloneWith(filtered);
  }
  get keys() {
    return Object.keys(this._flags);
  }
  _getEventProperties() {
    const properties = {};
    const activeFlags = [];
    for (const [key, flag] of Object.entries(this._flags)) {
      const value = flag.enabled === false ? false : flag.variant ?? true;
      properties[`$feature/${key}`] = value;
      if (flag.enabled)
        activeFlags.push(key);
    }
    if (activeFlags.length > 0) {
      activeFlags.sort();
      properties["$active_feature_flags"] = activeFlags;
    }
    return properties;
  }
  _cloneWith(flags) {
    return new FeatureFlagEvaluations({
      host: this._host,
      distinctId: this._distinctId,
      groups: this._groups,
      disableGeoip: this._disableGeoip,
      flags,
      requestId: this._requestId,
      evaluatedAt: this._evaluatedAt,
      flagDefinitionsLoadedAt: this._flagDefinitionsLoadedAt,
      errorsWhileComputing: this._errorsWhileComputing,
      quotaLimited: this._quotaLimited,
      accessed: new Set(this._accessed),
      isSlice: true
    });
  }
  _recordAccess(key) {
    this._accessed.add(key);
    if (this._distinctId === "")
      return;
    if (this._isSlice && !(key in this._flags))
      return;
    const flag = this._flags[key];
    const response = flag === undefined ? undefined : flag.enabled === false ? false : flag.variant ?? true;
    const properties = {
      $feature_flag: key,
      $feature_flag_response: response,
      $feature_flag_id: flag?.id,
      $feature_flag_version: flag?.version,
      $feature_flag_reason: flag?.reason,
      locally_evaluated: flag?.locallyEvaluated ?? false,
      [`$feature/${key}`]: response,
      $feature_flag_request_id: this._requestId,
      $feature_flag_evaluated_at: flag?.locallyEvaluated ? Date.now() : this._evaluatedAt
    };
    if (flag?.hasExperiment !== undefined)
      properties.$feature_flag_has_experiment = flag.hasExperiment;
    if (flag?.locallyEvaluated && this._flagDefinitionsLoadedAt !== undefined)
      properties.$feature_flag_definitions_loaded_at = this._flagDefinitionsLoadedAt;
    const errors = [];
    if (this._errorsWhileComputing)
      errors.push(FeatureFlagError2.ERRORS_WHILE_COMPUTING);
    if (this._quotaLimited)
      errors.push(FeatureFlagError2.QUOTA_LIMITED);
    if (flag === undefined)
      errors.push(FeatureFlagError2.FLAG_MISSING);
    if (errors.length > 0)
      properties.$feature_flag_error = errors.join(",");
    this._host.captureFlagCalledEventIfNeeded({
      distinctId: this._distinctId,
      key,
      response,
      groups: this._groups,
      disableGeoip: this._disableGeoip,
      properties
    });
  }
}
var init_feature_flag_evaluations = __esm(() => {
  init_types3();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/feature-flags/feature-flags.mjs
function setCustomErrorPrototype(error, constructor) {
  error.name = constructor.name;
  Error.captureStackTrace(error, constructor);
  Object.setPrototypeOf(error, constructor.prototype);
}

class FeatureFlagsPoller {
  constructor({ pollingInterval, personalApiKey, projectApiKey, timeout, host, customHeaders, ...options }) {
    this.debugMode = false;
    this.shouldBeginExponentialBackoff = false;
    this.backOffCount = 0;
    this.pollerStopped = false;
    this.filteredOutFlagKeys = new Set;
    this.pollingInterval = pollingInterval;
    this.personalApiKey = personalApiKey;
    this.featureFlags = [];
    this.featureFlagsByKey = {};
    this.groupTypeMapping = {};
    this.cohorts = {};
    this.loadedSuccessfullyOnce = false;
    this.timeout = timeout;
    this.projectApiKey = projectApiKey;
    this.host = host;
    this.poller = undefined;
    this.fetch = options.fetch || fetch;
    this.onError = options.onError;
    this.customHeaders = customHeaders;
    this.onLoad = options.onLoad;
    this.onMinimalFlagCalledEvents = options.onMinimalFlagCalledEvents;
    this.cacheProvider = options.cacheProvider;
    this.strictLocalEvaluation = options.strictLocalEvaluation ?? false;
    this.evaluationContexts = options.evaluationContexts;
    this.loadFeatureFlags();
  }
  debug(enabled = true) {
    this.debugMode = enabled;
  }
  logMsgIfDebug(fn) {
    if (this.debugMode)
      fn();
  }
  withEvaluationSnapshot(context) {
    if (context.definitions)
      return context;
    return {
      ...context,
      evaluationCache: {},
      definitions: {
        featureFlagsByKey: this.featureFlagsByKey,
        groupTypeMapping: this.groupTypeMapping,
        cohorts: this.cohorts,
        filteredOutFlagKeys: this.filteredOutFlagKeys,
        propertyMatchingVersion: this.propertyMatchingVersion
      }
    };
  }
  createEvaluationContext(distinctId, groups = {}, personProperties = {}, groupProperties = {}, evaluationCache = {}) {
    return {
      distinctId,
      groups,
      personProperties,
      groupProperties,
      evaluationCache
    };
  }
  async getFeatureFlag(key, distinctId, groups = {}, personProperties = {}, groupProperties = {}) {
    await this.loadFeatureFlags();
    let response;
    let featureFlag;
    if (!this.loadedSuccessfullyOnce)
      return response;
    featureFlag = this.featureFlagsByKey[key];
    if (featureFlag !== undefined) {
      const evaluationContext = this.createEvaluationContext(distinctId, groups, personProperties, groupProperties);
      try {
        const result = await this.computeFlagAndPayloadLocally(featureFlag, evaluationContext);
        response = result.value;
        this.logMsgIfDebug(() => console.debug(`Successfully computed flag locally: ${key} -> ${response}`));
      } catch (e) {
        if (e instanceof RequiresServerEvaluation || e instanceof InconclusiveMatchError)
          this.logMsgIfDebug(() => console.debug(`${e.name} when computing flag locally: ${key}: ${e.message}`));
        else if (e instanceof Error)
          this.onError?.(new Error(`Error computing flag locally: ${key}: ${e}`));
      }
    }
    return response;
  }
  async getAllFlagsAndPayloads(evaluationContext, flagKeysToExplicitlyEvaluate) {
    await this.loadFeatureFlags();
    const response = {};
    const payloads = {};
    let fallbackToFlags = this.featureFlags.length == 0;
    const flagsToEvaluate = flagKeysToExplicitlyEvaluate ? flagKeysToExplicitlyEvaluate.map((key) => this.featureFlagsByKey[key]).filter(Boolean) : this.featureFlags;
    const sharedEvaluationContext = this.withEvaluationSnapshot({
      ...evaluationContext,
      definitions: undefined
    });
    await Promise.all(flagsToEvaluate.map(async (flag) => {
      try {
        const { value: matchValue, payload: matchPayload } = await this.computeFlagAndPayloadLocally(flag, sharedEvaluationContext, {
          skipLoadCheck: true
        });
        response[flag.key] = matchValue;
        if (matchPayload)
          payloads[flag.key] = matchPayload;
      } catch (e) {
        if (e instanceof RequiresServerEvaluation || e instanceof InconclusiveMatchError)
          this.logMsgIfDebug(() => console.debug(`${e.name} when computing flag locally: ${flag.key}: ${e.message}`));
        else if (e instanceof Error)
          this.onError?.(new Error(`Error computing flag locally: ${flag.key}: ${e}`));
        fallbackToFlags = true;
      }
    }));
    return {
      response,
      payloads,
      fallbackToFlags
    };
  }
  async computeFlagAndPayloadLocally(flag, evaluationContext, options = {}) {
    const { matchValue, skipLoadCheck = false } = options;
    if (this.loadedSuccessfullyOnce)
      evaluationContext = this.withEvaluationSnapshot(evaluationContext);
    if (!skipLoadCheck)
      await this.loadFeatureFlags();
    if (!this.loadedSuccessfullyOnce)
      return {
        value: false,
        payload: null
      };
    evaluationContext = this.withEvaluationSnapshot(evaluationContext);
    flag = evaluationContext.definitions.featureFlagsByKey[flag.key] ?? flag;
    let flagValue;
    flagValue = matchValue !== undefined ? matchValue : await this.computeFlagValueLocally(flag, evaluationContext);
    const payload = resolveFeatureFlagPayload(flag.filters?.payloads, flagValue);
    return {
      value: flagValue,
      payload
    };
  }
  async computeFlagValueLocally(flag, evaluationContext) {
    const { distinctId, groups, personProperties, groupProperties } = evaluationContext;
    if (!flag.active)
      return false;
    if (flag.ensure_experience_continuity)
      throw new InconclusiveMatchError("Flag has experience continuity enabled");
    const flagFilters = flag.filters || {};
    const aggregation_group_type_index = flagFilters.aggregation_group_type_index;
    if (aggregation_group_type_index != null) {
      const groupName = evaluationContext.definitions.groupTypeMapping[String(aggregation_group_type_index)];
      if (!groupName) {
        this.logMsgIfDebug(() => console.warn(`[FEATURE FLAGS] Unknown group type index ${aggregation_group_type_index} for feature flag ${flag.key}`));
        throw new InconclusiveMatchError("Flag has unknown group type index");
      }
      if (!(groupName in groups)) {
        this.logMsgIfDebug(() => console.warn(`[FEATURE FLAGS] Can't compute group feature flag: ${flag.key} without group names passed in`));
        return false;
      }
      if (flag.bucketing_identifier === "device_id" && (personProperties?.$device_id === undefined || personProperties?.$device_id === null || personProperties?.$device_id === ""))
        this.logMsgIfDebug(() => console.warn(`[FEATURE FLAGS] Ignoring bucketing_identifier for group flag: ${flag.key}`));
      const focusedGroupProperties = groupProperties[groupName];
      return await this.matchFeatureFlagProperties(flag, groups[groupName], focusedGroupProperties, evaluationContext);
    }
    {
      const bucketingValue = this.getBucketingValueForFlag(flag, distinctId, personProperties);
      if (bucketingValue === undefined) {
        this.logMsgIfDebug(() => console.warn(`[FEATURE FLAGS] Can't compute feature flag: ${flag.key} without $device_id, falling back to server evaluation`));
        throw new InconclusiveMatchError(`Can't compute feature flag: ${flag.key} without $device_id`);
      }
      return await this.matchFeatureFlagProperties(flag, bucketingValue, personProperties, evaluationContext);
    }
  }
  getBucketingValueForFlag(flag, distinctId, properties) {
    if (flag.filters?.aggregation_group_type_index != null)
      return distinctId;
    if (flag.bucketing_identifier === "device_id") {
      const deviceId = properties?.$device_id;
      if (deviceId == null || deviceId === "")
        return;
      return deviceId;
    }
    return distinctId;
  }
  async evaluateFlagDependency(property, properties, evaluationContext) {
    const { evaluationCache } = evaluationContext;
    const targetFlagKey = property.key;
    if (!evaluationContext.definitions.featureFlagsByKey)
      throw new InconclusiveMatchError("Feature flags not available for dependency evaluation");
    if (!("dependency_chain" in property))
      throw new InconclusiveMatchError(`Flag dependency property for '${targetFlagKey}' is missing required 'dependency_chain' field`);
    const dependencyChain = property.dependency_chain;
    if (!Array.isArray(dependencyChain))
      throw new InconclusiveMatchError(`Flag dependency property for '${targetFlagKey}' has an invalid 'dependency_chain' (expected array, got ${typeof dependencyChain})`);
    if (dependencyChain.length === 0)
      throw new InconclusiveMatchError(`Circular dependency detected for flag '${targetFlagKey}' (empty dependency chain)`);
    for (const depFlagKey of dependencyChain) {
      if (!(depFlagKey in evaluationCache)) {
        const depFlag = evaluationContext.definitions.featureFlagsByKey[depFlagKey];
        if (depFlag)
          if (depFlag.active)
            try {
              const depResult = await this.computeFlagValueLocally(depFlag, evaluationContext);
              evaluationCache[depFlagKey] = depResult;
            } catch (error) {
              throw new InconclusiveMatchError(`Error evaluating flag dependency '${depFlagKey}' for flag '${targetFlagKey}': ${error}`);
            }
          else
            evaluationCache[depFlagKey] = false;
        else if (evaluationContext.definitions.filteredOutFlagKeys.has(depFlagKey))
          evaluationCache[depFlagKey] = false;
        else
          throw new InconclusiveMatchError(`Missing flag dependency '${depFlagKey}' for flag '${targetFlagKey}'`);
      }
      const cachedResult = evaluationCache[depFlagKey];
      if (cachedResult == null)
        throw new InconclusiveMatchError(`Dependency '${depFlagKey}' could not be evaluated`);
    }
    const targetFlagValue = evaluationCache[targetFlagKey];
    return this.flagEvaluatesToExpectedValue(property.value, targetFlagValue);
  }
  flagEvaluatesToExpectedValue(expectedValue, flagValue) {
    if (typeof expectedValue == "boolean")
      return expectedValue === flagValue || typeof flagValue == "string" && flagValue !== "" && expectedValue === true;
    if (typeof expectedValue == "string")
      return flagValue === expectedValue;
    return false;
  }
  async matchFeatureFlagProperties(flag, bucketingValue, properties, evaluationContext) {
    evaluationContext = this.withEvaluationSnapshot(evaluationContext);
    const flagFilters = flag.filters || {};
    const flagConditions = flagFilters.groups || [];
    const flagAggregation = flagFilters.aggregation_group_type_index;
    const earlyExitEnabled = flagFilters.early_exit ?? false;
    const { groups, groupProperties } = evaluationContext;
    let isInconclusive = false;
    let result;
    for (const condition of flagConditions)
      try {
        const conditionAggregation = condition.aggregation_group_type_index !== undefined ? condition.aggregation_group_type_index : flagAggregation;
        let effectiveProperties = properties;
        let effectiveBucketingValue = bucketingValue;
        if (conditionAggregation !== flagAggregation) {
          if (conditionAggregation != null) {
            const groupName = evaluationContext.definitions.groupTypeMapping[String(conditionAggregation)];
            if (!groupName || !(groupName in groups)) {
              this.logMsgIfDebug(() => console.debug(`[FEATURE FLAGS] Skipping group condition for flag '${flag.key}': group type index ${conditionAggregation} not available`));
              continue;
            }
            if (!(groupName in groupProperties)) {
              isInconclusive = true;
              continue;
            }
            effectiveProperties = groupProperties[groupName];
            effectiveBucketingValue = groups[groupName];
          }
        }
        const matchResult = await this.isConditionMatch(flag, effectiveBucketingValue, condition, effectiveProperties, evaluationContext);
        if (matchResult === "match") {
          const variantOverride = condition.variant;
          const flagVariants = flagFilters.multivariate?.variants || [];
          result = variantOverride && flagVariants.some((variant) => variant.key === variantOverride) ? variantOverride : await this.getMatchingVariant(flag, effectiveBucketingValue) || true;
          break;
        }
        if (earlyExitEnabled && matchResult === "out_of_rollout_bound") {
          if (isInconclusive)
            break;
          return false;
        }
      } catch (e) {
        if (e instanceof RequiresServerEvaluation)
          throw e;
        if (e instanceof InconclusiveMatchError)
          isInconclusive = true;
        else
          throw e;
      }
    if (result !== undefined)
      return result;
    if (isInconclusive)
      throw new InconclusiveMatchError("Can't determine if feature flag is enabled or not with given properties");
    return false;
  }
  async isConditionMatch(flag, bucketingValue, condition, properties, evaluationContext) {
    evaluationContext = this.withEvaluationSnapshot(evaluationContext);
    const definitions = evaluationContext.definitions;
    const rolloutPercentage = condition.rollout_percentage;
    const warnFunction = (msg) => {
      this.logMsgIfDebug(() => console.warn(msg));
    };
    if ((condition.properties || []).length > 0) {
      for (const prop of condition.properties) {
        const propertyType = prop.type;
        let matches = false;
        if (propertyType === "cohort") {
          const inCohort = await matchCohort(prop, properties, definitions.cohorts, this.debugMode, (depProp) => this.evaluateFlagDependency(depProp, properties, evaluationContext), definitions.propertyMatchingVersion);
          matches = prop.operator === "not_in" ? !inCohort : inCohort;
        } else
          matches = propertyType === "flag" ? await this.evaluateFlagDependency(prop, properties, evaluationContext) : matchProperty(prop, properties, warnFunction, definitions.propertyMatchingVersion);
        if (!matches)
          return "no_match";
      }
      if (rolloutPercentage == undefined)
        return "match";
    }
    if (rolloutPercentage != null && await getFeatureFlagHash(flag.key, bucketingValue) > rolloutPercentage / 100)
      return "out_of_rollout_bound";
    return "match";
  }
  async getMatchingVariant(flag, bucketingValue) {
    return getFeatureFlagVariant(flag.key, bucketingValue, flag.filters?.multivariate?.variants || []);
  }
  variantLookupTable(flag) {
    return getFeatureFlagVariantLookupTable(flag.filters?.multivariate?.variants || []);
  }
  filterFlagsByEvaluationContexts(flags) {
    if (!this.evaluationContexts || this.evaluationContexts.length === 0)
      return flags;
    const contexts = new Set(this.evaluationContexts);
    return flags.filter((flag) => {
      const tags = flag.evaluation_contexts ?? flag.evaluation_tags;
      if (!tags || tags.length === 0)
        return true;
      return tags.some((tag) => contexts.has(tag));
    });
  }
  updateFlagState(flagData) {
    const flags = this.filterFlagsByEvaluationContexts(flagData.flags);
    this.featureFlags = flags;
    this.featureFlagsByKey = flags.reduce((acc, curr) => (acc[curr.key] = curr, acc), {});
    const keptKeys = new Set(flags.map((flag) => flag.key));
    this.filteredOutFlagKeys = new Set(flagData.flags.filter((flag) => !keptKeys.has(flag.key)).map((flag) => flag.key));
    this.groupTypeMapping = flagData.groupTypeMapping;
    this.cohorts = flagData.cohorts;
    this.propertyMatchingVersion = flagData.propertyMatchingVersion;
    this.loadedSuccessfullyOnce = true;
    this.onMinimalFlagCalledEvents?.(flagData.minimalFlagCalledEvents === true);
  }
  warnAboutExperienceContinuityFlags(flags) {
    if (this.strictLocalEvaluation)
      return;
    const experienceContinuityFlags = flags.filter((f) => f.ensure_experience_continuity);
    if (experienceContinuityFlags.length > 0)
      console.warn(`[PostHog] You are using local evaluation but ${experienceContinuityFlags.length} flag(s) have experience continuity enabled: ${experienceContinuityFlags.map((f) => f.key).join(", ")}. Experience continuity is incompatible with local evaluation and will cause a server request on every flag evaluation, negating local evaluation cost savings. To avoid server requests and unexpected costs, either disable experience continuity on these flags in PostHog, use strictLocalEvaluation: true in client init, or pass onlyEvaluateLocally: true per flag call (flags that cannot be evaluated locally will return undefined).`);
  }
  async loadFromCache(debugMessage) {
    if (!this.cacheProvider)
      return false;
    try {
      const cached = await this.cacheProvider.getFlagDefinitions();
      if (cached) {
        this.updateFlagState(cached);
        this.logMsgIfDebug(() => console.debug(`[FEATURE FLAGS] ${debugMessage} (${cached.flags.length} flags)`));
        this.onLoad?.(this.featureFlags.length);
        this.warnAboutExperienceContinuityFlags(this.featureFlags);
        return true;
      }
      return false;
    } catch (err) {
      this.onError?.(new Error(`Failed to load from cache: ${err}`));
      return false;
    }
  }
  async loadFeatureFlags(forceReload = false) {
    if (this.loadedSuccessfullyOnce && !forceReload)
      return;
    if (!forceReload && this.nextFetchAllowedAt && Date.now() < this.nextFetchAllowedAt)
      return void this.logMsgIfDebug(() => console.debug("[FEATURE FLAGS] Skipping fetch, in backoff period"));
    if (!this.loadingPromise)
      this.loadingPromise = this._loadFeatureFlags().catch((err) => this.logMsgIfDebug(() => console.debug(`[FEATURE FLAGS] Failed to load feature flags: ${err}`))).finally(() => {
        this.loadingPromise = undefined;
      });
    return this.loadingPromise;
  }
  isLocalEvaluationReady() {
    return (this.loadedSuccessfullyOnce ?? false) && (this.featureFlags?.length ?? 0) > 0;
  }
  getFlagDefinitionsLoadedAt() {
    return this.flagDefinitionsLoadedAt;
  }
  getPollingInterval() {
    if (!this.shouldBeginExponentialBackoff)
      return this.pollingInterval;
    return Math.min(SIXTY_SECONDS, this.pollingInterval * 2 ** this.backOffCount);
  }
  beginBackoff() {
    this.shouldBeginExponentialBackoff = true;
    this.backOffCount += 1;
    this.nextFetchAllowedAt = Date.now() + this.getPollingInterval();
  }
  clearBackoff() {
    this.shouldBeginExponentialBackoff = false;
    this.backOffCount = 0;
    this.nextFetchAllowedAt = undefined;
  }
  async _loadFeatureFlags() {
    if (this.poller) {
      clearTimeout(this.poller);
      this.poller = undefined;
    }
    try {
      let shouldFetch = true;
      if (this.cacheProvider)
        try {
          shouldFetch = await this.cacheProvider.shouldFetchFlagDefinitions();
        } catch (err) {
          this.onError?.(new Error(`Error in shouldFetchFlagDefinitions: ${err}`));
        }
      if (!shouldFetch) {
        const loaded = await this.loadFromCache("Loaded flags from cache (skipped fetch)");
        if (loaded)
          return;
        if (this.loadedSuccessfullyOnce)
          return;
      }
      const res = await this._requestFeatureFlagDefinitions();
      if (!res)
        return;
      switch (res.status) {
        case 304:
          this.logMsgIfDebug(() => console.debug("[FEATURE FLAGS] Flags not modified (304), using cached data"));
          this.flagsEtag = res.headers?.get("ETag") ?? this.flagsEtag;
          this.loadedSuccessfullyOnce = true;
          this.clearBackoff();
          return;
        case 401:
          this.beginBackoff();
          throw new ClientError(`Your project key or secret key is invalid. Setting next polling interval to ${this.getPollingInterval()}ms. More information: https://posthog.com/docs/api#rate-limiting`);
        case 402:
          console.warn("[FEATURE FLAGS] Feature flags quota limit exceeded - unsetting all local flags. Learn more about billing limits at https://posthog.com/docs/billing/limits-alerts");
          this.featureFlags = [];
          this.featureFlagsByKey = {};
          this.filteredOutFlagKeys = new Set;
          this.groupTypeMapping = {};
          this.cohorts = {};
          this.propertyMatchingVersion = undefined;
          this.onMinimalFlagCalledEvents?.(false);
          return;
        case 403:
          this.beginBackoff();
          throw new ClientError(`Your secret key does not have permission to fetch feature flag definitions for local evaluation. Setting next polling interval to ${this.getPollingInterval()}ms. Are you sure you're using the correct secret and Project API key pair? More information: https://posthog.com/docs/api/overview`);
        case 429:
          this.beginBackoff();
          throw new ClientError(`You are being rate limited. Setting next polling interval to ${this.getPollingInterval()}ms. More information: https://posthog.com/docs/api#rate-limiting`);
        case 200: {
          const responseJson = await res.json() ?? {};
          if (!("flags" in responseJson))
            return void this.onError?.(new Error(`Invalid response when getting feature flags: ${JSON.stringify(responseJson)}`));
          this.flagsEtag = res.headers?.get("ETag") ?? undefined;
          const flagData = {
            flags: responseJson.flags ?? [],
            groupTypeMapping: responseJson.group_type_mapping || {},
            cohorts: responseJson.cohorts || {},
            minimalFlagCalledEvents: responseJson.minimal_flag_called_events === true,
            propertyMatchingVersion: responseJson.property_matching_version
          };
          this.updateFlagState(flagData);
          this.flagDefinitionsLoadedAt = Date.now();
          this.clearBackoff();
          if (this.cacheProvider && shouldFetch)
            try {
              await this.cacheProvider.onFlagDefinitionsReceived(flagData);
            } catch (err) {
              this.onError?.(new Error(`Failed to store in cache: ${err}`));
            }
          this.onLoad?.(this.featureFlags.length);
          this.warnAboutExperienceContinuityFlags(this.featureFlags);
          break;
        }
        default:
          return;
      }
    } catch (err) {
      if (err instanceof ClientError)
        this.onError?.(err);
    } finally {
      if (!this.pollerStopped)
        this.poller = setTimeout(() => this.loadFeatureFlags(true), this.getPollingInterval());
    }
  }
  getPersonalApiKeyRequestOptions(method = "GET", etag) {
    const headers = {
      ...this.customHeaders,
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.personalApiKey}`
    };
    if (etag)
      headers["If-None-Match"] = etag;
    return {
      method,
      headers
    };
  }
  async _requestFeatureFlagDefinitions() {
    const url = `${this.host}/flags/definitions?token=${this.projectApiKey}&send_cohorts`;
    const options = this.getPersonalApiKeyRequestOptions("GET", this.flagsEtag);
    let abortTimeout = null;
    if (this.timeout && typeof this.timeout == "number") {
      const controller = new AbortController;
      abortTimeout = safeSetTimeout(() => {
        controller.abort();
      }, this.timeout);
      options.signal = controller.signal;
    }
    const clearAbortTimeout = () => clearTimeout(abortTimeout);
    try {
      const fetch1 = this.fetch;
      const res = await fetch1(url, options);
      if (res.status !== 200) {
        clearAbortTimeout();
        return res;
      }
      return {
        status: res.status,
        headers: res.headers,
        body: res.body,
        text: async () => {
          try {
            return await res.text();
          } finally {
            clearAbortTimeout();
          }
        },
        json: async () => {
          try {
            return await res.json();
          } finally {
            clearAbortTimeout();
          }
        }
      };
    } catch (err) {
      clearAbortTimeout();
      throw err;
    }
  }
  async stopPoller(timeoutMs = 30000) {
    this.pollerStopped = true;
    clearTimeout(this.poller);
    this.poller = undefined;
    if (this.cacheProvider)
      try {
        const shutdownResult = this.cacheProvider.shutdown();
        if (shutdownResult instanceof Promise)
          await raceWithTimeout(shutdownResult, timeoutMs, () => {
            throw new Error(`Cache shutdown timeout after ${timeoutMs}ms`);
          });
      } catch (err) {
        this.onError?.(new Error(`Error during cache shutdown: ${err}`));
      }
  }
}
function matchProperty(property, propertyValues, warnFunction, propertyMatchingVersion) {
  return matchFeatureFlagProperty(property, propertyValues, {
    warnFunction,
    propertyMatchingVersion
  });
}
function checkCohortExists(cohortId, cohortProperties) {
  if (!(cohortId in cohortProperties))
    throw new RequiresServerEvaluation(`cohort ${cohortId} not found in local cohorts - likely a static cohort that requires server evaluation`);
}
async function matchCohort(property, propertyValues, cohortProperties, debugMode = false, flagDependencyEvaluator, propertyMatchingVersion) {
  const cohortId = String(property.value);
  checkCohortExists(cohortId, cohortProperties);
  const propertyGroup = cohortProperties[cohortId];
  return matchPropertyGroup(propertyGroup, propertyValues, cohortProperties, debugMode, flagDependencyEvaluator, propertyMatchingVersion);
}
async function matchPropertyGroup(propertyGroup, propertyValues, cohortProperties, debugMode = false, flagDependencyEvaluator, propertyMatchingVersion) {
  if (!propertyGroup)
    return true;
  const propertyGroupType = propertyGroup.type;
  const properties = propertyGroup.values;
  if (!properties || properties.length === 0)
    return true;
  let errorMatchingLocally = false;
  if ("values" in properties[0]) {
    for (const prop of properties)
      try {
        const matches = await matchPropertyGroup(prop, propertyValues, cohortProperties, debugMode, flagDependencyEvaluator, propertyMatchingVersion);
        if (propertyGroupType === "AND") {
          if (!matches)
            return false;
        } else if (matches)
          return true;
      } catch (err) {
        if (err instanceof RequiresServerEvaluation)
          throw err;
        if (err instanceof InconclusiveMatchError) {
          if (debugMode)
            console.debug(`Failed to compute property ${prop} locally: ${err}`);
          errorMatchingLocally = true;
        } else
          throw err;
      }
    if (errorMatchingLocally)
      throw new InconclusiveMatchError("Can't match cohort without a given cohort property value");
    return propertyGroupType === "AND";
  }
  for (const prop of properties)
    try {
      let matches;
      if (prop.type === "cohort")
        matches = await matchCohort(prop, propertyValues, cohortProperties, debugMode, flagDependencyEvaluator, propertyMatchingVersion);
      else if (prop.type === "flag") {
        if (!flagDependencyEvaluator)
          throw new InconclusiveMatchError(`Flag dependency '${prop.key || "unknown"}' cannot be evaluated without a flag dependency evaluator`);
        matches = await flagDependencyEvaluator(prop);
      } else
        matches = matchProperty(prop, propertyValues, undefined, propertyMatchingVersion);
      const negation = prop.negation || false;
      if (propertyGroupType === "AND") {
        if (!matches && !negation)
          return false;
        if (matches && negation)
          return false;
      } else {
        if (matches && !negation)
          return true;
        if (!matches && negation)
          return true;
      }
    } catch (err) {
      if (err instanceof RequiresServerEvaluation)
        throw err;
      if (err instanceof InconclusiveMatchError) {
        if (debugMode)
          console.debug(`Failed to compute property ${prop} locally: ${err}`);
        errorMatchingLocally = true;
      } else
        throw err;
    }
  if (errorMatchingLocally)
    throw new InconclusiveMatchError("can't match cohort without a given cohort property value");
  return propertyGroupType === "AND";
}
var SIXTY_SECONDS = 60000, ClientError, RequiresServerEvaluation;
var init_feature_flags = __esm(() => {
  init_dist();
  ClientError = class ClientError extends Error {
    constructor(message) {
      super();
      Error.captureStackTrace(this, this.constructor);
      this.name = "ClientError";
      this.message = message;
      Object.setPrototypeOf(this, ClientError.prototype);
    }
  };
  RequiresServerEvaluation = class RequiresServerEvaluation extends Error {
    constructor(message) {
      super(message);
      setCustomErrorPrototype(this, RequiresServerEvaluation);
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/error-tracking/autocapture.mjs
function splitNodeOptions(nodeOptions) {
  const args = [];
  let current = "";
  let isInString = false;
  for (let index = 0;index < nodeOptions.length; index++) {
    const character = nodeOptions[index];
    if (character === "\\" && isInString && index + 1 < nodeOptions.length)
      current += nodeOptions[++index];
    else if (character !== " " || isInString)
      if (character === '"')
        isInString = !isInString;
      else
        current += character;
    else if (current) {
      args.push(current);
      current = "";
    }
  }
  if (current)
    args.push(current);
  return args;
}
function findUnhandledRejectionMode(args) {
  let mode;
  for (let index = 0;index < args.length; index++) {
    const argument = args[index];
    const optionName = UNHANDLED_REJECTION_OPTION_NAMES.find((name) => argument === name || argument.startsWith(`${name}=`));
    if (!optionName)
      continue;
    const value = argument === optionName ? args[++index] : argument.slice(optionName.length + 1);
    if (UNHANDLED_REJECTION_MODES.has(value))
      mode = value;
  }
  return mode;
}
function getUnhandledRejectionMode(execArgv = STARTUP_EXEC_ARGV, nodeOptions = STARTUP_NODE_OPTIONS) {
  return findUnhandledRejectionMode(execArgv) ?? findUnhandledRejectionMode(splitNodeOptions(nodeOptions ?? "")) ?? "throw";
}
function captureUncaughtException(captureFn, error, origin) {
  captureFn(error, {
    mechanism: {
      type: origin === "unhandledRejection" ? "onunhandledrejection" : "onuncaughtexception",
      handled: false
    }
  });
}
function makeUncaughtExceptionHandler(captureFn, onFatalFn) {
  let calledFatalError = false;
  return Object.assign((error, origin) => {
    const userProvidedListenersCount = global.process.listeners("uncaughtException").filter((listener) => listener.name !== "domainUncaughtExceptionClear" && listener._posthogErrorHandler !== true).length;
    captureUncaughtException(captureFn, error, origin);
    if (!calledFatalError && userProvidedListenersCount === 0) {
      calledFatalError = true;
      onFatalFn(error);
    }
  }, {
    _posthogErrorHandler: true
  });
}
function addUncaughtExceptionListener(captureFn, onFatalFn, mode = STARTUP_UNHANDLED_REJECTION_MODE) {
  const process2 = globalThis.process;
  if (!process2)
    return;
  if (mode === "strict")
    return void process2.on("uncaughtExceptionMonitor", (error, origin) => captureUncaughtException(captureFn, error, origin));
  process2.on("uncaughtException", makeUncaughtExceptionHandler(captureFn, onFatalFn));
}
function addUnhandledRejectionListener(captureFn, mode = STARTUP_UNHANDLED_REJECTION_MODE) {
  const process2 = globalThis.process;
  if (!process2 || mode === "throw" || mode === "strict" || mode === "warn-with-error-code")
    return;
  process2.on("unhandledRejection", (reason) => {
    captureFn(reason, {
      mechanism: {
        type: "onunhandledrejection",
        handled: false
      }
    });
  });
}
var UNHANDLED_REJECTION_OPTION_NAMES, UNHANDLED_REJECTION_MODES, STARTUP_EXEC_ARGV, STARTUP_NODE_OPTIONS, STARTUP_UNHANDLED_REJECTION_MODE;
var init_autocapture = __esm(() => {
  UNHANDLED_REJECTION_OPTION_NAMES = [
    "--unhandled-rejections",
    "--unhandled_rejections"
  ];
  UNHANDLED_REJECTION_MODES = new Set([
    "throw",
    "strict",
    "warn",
    "warn-with-error-code",
    "none"
  ]);
  STARTUP_EXEC_ARGV = [
    ...globalThis.process?.execArgv ?? []
  ];
  STARTUP_NODE_OPTIONS = globalThis.process?.env?.NODE_OPTIONS;
  STARTUP_UNHANDLED_REJECTION_MODE = getUnhandledRejectionMode();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/error-tracking/index.mjs
class error_tracking_ErrorTracking {
  constructor(client, options, _logger) {
    this.client = client;
    this._exceptionAutocaptureEnabled = options.enableExceptionAutocapture || false;
    this._logger = _logger;
    this._rateLimiter = new BucketedRateLimiter({
      ...resolveExceptionRateLimiterConfig(options),
      refillInterval: 1e4,
      _logger: this._logger
    });
    this.startAutocaptureIfEnabled();
  }
  static isPreviouslyCapturedError(x) {
    return isObject2(x) && "__posthog_previously_captured_error" in x && x.__posthog_previously_captured_error === true;
  }
  static async buildEventMessage(builder, error, hint, distinctId, additionalProperties) {
    const properties = {
      ...additionalProperties
    };
    const exceptionProperties = builder.buildFromUnknown(error, hint);
    exceptionProperties.$exception_list = await builder.modifyFrames(exceptionProperties.$exception_list);
    const injectedReleaseId = getInjectedReleaseId();
    if (injectedReleaseId)
      properties.$release_id = injectedReleaseId;
    return {
      event: "$exception",
      distinctId,
      properties: {
        ...exceptionProperties,
        ...properties
      },
      _originatedFromCaptureException: true
    };
  }
  startAutocaptureIfEnabled() {
    if (this.isEnabled()) {
      addUncaughtExceptionListener(this.onException.bind(this), this.onFatalError.bind(this));
      addUnhandledRejectionListener(this.onException.bind(this));
    }
  }
  onException(exception, hint) {
    this.client.addPendingPromise((async () => {
      if (!error_tracking_ErrorTracking.isPreviouslyCapturedError(exception)) {
        const eventMessage = await error_tracking_ErrorTracking.buildEventMessage(this.client.getErrorPropertiesBuilder(), exception, hint);
        const exceptionProperties = eventMessage.properties;
        const exceptionType = exceptionProperties?.$exception_list[0]?.type ?? "Exception";
        const isRateLimited = this._rateLimiter.consumeRateLimit(exceptionType);
        if (isRateLimited)
          return void this._logger.info("Skipping exception capture because of client rate limiting.", {
            exception: exceptionType
          });
        return this.client._capturePreparedEvent(eventMessage, false);
      }
    })());
  }
  async onFatalError(exception) {
    console.error(exception);
    await this.client.shutdown(SHUTDOWN_TIMEOUT);
    globalThis.process.exit(1);
  }
  isEnabled() {
    return !this.client.isDisabled && this._exceptionAutocaptureEnabled;
  }
  shutdown() {
    this._rateLimiter.stop();
  }
}
var SHUTDOWN_TIMEOUT = 2000, error_tracking_default;
var init_error_tracking2 = __esm(() => {
  init_autocapture();
  init_dist();
  error_tracking_default = error_tracking_ErrorTracking;
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/storage-memory.mjs
class PostHogMemoryStorage {
  getProperty(key) {
    return this._memoryStorage[key];
  }
  setProperty(key, value) {
    this._memoryStorage[key] = value !== null ? value : undefined;
  }
  constructor() {
    this._memoryStorage = {};
  }
}
var init_storage_memory = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/capture-v1/config.mjs
function isCaptureMode(value) {
  return value === "v0" || value === "v1";
}
function resolveCaptureMode() {
  const envMode = "u" > typeof process ? process.env?.POSTHOG_CAPTURE_MODE : undefined;
  return isCaptureMode(envMode) ? envMode : "v0";
}
var init_config3 = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/capture-v1/routing.mjs
function isLegacyOnlyEvent(message) {
  return typeof message.event == "string" && message.event.startsWith(AI_EVENT_PREFIX);
}
var AI_EVENT_PREFIX = "$ai_", ANALYTICS_ROUTE = "analytics", AI_ROUTE = "ai";
var init_routing = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/capture-v1/errors.mjs
var CaptureV1Error;
var init_errors = __esm(() => {
  CaptureV1Error = class CaptureV1Error extends Error {
    constructor({ requestId, drops, retryExhausted, cause }) {
      super(CaptureV1Error.buildMessage(requestId, drops, retryExhausted, cause)), this.name = "CaptureV1Error";
      this.requestId = requestId;
      this.drops = drops;
      this.retryExhausted = retryExhausted;
      this.cause = cause;
    }
    static buildMessage(requestId, drops, retryExhausted, cause) {
      let message = `Capture V1 batch ${requestId} did not fully deliver: ${drops.length} dropped, ${retryExhausted.length} undelivered`;
      if (cause instanceof Error)
        message += ` (${cause.message})`;
      return message;
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/capture-v1/transform.mjs
function coerceBool(value) {
  if (typeof value == "boolean")
    return value;
  if (typeof value == "number")
    return value !== 0;
  if (typeof value == "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1")
      return true;
    if (normalized === "false" || normalized === "0")
      return false;
  }
}
function coerceString(value) {
  return typeof value == "string" ? value : undefined;
}
function isRecord2(value) {
  return typeof value == "object" && value !== null && !Array.isArray(value);
}
function toRfc3339(timestamp) {
  if (typeof timestamp == "string") {
    const asDate = new Date(timestamp);
    if (Number.isNaN(asDate.getTime()))
      return new Date().toISOString();
    const normalized = asDate.toISOString();
    const fractionalSeconds = timestamp.match(/\.(\d+)(?:Z|[+-]\d{2}:?\d{2})?$/i)?.[1];
    return fractionalSeconds && fractionalSeconds.length > 3 ? normalized.replace(/\.\d{3}Z$/, `.${fractionalSeconds}Z`) : normalized;
  }
  if (timestamp instanceof Date)
    return Number.isNaN(timestamp.getTime()) ? new Date().toISOString() : timestamp.toISOString();
  const asDate = timestamp == null ? new Date : new Date(timestamp);
  return Number.isNaN(asDate.getTime()) ? new Date().toISOString() : asDate.toISOString();
}
function relocateInto(properties, key, value) {
  if (value !== undefined && !(key in properties))
    properties[key] = value;
}
function buildV1Event(message) {
  const sourceProperties = isRecord2(message.properties) ? message.properties : {};
  const properties = {
    ...sourceProperties
  };
  const options = {};
  for (const { property, optionKey, coerce } of OPTION_SENTINELS)
    if (property in properties) {
      const coerced = coerce(properties[property]);
      if (coerced !== undefined)
        options[optionKey] = coerced;
      delete properties[property];
    }
  const topLevel = {};
  for (const { property, field } of TOPLEVEL_SENTINELS)
    if (property in properties) {
      const value = properties[property];
      if (typeof value == "string")
        topLevel[field] = value;
      delete properties[property];
    }
  delete properties.$lib;
  delete properties.$lib_version;
  relocateInto(properties, "$set", message.$set);
  relocateInto(properties, "$set_once", message.$set_once);
  return {
    event: String(message.event ?? ""),
    uuid: String(message.uuid ?? ""),
    distinct_id: String(message.distinct_id ?? ""),
    timestamp: toRfc3339(message.timestamp),
    ...topLevel,
    options,
    properties
  };
}
function buildV1Batch(messages, { createdAt, historicalMigration }) {
  const batch = {
    created_at: createdAt,
    batch: messages.map(buildV1Event)
  };
  if (historicalMigration)
    batch.historical_migration = true;
  return batch;
}
var OPTION_SENTINELS, TOPLEVEL_SENTINELS;
var init_transform = __esm(() => {
  OPTION_SENTINELS = [
    {
      property: "$cookieless_mode",
      optionKey: "cookieless_mode",
      coerce: coerceBool
    },
    {
      property: "$ignore_sent_at",
      optionKey: "disable_skew_correction",
      coerce: coerceBool
    },
    {
      property: "$process_person_profile",
      optionKey: "process_person_profile",
      coerce: coerceBool
    },
    {
      property: "$product_tour_id",
      optionKey: "product_tour_id",
      coerce: coerceString
    }
  ];
  TOPLEVEL_SENTINELS = [
    {
      property: "$session_id",
      field: "session_id"
    },
    {
      property: "$window_id",
      field: "window_id"
    }
  ];
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/capture-v1/sender.mjs
class V1CaptureSender {
  constructor(config, hooks) {
    this.config = config;
    this.maxBackoffMs = config.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.fetchFn = hooks.fetch;
    this.onError = hooks.onError;
    this.now = hooks.now ?? Date.now;
    this.sleep = hooks.sleep ?? ((ms) => new Promise((resolve) => safeSetTimeout(resolve, ms)));
    this.generateRequestId = hooks.generateRequestId ?? uuidv7;
    this.compress = hooks.compress ?? gzipCompress;
  }
  async sendV1Batch(messages) {
    if (messages.length === 0)
      return;
    const requestId = this.generateRequestId();
    const createdAt = new Date(this.now()).toISOString();
    const { batch } = buildV1Batch(messages, {
      createdAt,
      historicalMigration: this.config.historicalMigration
    });
    const url = `${this.config.host}${V1_ANALYTICS_PATH}`;
    const drops = [];
    let pending = batch;
    const maxAttempts = Math.max(1, this.config.maxAttempts);
    for (let attempt = 1;attempt <= maxAttempts; attempt++) {
      const isLastAttempt = attempt === maxAttempts;
      const payload = safeJsonStringify({
        created_at: createdAt,
        ...this.config.historicalMigration ? {
          historical_migration: true
        } : {},
        batch: pending
      });
      let captureAttempt;
      let retryDelayMs;
      try {
        captureAttempt = await this.sendOnce(url, payload, attempt, requestId);
        const { response, signal } = captureAttempt;
        const { status } = response;
        if (status < 200 || status >= 300)
          if (!isLastAttempt && RETRYABLE_STATUSES.has(status)) {
            const retryAfterMs = this.parseRetryAfter(response);
            await captureAttempt.waitFor(captureAttempt.cancelBody()).catch(() => {});
            retryDelayMs = this.backoffDelay(attempt, retryAfterMs);
          } else {
            const httpError = await this.buildHttpError(response, status, captureAttempt.waitFor);
            return this.surfaceBatchFailure(requestId, drops, pending, httpError);
          }
        else {
          let parsed;
          try {
            parsed = await captureAttempt.waitFor(this.parseResponse(response));
          } catch (error) {
            if (signal.aborted)
              throw error;
            return this.surfaceBatchFailure(requestId, drops, pending, new Error(`Capture V1 returned an unparseable ${status} response body`));
          }
          const retryable = this.classify(pending, parsed, drops);
          if (retryable.length === 0)
            return this.surfacePartialDrops(requestId, drops);
          if (isLastAttempt)
            return void this.onError(new CaptureV1Error({
              requestId,
              drops,
              retryExhausted: retryable.map((event) => event.uuid)
            }));
          pending = retryable;
          const retryAfterMs = this.parseRetryAfter(response);
          retryDelayMs = this.backoffDelay(attempt, retryAfterMs);
        }
      } catch (transportError) {
        if (captureAttempt && !captureAttempt.signal.aborted)
          throw transportError;
        if (isLastAttempt)
          return this.surfaceBatchFailure(requestId, drops, pending, transportError);
        retryDelayMs = this.backoffDelay(attempt);
      } finally {
        captureAttempt?.cleanup();
      }
      if (retryDelayMs !== undefined)
        await this.sleep(retryDelayMs);
    }
  }
  async sendOnce(url, payload, attempt, requestId) {
    const headers = this.buildHeaders(attempt, requestId);
    let body = payload;
    if (this.config.compressionEnabled) {
      const compressed = await this.compress(payload, this.config.isDebug);
      if (compressed !== null) {
        body = compressed;
        headers["Content-Encoding"] = "gzip";
      }
    }
    const controller = new AbortController;
    let timeoutPhase = "waiting for response headers";
    let timer;
    const deadline = new Promise((_resolve, reject) => {
      timer = safeSetTimeout(() => {
        const timeoutError = new Error(`Capture V1 request timed out ${timeoutPhase} after ${this.config.requestTimeoutMs}ms`);
        timeoutError.name = "AbortError";
        reject(timeoutError);
        controller.abort(timeoutError);
      }, this.config.requestTimeoutMs);
    });
    try {
      const fetchPromise = this.fetchFn(url, {
        method: "POST",
        headers,
        body,
        signal: controller.signal
      });
      let responseAccepted = false;
      fetchPromise.then((lateResponse) => {
        if (controller.signal.aborted && !responseAccepted)
          this.cancelBody(lateResponse);
      }).catch(() => {});
      const response = await Promise.race([
        fetchPromise,
        deadline
      ]);
      responseAccepted = true;
      timeoutPhase = "while reading the response body";
      let cleanedUp = false;
      let cancellation;
      const cancelBody = () => cancellation ??= this.cancelBody(response);
      return {
        response,
        signal: controller.signal,
        waitFor: (operation) => Promise.race([
          operation,
          deadline
        ]),
        cancelBody,
        cleanup: () => {
          if (cleanedUp)
            return;
          cleanedUp = true;
          clearTimeout(timer);
          if (controller.signal.aborted)
            cancelBody();
        }
      };
    } catch (error) {
      clearTimeout(timer);
      throw error;
    }
  }
  buildHeaders(attempt, requestId) {
    const sdkInfo = `${this.config.libraryId}/${this.config.libraryVersion}`;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.config.apiKey}`,
      "PostHog-Sdk-Info": sdkInfo,
      "PostHog-Attempt": String(attempt),
      "PostHog-Request-Id": requestId,
      "PostHog-Request-Timestamp": new Date(this.now()).toISOString()
    };
    if (this.config.userAgent)
      headers["User-Agent"] = this.config.userAgent;
    return headers;
  }
  classify(pending, parsed, drops) {
    const results = parsed.results ?? {};
    const retryable = [];
    for (const event of pending) {
      const result = results[event.uuid];
      if (result) {
        if (result.result === "drop")
          drops.push({
            uuid: event.uuid,
            details: result.details ?? undefined
          });
        else if (result.result === "retry")
          retryable.push(event);
      }
    }
    return retryable;
  }
  backoffDelay(attempt, retryAfterMs) {
    const exponential = Math.min(this.config.initialRetryDelayMs * 2 ** (attempt - 1), this.maxBackoffMs);
    if (retryAfterMs === undefined)
      return exponential;
    return Math.max(exponential, Math.min(retryAfterMs, this.maxBackoffMs));
  }
  parseRetryAfter(response) {
    const raw = response.headers?.get("Retry-After");
    if (!raw)
      return;
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const seconds = parseInt(trimmed, 10);
      return Number.isFinite(seconds) && seconds > 0 ? 1000 * seconds : undefined;
    }
    const dateMs = Date.parse(trimmed);
    if (Number.isNaN(dateMs))
      return;
    const delta = dateMs - this.now();
    return delta > 0 ? delta : undefined;
  }
  async parseResponse(response) {
    const text = await response.text();
    const parsed = JSON.parse(text);
    if (typeof parsed != "object" || parsed === null || Array.isArray(parsed))
      throw new Error("unexpected response shape");
    const results = parsed.results;
    if (results !== undefined && (typeof results != "object" || results === null || Array.isArray(results)))
      throw new Error("unexpected results shape");
    return {
      results: results ?? {}
    };
  }
  async buildHttpError(response, status, waitFor) {
    let bodyText = "";
    try {
      bodyText = (await waitFor(response.text())).slice(0, 512);
    } catch {}
    const suffix = bodyText ? `: ${bodyText}` : "";
    return new Error(`Capture V1 request failed with HTTP ${status}${suffix}`);
  }
  surfaceBatchFailure(requestId, drops, pending, cause) {
    this.onError(new CaptureV1Error({
      requestId,
      drops,
      retryExhausted: pending.map((event) => event.uuid),
      cause
    }));
  }
  surfacePartialDrops(requestId, drops) {
    if (drops.length > 0)
      this.onError(new CaptureV1Error({
        requestId,
        drops,
        retryExhausted: []
      }));
  }
  async cancelBody(response) {
    try {
      await response.body?.cancel();
    } catch {}
  }
}
var V1_ANALYTICS_PATH = "/i/v1/analytics/events", DEFAULT_MAX_BACKOFF_MS = 30000, RETRYABLE_STATUSES;
var init_sender = __esm(() => {
  init_dist();
  init_errors();
  init_transform();
  RETRYABLE_STATUSES = new Set([
    408,
    500,
    502,
    503,
    504
  ]);
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/ai-capture/routing.mjs
var AI_CAPTURE_ROUTE = "ai-capture", AI_CAPTURE_ENDPOINT_PATH = "/i/v0/ai/batch/", AI_MAX_EVENT_BYTES = 8388608, AI_BATCH_TARGET_BYTES = 5242880;
var init_routing2 = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/ai-capture/batching.mjs
function eventByteSize(message) {
  return encoder.encode(safeJsonStringify(message)).length;
}
function partitionAiBatch(messages, maxEventBytes = AI_MAX_EVENT_BYTES, targetBatchBytes = AI_BATCH_TARGET_BYTES) {
  const batches = [];
  const dropped = [];
  let current = [];
  let currentBytes = 0;
  for (const message of messages) {
    if (message === undefined)
      continue;
    const bytes = eventByteSize(message);
    if (bytes > maxEventBytes) {
      dropped.push({
        event: typeof message.event == "string" ? message.event : "unknown",
        bytes
      });
      continue;
    }
    if (current.length > 0 && currentBytes + bytes > targetBatchBytes) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(message);
    currentBytes += bytes;
  }
  if (current.length > 0)
    batches.push(current);
  return {
    batches,
    dropped
  };
}
var encoder;
var init_batching = __esm(() => {
  init_dist();
  init_routing2();
  encoder = new TextEncoder;
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/client.mjs
function emitDeprecationWarningOnce(id, message) {
  if (_emittedDeprecations.has(id))
    return;
  _emittedDeprecations.add(id);
  console.warn(`[PostHog] ${message}`);
}
function normalizeApiKey(value) {
  return typeof value == "string" ? value.trim() : "";
}
function normalizePersonalApiKey(value) {
  const normalizedValue = typeof value == "string" ? value.trim() : "";
  return normalizedValue || undefined;
}
function normalizeHost2(value) {
  const normalizedValue = typeof value == "string" ? value.trim() : "";
  return normalizedValue || DEFAULT_NODE_HOST;
}
function normalizeUnsetPersonProperties(value) {
  const propertyNames = Array.isArray(value) ? value : [
    value
  ];
  return propertyNames.filter((propertyName) => typeof propertyName == "string" && propertyName.trim().length > 0);
}
function buildFlagEventProperties(flagValues) {
  if (!flagValues)
    return {};
  const additionalProperties = {};
  for (const [feature, variant] of Object.entries(flagValues))
    additionalProperties[`$feature/${feature}`] = variant;
  const activeFlags = Object.keys(flagValues).filter((flag) => flagValues[flag] !== false).sort();
  if (activeFlags.length > 0)
    additionalProperties["$active_feature_flags"] = activeFlags;
  return additionalProperties;
}
var MINIMUM_POLLING_INTERVAL = 100, THIRTY_SECONDS = 30000, MAX_CACHE_SIZE = 50000, WAITUNTIL_DEBOUNCE_MS = 50, WAITUNTIL_MAX_WAIT_MS = 500, DEFAULT_NODE_HOST = "https://us.i.posthog.com", _emittedDeprecations, PostHogBackendClient;
var init_client = __esm(() => {
  init_version();
  init_dist();
  init_types3();
  init_feature_flag_evaluations();
  init_feature_flags();
  init_error_tracking2();
  init_storage_memory();
  init_config3();
  init_routing();
  init_sender();
  init_batching();
  init_routing2();
  _emittedDeprecations = new Set;
  PostHogBackendClient = class PostHogBackendClient extends PostHogCoreStateless {
    constructor(apiKey, options = {}) {
      const normalizedApiKey = normalizeApiKey(apiKey);
      const normalizedOptions = {
        ...options,
        maxQueueSize: options.maxQueueSize ?? 1e4,
        flushInterval: options.flushInterval ?? 5000,
        host: normalizeHost2(options.host),
        personalApiKey: normalizePersonalApiKey(options.secretKey ?? options.personalApiKey)
      };
      super(normalizedApiKey, normalizedOptions), this._memoryStorage = new PostHogMemoryStorage, this._aiCaptureRouteActive = false, this._minimalFlagCalledEvents = false;
      this.options = normalizedOptions;
      this.captureMode = resolveCaptureMode();
      this.enableFullAiCapture = normalizedOptions.enableFullAiCapture === true;
      this.context = this.initializeContext();
      this.options.featureFlagsPollingInterval = typeof normalizedOptions.featureFlagsPollingInterval == "number" ? Math.max(normalizedOptions.featureFlagsPollingInterval, MINIMUM_POLLING_INTERVAL) : THIRTY_SECONDS;
      if (typeof normalizedOptions.waitUntilDebounceMs == "number")
        this.options.waitUntilDebounceMs = Math.max(normalizedOptions.waitUntilDebounceMs, 0);
      if (typeof normalizedOptions.waitUntilMaxWaitMs == "number")
        this.options.waitUntilMaxWaitMs = Math.max(normalizedOptions.waitUntilMaxWaitMs, 0);
      if (!this.disabled && normalizedOptions.personalApiKey) {
        if (normalizedOptions.personalApiKey.includes("phc_"))
          throw new Error('Your Personal API key is invalid. These keys are prefixed with "phx_" and can be created in PostHog project settings.');
        const shouldEnableLocalEvaluation = normalizedOptions.enableLocalEvaluation !== false;
        if (shouldEnableLocalEvaluation)
          this.featureFlagsPoller = new FeatureFlagsPoller({
            pollingInterval: this.options.featureFlagsPollingInterval,
            personalApiKey: normalizedOptions.personalApiKey,
            projectApiKey: normalizedApiKey,
            timeout: normalizedOptions.requestTimeout ?? 1e4,
            host: this.host,
            fetch: normalizedOptions.fetch,
            onError: (err) => {
              this._events.emit("error", err);
            },
            onLoad: (count) => {
              this._events.emit("localEvaluationFlagsLoaded", count);
            },
            onMinimalFlagCalledEvents: (enabled) => {
              this._minimalFlagCalledEvents = enabled;
            },
            customHeaders: this.getCustomHeaders(),
            cacheProvider: normalizedOptions.flagDefinitionCacheProvider,
            strictLocalEvaluation: normalizedOptions.strictLocalEvaluation,
            evaluationContexts: normalizedOptions.evaluationContexts ?? normalizedOptions.evaluationEnvironments
          });
      }
      this.errorTracking = new error_tracking_default(this, normalizedOptions, this._logger);
      this.distinctIdHasSentFlagCalls = {};
      this.maxCacheSize = normalizedOptions.maxCacheSize || MAX_CACHE_SIZE;
    }
    enqueue(type, message, options, explicitRoute) {
      super.enqueue(type, message, options, explicitRoute);
      this.scheduleDebouncedFlush();
    }
    _flushEventsAndSpans(skipThrottledSpans = false) {
      const events = this.flushWithPendingPromises();
      if (!this._traces || skipThrottledSpans && this._traces.throttled)
        return events;
      return allSettled([
        events,
        this._traces.flush().catch(() => {})
      ]).then(([eventsResult]) => {
        if (eventsResult.status === "rejected")
          throw eventsResult.reason;
      });
    }
    flushAutomatic() {
      return this._flushKeepingRuntimeAlive(true);
    }
    async flush() {
      return this._flushKeepingRuntimeAlive(false);
    }
    _flushKeepingRuntimeAlive(skipThrottledSpans) {
      const flushPromise = this._flushEventsAndSpans(skipThrottledSpans);
      const waitUntil = this.options.waitUntil;
      if (waitUntil && !this._waitUntilCycle)
        try {
          waitUntil(flushPromise.catch(() => {}));
        } catch {}
      return flushPromise;
    }
    scheduleDebouncedFlush() {
      const waitUntil = this.options.waitUntil;
      if (!waitUntil)
        return;
      if (this.disabled || this.optedOut)
        return;
      if (!this._waitUntilCycle) {
        let resolve;
        const promise = new Promise((r) => {
          resolve = r;
        });
        try {
          waitUntil(promise);
        } catch {
          return;
        }
        this._waitUntilCycle = {
          resolve,
          startedAt: Date.now(),
          timer: undefined
        };
      }
      const elapsed = Date.now() - this._waitUntilCycle.startedAt;
      const maxWaitMs = this.options.waitUntilMaxWaitMs ?? WAITUNTIL_MAX_WAIT_MS;
      const flushNow = elapsed >= maxWaitMs;
      if (this._waitUntilCycle.timer !== undefined)
        clearTimeout(this._waitUntilCycle.timer);
      if (flushNow)
        return void this.resolveWaitUntilFlush();
      const debounceMs = this.options.waitUntilDebounceMs ?? WAITUNTIL_DEBOUNCE_MS;
      this._waitUntilCycle.timer = safeSetTimeout(() => {
        this.resolveWaitUntilFlush();
      }, debounceMs);
    }
    _consumeWaitUntilCycle() {
      const cycle = this._waitUntilCycle;
      if (cycle) {
        clearTimeout(cycle.timer);
        this._waitUntilCycle = undefined;
      }
      return cycle?.resolve;
    }
    async resolveWaitUntilFlush() {
      const resolve = this._consumeWaitUntilCycle();
      try {
        await this._flushEventsAndSpans();
      } catch {} finally {
        resolve?.();
      }
    }
    getPersistedProperty(key) {
      return this._memoryStorage.getProperty(key);
    }
    setPersistedProperty(key, value) {
      return this._memoryStorage.setProperty(key, value);
    }
    fetch(url, options) {
      return this.options.fetch ? this.options.fetch(url, options) : fetch(url, options);
    }
    getQueueRouteKey(message) {
      return this.captureMode === "v1" && isLegacyOnlyEvent(message) ? AI_ROUTE : ANALYTICS_ROUTE;
    }
    persistedQueueKeyForRoute(route) {
      if (route === AI_CAPTURE_ROUTE)
        return types_PostHogPersistedProperty.AiCaptureQueue;
      return route === AI_ROUTE ? types_PostHogPersistedProperty.AiQueue : types_PostHogPersistedProperty.Queue;
    }
    getActiveQueueRoutes() {
      const routes = this.captureMode === "v1" ? [
        ANALYTICS_ROUTE,
        AI_ROUTE
      ] : [
        ANALYTICS_ROUTE
      ];
      if (this._aiCaptureRouteActive)
        routes.push(AI_CAPTURE_ROUTE);
      return routes;
    }
    getBatchEndpointPath(route) {
      return route === AI_CAPTURE_ROUTE ? AI_CAPTURE_ENDPOINT_PATH : super.getBatchEndpointPath(route);
    }
    async sendBatch(batchMessages, retryOptions, route = ANALYTICS_ROUTE) {
      if (route === AI_CAPTURE_ROUTE)
        return this.sendAiCaptureBatch(batchMessages, retryOptions);
      if (this.captureMode !== "v1" || route === AI_ROUTE)
        return super.sendBatch(batchMessages, retryOptions, route);
      const v1Events = batchMessages.filter((message) => message !== undefined);
      await this.getV1Sender().sendV1Batch(v1Events);
    }
    async sendAiCaptureBatch(batchMessages, retryOptions) {
      const { batches, dropped } = partitionAiBatch(batchMessages);
      for (const { event, bytes } of dropped) {
        const message = `Event ${event} (${bytes} bytes) exceeds the ${AI_MAX_EVENT_BYTES / 1048576}MiB limit for ${AI_CAPTURE_ENDPOINT_PATH}, dropping.`;
        this._logger.error(message);
        this._events.emit("error", new Error(message));
      }
      for (const batch of batches)
        await this.sendAiSubBatch(batch, retryOptions);
    }
    async sendAiSubBatch(batch, retryOptions) {
      try {
        await super.sendBatch(batch, retryOptions, AI_CAPTURE_ROUTE);
      } catch (err) {
        if (!isPostHogFetchContentTooLargeError(err))
          throw err;
        if (batch.length === 1) {
          const [event] = batch;
          const eventName = typeof event.event == "string" ? event.event : "unknown";
          const message = `Event ${eventName} (${eventByteSize(event)} bytes) was rejected with 413 by ${AI_CAPTURE_ENDPOINT_PATH} on its own, dropping.`;
          this._logger.error(message);
          this._events.emit("error", new Error(message));
          return;
        }
        const mid = Math.ceil(batch.length / 2);
        await this.sendAiSubBatch(batch.slice(0, mid), retryOptions);
        await this.sendAiSubBatch(batch.slice(mid), retryOptions);
      }
    }
    getV1Sender() {
      if (!this._v1Sender)
        this._v1Sender = new V1CaptureSender({
          host: this.host,
          apiKey: this.apiKey,
          libraryId: this.getLibraryId(),
          libraryVersion: this.getLibraryVersion(),
          userAgent: this.getCustomUserAgent() || undefined,
          historicalMigration: this.historicalMigration,
          compressionEnabled: !this.disableCompression,
          requestTimeoutMs: this.requestTimeout,
          maxAttempts: (this.options.fetchRetryCount ?? 3) + 1,
          initialRetryDelayMs: this.options.fetchRetryDelay ?? 3000,
          isDebug: this.isDebug
        }, {
          fetch: (url, fetchOptions) => this.fetch(url, fetchOptions),
          onError: (error) => this._events.emit("error", error),
          compress: (payload) => this.compressPayload(payload)
        });
      return this._v1Sender;
    }
    getLibraryVersion() {
      return version2;
    }
    get metrics() {
      if (!this._metrics)
        this._metrics = new PostHogMetrics(this, resolveMetricsConfig(this.options.metrics), this._logger);
      return this._metrics;
    }
    initializeSpanContextManager() {
      return new SyncSpanContextManager;
    }
    hostResourceAttributes() {
      return {};
    }
    get _spanContextManager() {
      if (!this._spanContext)
        this._spanContext = this.initializeSpanContextManager();
      return this._spanContext;
    }
    get _tracesPipeline() {
      if (!this.options.traces)
        return;
      if (!this._traces)
        this._traces = new PostHogTraces(this, resolveTracesConfig(this.options.traces, this.hostResourceAttributes(), this._logger), this._logger, () => this._tracingContext(), this._spanContextManager, () => this.scheduleDebouncedFlush());
      return this._traces;
    }
    _tracingContext() {
      const context = this.context?.get();
      return {
        distinctId: context?.distinctId,
        sessionId: context?.sessionId
      };
    }
    startSpan(name, options) {
      return this._tracesPipeline?.startSpan(name, options) ?? inertSpan(options, this._spanContextManager.active());
    }
    withSpan(name, optionsOrFn, maybeFn) {
      const options = typeof optionsOrFn == "function" ? undefined : optionsOrFn;
      const fn = typeof optionsOrFn == "function" ? optionsOrFn : maybeFn;
      const pipeline = this._tracesPipeline;
      if (!pipeline)
        return runWithActiveSpan(this._spanContextManager, inertSpan(options, this._spanContextManager.active()), fn);
      return options ? pipeline.withSpan(name, options, fn) : pipeline.withSpan(name, fn);
    }
    getActiveSpan() {
      return this._spanContextManager.active() ?? null;
    }
    getCustomUserAgent() {
      return `${this.getLibraryId()}/${this.getLibraryVersion()}`;
    }
    getEvaluationRuntime() {
      return "server";
    }
    getCommonEventProperties() {
      const commonProperties = super.getCommonEventProperties();
      if (this.options.isServer ?? true)
        commonProperties.$is_server = true;
      return commonProperties;
    }
    enable() {
      return super.optIn();
    }
    disable() {
      return super.optOut();
    }
    debug(enabled = true) {
      super.debug(enabled);
      this.featureFlagsPoller?.debug(enabled);
    }
    _warnIfInvalidCapture(props, stringArgumentWarning, exceptionCaptureWarning) {
      if (typeof props == "string")
        this._logger.warn(stringArgumentWarning);
      if (props.event === "$exception" && !props._originatedFromCaptureException)
        this._logger.warn(exceptionCaptureWarning);
    }
    _sendPreparedEvent(type, props, immediate, prepareOptions, explicitRoute) {
      return this.addPendingPromise(this._prepareEventMessage(props, prepareOptions).then(({ distinctId, event, properties, options }) => {
        const captureOptions = {
          timestamp: options.timestamp,
          disableGeoip: options.disableGeoip,
          uuid: options.uuid
        };
        const message = {
          distinctId,
          event,
          properties: {
            ...properties,
            ...this.getCommonEventProperties()
          }
        };
        return immediate ? this.sendImmediate(type, message, captureOptions, explicitRoute) : this.enqueue(type, message, captureOptions, explicitRoute);
      }).catch((err) => {
        if (err)
          console.error(err);
      }));
    }
    _capturePreparedEvent(props, immediate) {
      return this._sendPreparedEvent("capture", props, immediate);
    }
    capture(props) {
      this._warnIfInvalidCapture(props, "Called capture() with a string as the first argument when an object was expected.", "Using `posthog.capture('$exception')` is unreliable because it does not attach required metadata. Use `posthog.captureException(error)` instead, which attaches required metadata automatically.");
      this._capturePreparedEvent(props, false);
    }
    async captureImmediate(props) {
      this._warnIfInvalidCapture(props, "Called captureImmediate() with a string as the first argument when an object was expected.", "Capturing a `$exception` event via `posthog.captureImmediate('$exception')` is unreliable because it does not attach required metadata. Use `posthog.captureExceptionImmediate(error)` instead, which attaches this metadata by default.");
      return this._capturePreparedEvent(props, true);
    }
    captureAi(props) {
      if (this.disabled)
        return;
      const uuid = getEventUuid(props.uuid, uuidv7);
      this._sendPreparedAiEvent({
        ...props,
        uuid
      }, false);
      return uuid;
    }
    async captureAiImmediate(props) {
      if (this.disabled)
        return;
      const uuid = getEventUuid(props.uuid, uuidv7);
      await this._sendPreparedAiEvent({
        ...props,
        uuid
      }, true);
      return uuid;
    }
    _sendPreparedAiEvent(props, immediate) {
      if (typeof props?.event == "string" && !props.event.startsWith("$ai_"))
        this._logger.debug(`captureAi called with non-AI event ${props.event}; routing it to the AI endpoint anyway.`);
      this._aiCaptureRouteActive = true;
      return this._sendPreparedEvent("capture", props, immediate, undefined, AI_CAPTURE_ROUTE);
    }
    identify({ distinctId, properties = {}, disableGeoip }) {
      const { $set, $set_once, $anon_distinct_id, ...rest } = properties;
      const setProps = $set || rest;
      const setOnceProps = $set_once || {};
      const eventProperties = {
        $set: setProps,
        $set_once: setOnceProps,
        $anon_distinct_id: $anon_distinct_id ?? undefined
      };
      this._sendPreparedEvent("identify", {
        distinctId,
        event: "$identify",
        properties: eventProperties,
        disableGeoip
      }, false, {
        includeContextProperties: false
      });
    }
    async identifyImmediate({ distinctId, properties = {}, disableGeoip }) {
      const { $set, $set_once, $anon_distinct_id, ...rest } = properties;
      const setProps = $set || rest;
      const setOnceProps = $set_once || {};
      const eventProperties = {
        $set: setProps,
        $set_once: setOnceProps,
        $anon_distinct_id: $anon_distinct_id ?? undefined
      };
      await this._sendPreparedEvent("identify", {
        distinctId,
        event: "$identify",
        properties: eventProperties,
        disableGeoip
      }, true, {
        includeContextProperties: false
      });
    }
    setPersonProperties({ distinctId, properties = {}, propertiesOnce = {} }) {
      if (Object.keys(properties).length === 0 && Object.keys(propertiesOnce).length === 0)
        return;
      const eventProperties = {};
      if (Object.keys(properties).length > 0)
        eventProperties.$set = properties;
      if (Object.keys(propertiesOnce).length > 0)
        eventProperties.$set_once = propertiesOnce;
      this.capture({
        distinctId,
        event: "$set",
        properties: eventProperties
      });
    }
    unsetPersonProperties({ distinctId, properties }) {
      const propertyNames = normalizeUnsetPersonProperties(properties);
      if (propertyNames.length === 0)
        return;
      this.capture({
        distinctId,
        event: "$set",
        properties: {
          $unset: propertyNames
        }
      });
    }
    alias(data) {
      this._sendPreparedEvent("alias", {
        distinctId: data.distinctId,
        event: "$create_alias",
        properties: {
          distinct_id: data.distinctId,
          alias: data.alias
        },
        disableGeoip: data.disableGeoip
      }, false, {
        includeContextProperties: false
      });
    }
    async aliasImmediate(data) {
      await this._sendPreparedEvent("alias", {
        distinctId: data.distinctId,
        event: "$create_alias",
        properties: {
          distinct_id: data.distinctId,
          alias: data.alias
        },
        disableGeoip: data.disableGeoip
      }, true, {
        includeContextProperties: false
      });
    }
    isLocalEvaluationReady() {
      return this.featureFlagsPoller?.isLocalEvaluationReady() ?? false;
    }
    async waitForLocalEvaluationReady(timeoutMs = THIRTY_SECONDS) {
      if (this.isLocalEvaluationReady())
        return true;
      if (this.featureFlagsPoller === undefined)
        return false;
      return new Promise((resolve) => {
        const timeout = setTimeout(() => {
          cleanup();
          resolve(false);
        }, timeoutMs);
        const cleanup = this._events.on("localEvaluationFlagsLoaded", (count) => {
          clearTimeout(timeout);
          cleanup();
          resolve(count > 0);
        });
      });
    }
    _resolveDistinctId(distinctIdOrOptions, options) {
      if (typeof distinctIdOrOptions == "string")
        return {
          distinctId: distinctIdOrOptions,
          options
        };
      return {
        distinctId: this.context?.get()?.distinctId,
        options: distinctIdOrOptions
      };
    }
    async _getFeatureFlagResult(key, distinctId, options = {}, matchValue) {
      if (this.disabled)
        return void this._logger.warn("The client is disabled");
      const sendFeatureFlagEvents = options.sendFeatureFlagEvents ?? true;
      if (this._flagOverrides !== undefined && key in this._flagOverrides) {
        const overrideValue = this._flagOverrides[key];
        if (overrideValue === undefined)
          return;
        const overridePayload = this._payloadOverrides?.[key];
        return {
          key,
          enabled: overrideValue !== false,
          variant: typeof overrideValue == "string" ? overrideValue : undefined,
          payload: overridePayload
        };
      }
      const { groups, disableGeoip } = options;
      let { onlyEvaluateLocally, personProperties, groupProperties } = options;
      const adjustedProperties = this.addLocalPersonAndGroupProperties(distinctId, groups, personProperties, groupProperties);
      personProperties = adjustedProperties.allPersonProperties;
      groupProperties = adjustedProperties.allGroupProperties;
      const evaluationContext = this.createFeatureFlagEvaluationContext(distinctId, groups, this.personPropertiesForLocalEvaluation(distinctId, personProperties), groupProperties);
      if (onlyEvaluateLocally == undefined)
        onlyEvaluateLocally = this.options.strictLocalEvaluation ?? false;
      let result;
      let flagWasLocallyEvaluated = false;
      let requestId;
      let evaluatedAt;
      let featureFlagError;
      let flagId;
      let flagVersion;
      let flagReason;
      let flagHasExperiment;
      const localEvaluationEnabled = this.featureFlagsPoller !== undefined;
      if (localEvaluationEnabled) {
        await this.featureFlagsPoller?.loadFeatureFlags();
        const flag = this.featureFlagsPoller?.featureFlagsByKey[key];
        if (flag)
          try {
            const localResult = await this.featureFlagsPoller?.computeFlagAndPayloadLocally(flag, evaluationContext, {
              matchValue
            });
            if (localResult) {
              flagWasLocallyEvaluated = true;
              const value = localResult.value;
              flagId = flag.id;
              flagReason = "Evaluated locally";
              flagHasExperiment = flag.has_experiment;
              result = {
                key,
                enabled: value !== false,
                variant: typeof value == "string" ? value : undefined,
                payload: localResult.payload ?? undefined
              };
            }
          } catch (e) {
            if (e instanceof RequiresServerEvaluation || e instanceof InconclusiveMatchError)
              this._logger?.info(`${e.name} when computing flag locally: ${key}: ${e.message}`);
            else
              throw e;
          }
      }
      if (!flagWasLocallyEvaluated && !onlyEvaluateLocally) {
        const flagsResponse = await super.getFeatureFlagDetailsStateless(evaluationContext.distinctId, evaluationContext.groups, personProperties, groupProperties, disableGeoip, [
          key
        ]);
        if (flagsResponse === undefined)
          featureFlagError = FeatureFlagError2.UNKNOWN_ERROR;
        else {
          this._minimalFlagCalledEvents = flagsResponse.minimalFlagCalledEvents === true;
          requestId = flagsResponse.requestId;
          evaluatedAt = flagsResponse.evaluatedAt;
          const errors = [];
          if (flagsResponse.errorsWhileComputingFlags)
            errors.push(FeatureFlagError2.ERRORS_WHILE_COMPUTING);
          if (flagsResponse.quotaLimited?.includes("feature_flags"))
            errors.push(FeatureFlagError2.QUOTA_LIMITED);
          const flagDetail = flagsResponse.flags[key];
          if (flagDetail === undefined)
            errors.push(FeatureFlagError2.FLAG_MISSING);
          else {
            flagId = flagDetail.metadata?.id;
            flagVersion = flagDetail.metadata?.version;
            flagReason = flagDetail.reason?.description ?? flagDetail.reason?.code;
            flagHasExperiment = flagDetail.metadata?.has_experiment;
            let parsedPayload;
            if (flagDetail.metadata?.payload !== undefined)
              try {
                parsedPayload = JSON.parse(flagDetail.metadata.payload);
              } catch {
                parsedPayload = flagDetail.metadata.payload;
              }
            result = {
              key,
              enabled: flagDetail.enabled,
              variant: flagDetail.variant ?? undefined,
              payload: parsedPayload
            };
          }
          if (errors.length > 0)
            featureFlagError = errors.join(",");
        }
      }
      if (sendFeatureFlagEvents) {
        const response = result === undefined ? undefined : result.enabled === false ? false : result.variant ?? true;
        const properties = {
          $feature_flag: key,
          $feature_flag_response: response,
          $feature_flag_id: flagId,
          $feature_flag_version: flagVersion,
          $feature_flag_reason: flagReason,
          locally_evaluated: flagWasLocallyEvaluated,
          [`$feature/${key}`]: response,
          $feature_flag_request_id: requestId,
          $feature_flag_evaluated_at: flagWasLocallyEvaluated ? Date.now() : evaluatedAt
        };
        if (flagHasExperiment !== undefined)
          properties.$feature_flag_has_experiment = flagHasExperiment;
        if (flagWasLocallyEvaluated && this.featureFlagsPoller) {
          const flagDefinitionsLoadedAt = this.featureFlagsPoller.getFlagDefinitionsLoadedAt();
          if (flagDefinitionsLoadedAt !== undefined)
            properties.$feature_flag_definitions_loaded_at = flagDefinitionsLoadedAt;
        }
        if (featureFlagError)
          properties.$feature_flag_error = featureFlagError;
        this._captureFlagCalledEventIfNeeded({
          distinctId,
          key,
          response,
          groups,
          disableGeoip,
          properties
        });
      }
      if (result !== undefined && this._payloadOverrides !== undefined && key in this._payloadOverrides)
        result = {
          ...result,
          payload: this._payloadOverrides[key]
        };
      return result;
    }
    async getFeatureFlag(key, distinctId, options) {
      emitDeprecationWarningOnce("getFeatureFlag", "`getFeatureFlag` is deprecated and will be removed in a future major version. Use `posthog.evaluateFlags(distinctId, ...)` and call `flags.getFlag(key)` instead — this consolidates flag evaluation into a single `/flags` request per incoming request.");
      const result = await this._getFeatureFlagResult(key, distinctId, {
        ...options,
        sendFeatureFlagEvents: options?.sendFeatureFlagEvents ?? this.options.sendFeatureFlagEvent ?? true
      });
      if (result === undefined)
        return;
      if (result.enabled === false)
        return false;
      return result.variant ?? true;
    }
    async getFeatureFlagPayload(key, distinctId, matchValue, options) {
      emitDeprecationWarningOnce("getFeatureFlagPayload", "`getFeatureFlagPayload` is deprecated and will be removed in a future major version. Use `posthog.evaluateFlags(distinctId, ...)` and call `flags.getFlagPayload(key)` instead — this consolidates flag evaluation into a single `/flags` request per incoming request.");
      if (this._payloadOverrides !== undefined && key in this._payloadOverrides)
        return this._payloadOverrides[key];
      const result = await this._getFeatureFlagResult(key, distinctId, {
        ...options,
        sendFeatureFlagEvents: false
      }, matchValue);
      if (result === undefined)
        return;
      return result.payload ?? null;
    }
    async getFeatureFlagResult(key, distinctIdOrOptions, options) {
      const { distinctId: resolvedDistinctId, options: resolvedOptions } = this._resolveDistinctId(distinctIdOrOptions, options);
      if (!resolvedDistinctId)
        return void this._logger.warn("[PostHog] distinctId is required — pass it explicitly or use withContext()");
      return this._getFeatureFlagResult(key, resolvedDistinctId, {
        ...resolvedOptions,
        sendFeatureFlagEvents: resolvedOptions?.sendFeatureFlagEvents ?? this.options.sendFeatureFlagEvent ?? true
      });
    }
    async getRemoteConfigPayload(flagKey) {
      if (this.disabled)
        return void this._logger.warn("The client is disabled");
      if (!this.options.personalApiKey)
        throw new Error("Personal API key is required for remote config payload decryption");
      const response = await this._requestRemoteConfigPayload(flagKey);
      if (!response)
        return;
      const parsed = await response.json();
      if (typeof parsed == "string")
        try {
          return JSON.parse(parsed);
        } catch (e) {}
      return parsed;
    }
    async isFeatureEnabled(key, distinctId, options) {
      emitDeprecationWarningOnce("isFeatureEnabled", "`isFeatureEnabled` is deprecated and will be removed in a future major version. Use `posthog.evaluateFlags(distinctId, ...)` and call `flags.isEnabled(key)` instead — this consolidates flag evaluation into a single `/flags` request per incoming request.");
      const result = await this._getFeatureFlagResult(key, distinctId, {
        ...options,
        sendFeatureFlagEvents: options?.sendFeatureFlagEvents ?? this.options.sendFeatureFlagEvent ?? true
      });
      if (result === undefined)
        return;
      if (result.enabled === false)
        return false;
      const feat = result.variant ?? true;
      return !!feat || false;
    }
    async getAllFlags(distinctIdOrOptions, options) {
      const { distinctId: resolvedDistinctId, options: resolvedOptions } = this._resolveDistinctId(distinctIdOrOptions, options);
      if (!resolvedDistinctId) {
        this._logger.warn("[PostHog] distinctId is required to get feature flags — pass it explicitly or use withContext()");
        return {};
      }
      const response = await this.getAllFlagsAndPayloads(resolvedDistinctId, resolvedOptions);
      return response.featureFlags || {};
    }
    async getAllFlagsAndPayloads(distinctIdOrOptions, options) {
      const { distinctId: resolvedDistinctId, options: resolvedOptions } = this._resolveDistinctId(distinctIdOrOptions, options);
      if (!resolvedDistinctId) {
        this._logger.warn("[PostHog] distinctId is required to get feature flags and payloads — pass it explicitly or use withContext()");
        return {
          featureFlags: {},
          featureFlagPayloads: {}
        };
      }
      if (this.disabled) {
        this._logger.warn("The client is disabled");
        return {
          featureFlags: {},
          featureFlagPayloads: {}
        };
      }
      const { groups, disableGeoip, flagKeys } = resolvedOptions || {};
      let { onlyEvaluateLocally, personProperties, groupProperties } = resolvedOptions || {};
      const adjustedProperties = this.addLocalPersonAndGroupProperties(resolvedDistinctId, groups, personProperties, groupProperties);
      personProperties = adjustedProperties.allPersonProperties;
      groupProperties = adjustedProperties.allGroupProperties;
      const evaluationContext = this.createFeatureFlagEvaluationContext(resolvedDistinctId, groups, this.personPropertiesForLocalEvaluation(resolvedDistinctId, personProperties), groupProperties);
      if (onlyEvaluateLocally == undefined)
        onlyEvaluateLocally = this.options.strictLocalEvaluation ?? false;
      const localEvaluationResult = await this.featureFlagsPoller?.getAllFlagsAndPayloads(evaluationContext, flagKeys);
      let featureFlags = {};
      let featureFlagPayloads = {};
      let fallbackToFlags = true;
      if (localEvaluationResult) {
        featureFlags = localEvaluationResult.response;
        featureFlagPayloads = localEvaluationResult.payloads;
        fallbackToFlags = localEvaluationResult.fallbackToFlags;
      }
      if (fallbackToFlags && !onlyEvaluateLocally) {
        const remoteEvaluationResult = await super.getFeatureFlagsAndPayloadsStateless(evaluationContext.distinctId, evaluationContext.groups, personProperties, groupProperties, disableGeoip, flagKeys);
        featureFlags = {
          ...featureFlags,
          ...remoteEvaluationResult.flags || {}
        };
        featureFlagPayloads = {
          ...featureFlagPayloads,
          ...remoteEvaluationResult.payloads || {}
        };
      }
      if (this._flagOverrides !== undefined)
        featureFlags = {
          ...featureFlags,
          ...this._flagOverrides
        };
      if (this._payloadOverrides !== undefined)
        featureFlagPayloads = {
          ...featureFlagPayloads,
          ...this._payloadOverrides
        };
      return {
        featureFlags,
        featureFlagPayloads
      };
    }
    async evaluateFlags(distinctIdOrOptions, options) {
      const { distinctId: resolvedDistinctId, options: resolvedOptions } = this._resolveDistinctId(distinctIdOrOptions, options);
      if (!resolvedDistinctId) {
        this._logger.warn("[PostHog] distinctId is required to evaluate feature flags — pass it explicitly or use withContext()");
        return new FeatureFlagEvaluations({
          host: this._getFeatureFlagEvaluationsHost(),
          distinctId: "",
          flags: {}
        });
      }
      if (this.disabled) {
        this._logger.warn("The client is disabled");
        return new FeatureFlagEvaluations({
          host: this._getFeatureFlagEvaluationsHost(),
          distinctId: resolvedDistinctId,
          flags: {}
        });
      }
      const { groups, disableGeoip } = resolvedOptions || {};
      const flagKeys = resolvedOptions?.flagKeys ?? undefined;
      if (flagKeys?.length === 0)
        return new FeatureFlagEvaluations({
          host: this._getFeatureFlagEvaluationsHost(),
          distinctId: resolvedDistinctId,
          groups,
          disableGeoip,
          flags: {}
        });
      let { onlyEvaluateLocally, personProperties, groupProperties } = resolvedOptions || {};
      const adjustedProperties = this.addLocalPersonAndGroupProperties(resolvedDistinctId, groups, personProperties, groupProperties);
      personProperties = adjustedProperties.allPersonProperties;
      groupProperties = adjustedProperties.allGroupProperties;
      const evaluationContext = this.createFeatureFlagEvaluationContext(resolvedDistinctId, groups, this.personPropertiesForLocalEvaluation(resolvedDistinctId, personProperties), groupProperties);
      if (onlyEvaluateLocally == undefined)
        onlyEvaluateLocally = this.options.strictLocalEvaluation ?? false;
      const requestedFlagKeys = flagKeys ? new Set(flagKeys) : undefined;
      const records = {};
      let requestId;
      let evaluatedAt;
      let errorsWhileComputing = false;
      let quotaLimited = false;
      const localResult = await this.featureFlagsPoller?.getAllFlagsAndPayloads(evaluationContext, flagKeys);
      const locallyEvaluatedKeys = new Set;
      if (localResult)
        for (const [key, value] of Object.entries(localResult.response)) {
          const flagDef = this.featureFlagsPoller?.featureFlagsByKey[key];
          records[key] = {
            key,
            enabled: value !== false,
            variant: typeof value == "string" ? value : undefined,
            payload: localResult.payloads[key],
            id: flagDef?.id,
            version: undefined,
            reason: "Evaluated locally",
            locallyEvaluated: true,
            hasExperiment: flagDef?.has_experiment
          };
          locallyEvaluatedKeys.add(key);
        }
      const requestedFlagMissingLocally = requestedFlagKeys !== undefined && Array.from(requestedFlagKeys).some((key) => this.featureFlagsPoller?.featureFlagsByKey[key] === undefined);
      const fallbackToFlags = localResult ? localResult.fallbackToFlags || requestedFlagMissingLocally : true;
      if (fallbackToFlags && !onlyEvaluateLocally) {
        const details = await super.getFeatureFlagDetailsStateless(evaluationContext.distinctId, evaluationContext.groups, personProperties, groupProperties, disableGeoip, flagKeys);
        if (details) {
          this._minimalFlagCalledEvents = details.minimalFlagCalledEvents === true;
          requestId = details.requestId;
          evaluatedAt = details.evaluatedAt;
          errorsWhileComputing = Boolean(details.errorsWhileComputingFlags);
          quotaLimited = Array.isArray(details.quotaLimited) && details.quotaLimited.includes("feature_flags");
          for (const [key, detail] of Object.entries(details.flags)) {
            if (locallyEvaluatedKeys.has(key))
              continue;
            let parsedPayload;
            if (detail.metadata?.payload !== undefined)
              try {
                parsedPayload = JSON.parse(detail.metadata.payload);
              } catch {
                parsedPayload = detail.metadata.payload;
              }
            records[key] = {
              key,
              enabled: detail.enabled,
              variant: detail.variant,
              payload: parsedPayload,
              id: detail.metadata?.id,
              version: detail.metadata?.version,
              reason: detail.reason?.description ?? detail.reason?.code,
              locallyEvaluated: false,
              hasExperiment: detail.metadata?.has_experiment
            };
          }
        }
      }
      if (this._flagOverrides !== undefined)
        for (const [key, value] of Object.entries(this._flagOverrides)) {
          if (value === undefined) {
            delete records[key];
            continue;
          }
          const existing = records[key];
          records[key] = {
            key,
            enabled: value !== false,
            variant: typeof value == "string" ? value : undefined,
            payload: existing?.payload,
            id: existing?.id,
            version: existing?.version,
            reason: existing?.reason,
            locallyEvaluated: existing?.locallyEvaluated ?? false,
            hasExperiment: existing?.hasExperiment
          };
        }
      if (this._payloadOverrides !== undefined)
        for (const [key, payload] of Object.entries(this._payloadOverrides)) {
          const existing = records[key];
          if (existing)
            records[key] = {
              ...existing,
              payload
            };
        }
      if (requestedFlagKeys !== undefined) {
        for (const key of Object.keys(records))
          if (!requestedFlagKeys.has(key))
            delete records[key];
      }
      return new FeatureFlagEvaluations({
        host: this._getFeatureFlagEvaluationsHost(),
        distinctId: resolvedDistinctId,
        groups,
        disableGeoip,
        flags: records,
        requestId,
        evaluatedAt,
        flagDefinitionsLoadedAt: this.featureFlagsPoller?.getFlagDefinitionsLoadedAt(),
        errorsWhileComputing,
        quotaLimited
      });
    }
    _shouldSendMinimalFlagCalledEvent(event, properties) {
      return event === "$feature_flag_called" && this._minimalFlagCalledEvents && properties.$feature_flag_has_experiment === false;
    }
    _captureFlagCalledEventIfNeeded(params) {
      const { distinctId, key, response, groups, disableGeoip, properties } = params;
      const groupSuffix = groups && Object.keys(groups).length > 0 ? `_${JSON.stringify(Object.entries(groups).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))}` : "";
      const featureFlagReportedKey = `${key}_${response}${groupSuffix}`;
      if (distinctId in this.distinctIdHasSentFlagCalls && this.distinctIdHasSentFlagCalls[distinctId].has(featureFlagReportedKey))
        return;
      if (Object.keys(this.distinctIdHasSentFlagCalls).length >= this.maxCacheSize)
        this.distinctIdHasSentFlagCalls = {};
      if (this.distinctIdHasSentFlagCalls[distinctId] instanceof Set)
        this.distinctIdHasSentFlagCalls[distinctId].add(featureFlagReportedKey);
      else
        this.distinctIdHasSentFlagCalls[distinctId] = new Set([
          featureFlagReportedKey
        ]);
      this.capture({
        distinctId,
        event: "$feature_flag_called",
        properties,
        groups,
        disableGeoip
      });
    }
    _getFeatureFlagEvaluationsHost() {
      if (!this._featureFlagEvaluationsHost)
        this._featureFlagEvaluationsHost = {
          captureFlagCalledEventIfNeeded: (params) => this._captureFlagCalledEventIfNeeded(params),
          logWarning: (message) => {
            if (this.options.featureFlagsLogWarnings !== false)
              console.warn(`[PostHog] ${message}`);
          }
        };
      return this._featureFlagEvaluationsHost;
    }
    groupIdentify({ groupType, groupKey, properties, distinctId, disableGeoip }) {
      this._sendPreparedEvent("capture", {
        distinctId: distinctId || `$${groupType}_${groupKey}`,
        event: "$groupidentify",
        properties: {
          $group_type: groupType,
          $group_key: groupKey,
          $group_set: properties || {}
        },
        disableGeoip
      }, false, {
        includeContextProperties: false
      });
    }
    async groupIdentifyImmediate({ groupType, groupKey, properties, distinctId, disableGeoip }) {
      await this._sendPreparedEvent("capture", {
        distinctId: distinctId || `$${groupType}_${groupKey}`,
        event: "$groupidentify",
        properties: {
          $group_type: groupType,
          $group_key: groupKey,
          $group_set: properties || {}
        },
        disableGeoip
      }, true, {
        includeContextProperties: false
      });
    }
    async reloadFeatureFlags() {
      await this.featureFlagsPoller?.loadFeatureFlags(true);
    }
    overrideFeatureFlags(overrides) {
      const flagArrayToRecord = (flags) => Object.fromEntries(flags.map((f) => [
        f,
        true
      ]));
      if (overrides === false) {
        this._flagOverrides = undefined;
        this._payloadOverrides = undefined;
        return;
      }
      if (Array.isArray(overrides)) {
        this._flagOverrides = flagArrayToRecord(overrides);
        return;
      }
      if (this._isFeatureFlagOverrideOptions(overrides)) {
        if ("flags" in overrides) {
          if (overrides.flags === false)
            this._flagOverrides = undefined;
          else if (Array.isArray(overrides.flags))
            this._flagOverrides = flagArrayToRecord(overrides.flags);
          else if (overrides.flags !== undefined)
            this._flagOverrides = {
              ...overrides.flags
            };
        }
        if ("payloads" in overrides) {
          if (overrides.payloads === false)
            this._payloadOverrides = undefined;
          else if (overrides.payloads !== undefined)
            this._payloadOverrides = {
              ...overrides.payloads
            };
        }
        return;
      }
      this._flagOverrides = {
        ...overrides
      };
    }
    _isFeatureFlagOverrideOptions(overrides) {
      if (typeof overrides != "object" || overrides === null || Array.isArray(overrides))
        return false;
      const obj = overrides;
      if ("flags" in obj) {
        const flagsValue = obj["flags"];
        if (flagsValue === false || Array.isArray(flagsValue) || typeof flagsValue == "object" && flagsValue !== null)
          return true;
      }
      if ("payloads" in obj) {
        const payloadsValue = obj["payloads"];
        if (payloadsValue === false || typeof payloadsValue == "object" && payloadsValue !== null)
          return true;
      }
      return false;
    }
    withContext(data, fn, options) {
      if (!this.context)
        return fn();
      return this.context.run(data, fn, options);
    }
    getContext() {
      return this.context?.get();
    }
    enterContext(data, options) {
      this.context?.enter(data, options);
    }
    async _shutdown(shutdownTimeoutMs) {
      const shutdownDeadlineMs = Date.now() + (shutdownTimeoutMs ?? 30000);
      const resolve = this._consumeWaitUntilCycle();
      await this.featureFlagsPoller?.stopPoller(shutdownTimeoutMs);
      this.errorTracking.shutdown();
      if (this._metrics) {
        await raceWithTimeout(this._metrics.flush().catch(() => {}), Math.max(0, shutdownDeadlineMs - Date.now()));
        this._metrics.reset();
      }
      if (this._traces) {
        await raceWithTimeout(this._traces.flush().catch(() => {}), Math.max(0, shutdownDeadlineMs - Date.now()));
        this._traces.reset();
      }
      try {
        return await super._shutdown(Math.max(0, shutdownDeadlineMs - Date.now()));
      } finally {
        this.distinctIdHasSentFlagCalls = {};
        resolve?.();
      }
    }
    async _requestRemoteConfigPayload(flagKey) {
      if (this.disabled || !this.apiKey || !this.options.personalApiKey)
        return;
      const url = `${this.host}/api/projects/@current/feature_flags/${flagKey}/remote_config?token=${encodeURIComponent(this.apiKey)}`;
      const options = {
        method: "GET",
        headers: {
          ...this.getCustomHeaders(),
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.options.personalApiKey}`
        }
      };
      let abortTimeout = null;
      if (this.options.requestTimeout && typeof this.options.requestTimeout == "number") {
        const controller = new AbortController;
        abortTimeout = safeSetTimeout(() => {
          controller.abort();
        }, this.options.requestTimeout);
        options.signal = controller.signal;
      }
      try {
        return await this.fetch(url, options);
      } catch (error) {
        this._events.emit("error", error);
        return;
      } finally {
        if (abortTimeout)
          clearTimeout(abortTimeout);
      }
    }
    extractPropertiesFromEvent(eventProperties, groups) {
      if (!eventProperties)
        return {
          personProperties: {},
          groupProperties: {}
        };
      const personProperties = {};
      const groupProperties = {};
      for (const [key, value] of Object.entries(eventProperties))
        if (isPlainObject2(value) && groups && key in groups) {
          const groupProps = {};
          for (const [groupKey, groupValue] of Object.entries(value))
            groupProps[String(groupKey)] = String(groupValue);
          groupProperties[String(key)] = groupProps;
        } else
          personProperties[String(key)] = String(value);
      return {
        personProperties,
        groupProperties
      };
    }
    async getFeatureFlagsForEvent(distinctId, groups, disableGeoip, sendFeatureFlagsOptions) {
      if (this.disabled || !this.apiKey)
        return void this._logger.warn("The client is disabled");
      const finalPersonProperties = sendFeatureFlagsOptions?.personProperties || {};
      const finalGroupProperties = sendFeatureFlagsOptions?.groupProperties || {};
      const flagKeys = sendFeatureFlagsOptions?.flagKeys;
      const onlyEvaluateLocally = sendFeatureFlagsOptions?.onlyEvaluateLocally ?? this.options.strictLocalEvaluation ?? false;
      if (onlyEvaluateLocally)
        if (!((this.featureFlagsPoller?.featureFlags?.length || 0) > 0))
          return {};
        else {
          const groupsWithStringValues = {};
          for (const [key, value] of Object.entries(groups || {}))
            groupsWithStringValues[key] = String(value);
          return await this.getAllFlags(distinctId, {
            groups: groupsWithStringValues,
            personProperties: finalPersonProperties,
            groupProperties: finalGroupProperties,
            disableGeoip,
            onlyEvaluateLocally: true,
            flagKeys
          });
        }
      if ((this.featureFlagsPoller?.featureFlags?.length || 0) > 0) {
        const groupsWithStringValues = {};
        for (const [key, value] of Object.entries(groups || {}))
          groupsWithStringValues[key] = String(value);
        return await this.getAllFlags(distinctId, {
          groups: groupsWithStringValues,
          personProperties: finalPersonProperties,
          groupProperties: finalGroupProperties,
          disableGeoip,
          onlyEvaluateLocally: true,
          flagKeys
        });
      }
      return (await super.getFeatureFlagsStateless(distinctId, groups, finalPersonProperties, finalGroupProperties, disableGeoip)).flags;
    }
    addLocalPersonAndGroupProperties(distinctId, groups, personProperties, groupProperties) {
      const allPersonProperties = {
        ...personProperties || {}
      };
      const allGroupProperties = {};
      if (groups)
        for (const groupName of Object.keys(groups))
          allGroupProperties[groupName] = {
            $group_key: groups[groupName],
            ...groupProperties?.[groupName] || {}
          };
      return {
        allPersonProperties,
        allGroupProperties
      };
    }
    personPropertiesForLocalEvaluation(distinctId, personProperties) {
      return {
        distinct_id: distinctId,
        ...personProperties || {}
      };
    }
    createFeatureFlagEvaluationContext(distinctId, groups, personProperties, groupProperties) {
      return {
        distinctId,
        groups: groups || {},
        personProperties: personProperties || {},
        groupProperties: groupProperties || {},
        evaluationCache: {}
      };
    }
    captureException(error, distinctId, additionalProperties, uuid, flags) {
      if (!error_tracking_default.isPreviouslyCapturedError(error)) {
        const syntheticException = new Error("PostHog syntheticException");
        this.addPendingPromise(error_tracking_default.buildEventMessage(this.getErrorPropertiesBuilder(), error, {
          syntheticException
        }, distinctId, additionalProperties).then((msg) => this._capturePreparedEvent({
          ...msg,
          uuid,
          flags
        }, false)));
      }
    }
    async captureExceptionImmediate(error, distinctId, additionalProperties, flags) {
      if (!error_tracking_default.isPreviouslyCapturedError(error)) {
        const syntheticException = new Error("PostHog syntheticException");
        return this.addPendingPromise(error_tracking_default.buildEventMessage(this.getErrorPropertiesBuilder(), error, {
          syntheticException
        }, distinctId, additionalProperties).then((msg) => this.captureImmediate({
          ...msg,
          flags
        })));
      }
    }
    async prepareEventMessage(props) {
      return this._prepareEventMessage(props);
    }
    async _prepareEventMessage(props, options = {}) {
      const { distinctId, event, properties, groups, flags, sendFeatureFlags, timestamp, disableGeoip, uuid } = props;
      const contextData = this.context?.get();
      const includeContextProperties = options.includeContextProperties ?? true;
      let mergedDistinctId = distinctId || contextData?.distinctId;
      const mergedProperties = includeContextProperties ? {
        ...this.props,
        ...contextData?.properties || {},
        ...properties || {}
      } : {
        ...properties || {}
      };
      if (!mergedDistinctId) {
        mergedDistinctId = uuidv7();
        mergedProperties.$process_person_profile = false;
      }
      if (includeContextProperties && contextData?.sessionId && !mergedProperties.$session_id)
        mergedProperties.$session_id = contextData.sessionId;
      const finalProperties = this._shouldSendMinimalFlagCalledEvent(event, mergedProperties) ? minimizeFlagCalledEventProperties(mergedProperties) : mergedProperties;
      const eventMessage = this._runBeforeSend({
        distinctId: mergedDistinctId,
        event,
        properties: finalProperties,
        groups,
        flags,
        sendFeatureFlags,
        timestamp,
        disableGeoip,
        uuid
      });
      if (!eventMessage)
        return Promise.reject(null);
      const eventProperties = await Promise.resolve().then(async () => {
        if (flags) {
          if (sendFeatureFlags)
            console.warn("[PostHog] Both `flags` and `sendFeatureFlags` were passed to capture(); using `flags` and ignoring `sendFeatureFlags`.");
          return flags._getEventProperties();
        }
        if (sendFeatureFlags) {
          emitDeprecationWarningOnce("sendFeatureFlags", "`sendFeatureFlags` is deprecated and will be removed in a future major version. Pass a `flags` snapshot from `posthog.evaluateFlags(...)` instead — it avoids a second `/flags` request per capture and guarantees the event carries the exact flag values your code branched on.");
          const sendFeatureFlagsOptions = typeof sendFeatureFlags == "object" ? sendFeatureFlags : undefined;
          const flagValues = await this.getFeatureFlagsForEvent(eventMessage.distinctId, groups, disableGeoip, sendFeatureFlagsOptions);
          return buildFlagEventProperties(flagValues);
        }
        return {};
      }).catch(() => ({})).then((additionalProperties) => {
        const resolvedGroups = eventMessage.groups || groups;
        return {
          ...additionalProperties,
          ...eventMessage.properties || {},
          ...resolvedGroups !== undefined && Object.keys(resolvedGroups).length > 0 ? {
            $groups: resolvedGroups
          } : {}
        };
      });
      if (eventMessage.event === "$pageview" && this.options.__preview_capture_bot_pageviews && typeof eventProperties.$raw_user_agent == "string") {
        if (isBlockedUA(eventProperties.$raw_user_agent, this.options.custom_blocked_useragents || [])) {
          eventMessage.event = "$bot_pageview";
          eventProperties.$browser_type = "bot";
        }
      }
      return {
        distinctId: eventMessage.distinctId,
        event: eventMessage.event,
        properties: eventProperties,
        options: {
          timestamp: eventMessage.timestamp,
          disableGeoip: eventMessage.disableGeoip,
          uuid: eventMessage.uuid
        }
      };
    }
    _runBeforeSend(eventMessage) {
      const beforeSend = this.options.before_send;
      if (!beforeSend)
        return eventMessage;
      const fns = Array.isArray(beforeSend) ? beforeSend : [
        beforeSend
      ];
      let result = eventMessage;
      for (const fn of fns)
        try {
          result = fn(result);
          if (!result) {
            this._logger.info(`Event '${eventMessage.event}' was rejected in beforeSend function`);
            return null;
          }
          if (!result.properties || Object.keys(result.properties).length === 0) {
            const message = `Event '${result.event}' has no properties after beforeSend function, this is likely an error.`;
            this._logger.warn(message);
          }
        } catch (error) {
          this._logger.error(`Error in before_send function for event '${eventMessage.event}':`, error);
          return null;
        }
      return result;
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/context/context.mjs
import { AsyncLocalStorage } from "node:async_hooks";

class PostHogContext {
  constructor() {
    this.storage = new AsyncLocalStorage;
  }
  get() {
    return this.storage.getStore();
  }
  run(context, fn, options) {
    return this.storage.run(this.resolve(context, options), fn);
  }
  enter(context, options) {
    this.storage.enterWith(this.resolve(context, options));
  }
  resolve(context, options) {
    if (options?.fresh === true)
      return context;
    const current = this.get() || {};
    return {
      distinctId: context.distinctId ?? current.distinctId,
      sessionId: context.sessionId ?? current.sessionId,
      properties: {
        ...current.properties || {},
        ...context.properties || {}
      }
    };
  }
}
var init_context2 = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/context/span-context.node.mjs
import { AsyncLocalStorage as AsyncLocalStorage2 } from "node:async_hooks";

class AsyncLocalStorageSpanContextManager {
  active() {
    return this._storage.getStore();
  }
  with(span, fn) {
    return this._storage.run(span, fn);
  }
  constructor() {
    this._storage = new AsyncLocalStorage2;
  }
}
var init_span_context_node = () => {};

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/gzip.node.mjs
import { gzip } from "node:zlib";
import { promisify } from "node:util";
async function gzipCompress2(input, isDebug = true) {
  try {
    const compressed = await gzipAsync(input);
    return new Uint8Array(compressed);
  } catch (error) {
    if (isDebug)
      console.error("Failed to gzip compress data", error);
    return null;
  }
}
var gzipAsync;
var init_gzip_node = __esm(() => {
  gzipAsync = promisify(gzip);
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/host-os.node.mjs
import { platform, release as release2 } from "node:os";
function hostOsResourceAttributes() {
  let osName;
  let osVersion;
  try {
    osName = platform();
    osVersion = release2();
  } catch {}
  return osResourceAttributes(osName, osVersion);
}
var init_host_os_node = __esm(() => {
  init_dist();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/sentry-integration.mjs
function createEventProcessor(_posthog, { organization, projectId, prefix, severityAllowList = [
  "error"
], sendExceptionsToPostHog = true } = {}) {
  return (event) => {
    const shouldProcessLevel = severityAllowList === "*" || severityAllowList.includes(event.level);
    if (!shouldProcessLevel)
      return event;
    if (!event.tags)
      event.tags = {};
    const userId = event.tags[PostHogSentryIntegration.POSTHOG_ID_TAG];
    if (userId === undefined)
      return event;
    const uiHost = _posthog.options.host ?? "https://us.i.posthog.com";
    const personUrl = new URL(`/project/${_posthog.apiKey}/person/${userId}`, uiHost).toString();
    event.tags["PostHog Person URL"] = personUrl;
    const exceptions = event.exception?.values || [];
    const exceptionList = exceptions.map((exception) => ({
      ...exception,
      stacktrace: exception.stacktrace ? {
        ...exception.stacktrace,
        type: "raw",
        frames: (exception.stacktrace.frames || []).map((frame) => ({
          ...frame,
          platform: "node:javascript"
        }))
      } : undefined
    }));
    const properties = {
      $exception_message: exceptions[0]?.value || event.message,
      $exception_type: exceptions[0]?.type,
      $exception_level: event.level,
      $exception_list: exceptionList,
      $sentry_event_id: event.event_id,
      $sentry_exception: event.exception,
      $sentry_exception_message: exceptions[0]?.value || event.message,
      $sentry_exception_type: exceptions[0]?.type,
      $sentry_tags: event.tags
    };
    const injectedReleaseId = getInjectedReleaseId();
    if (injectedReleaseId)
      properties.$release_id = injectedReleaseId;
    if (organization && projectId)
      properties["$sentry_url"] = (prefix || "https://sentry.io/organizations/") + organization + "/issues/?project=" + projectId + "&query=" + event.event_id;
    if (sendExceptionsToPostHog)
      _posthog.capture({
        event: "$exception",
        distinctId: userId,
        properties
      });
    return event;
  };
}
function sentryIntegration(_posthog, options) {
  const processor = createEventProcessor(_posthog, options);
  return {
    name: NAME,
    processEvent(event) {
      return processor(event);
    }
  };
}
var NAME = "posthog-node", PostHogSentryIntegration;
var init_sentry_integration = __esm(() => {
  init_dist();
  PostHogSentryIntegration = class PostHogSentryIntegration {
    static {
      this.POSTHOG_ID_TAG = "posthog_distinct_id";
    }
    constructor(_posthog, organization, prefix, severityAllowList, sendExceptionsToPostHog) {
      this.name = NAME;
      this.name = NAME;
      this.setupOnce = function(addGlobalEventProcessor, getCurrentHub) {
        const projectId = getCurrentHub()?.getClient()?.getDsn()?.projectId;
        addGlobalEventProcessor(createEventProcessor(_posthog, {
          organization,
          projectId,
          prefix,
          severityAllowList,
          sendExceptionsToPostHog: sendExceptionsToPostHog ?? true
        }));
      };
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/tracing-headers.mjs
function addProperty(properties, key, value) {
  if (value != null && value !== "")
    properties[key] = value;
}
function getFirstHeaderValue(value) {
  return Array.isArray(value) ? value[0] : value;
}
function sanitizeTracingHeaderValue(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      const sanitized = sanitizeTracingHeaderValue(item);
      if (sanitized !== undefined)
        return sanitized;
    }
    return;
  }
  if (typeof value != "string")
    return;
  const sanitized = value.replace(TRACING_HEADER_CONTROL_CHARS_REGEX, "").trim();
  if (!sanitized)
    return;
  return sanitized.length > TRACING_HEADER_MAX_LENGTH ? sanitized.slice(0, TRACING_HEADER_MAX_LENGTH) : sanitized;
}
function getPostHogTracingHeaderValues(headers) {
  if (!headers)
    return {};
  const sessionId = sanitizeTracingHeaderValue(headers[POSTHOG_TRACING_HEADERS.sessionId]);
  const distinctId = sanitizeTracingHeaderValue(headers[POSTHOG_TRACING_HEADERS.distinctId]);
  return {
    ...sessionId !== undefined ? {
      sessionId
    } : {},
    ...distinctId !== undefined ? {
      distinctId
    } : {}
  };
}
var TRACING_HEADER_MAX_LENGTH = 1000, TRACING_HEADER_CONTROL_CHARS_REGEX, POSTHOG_TRACING_HEADERS;
var init_tracing_headers2 = __esm(() => {
  TRACING_HEADER_CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f-\x9f]/g;
  POSTHOG_TRACING_HEADERS = {
    sessionId: "x-posthog-session-id",
    distinctId: "x-posthog-distinct-id"
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/url-utils.mjs
function normalizeRequestCurrentUrl(currentUrl, disableCaptureUrlHashes) {
  return disableCaptureUrlHashes ? stripUrlHash(currentUrl) : currentUrl;
}
function normalizeRequestPath(path, disableCaptureUrlHashes) {
  const pathWithoutSearch = stripUrlSearch(path);
  return disableCaptureUrlHashes ? stripUrlHash(pathWithoutSearch) : pathWithoutSearch;
}
function stripUrlSearch(url) {
  if (!url)
    return url;
  const searchIndex = url.indexOf("?");
  const hashIndex = url.indexOf("#");
  if (searchIndex === -1 || hashIndex !== -1 && hashIndex < searchIndex)
    return url;
  return `${url.slice(0, searchIndex)}${hashIndex === -1 ? "" : url.slice(hashIndex)}`;
}
var init_url_utils = __esm(() => {
  init_dist();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/extensions/express.mjs
function getClientIp(req) {
  const forwarded = getFirstHeaderValue(req.headers["x-forwarded-for"]);
  if (forwarded) {
    const ip = forwarded.split(",")[0].trim();
    if (ip)
      return ip;
  }
  return req.socket?.remoteAddress;
}
function buildRequestContextData(posthog, req) {
  const { sessionId, distinctId } = getPostHogTracingHeaderValues(req.headers);
  const properties = {};
  const disableCaptureUrlHashes = posthog.options.disable_capture_url_hashes === true;
  addProperty(properties, "$current_url", normalizeRequestCurrentUrl(req.originalUrl || req.url, disableCaptureUrlHashes));
  addProperty(properties, "$request_method", req.method);
  addProperty(properties, "$request_path", normalizeRequestPath(req.path, disableCaptureUrlHashes));
  addProperty(properties, "$user_agent", getFirstHeaderValue(req.headers["user-agent"]));
  addProperty(properties, "$ip", getClientIp(req));
  return {
    ...sessionId !== undefined ? {
      sessionId
    } : {},
    ...distinctId !== undefined ? {
      distinctId
    } : {},
    properties
  };
}
function setupExpressRequestContext(_posthog, app) {
  app.use(posthogRequestContext(_posthog));
}
function posthogRequestContext(posthog) {
  return (req, _res, next) => {
    posthog.withContext(buildRequestContextData(posthog, req), () => next());
  };
}
function setupExpressErrorHandler(_posthog, app) {
  app.use(posthogErrorHandler(_posthog));
}
function getResponseStatusCode(res) {
  if (res.headersSent || res.destroyed)
    return Promise.resolve(res.headersSent ? res.statusCode : undefined);
  return new Promise((resolve) => {
    const complete = (statusCode) => {
      clearTimeout(timeout);
      res.removeListener("finish", onComplete);
      res.removeListener("close", onComplete);
      resolve(statusCode);
    };
    const onComplete = () => complete(res.headersSent ? res.statusCode : undefined);
    const timeout = setTimeout(() => complete(undefined), 1000);
    timeout.unref();
    res.once("finish", onComplete);
    res.once("close", onComplete);
  });
}
function posthogErrorHandler(posthog) {
  return (error, req, res, next) => {
    if (error_tracking_default.isPreviouslyCapturedError(error))
      return void next(error);
    const contextData = buildRequestContextData(posthog, req);
    const syntheticException = new Error("Synthetic exception");
    const hint = {
      mechanism: {
        type: "middleware",
        handled: false
      },
      syntheticException
    };
    const additionalProperties = {
      ...contextData.sessionId !== undefined ? {
        $session_id: contextData.sessionId
      } : {},
      ...contextData.properties || {}
    };
    posthog.addPendingPromise(Promise.all([
      error_tracking_default.buildEventMessage(posthog.getErrorPropertiesBuilder(), error, hint, contextData.distinctId, additionalProperties),
      getResponseStatusCode(res)
    ]).then(([msg, statusCode]) => {
      if (statusCode !== undefined)
        msg.properties = {
          ...msg.properties,
          $response_status_code: statusCode
        };
      return posthog._capturePreparedEvent(msg, false);
    }));
    next(error);
  };
}
var init_express = __esm(() => {
  init_error_tracking2();
  init_tracing_headers2();
  init_url_utils();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/exports.mjs
var init_exports = __esm(() => {
  init_feature_flag_evaluations();
  init_dist();
  init_sentry_integration();
  init_express();
  init_types3();
});

// ../../../../.local/share/pnpm/store/v11/links/@/posthog-node/5.52.5/4515b730593e180bf40873df3ef7911a1f1842d064382bb82f1b92f7120f0182/node_modules/posthog-node/dist/entrypoints/index.node.mjs
var exports_index_node = {};
__export(exports_index_node, {
  FeatureFlagError: () => FeatureFlagError,
  FeatureFlagEvaluations: () => FeatureFlagEvaluations,
  PostHog: () => PostHog,
  PostHogSentryIntegration: () => PostHogSentryIntegration,
  cookieStateToProperties: () => cookieStateToProperties,
  cookieStoreFromHeader: () => cookieStoreFromHeader,
  createEventProcessor: () => createEventProcessor,
  getPostHogCookieName: () => getPostHogCookieName,
  parsePostHogCookie: () => parsePostHogCookie,
  readPostHogCookie: () => readPostHogCookie,
  sentryIntegration: () => sentryIntegration,
  serializePostHogCookie: () => serializePostHogCookie,
  setupExpressErrorHandler: () => setupExpressErrorHandler,
  setupExpressRequestContext: () => setupExpressRequestContext,
  uuidv7: () => uuidv7
});
var PostHog;
var init_index_node = __esm(() => {
  init_module_node();
  init_context_lines_node();
  init_relative_path_node();
  init_client();
  init_dist();
  init_context2();
  init_span_context_node();
  init_gzip_node();
  init_host_os_node();
  init_exports();
  PostHog = class PostHog extends PostHogBackendClient {
    getLibraryId() {
      return "posthog-node";
    }
    compressPayload(payload) {
      return gzipCompress2(payload, this.isDebug);
    }
    initializeContext() {
      return new PostHogContext;
    }
    initializeSpanContextManager() {
      return new AsyncLocalStorageSpanContextManager;
    }
    hostResourceAttributes() {
      return hostOsResourceAttributes();
    }
    createErrorPropertiesBuilder() {
      return new ErrorPropertiesBuilder([
        new EventCoercer,
        new ErrorCoercer,
        new ObjectCoercer,
        new StringCoercer,
        new PrimitiveCoercer
      ], createStackParser("node:javascript", nodeStackLineParser), [
        createModulerModifier(),
        (frames) => addSourceContext(frames, undefined, this._logger),
        createRelativePathModifier()
      ]);
    }
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/constants.js
var require_constants = __commonJS(function(exports, module) {
  var SEMVER_SPEC_VERSION = "2.0.0";
  var MAX_LENGTH = 256;
  var MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER || 9007199254740991;
  var MAX_SAFE_COMPONENT_LENGTH = 16;
  var MAX_SAFE_BUILD_LENGTH = MAX_LENGTH - 6;
  var WHITESPACE_CHARACTERS = [
    "\t",
    `
`,
    "\v",
    "\f",
    "\r",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    " ",
    "\u2028",
    "\u2029",
    " ",
    " ",
    "　",
    "\uFEFF"
  ];
  var RELEASE_TYPES = [
    "major",
    "premajor",
    "minor",
    "preminor",
    "patch",
    "prepatch",
    "prerelease"
  ];
  module.exports = {
    MAX_LENGTH,
    MAX_SAFE_COMPONENT_LENGTH,
    MAX_SAFE_BUILD_LENGTH,
    MAX_SAFE_INTEGER,
    WHITESPACE_CHARACTERS,
    RELEASE_TYPES,
    SEMVER_SPEC_VERSION,
    FLAG_INCLUDE_PRERELEASE: 1,
    FLAG_LOOSE: 2
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/debug.js
var require_debug = __commonJS(function(exports, module) {
  var debug = typeof process === "object" && process.env && process.env.NODE_DEBUG && /\bsemver\b/i.test(process.env.NODE_DEBUG) ? (...args) => console.error("SEMVER", ...args) : () => {};
  module.exports = debug;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/re.js
var require_re = __commonJS(function(exports, module) {
  var {
    MAX_SAFE_COMPONENT_LENGTH,
    MAX_SAFE_BUILD_LENGTH,
    MAX_LENGTH
  } = require_constants();
  var debug = require_debug();
  exports = module.exports = {};
  var re = exports.re = [];
  var safeRe = exports.safeRe = [];
  var src = exports.src = [];
  var safeSrc = exports.safeSrc = [];
  var t = exports.t = {};
  var R = 0;
  var LETTERDASHNUMBER = "[a-zA-Z0-9-]";
  var safeRegexReplacements = [
    ["\\s", 1],
    ["\\d", MAX_LENGTH],
    [LETTERDASHNUMBER, MAX_SAFE_BUILD_LENGTH]
  ];
  var makeSafeRegex = (value) => {
    for (const [token, max] of safeRegexReplacements) {
      value = value.split(`${token}*`).join(`${token}{0,${max}}`).split(`${token}+`).join(`${token}{1,${max}}`);
    }
    return value;
  };
  var createToken = (name, value, isGlobal) => {
    const safe = makeSafeRegex(value);
    const index = R++;
    debug(name, index, value);
    t[name] = index;
    src[index] = value;
    safeSrc[index] = safe;
    re[index] = new RegExp(value, isGlobal ? "g" : undefined);
    safeRe[index] = new RegExp(safe, isGlobal ? "g" : undefined);
  };
  createToken("NUMERICIDENTIFIER", "0|[1-9]\\d*");
  createToken("NUMERICIDENTIFIERLOOSE", "\\d+");
  createToken("NONNUMERICIDENTIFIER", `\\d*[a-zA-Z-]${LETTERDASHNUMBER}*`);
  createToken("MAINVERSION", `(${src[t.NUMERICIDENTIFIER]})\\.` + `(${src[t.NUMERICIDENTIFIER]})\\.` + `(${src[t.NUMERICIDENTIFIER]})`);
  createToken("MAINVERSIONLOOSE", `(${src[t.NUMERICIDENTIFIERLOOSE]})\\.` + `(${src[t.NUMERICIDENTIFIERLOOSE]})\\.` + `(${src[t.NUMERICIDENTIFIERLOOSE]})`);
  createToken("PRERELEASEIDENTIFIER", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIER]})`);
  createToken("PRERELEASEIDENTIFIERLOOSE", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIERLOOSE]})`);
  createToken("PRERELEASE", `(?:-(${src[t.PRERELEASEIDENTIFIER]}(?:\\.${src[t.PRERELEASEIDENTIFIER]})*))`);
  createToken("PRERELEASELOOSE", `(?:-?(${src[t.PRERELEASEIDENTIFIERLOOSE]}(?:\\.${src[t.PRERELEASEIDENTIFIERLOOSE]})*))`);
  createToken("BUILDIDENTIFIER", `${LETTERDASHNUMBER}+`);
  createToken("BUILD", `(?:\\+(${src[t.BUILDIDENTIFIER]}(?:\\.${src[t.BUILDIDENTIFIER]})*))`);
  createToken("FULLPLAIN", `v?${src[t.MAINVERSION]}${src[t.PRERELEASE]}?${src[t.BUILD]}?`);
  createToken("FULL", `^${src[t.FULLPLAIN]}$`);
  createToken("LOOSEPLAIN", `[v=\\s]*${src[t.MAINVERSIONLOOSE]}${src[t.PRERELEASELOOSE]}?${src[t.BUILD]}?`);
  createToken("LOOSE", `^${src[t.LOOSEPLAIN]}$`);
  createToken("GTLT", "((?:<|>)?=?)");
  createToken("XRANGEIDENTIFIERLOOSE", `${src[t.NUMERICIDENTIFIERLOOSE]}|x|X|\\*`);
  createToken("XRANGEIDENTIFIER", `${src[t.NUMERICIDENTIFIER]}|x|X|\\*`);
  createToken("XRANGEPLAIN", `[v=\\s]*(${src[t.XRANGEIDENTIFIER]})` + `(?:\\.(${src[t.XRANGEIDENTIFIER]})` + `(?:\\.(${src[t.XRANGEIDENTIFIER]})` + `(?:${src[t.PRERELEASE]})?${src[t.BUILD]}?` + `)?)?`);
  createToken("XRANGEPLAINLOOSE", `[v=\\s]*(${src[t.XRANGEIDENTIFIERLOOSE]})` + `(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})` + `(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})` + `(?:${src[t.PRERELEASELOOSE]})?${src[t.BUILD]}?` + `)?)?`);
  createToken("XRANGE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAIN]}$`);
  createToken("XRANGELOOSE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAINLOOSE]}$`);
  createToken("COERCEPLAIN", `${"(^|[^\\d])" + "(\\d{1,"}${MAX_SAFE_COMPONENT_LENGTH}})` + `(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?` + `(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?`);
  createToken("COERCE", `${src[t.COERCEPLAIN]}(?:$|[^\\d])`);
  createToken("COERCEFULL", src[t.COERCEPLAIN] + `(?:${src[t.PRERELEASE]})?` + `(?:${src[t.BUILD]})?` + `(?:$|[^\\d])`);
  createToken("COERCERTL", src[t.COERCE], true);
  createToken("COERCERTLFULL", src[t.COERCEFULL], true);
  createToken("LONETILDE", "(?:~>?)");
  createToken("TILDETRIM", `(\\s*)${src[t.LONETILDE]}\\s+`, true);
  exports.tildeTrimReplace = "$1~";
  createToken("TILDE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAIN]}$`);
  createToken("TILDELOOSE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAINLOOSE]}$`);
  createToken("LONECARET", "(?:\\^)");
  createToken("CARETTRIM", `(\\s*)${src[t.LONECARET]}\\s+`, true);
  exports.caretTrimReplace = "$1^";
  createToken("CARET", `^${src[t.LONECARET]}${src[t.XRANGEPLAIN]}$`);
  createToken("CARETLOOSE", `^${src[t.LONECARET]}${src[t.XRANGEPLAINLOOSE]}$`);
  createToken("COMPARATORLOOSE", `^${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]})$|^$`);
  createToken("COMPARATOR", `^${src[t.GTLT]}\\s*(${src[t.FULLPLAIN]})$|^$`);
  createToken("COMPARATORTRIM", `(\\s*)${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]}|${src[t.XRANGEPLAIN]})`, true);
  exports.comparatorTrimReplace = "$1$2$3";
  createToken("HYPHENRANGE", `^\\s*(${src[t.XRANGEPLAIN]})` + `\\s+-\\s+` + `(${src[t.XRANGEPLAIN]})` + `\\s*$`);
  createToken("HYPHENRANGELOOSE", `^\\s*(${src[t.XRANGEPLAINLOOSE]})` + `\\s+-\\s+` + `(${src[t.XRANGEPLAINLOOSE]})` + `\\s*$`);
  createToken("STAR", "(<|>)?=?\\s*\\*");
  createToken("GTE0", "^\\s*>=\\s*0\\.0\\.0\\s*$");
  createToken("GTE0PRE", "^\\s*>=\\s*0\\.0\\.0-0\\s*$");
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/parse-options.js
var require_parse_options = __commonJS(function(exports, module) {
  var looseOption = Object.freeze({ loose: true });
  var emptyOpts = Object.freeze({});
  var parseOptions = (options) => {
    if (!options) {
      return emptyOpts;
    }
    if (typeof options !== "object") {
      return looseOption;
    }
    return options;
  };
  module.exports = parseOptions;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/identifiers.js
var require_identifiers = __commonJS(function(exports, module) {
  var numeric = /^[0-9]+$/;
  var compareIdentifiers = (a, b) => {
    if (typeof a === "number" && typeof b === "number") {
      return a === b ? 0 : a < b ? -1 : 1;
    }
    const anum = numeric.test(a);
    const bnum = numeric.test(b);
    if (anum && bnum) {
      a = +a;
      b = +b;
    }
    return a === b ? 0 : anum && !bnum ? -1 : bnum && !anum ? 1 : a < b ? -1 : 1;
  };
  var rcompareIdentifiers = (a, b) => compareIdentifiers(b, a);
  module.exports = {
    compareIdentifiers,
    rcompareIdentifiers
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/classes/semver.js
var require_semver = __commonJS(function(exports, module) {
  var debug = require_debug();
  var { MAX_LENGTH, MAX_SAFE_INTEGER } = require_constants();
  var { safeRe: re, t } = require_re();
  var parseOptions = require_parse_options();
  var { compareIdentifiers } = require_identifiers();
  var isPrereleaseIdentifier = (prerelease, identifier) => {
    const identifiers = identifier.split(".");
    if (identifiers.length > prerelease.length) {
      return false;
    }
    for (let i = 0;i < identifiers.length; i++) {
      if (compareIdentifiers(prerelease[i], identifiers[i]) !== 0) {
        return false;
      }
    }
    return true;
  };

  class SemVer {
    constructor(version, options) {
      options = parseOptions(options);
      if (version instanceof SemVer) {
        if (version.loose === !!options.loose && version.includePrerelease === !!options.includePrerelease) {
          return version;
        } else {
          version = version.version;
        }
      } else if (typeof version !== "string") {
        throw new TypeError(`Invalid version. Must be a string. Got type "${typeof version}".`);
      }
      if (version.length > MAX_LENGTH) {
        throw new TypeError(`version is longer than ${MAX_LENGTH} characters`);
      }
      debug("SemVer", version, options);
      this.options = options;
      this.loose = !!options.loose;
      this.includePrerelease = !!options.includePrerelease;
      const m = version.trim().match(options.loose ? re[t.LOOSE] : re[t.FULL]);
      if (!m) {
        throw new TypeError(`Invalid Version: ${version}`);
      }
      this.raw = version;
      this.major = +m[1];
      this.minor = +m[2];
      this.patch = +m[3];
      if (this.major > MAX_SAFE_INTEGER || this.major < 0) {
        throw new TypeError("Invalid major version");
      }
      if (this.minor > MAX_SAFE_INTEGER || this.minor < 0) {
        throw new TypeError("Invalid minor version");
      }
      if (this.patch > MAX_SAFE_INTEGER || this.patch < 0) {
        throw new TypeError("Invalid patch version");
      }
      if (!m[4]) {
        this.prerelease = [];
      } else {
        this.prerelease = m[4].split(".").map((id) => {
          if (/^[0-9]+$/.test(id)) {
            const num = +id;
            if (num >= 0 && num < MAX_SAFE_INTEGER) {
              return num;
            }
          }
          return id;
        });
      }
      this.build = m[5] ? m[5].split(".") : [];
      this.format();
    }
    format() {
      this.version = `${this.major}.${this.minor}.${this.patch}`;
      if (this.prerelease.length) {
        this.version += `-${this.prerelease.join(".")}`;
      }
      return this.version;
    }
    toString() {
      return this.version;
    }
    compare(other) {
      debug("SemVer.compare", this.version, this.options, other);
      if (!(other instanceof SemVer)) {
        if (typeof other === "string" && other === this.version) {
          return 0;
        }
        other = new SemVer(other, this.options);
      }
      if (other.version === this.version) {
        return 0;
      }
      return this.compareMain(other) || this.comparePre(other);
    }
    compareMain(other) {
      if (!(other instanceof SemVer)) {
        other = new SemVer(other, this.options);
      }
      if (this.major < other.major) {
        return -1;
      }
      if (this.major > other.major) {
        return 1;
      }
      if (this.minor < other.minor) {
        return -1;
      }
      if (this.minor > other.minor) {
        return 1;
      }
      if (this.patch < other.patch) {
        return -1;
      }
      if (this.patch > other.patch) {
        return 1;
      }
      return 0;
    }
    comparePre(other) {
      if (!(other instanceof SemVer)) {
        other = new SemVer(other, this.options);
      }
      if (this.prerelease.length && !other.prerelease.length) {
        return -1;
      } else if (!this.prerelease.length && other.prerelease.length) {
        return 1;
      } else if (!this.prerelease.length && !other.prerelease.length) {
        return 0;
      }
      let i = 0;
      do {
        const a = this.prerelease[i];
        const b = other.prerelease[i];
        debug("prerelease compare", i, a, b);
        if (a === undefined && b === undefined) {
          return 0;
        } else if (b === undefined) {
          return 1;
        } else if (a === undefined) {
          return -1;
        } else if (a === b) {
          continue;
        } else {
          return compareIdentifiers(a, b);
        }
      } while (++i);
    }
    compareBuild(other) {
      if (!(other instanceof SemVer)) {
        other = new SemVer(other, this.options);
      }
      let i = 0;
      do {
        const a = this.build[i];
        const b = other.build[i];
        debug("build compare", i, a, b);
        if (a === undefined && b === undefined) {
          return 0;
        } else if (b === undefined) {
          return 1;
        } else if (a === undefined) {
          return -1;
        } else if (a === b) {
          continue;
        } else {
          return compareIdentifiers(a, b);
        }
      } while (++i);
    }
    inc(release, identifier, identifierBase) {
      if (release.startsWith("pre")) {
        if (!identifier && identifierBase === false) {
          throw new Error("invalid increment argument: identifier is empty");
        }
        if (identifier) {
          const match = `-${identifier}`.match(this.options.loose ? re[t.PRERELEASELOOSE] : re[t.PRERELEASE]);
          if (!match || match[1] !== identifier) {
            throw new Error(`invalid identifier: ${identifier}`);
          }
        }
      }
      switch (release) {
        case "premajor":
          this.prerelease.length = 0;
          this.patch = 0;
          this.minor = 0;
          this.major++;
          this.inc("pre", identifier, identifierBase);
          break;
        case "preminor":
          this.prerelease.length = 0;
          this.patch = 0;
          this.minor++;
          this.inc("pre", identifier, identifierBase);
          break;
        case "prepatch":
          this.prerelease.length = 0;
          this.inc("patch", identifier, identifierBase);
          this.inc("pre", identifier, identifierBase);
          break;
        case "prerelease":
          if (this.prerelease.length === 0) {
            this.inc("patch", identifier, identifierBase);
          }
          this.inc("pre", identifier, identifierBase);
          break;
        case "release":
          if (this.prerelease.length === 0) {
            throw new Error(`version ${this.raw} is not a prerelease`);
          }
          this.prerelease.length = 0;
          break;
        case "major":
          if (this.minor !== 0 || this.patch !== 0 || this.prerelease.length === 0) {
            this.major++;
          }
          this.minor = 0;
          this.patch = 0;
          this.prerelease = [];
          break;
        case "minor":
          if (this.patch !== 0 || this.prerelease.length === 0) {
            this.minor++;
          }
          this.patch = 0;
          this.prerelease = [];
          break;
        case "patch":
          if (this.prerelease.length === 0) {
            this.patch++;
          }
          this.prerelease = [];
          break;
        case "pre": {
          const base = Number(identifierBase) ? 1 : 0;
          if (this.prerelease.length === 0) {
            this.prerelease = [base];
          } else {
            let i = this.prerelease.length;
            while (--i >= 0) {
              if (typeof this.prerelease[i] === "number") {
                this.prerelease[i]++;
                i = -2;
              }
            }
            if (i === -1) {
              if (identifier === this.prerelease.join(".") && identifierBase === false) {
                throw new Error("invalid increment argument: identifier already exists");
              }
              this.prerelease.push(base);
            }
          }
          if (identifier) {
            let prerelease = [identifier, base];
            if (identifierBase === false) {
              prerelease = [identifier];
            }
            if (isPrereleaseIdentifier(this.prerelease, identifier)) {
              const prereleaseBase = this.prerelease[identifier.split(".").length];
              if (isNaN(prereleaseBase)) {
                this.prerelease = prerelease;
              }
            } else {
              this.prerelease = prerelease;
            }
          }
          break;
        }
        default:
          throw new Error(`invalid increment argument: ${release}`);
      }
      this.raw = this.format();
      if (this.build.length) {
        this.raw += `+${this.build.join(".")}`;
      }
      return this;
    }
  }
  module.exports = SemVer;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/parse.js
var require_parse = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var parse = (version, options, throwErrors = false) => {
    if (version instanceof SemVer) {
      return version;
    }
    try {
      return new SemVer(version, options);
    } catch (er) {
      if (!throwErrors) {
        return null;
      }
      throw er;
    }
  };
  module.exports = parse;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/valid.js
var require_valid = __commonJS(function(exports, module) {
  var parse = require_parse();
  var valid = (version, options) => {
    const v = parse(version, options);
    return v ? v.version : null;
  };
  module.exports = valid;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/clean.js
var require_clean = __commonJS(function(exports, module) {
  var parse = require_parse();
  var clean = (version, options) => {
    const s = parse(version.trim().replace(/^[=v]+/, ""), options);
    return s ? s.version : null;
  };
  module.exports = clean;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/inc.js
var require_inc = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var inc = (version, release, options, identifier, identifierBase) => {
    if (typeof options === "string") {
      identifierBase = identifier;
      identifier = options;
      options = undefined;
    }
    try {
      return new SemVer(version instanceof SemVer ? version.version : version, options).inc(release, identifier, identifierBase).version;
    } catch (er) {
      return null;
    }
  };
  module.exports = inc;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/diff.js
var require_diff = __commonJS(function(exports, module) {
  var parse = require_parse();
  var diff = (version1, version2) => {
    const v1 = parse(version1, null, true);
    const v2 = parse(version2, null, true);
    const comparison = v1.compare(v2);
    if (comparison === 0) {
      return null;
    }
    const v1Higher = comparison > 0;
    const highVersion = v1Higher ? v1 : v2;
    const lowVersion = v1Higher ? v2 : v1;
    const highHasPre = !!highVersion.prerelease.length;
    const lowHasPre = !!lowVersion.prerelease.length;
    if (lowHasPre && !highHasPre) {
      if (!lowVersion.patch && !lowVersion.minor) {
        return "major";
      }
      if (lowVersion.compareMain(highVersion) === 0) {
        if (lowVersion.minor && !lowVersion.patch) {
          return "minor";
        }
        return "patch";
      }
    }
    const prefix = highHasPre ? "pre" : "";
    if (v1.major !== v2.major) {
      return prefix + "major";
    }
    if (v1.minor !== v2.minor) {
      return prefix + "minor";
    }
    if (v1.patch !== v2.patch) {
      return prefix + "patch";
    }
    return "prerelease";
  };
  module.exports = diff;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/major.js
var require_major = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var major = (a, loose) => new SemVer(a, loose).major;
  module.exports = major;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/minor.js
var require_minor = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var minor = (a, loose) => new SemVer(a, loose).minor;
  module.exports = minor;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/patch.js
var require_patch = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var patch = (a, loose) => new SemVer(a, loose).patch;
  module.exports = patch;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/prerelease.js
var require_prerelease = __commonJS(function(exports, module) {
  var parse = require_parse();
  var prerelease = (version, options) => {
    const parsed = parse(version, options);
    return parsed && parsed.prerelease.length ? parsed.prerelease : null;
  };
  module.exports = prerelease;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/compare.js
var require_compare = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var compare = (a, b, loose) => new SemVer(a, loose).compare(new SemVer(b, loose));
  module.exports = compare;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/rcompare.js
var require_rcompare = __commonJS(function(exports, module) {
  var compare = require_compare();
  var rcompare = (a, b, loose) => compare(b, a, loose);
  module.exports = rcompare;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/compare-loose.js
var require_compare_loose = __commonJS(function(exports, module) {
  var compare = require_compare();
  var compareLoose = (a, b) => compare(a, b, true);
  module.exports = compareLoose;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/compare-build.js
var require_compare_build = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var compareBuild = (a, b, loose) => {
    const versionA = new SemVer(a, loose);
    const versionB = new SemVer(b, loose);
    return versionA.compare(versionB) || versionA.compareBuild(versionB);
  };
  module.exports = compareBuild;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/sort.js
var require_sort = __commonJS(function(exports, module) {
  var compareBuild = require_compare_build();
  var sort = (list, loose) => list.sort((a, b) => compareBuild(a, b, loose));
  module.exports = sort;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/rsort.js
var require_rsort = __commonJS(function(exports, module) {
  var compareBuild = require_compare_build();
  var rsort = (list, loose) => list.sort((a, b) => compareBuild(b, a, loose));
  module.exports = rsort;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/gt.js
var require_gt = __commonJS(function(exports, module) {
  var compare = require_compare();
  var gt = (a, b, loose) => compare(a, b, loose) > 0;
  module.exports = gt;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/lt.js
var require_lt = __commonJS(function(exports, module) {
  var compare = require_compare();
  var lt = (a, b, loose) => compare(a, b, loose) < 0;
  module.exports = lt;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/eq.js
var require_eq = __commonJS(function(exports, module) {
  var compare = require_compare();
  var eq = (a, b, loose) => compare(a, b, loose) === 0;
  module.exports = eq;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/neq.js
var require_neq = __commonJS(function(exports, module) {
  var compare = require_compare();
  var neq = (a, b, loose) => compare(a, b, loose) !== 0;
  module.exports = neq;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/gte.js
var require_gte = __commonJS(function(exports, module) {
  var compare = require_compare();
  var gte = (a, b, loose) => compare(a, b, loose) >= 0;
  module.exports = gte;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/lte.js
var require_lte = __commonJS(function(exports, module) {
  var compare = require_compare();
  var lte = (a, b, loose) => compare(a, b, loose) <= 0;
  module.exports = lte;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/cmp.js
var require_cmp = __commonJS(function(exports, module) {
  var eq = require_eq();
  var neq = require_neq();
  var gt = require_gt();
  var gte = require_gte();
  var lt = require_lt();
  var lte = require_lte();
  var cmp = (a, op, b, loose) => {
    switch (op) {
      case "===":
        if (typeof a === "object") {
          a = a.version;
        }
        if (typeof b === "object") {
          b = b.version;
        }
        return a === b;
      case "!==":
        if (typeof a === "object") {
          a = a.version;
        }
        if (typeof b === "object") {
          b = b.version;
        }
        return a !== b;
      case "":
      case "=":
      case "==":
        return eq(a, b, loose);
      case "!=":
        return neq(a, b, loose);
      case ">":
        return gt(a, b, loose);
      case ">=":
        return gte(a, b, loose);
      case "<":
        return lt(a, b, loose);
      case "<=":
        return lte(a, b, loose);
      default:
        throw new TypeError(`Invalid operator: ${op}`);
    }
  };
  module.exports = cmp;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/coerce.js
var require_coerce = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var parse = require_parse();
  var { safeRe: re, t } = require_re();
  var coerce = (version, options) => {
    if (version instanceof SemVer) {
      return version;
    }
    if (typeof version === "number") {
      version = String(version);
    }
    if (typeof version !== "string") {
      return null;
    }
    options = options || {};
    let match = null;
    if (!options.rtl) {
      match = version.match(options.includePrerelease ? re[t.COERCEFULL] : re[t.COERCE]);
    } else {
      const coerceRtlRegex = options.includePrerelease ? re[t.COERCERTLFULL] : re[t.COERCERTL];
      let next;
      while ((next = coerceRtlRegex.exec(version)) && (!match || match.index + match[0].length !== version.length)) {
        if (!match || next.index + next[0].length !== match.index + match[0].length) {
          match = next;
        }
        coerceRtlRegex.lastIndex = next.index + next[1].length + next[2].length;
      }
      coerceRtlRegex.lastIndex = -1;
    }
    if (match === null) {
      return null;
    }
    const major = match[2];
    const minor = match[3] || "0";
    const patch = match[4] || "0";
    const prerelease = options.includePrerelease && match[5] ? `-${match[5]}` : "";
    const build = options.includePrerelease && match[6] ? `+${match[6]}` : "";
    return parse(`${major}.${minor}.${patch}${prerelease}${build}`, options);
  };
  module.exports = coerce;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/truncate.js
var require_truncate = __commonJS(function(exports, module) {
  var parse = require_parse();
  var constants = require_constants();
  var SemVer = require_semver();
  var truncate = (version, truncation, options) => {
    if (!constants.RELEASE_TYPES.includes(truncation)) {
      return null;
    }
    const clonedVersion = cloneInputVersion(version, options);
    return clonedVersion && doTruncation(clonedVersion, truncation);
  };
  var cloneInputVersion = (version, options) => {
    const versionStringToParse = version instanceof SemVer ? version.version : version;
    return parse(versionStringToParse, options);
  };
  var doTruncation = (version, truncation) => {
    if (isPrerelease(truncation)) {
      return version.version;
    }
    version.prerelease = [];
    switch (truncation) {
      case "major":
        version.minor = 0;
        version.patch = 0;
        break;
      case "minor":
        version.patch = 0;
        break;
    }
    return version.format();
  };
  var isPrerelease = (type) => {
    return type.startsWith("pre");
  };
  module.exports = truncate;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/lrucache.js
var require_lrucache = __commonJS(function(exports, module) {
  class LRUCache {
    constructor() {
      this.max = 1000;
      this.map = new Map;
    }
    get(key) {
      const value = this.map.get(key);
      if (value === undefined) {
        return;
      } else {
        this.map.delete(key);
        this.map.set(key, value);
        return value;
      }
    }
    delete(key) {
      return this.map.delete(key);
    }
    set(key, value) {
      const deleted = this.delete(key);
      if (!deleted && value !== undefined) {
        if (this.map.size >= this.max) {
          const firstKey = this.map.keys().next().value;
          this.delete(firstKey);
        }
        this.map.set(key, value);
      }
      return this;
    }
  }
  module.exports = LRUCache;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/internal/trim-comparator-whitespace.js
var require_trim_comparator_whitespace = __commonJS(function(exports, module) {
  var {
    MAX_LENGTH,
    MAX_SAFE_BUILD_LENGTH,
    WHITESPACE_CHARACTERS
  } = require_constants();
  var whitespace = new Uint8Array(65536);
  for (const char of WHITESPACE_CHARACTERS) {
    whitespace[char.charCodeAt(0)] = 1;
  }
  var isWhitespace = (char) => char !== undefined && whitespace[char.charCodeAt(0)] === 1;
  var isVersionPrefix = (char) => char === "v" || char === "=" || isWhitespace(char);
  var isDigit = (char) => char !== undefined && char >= "0" && char <= "9";
  var isLetter = (char) => char !== undefined && (char >= "a" && char <= "z" || char >= "A" && char <= "Z");
  var isIdentifierCharacter = (char) => isDigit(char) || isLetter(char) || char === "-";
  var isVersionStart = (char) => isDigit(char) || char === "x" || char === "X" || char === "*";
  var findDigitsEndIndex = (range, start, limit, digitRuns) => {
    if (!isDigit(range[start])) {
      return start;
    }
    if (start >= digitRuns.start && start < digitRuns.end) {
      return Math.min(start + limit, digitRuns.end);
    }
    if (start >= digitRuns.previousStart && start < digitRuns.previousEnd) {
      return Math.min(start + limit, digitRuns.previousEnd);
    }
    let end = start + 1;
    while (isDigit(range[end])) {
      end++;
    }
    digitRuns.previousStart = digitRuns.start;
    digitRuns.previousEnd = digitRuns.end;
    digitRuns.start = start;
    digitRuns.end = end;
    return Math.min(start + limit, end);
  };
  var findVersionNumberEndIndex = (range, start, loose, digitRuns) => {
    if (!loose && range[start] === "0") {
      return start + 1;
    }
    return findDigitsEndIndex(range, start, loose ? MAX_LENGTH : MAX_LENGTH + 1, digitRuns);
  };
  var findPrereleaseIdentifierEndIndex = (range, start, loose, digitRuns) => {
    const digitsEnd = findDigitsEndIndex(range, start, MAX_LENGTH, digitRuns);
    if (isLetter(range[digitsEnd]) || range[digitsEnd] === "-") {
      let end = digitsEnd + 1;
      const limit = end + MAX_SAFE_BUILD_LENGTH;
      while (end < limit && isIdentifierCharacter(range[end])) {
        end++;
      }
      return end;
    }
    return findVersionNumberEndIndex(range, start, loose, digitRuns);
  };
  var findPrereleaseEndIndex = (range, start, loose, digitRuns) => {
    const hyphen = range[start] === "-";
    if (!loose && !hyphen) {
      return start;
    }
    const identifierStart = start + (hyphen ? 1 : 0);
    let end = findPrereleaseIdentifierEndIndex(range, identifierStart, loose, digitRuns);
    if (end === identifierStart) {
      if (!loose || !hyphen) {
        return start;
      }
      end = findPrereleaseIdentifierEndIndex(range, start, loose, digitRuns);
    }
    while (range[end] === ".") {
      const next = findPrereleaseIdentifierEndIndex(range, end + 1, loose, digitRuns);
      if (next === end + 1) {
        break;
      }
      end = next;
    }
    return end;
  };
  var findBuildIdentifierEndIndex = (range, start) => {
    let end = start;
    while (end - start < MAX_SAFE_BUILD_LENGTH && isIdentifierCharacter(range[end])) {
      end++;
    }
    return end;
  };
  var findBuildEndIndex = (range, start) => {
    if (range[start] !== "+") {
      return start;
    }
    let end = findBuildIdentifierEndIndex(range, start + 1);
    if (end === start + 1) {
      return start;
    }
    while (range[end] === ".") {
      const next = findBuildIdentifierEndIndex(range, end + 1);
      if (next === end + 1) {
        break;
      }
      end = next;
    }
    return end;
  };
  var findLooseFullVersionEndIndex = (range, start, digitRuns) => {
    let end = start;
    for (let component = 0;component < 3; component++) {
      const next = findVersionNumberEndIndex(range, end, true, digitRuns);
      if (next === end) {
        return start;
      }
      end = next;
      if (component < 2) {
        if (range[end] !== ".") {
          return start;
        }
        end++;
      }
    }
    const prereleaseEnd = findPrereleaseEndIndex(range, end, true, digitRuns);
    return findBuildEndIndex(range, prereleaseEnd);
  };
  var findPartialVersionComponentEndIndex = (range, start, digitRuns) => {
    if (isDigit(range[start])) {
      return findVersionNumberEndIndex(range, start, false, digitRuns);
    }
    return isVersionStart(range[start]) ? start + 1 : start;
  };
  var findPartialVersionEndIndex = (range, start, digitRuns) => {
    let end = findPartialVersionComponentEndIndex(range, start, digitRuns);
    for (let component = 0;component < 2; component++) {
      if (range[end] !== ".") {
        return end;
      }
      const next = findPartialVersionComponentEndIndex(range, end + 1, digitRuns);
      if (next === end + 1) {
        return end;
      }
      end = next;
    }
    const prereleaseEnd = findPrereleaseEndIndex(range, end, false, digitRuns);
    return findBuildEndIndex(range, prereleaseEnd);
  };
  var findVersionEndIndex = (range, start, digitRuns) => {
    const fullVersionEnd = findLooseFullVersionEndIndex(range, start, digitRuns);
    return fullVersionEnd !== start ? fullVersionEnd : findPartialVersionEndIndex(range, start, digitRuns);
  };
  var findRemovableWhitespaceIndex = (range, matchStart) => {
    let position = matchStart;
    if (isWhitespace(range[position])) {
      position++;
    }
    if (range[position] === "<" || range[position] === ">") {
      position++;
    }
    if (range[position] === "=") {
      position++;
    }
    return isWhitespace(range[position]) ? position : -1;
  };
  var trimComparatorWhitespace = (range) => {
    let result = "";
    let copyFrom = 0;
    let cursor = 0;
    const digitRuns = { start: -1, end: -1, previousStart: -1, previousEnd: -1 };
    while (cursor < range.length) {
      const matchStart = cursor;
      if (range[cursor] === "<" || range[cursor] === ">") {
        cursor++;
      } else if (!isVersionPrefix(range[cursor]) && !isVersionStart(range[cursor])) {
        cursor++;
        continue;
      }
      while (cursor < range.length && isVersionPrefix(range[cursor])) {
        cursor++;
      }
      if (!isVersionStart(range[cursor])) {
        continue;
      }
      const whitespacePosition = findRemovableWhitespaceIndex(range, matchStart);
      if (whitespacePosition !== -1) {
        result += range.slice(copyFrom, whitespacePosition);
        copyFrom = whitespacePosition + 1;
      }
      cursor = findVersionEndIndex(range, cursor, digitRuns);
    }
    return result + range.slice(copyFrom);
  };
  module.exports = trimComparatorWhitespace;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/classes/range.js
var require_range = __commonJS(function(exports, module) {
  var SPACE_CHARACTERS = /\s+/g;

  class Range {
    constructor(range, options) {
      options = parseOptions(options);
      if (range instanceof Range) {
        if (range.loose === !!options.loose && range.includePrerelease === !!options.includePrerelease) {
          return range;
        } else {
          return new Range(range.raw, options);
        }
      }
      if (range instanceof Comparator) {
        this.raw = range.value;
        this.set = [[range]];
        this.formatted = undefined;
        return this;
      }
      this.options = options;
      this.loose = !!options.loose;
      this.includePrerelease = !!options.includePrerelease;
      this.raw = range.trim().replace(SPACE_CHARACTERS, " ");
      this.set = this.raw.split("||").map((r) => this.parseRange(r.trim())).filter((c) => c.length);
      if (!this.set.length) {
        throw new TypeError(`Invalid SemVer Range: ${this.raw}`);
      }
      if (this.set.length > 1) {
        const first = this.set[0];
        this.set = this.set.filter((c) => !isNullSet(c[0]));
        if (this.set.length === 0) {
          this.set = [first];
        } else if (this.set.length > 1) {
          for (const c of this.set) {
            if (c.length === 1 && isAny(c[0])) {
              this.set = [c];
              break;
            }
          }
        }
      }
      this.formatted = undefined;
    }
    get range() {
      if (this.formatted === undefined) {
        this.formatted = "";
        for (let i = 0;i < this.set.length; i++) {
          if (i > 0) {
            this.formatted += "||";
          }
          const comps = this.set[i];
          for (let k = 0;k < comps.length; k++) {
            if (k > 0) {
              this.formatted += " ";
            }
            this.formatted += comps[k].toString().trim();
          }
        }
      }
      return this.formatted;
    }
    format() {
      return this.range;
    }
    toString() {
      return this.range;
    }
    parseRange(range) {
      range = range.replace(BUILDSTRIPRE, "");
      const memoOpts = (this.options.includePrerelease && FLAG_INCLUDE_PRERELEASE) | (this.options.loose && FLAG_LOOSE);
      const memoKey = memoOpts + ":" + range;
      const cached = cache.get(memoKey);
      if (cached) {
        return cached;
      }
      const loose = this.options.loose;
      const hr = loose ? re[t.HYPHENRANGELOOSE] : re[t.HYPHENRANGE];
      range = range.replace(hr, hyphenReplace(this.options.includePrerelease));
      debug("hyphen replace", range);
      range = trimComparatorWhitespace(range);
      debug("comparator trim", range);
      range = range.replace(re[t.TILDETRIM], tildeTrimReplace);
      debug("tilde trim", range);
      range = range.replace(re[t.CARETTRIM], caretTrimReplace);
      debug("caret trim", range);
      let rangeList = range.split(" ").map((comp) => parseComparator(comp, this.options)).join(" ").split(/\s+/).map((comp) => replaceGTE0(comp, this.options));
      if (loose) {
        rangeList = rangeList.filter((comp) => {
          debug("loose invalid filter", comp, this.options);
          return !!comp.match(re[t.COMPARATORLOOSE]);
        });
      }
      debug("range list", rangeList);
      const rangeMap = new Map;
      const comparators = rangeList.map((comp) => new Comparator(comp, this.options));
      for (const comp of comparators) {
        if (isNullSet(comp)) {
          return [comp];
        }
        rangeMap.set(comp.value, comp);
      }
      if (rangeMap.size > 1 && rangeMap.has("")) {
        rangeMap.delete("");
      }
      const result = [...rangeMap.values()];
      cache.set(memoKey, result);
      return result;
    }
    intersects(range, options) {
      if (!(range instanceof Range)) {
        throw new TypeError("a Range is required");
      }
      return this.set.some((thisComparators) => {
        return isSatisfiable(thisComparators, options) && range.set.some((rangeComparators) => {
          return isSatisfiable(rangeComparators, options) && thisComparators.every((thisComparator) => {
            return rangeComparators.every((rangeComparator) => {
              return thisComparator.intersects(rangeComparator, options);
            });
          });
        });
      });
    }
    test(version) {
      if (!version) {
        return false;
      }
      if (typeof version === "string") {
        try {
          version = new SemVer(version, this.options);
        } catch (er) {
          return false;
        }
      }
      for (let i = 0;i < this.set.length; i++) {
        if (testSet(this.set[i], version, this.options)) {
          return true;
        }
      }
      return false;
    }
  }
  module.exports = Range;
  var LRU = require_lrucache();
  var cache = new LRU;
  var parseOptions = require_parse_options();
  var Comparator = require_comparator();
  var debug = require_debug();
  var SemVer = require_semver();
  var trimComparatorWhitespace = require_trim_comparator_whitespace();
  var {
    safeRe: re,
    src,
    t,
    tildeTrimReplace,
    caretTrimReplace
  } = require_re();
  var { FLAG_INCLUDE_PRERELEASE, FLAG_LOOSE } = require_constants();
  var BUILDSTRIPRE = new RegExp(src[t.BUILD], "g");
  var isNullSet = (c) => c.value === "<0.0.0-0";
  var isAny = (c) => c.value === "";
  var isSatisfiable = (comparators, options) => {
    let result = true;
    const remainingComparators = comparators.slice();
    let testComparator = remainingComparators.pop();
    while (result && remainingComparators.length) {
      result = remainingComparators.every((otherComparator) => {
        return testComparator.intersects(otherComparator, options);
      });
      testComparator = remainingComparators.pop();
    }
    return result;
  };
  var parseComparator = (comp, options) => {
    comp = comp.replace(re[t.BUILD], "");
    debug("comp", comp, options);
    comp = replaceCarets(comp, options);
    debug("caret", comp);
    comp = replaceTildes(comp, options);
    debug("tildes", comp);
    comp = replaceXRanges(comp, options);
    debug("xrange", comp);
    comp = replaceStars(comp, options);
    debug("stars", comp);
    return comp;
  };
  var isX = (id) => !id || id.toLowerCase() === "x" || id === "*";
  var invalidXRangeOrder = (M, m, p) => isX(M) && !isX(m) || isX(m) && p && !isX(p);
  var replaceTildes = (comp, options) => {
    return comp.trim().split(/\s+/).map((c) => replaceTilde(c, options)).join(" ");
  };
  var replaceTilde = (comp, options) => {
    const r = options.loose ? re[t.TILDELOOSE] : re[t.TILDE];
    const z = options.includePrerelease ? "-0" : "";
    return comp.replace(r, (_, M, m, p, pr) => {
      debug("tilde", comp, _, M, m, p, pr);
      let ret;
      if (isX(M)) {
        ret = "";
      } else if (isX(m)) {
        ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
      } else if (isX(p)) {
        ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
      } else if (pr) {
        debug("replaceTilde pr", pr);
        ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
      } else {
        ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
      }
      debug("tilde return", ret);
      return ret;
    });
  };
  var replaceCarets = (comp, options) => {
    return comp.trim().split(/\s+/).map((c) => replaceCaret(c, options)).join(" ");
  };
  var replaceCaret = (comp, options) => {
    debug("caret", comp, options);
    const r = options.loose ? re[t.CARETLOOSE] : re[t.CARET];
    const z = options.includePrerelease ? "-0" : "";
    return comp.replace(r, (_, M, m, p, pr) => {
      debug("caret", comp, _, M, m, p, pr);
      let ret;
      if (isX(M)) {
        ret = "";
      } else if (isX(m)) {
        ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
      } else if (isX(p)) {
        if (M === "0") {
          ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
        } else {
          ret = `>=${M}.${m}.0${z} <${+M + 1}.0.0-0`;
        }
      } else if (pr) {
        debug("replaceCaret pr", pr);
        if (M === "0") {
          if (m === "0") {
            ret = `>=${M}.${m}.${p}-${pr} <${M}.${m}.${+p + 1}-0`;
          } else {
            ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
          }
        } else {
          ret = `>=${M}.${m}.${p}-${pr} <${+M + 1}.0.0-0`;
        }
      } else {
        debug("no pr");
        if (M === "0") {
          if (m === "0") {
            ret = `>=${M}.${m}.${p} <${M}.${m}.${+p + 1}-0`;
          } else {
            ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
          }
        } else {
          ret = `>=${M}.${m}.${p} <${+M + 1}.0.0-0`;
        }
      }
      debug("caret return", ret);
      return ret;
    });
  };
  var replaceXRanges = (comp, options) => {
    debug("replaceXRanges", comp, options);
    return comp.split(/\s+/).map((c) => replaceXRange(c, options)).join(" ");
  };
  var replaceXRange = (comp, options) => {
    comp = comp.trim();
    const r = options.loose ? re[t.XRANGELOOSE] : re[t.XRANGE];
    return comp.replace(r, (ret, gtlt, M, m, p, pr) => {
      debug("xRange", comp, ret, gtlt, M, m, p, pr);
      if (invalidXRangeOrder(M, m, p)) {
        return comp;
      }
      const xM = isX(M);
      const xm = xM || isX(m);
      const xp = xm || isX(p);
      const anyX = xp;
      if (gtlt === "=" && anyX) {
        gtlt = "";
      }
      pr = options.includePrerelease ? "-0" : "";
      if (xM) {
        if (gtlt === ">" || gtlt === "<") {
          ret = "<0.0.0-0";
        } else {
          ret = "*";
        }
      } else if (gtlt && anyX) {
        if (xm) {
          m = 0;
        }
        p = 0;
        if (gtlt === ">") {
          gtlt = ">=";
          if (xm) {
            M = +M + 1;
            m = 0;
            p = 0;
          } else {
            m = +m + 1;
            p = 0;
          }
        } else if (gtlt === "<=") {
          gtlt = "<";
          if (xm) {
            M = +M + 1;
          } else {
            m = +m + 1;
          }
        }
        if (gtlt === "<") {
          pr = "-0";
        }
        ret = `${gtlt + M}.${m}.${p}${pr}`;
      } else if (xm) {
        ret = `>=${M}.0.0${pr} <${+M + 1}.0.0-0`;
      } else if (xp) {
        ret = `>=${M}.${m}.0${pr} <${M}.${+m + 1}.0-0`;
      }
      debug("xRange return", ret);
      return ret;
    });
  };
  var replaceStars = (comp, options) => {
    debug("replaceStars", comp, options);
    return comp.trim().replace(re[t.STAR], "");
  };
  var replaceGTE0 = (comp, options) => {
    debug("replaceGTE0", comp, options);
    return comp.trim().replace(re[options.includePrerelease ? t.GTE0PRE : t.GTE0], "");
  };
  var hyphenReplace = (incPr) => ($0, from, fM, fm, fp, fpr, fb, to, tM, tm, tp, tpr) => {
    if (isX(fM)) {
      from = "";
    } else if (isX(fm)) {
      from = `>=${fM}.0.0${incPr ? "-0" : ""}`;
    } else if (isX(fp)) {
      from = `>=${fM}.${fm}.0${incPr ? "-0" : ""}`;
    } else if (fpr) {
      from = `>=${from}`;
    } else {
      from = `>=${from}${incPr ? "-0" : ""}`;
    }
    if (isX(tM)) {
      to = "";
    } else if (isX(tm)) {
      to = `<${+tM + 1}.0.0-0`;
    } else if (isX(tp)) {
      to = `<${tM}.${+tm + 1}.0-0`;
    } else if (tpr) {
      to = `<=${tM}.${tm}.${tp}-${tpr}`;
    } else if (incPr) {
      to = `<${tM}.${tm}.${+tp + 1}-0`;
    } else {
      to = `<=${to}`;
    }
    return `${from} ${to}`.trim();
  };
  var testSet = (set, version, options) => {
    for (let i = 0;i < set.length; i++) {
      if (!set[i].test(version)) {
        return false;
      }
    }
    if (version.prerelease.length && !options.includePrerelease) {
      for (let i = 0;i < set.length; i++) {
        debug(set[i].semver);
        if (set[i].semver === Comparator.ANY) {
          continue;
        }
        if (set[i].semver.prerelease.length > 0) {
          const allowed = set[i].semver;
          if (allowed.major === version.major && allowed.minor === version.minor && allowed.patch === version.patch) {
            return true;
          }
        }
      }
      return false;
    }
    return true;
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/classes/comparator.js
var require_comparator = __commonJS(function(exports, module) {
  var ANY = Symbol("SemVer ANY");

  class Comparator {
    static get ANY() {
      return ANY;
    }
    constructor(comp, options) {
      options = parseOptions(options);
      if (comp instanceof Comparator) {
        if (comp.loose === !!options.loose) {
          return comp;
        } else {
          comp = comp.value;
        }
      }
      comp = comp.trim().split(/\s+/).join(" ");
      debug("comparator", comp, options);
      this.options = options;
      this.loose = !!options.loose;
      this.parse(comp);
      if (this.semver === ANY) {
        this.value = "";
      } else {
        this.value = this.operator + this.semver.version;
      }
      debug("comp", this);
    }
    parse(comp) {
      const r = this.options.loose ? re[t.COMPARATORLOOSE] : re[t.COMPARATOR];
      const m = comp.match(r);
      if (!m) {
        throw new TypeError(`Invalid comparator: ${comp}`);
      }
      this.operator = m[1] !== undefined ? m[1] : "";
      if (this.operator === "=") {
        this.operator = "";
      }
      if (!m[2]) {
        this.semver = ANY;
      } else {
        this.semver = new SemVer(m[2], this.options.loose);
      }
    }
    toString() {
      return this.value;
    }
    test(version) {
      debug("Comparator.test", version, this.options.loose);
      if (this.semver === ANY || version === ANY) {
        return true;
      }
      if (typeof version === "string") {
        try {
          version = new SemVer(version, this.options);
        } catch (er) {
          return false;
        }
      }
      return cmp(version, this.operator, this.semver, this.options);
    }
    intersects(comp, options) {
      if (!(comp instanceof Comparator)) {
        throw new TypeError("a Comparator is required");
      }
      if (this.operator === "") {
        if (this.value === "") {
          return true;
        }
        return new Range(comp.value, options).test(this.value);
      } else if (comp.operator === "") {
        if (comp.value === "") {
          return true;
        }
        return new Range(this.value, options).test(comp.semver);
      }
      options = parseOptions(options);
      if (options.includePrerelease && (this.value === "<0.0.0-0" || comp.value === "<0.0.0-0")) {
        return false;
      }
      if (!options.includePrerelease && (this.value.startsWith("<0.0.0") || comp.value.startsWith("<0.0.0"))) {
        return false;
      }
      if (this.operator.startsWith(">") && comp.operator.startsWith(">")) {
        return true;
      }
      if (this.operator.startsWith("<") && comp.operator.startsWith("<")) {
        return true;
      }
      if (this.semver.version === comp.semver.version && this.operator.includes("=") && comp.operator.includes("=")) {
        return true;
      }
      if (cmp(this.semver, "<", comp.semver, options) && this.operator.startsWith(">") && comp.operator.startsWith("<")) {
        return true;
      }
      if (cmp(this.semver, ">", comp.semver, options) && this.operator.startsWith("<") && comp.operator.startsWith(">")) {
        return true;
      }
      return false;
    }
  }
  module.exports = Comparator;
  var parseOptions = require_parse_options();
  var { safeRe: re, t } = require_re();
  var cmp = require_cmp();
  var debug = require_debug();
  var SemVer = require_semver();
  var Range = require_range();
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/functions/satisfies.js
var require_satisfies = __commonJS(function(exports, module) {
  var Range = require_range();
  var satisfies = (version, range, options) => {
    try {
      range = new Range(range, options);
    } catch (er) {
      return false;
    }
    return range.test(version);
  };
  module.exports = satisfies;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/to-comparators.js
var require_to_comparators = __commonJS(function(exports, module) {
  var Range = require_range();
  var toComparators = (range, options) => new Range(range, options).set.map((comp) => comp.map((c) => c.value).join(" ").trim().split(" "));
  module.exports = toComparators;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/max-satisfying.js
var require_max_satisfying = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var Range = require_range();
  var maxSatisfying = (versions, range, options) => {
    let max = null;
    let maxSV = null;
    let rangeObj = null;
    try {
      rangeObj = new Range(range, options);
    } catch (er) {
      return null;
    }
    versions.forEach((v) => {
      if (rangeObj.test(v)) {
        if (!max || maxSV.compare(v) === -1) {
          max = v;
          maxSV = new SemVer(max, options);
        }
      }
    });
    return max;
  };
  module.exports = maxSatisfying;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/min-satisfying.js
var require_min_satisfying = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var Range = require_range();
  var minSatisfying = (versions, range, options) => {
    let min = null;
    let minSV = null;
    let rangeObj = null;
    try {
      rangeObj = new Range(range, options);
    } catch (er) {
      return null;
    }
    versions.forEach((v) => {
      if (rangeObj.test(v)) {
        if (!min || minSV.compare(v) === 1) {
          min = v;
          minSV = new SemVer(min, options);
        }
      }
    });
    return min;
  };
  module.exports = minSatisfying;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/min-version.js
var require_min_version = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var Range = require_range();
  var gt = require_gt();
  var minVersion = (range, loose) => {
    range = new Range(range, loose);
    let minver = new SemVer("0.0.0");
    if (range.test(minver)) {
      return minver;
    }
    minver = new SemVer("0.0.0-0");
    if (range.test(minver)) {
      return minver;
    }
    minver = null;
    for (let i = 0;i < range.set.length; ++i) {
      const comparators = range.set[i];
      let setMin = null;
      comparators.forEach((comparator) => {
        const compver = new SemVer(comparator.semver.version);
        switch (comparator.operator) {
          case ">":
            if (compver.prerelease.length === 0) {
              compver.patch++;
            } else {
              compver.prerelease.push(0);
            }
            compver.raw = compver.format();
          case "":
          case ">=":
            if (!setMin || gt(compver, setMin)) {
              setMin = compver;
            }
            break;
          case "<":
          case "<=":
            break;
          default:
            throw new Error(`Unexpected operation: ${comparator.operator}`);
        }
      });
      if (setMin && (!minver || gt(minver, setMin))) {
        minver = setMin;
      }
    }
    if (minver && range.test(minver)) {
      return minver;
    }
    return null;
  };
  module.exports = minVersion;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/valid.js
var require_valid2 = __commonJS(function(exports, module) {
  var Range = require_range();
  var validRange = (range, options) => {
    try {
      return new Range(range, options).range || "*";
    } catch (er) {
      return null;
    }
  };
  module.exports = validRange;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/outside.js
var require_outside = __commonJS(function(exports, module) {
  var SemVer = require_semver();
  var Comparator = require_comparator();
  var { ANY } = Comparator;
  var Range = require_range();
  var satisfies = require_satisfies();
  var gt = require_gt();
  var lt = require_lt();
  var lte = require_lte();
  var gte = require_gte();
  var outside = (version, range, hilo, options) => {
    version = new SemVer(version, options);
    range = new Range(range, options);
    let gtfn, ltefn, ltfn, comp, ecomp;
    switch (hilo) {
      case ">":
        gtfn = gt;
        ltefn = lte;
        ltfn = lt;
        comp = ">";
        ecomp = ">=";
        break;
      case "<":
        gtfn = lt;
        ltefn = gte;
        ltfn = gt;
        comp = "<";
        ecomp = "<=";
        break;
      default:
        throw new TypeError('Must provide a hilo val of "<" or ">"');
    }
    if (satisfies(version, range, options)) {
      return false;
    }
    for (let i = 0;i < range.set.length; ++i) {
      const comparators = range.set[i];
      let high = null;
      let low = null;
      comparators.forEach((comparator) => {
        if (comparator.semver === ANY) {
          comparator = new Comparator(">=0.0.0");
        }
        high = high || comparator;
        low = low || comparator;
        if (gtfn(comparator.semver, high.semver, options)) {
          high = comparator;
        } else if (ltfn(comparator.semver, low.semver, options)) {
          low = comparator;
        }
      });
      if (high.operator === comp || high.operator === ecomp) {
        return false;
      }
      if ((!low.operator || low.operator === comp) && ltefn(version, low.semver)) {
        return false;
      } else if (low.operator === ecomp && ltfn(version, low.semver)) {
        return false;
      }
    }
    return true;
  };
  module.exports = outside;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/gtr.js
var require_gtr = __commonJS(function(exports, module) {
  var outside = require_outside();
  var gtr = (version, range, options) => outside(version, range, ">", options);
  module.exports = gtr;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/ltr.js
var require_ltr = __commonJS(function(exports, module) {
  var outside = require_outside();
  var ltr = (version, range, options) => outside(version, range, "<", options);
  module.exports = ltr;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/intersects.js
var require_intersects = __commonJS(function(exports, module) {
  var Range = require_range();
  var intersects = (r1, r2, options) => {
    r1 = new Range(r1, options);
    r2 = new Range(r2, options);
    return r1.intersects(r2, options);
  };
  module.exports = intersects;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/simplify.js
var require_simplify = __commonJS(function(exports, module) {
  var satisfies = require_satisfies();
  var compare = require_compare();
  module.exports = (versions, range, options) => {
    const set = [];
    let first = null;
    let prev = null;
    const v = versions.sort((a, b) => compare(a, b, options));
    for (const version of v) {
      const included = satisfies(version, range, options);
      if (included) {
        prev = version;
        if (!first) {
          first = version;
        }
      } else {
        if (prev) {
          set.push([first, prev]);
        }
        prev = null;
        first = null;
      }
    }
    if (first) {
      set.push([first, null]);
    }
    const ranges = [];
    for (const [min, max] of set) {
      if (min === max) {
        ranges.push(min);
      } else if (!max && min === v[0]) {
        ranges.push("*");
      } else if (!max) {
        ranges.push(`>=${min}`);
      } else if (min === v[0]) {
        ranges.push(`<=${max}`);
      } else {
        ranges.push(`${min} - ${max}`);
      }
    }
    const simplified = ranges.join(" || ");
    const original = typeof range.raw === "string" ? range.raw : String(range);
    return simplified.length < original.length ? simplified : range;
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/ranges/subset.js
var require_subset = __commonJS(function(exports, module) {
  var Range = require_range();
  var Comparator = require_comparator();
  var { ANY } = Comparator;
  var satisfies = require_satisfies();
  var compare = require_compare();
  var subset = (sub, dom, options = {}) => {
    if (sub === dom) {
      return true;
    }
    sub = new Range(sub, options);
    dom = new Range(dom, options);
    let sawNonNull = false;
    OUTER:
      for (const simpleSub of sub.set) {
        for (const simpleDom of dom.set) {
          const isSub = simpleSubset(simpleSub, simpleDom, options);
          sawNonNull = sawNonNull || isSub !== null;
          if (isSub) {
            continue OUTER;
          }
        }
        if (sawNonNull) {
          return false;
        }
      }
    return true;
  };
  var minimumVersionWithPreRelease = [new Comparator(">=0.0.0-0")];
  var minimumVersion = [new Comparator(">=0.0.0")];
  var simpleSubset = (sub, dom, options) => {
    if (sub === dom) {
      return true;
    }
    if (sub.length === 1 && sub[0].semver === ANY) {
      if (dom.length === 1 && dom[0].semver === ANY) {
        return true;
      } else if (options.includePrerelease) {
        sub = minimumVersionWithPreRelease;
      } else {
        sub = minimumVersion;
      }
    }
    if (dom.length === 1 && dom[0].semver === ANY) {
      if (options.includePrerelease) {
        return true;
      } else {
        dom = minimumVersion;
      }
    }
    const eqSet = new Set;
    let gt, lt;
    for (const c of sub) {
      if (c.operator === ">" || c.operator === ">=") {
        gt = higherGT(gt, c, options);
      } else if (c.operator === "<" || c.operator === "<=") {
        lt = lowerLT(lt, c, options);
      } else {
        eqSet.add(c.semver);
      }
    }
    if (eqSet.size > 1) {
      return null;
    }
    let gtltComp;
    if (gt && lt) {
      gtltComp = compare(gt.semver, lt.semver, options);
      if (gtltComp > 0) {
        return null;
      } else if (gtltComp === 0 && (gt.operator !== ">=" || lt.operator !== "<=")) {
        return null;
      }
    }
    for (const eq of eqSet) {
      if (gt && !satisfies(eq, String(gt), options)) {
        return null;
      }
      if (lt && !satisfies(eq, String(lt), options)) {
        return null;
      }
      for (const c of dom) {
        if (!satisfies(eq, String(c), options)) {
          return false;
        }
      }
      return true;
    }
    let higher, lower;
    let hasDomLT, hasDomGT;
    let needDomLTPre = lt && !options.includePrerelease && lt.semver.prerelease.length ? lt.semver : false;
    let needDomGTPre = gt && !options.includePrerelease && gt.semver.prerelease.length ? gt.semver : false;
    if (needDomLTPre && needDomLTPre.prerelease.length === 1 && lt.operator === "<" && needDomLTPre.prerelease[0] === 0) {
      needDomLTPre = false;
    }
    for (const c of dom) {
      hasDomGT = hasDomGT || c.operator === ">" || c.operator === ">=";
      hasDomLT = hasDomLT || c.operator === "<" || c.operator === "<=";
      if (gt) {
        if (needDomGTPre) {
          if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomGTPre.major && c.semver.minor === needDomGTPre.minor && c.semver.patch === needDomGTPre.patch) {
            needDomGTPre = false;
          }
        }
        if (c.operator === ">" || c.operator === ">=") {
          higher = higherGT(gt, c, options);
          if (higher === c && higher !== gt) {
            return false;
          }
        } else if (gt.operator === ">=" && !c.test(gt.semver)) {
          return false;
        }
      }
      if (lt) {
        if (needDomLTPre) {
          if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomLTPre.major && c.semver.minor === needDomLTPre.minor && c.semver.patch === needDomLTPre.patch) {
            needDomLTPre = false;
          }
        }
        if (c.operator === "<" || c.operator === "<=") {
          lower = lowerLT(lt, c, options);
          if (lower === c && lower !== lt) {
            return false;
          }
        } else if (lt.operator === "<=" && !c.test(lt.semver)) {
          return false;
        }
      }
      if (!c.operator && (lt || gt) && gtltComp !== 0) {
        return false;
      }
    }
    if (gt && hasDomLT && !lt && gtltComp !== 0) {
      return false;
    }
    if (lt && hasDomGT && !gt && gtltComp !== 0) {
      return false;
    }
    if (needDomGTPre || needDomLTPre) {
      return false;
    }
    return true;
  };
  var higherGT = (a, b, options) => {
    if (!a) {
      return b;
    }
    const comp = compare(a.semver, b.semver, options);
    return comp > 0 ? a : comp < 0 ? b : b.operator === ">" && a.operator === ">=" ? b : a;
  };
  var lowerLT = (a, b, options) => {
    if (!a) {
      return b;
    }
    const comp = compare(a.semver, b.semver, options);
    return comp < 0 ? a : comp > 0 ? b : b.operator === "<" && a.operator === "<=" ? b : a;
  };
  module.exports = subset;
});

// ../../../../.local/share/pnpm/store/v11/links/@/semver/7.8.6/3986f8aea9d019c050dcfc8ab9caf3a0c9816c576efb51da6d68598294ec5b19/node_modules/semver/index.js
var require_semver2 = __commonJS(function(exports, module) {
  var internalRe = require_re();
  var constants = require_constants();
  var SemVer = require_semver();
  var identifiers = require_identifiers();
  var parse = require_parse();
  var valid = require_valid();
  var clean = require_clean();
  var inc = require_inc();
  var diff = require_diff();
  var major = require_major();
  var minor = require_minor();
  var patch = require_patch();
  var prerelease = require_prerelease();
  var compare = require_compare();
  var rcompare = require_rcompare();
  var compareLoose = require_compare_loose();
  var compareBuild = require_compare_build();
  var sort = require_sort();
  var rsort = require_rsort();
  var gt = require_gt();
  var lt = require_lt();
  var eq = require_eq();
  var neq = require_neq();
  var gte = require_gte();
  var lte = require_lte();
  var cmp = require_cmp();
  var coerce = require_coerce();
  var truncate = require_truncate();
  var Comparator = require_comparator();
  var Range = require_range();
  var satisfies = require_satisfies();
  var toComparators = require_to_comparators();
  var maxSatisfying = require_max_satisfying();
  var minSatisfying = require_min_satisfying();
  var minVersion = require_min_version();
  var validRange = require_valid2();
  var outside = require_outside();
  var gtr = require_gtr();
  var ltr = require_ltr();
  var intersects = require_intersects();
  var simplifyRange = require_simplify();
  var subset = require_subset();
  module.exports = {
    parse,
    valid,
    clean,
    inc,
    diff,
    major,
    minor,
    patch,
    prerelease,
    compare,
    rcompare,
    compareLoose,
    compareBuild,
    sort,
    rsort,
    gt,
    lt,
    eq,
    neq,
    gte,
    lte,
    cmp,
    coerce,
    truncate,
    Comparator,
    Range,
    satisfies,
    toComparators,
    maxSatisfying,
    minSatisfying,
    minVersion,
    validRange,
    outside,
    gtr,
    ltr,
    intersects,
    simplifyRange,
    subset,
    SemVer,
    re: internalRe.re,
    src: internalRe.src,
    tokens: internalRe.t,
    SEMVER_SPEC_VERSION: constants.SEMVER_SPEC_VERSION,
    RELEASE_TYPES: constants.RELEASE_TYPES,
    compareIdentifiers: identifiers.compareIdentifiers,
    rcompareIdentifiers: identifiers.rcompareIdentifiers
  };
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-handshake-deadline.ts
var PAIRED_E2EE_HANDSHAKE_DEADLINE_MS = 1e4;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/e2ee-crypto.ts
import nacl from "tweetnacl";
var MAX_E2EE_TEXT_PLAINTEXT_BYTES = 4 * 1024 * 1024;
var LEGACY_E2EE_FRAME_OVERHEAD_BYTES = nacl.box.nonceLength + nacl.box.overheadLength;
var MAX_E2EE_ENCRYPTED_BASE64_CHARACTERS = Math.ceil((MAX_E2EE_TEXT_PLAINTEXT_BYTES + LEGACY_E2EE_FRAME_OVERHEAD_BYTES) / 3) * 4;
function deriveSharedKey(ourSecretKey, peerPublicKey) {
  return nacl.box.before(peerPublicKey, ourSecretKey);
}
function publicKeyFromBase64(b64) {
  if (b64.length > 44) {
    throw new Error("Invalid public key: encoded value is too large");
  }
  const key = Uint8Array.from(Buffer.from(b64, "base64"));
  if (key.length !== 32) {
    throw new Error(`Invalid public key: expected 32 bytes, got ${key.length}`);
  }
  return key;
}
function encrypt(plaintext, sharedKey) {
  const messageBytes = new TextEncoder().encode(plaintext);
  return Buffer.from(encryptBytes(messageBytes, sharedKey)).toString("base64");
}
function decrypt(encrypted, sharedKey) {
  if (encrypted.length > MAX_E2EE_ENCRYPTED_BASE64_CHARACTERS) {
    return null;
  }
  const bundle = Uint8Array.from(Buffer.from(encrypted, "base64"));
  const plaintext = decryptBytes(bundle, sharedKey);
  return plaintext ? new TextDecoder().decode(plaintext) : null;
}
function encryptBytes(plaintext, sharedKey) {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const ciphertext = nacl.box.after(plaintext, nonce, sharedKey);
  const bundle = new Uint8Array(nonce.length + ciphertext.length);
  bundle.set(nonce);
  bundle.set(ciphertext, nonce.length);
  return bundle;
}
function decryptBytes(bundle, sharedKey) {
  if (bundle.length < nacl.box.nonceLength + nacl.box.overheadLength) {
    return null;
  }
  const nonce = bundle.slice(0, nacl.box.nonceLength);
  const ciphertext = bundle.slice(nacl.box.nonceLength);
  const plaintext = nacl.box.open.after(ciphertext, nonce, sharedKey);
  if (!plaintext) {
    return null;
  }
  return plaintext;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-desktop-session.ts
import nacl4 from "tweetnacl";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-contract.ts
var MOBILE_E2EE_V2_PROTOCOL = "orca-mobile-e2ee";
var MOBILE_E2EE_V2_TRANSCRIPT_DOMAIN = "orca-mobile-e2ee/v2/transcript";
var BASE64URL_16_PATTERN = /^[A-Za-z0-9_-]{16}$/;
function validateMobileE2EEV2Handshake(helloValue, readyValue) {
  if (!isExactRecord(helloValue, [
    "type",
    "v",
    "clientPublicKeyB64",
    "clientNonceB64",
    "capabilities",
    "context"
  ]) || !isExactRecord(readyValue, [
    "type",
    "v",
    "desktopPublicKeyB64",
    "clientNonceB64",
    "desktopNonceB64",
    "selection",
    "context"
  ]) || helloValue.type !== "e2ee_hello" || helloValue.v !== 2 || readyValue.type !== "e2ee_ready" || readyValue.v !== 2 || !hasExactCapabilities(helloValue.capabilities) || !hasMatchingSelection(helloValue.capabilities, readyValue.selection) || readyValue.clientNonceB64 !== helloValue.clientNonceB64) {
    return null;
  }
  const helloContext = parseContext(helloValue.context);
  const readyContext = parseContext(readyValue.context);
  if (!helloContext || !readyContext || !contextsEqual(helloContext, readyContext)) {
    return null;
  }
  const clientPublicKey = decodeCanonicalBase64Bytes(helloValue.clientPublicKeyB64, 32);
  const desktopPublicKey = decodeCanonicalBase64Bytes(readyValue.desktopPublicKeyB64, 32);
  const clientNonce = decodeCanonicalBase64Bytes(helloValue.clientNonceB64, 32);
  const desktopNonce = decodeCanonicalBase64Bytes(readyValue.desktopNonceB64, 32);
  if (!clientPublicKey || !desktopPublicKey || !clientNonce || !desktopNonce) {
    return null;
  }
  return {
    hello: helloValue,
    ready: readyValue,
    clientPublicKey,
    desktopPublicKey,
    clientNonce,
    desktopNonce
  };
}
function encodeMobileE2EEV2Transcript(handshake) {
  const { hello, ready } = handshake;
  const contextFields = (prefix, ctx) => [
    [`${prefix}.context.protocol`, utf8(ctx.protocol)],
    [`${prefix}.context.initiator`, utf8(ctx.initiator)],
    [`${prefix}.context.responder`, utf8(ctx.responder)],
    [`${prefix}.context.transport`, utf8(ctx.transport)],
    [`${prefix}.context.relay-host-id`, utf8(ctx.relayHostId ?? "")]
  ];
  const fields = [
    ["domain", utf8(MOBILE_E2EE_V2_TRANSCRIPT_DOMAIN)],
    ["mobile-to-desktop.type", utf8(hello.type)],
    ["mobile-to-desktop.version", uint32(hello.v)],
    ["mobile-to-desktop.client-public-key", handshake.clientPublicKey],
    ["mobile-to-desktop.client-nonce", handshake.clientNonce],
    ["mobile-to-desktop.capabilities.framing", encodeNumberList(hello.capabilities.framing)],
    [
      "mobile-to-desktop.capabilities.payload-kinds",
      encodeStringList(hello.capabilities.payloadKinds)
    ]
  ];
  if (hello.capabilities.ciphers) {
    fields.push([
      "mobile-to-desktop.capabilities.ciphers",
      encodeStringList(hello.capabilities.ciphers)
    ]);
  }
  fields.push(...contextFields("mobile-to-desktop", hello.context), ["desktop-to-mobile.type", utf8(ready.type)], ["desktop-to-mobile.version", uint32(ready.v)], ["desktop-to-mobile.desktop-public-key", handshake.desktopPublicKey], ["desktop-to-mobile.client-nonce-echo", handshake.clientNonce], ["desktop-to-mobile.desktop-nonce", handshake.desktopNonce], ["desktop-to-mobile.selection.framing", uint32(ready.selection.framing)], ["desktop-to-mobile.selection.payload-kinds", encodeStringList(ready.selection.payloadKinds)]);
  if (ready.selection.cipher) {
    fields.push(["desktop-to-mobile.selection.cipher", utf8(ready.selection.cipher)]);
  }
  fields.push(...contextFields("desktop-to-mobile", ready.context));
  return concatBytes(fields.map(([name, value]) => concatBytes([uint32(utf8(name).length), utf8(name), uint32(value.length), value])));
}
function parseContext(value) {
  if (!isRecord(value)) {
    return null;
  }
  const transport = value.transport;
  const keys = transport === "relay" ? ["protocol", "initiator", "responder", "transport", "relayHostId"] : ["protocol", "initiator", "responder", "transport"];
  if (!isExactRecord(value, keys)) {
    return null;
  }
  if (value.protocol !== MOBILE_E2EE_V2_PROTOCOL || value.initiator !== "mobile" || value.responder !== "desktop" || transport !== "direct" && transport !== "relay") {
    return null;
  }
  if (transport === "relay" && (typeof value.relayHostId !== "string" || !BASE64URL_16_PATTERN.test(value.relayHostId))) {
    return null;
  }
  return value;
}
function isValidCipher(value) {
  return value === "xsalsa20-poly1305" || value === "aes-256-gcm";
}
function hasValidCiphers(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= 2 && value.every(isValidCipher) && new Set(value).size === value.length;
}
function isTextBinaryPayloadKinds(value) {
  return Array.isArray(value) && value.length === 2 && value[0] === "text" && value[1] === "binary";
}
function hasExactCapabilities(value) {
  if (!isRecord(value)) {
    return false;
  }
  const hasCiphers = "ciphers" in value;
  return isExactRecord(value, hasCiphers ? ["framing", "payloadKinds", "ciphers"] : ["framing", "payloadKinds"]) && Array.isArray(value.framing) && value.framing.length === 1 && value.framing[0] === 2 && isTextBinaryPayloadKinds(value.payloadKinds) && (!hasCiphers || hasValidCiphers(value.ciphers));
}
function hasMatchingSelection(capabilities, value) {
  const hasCiphers = capabilities.ciphers !== undefined;
  return isExactRecord(value, hasCiphers ? ["framing", "payloadKinds", "cipher"] : ["framing", "payloadKinds"]) && value.framing === 2 && isTextBinaryPayloadKinds(value.payloadKinds) && (!hasCiphers || isValidCipher(value.cipher) && capabilities.ciphers.includes(value.cipher));
}
function contextsEqual(left, right) {
  return left.protocol === right.protocol && left.initiator === right.initiator && left.responder === right.responder && left.transport === right.transport && left.relayHostId === right.relayHostId;
}
function decodeCanonicalBase64Bytes(value, length) {
  if (typeof value !== "string" || value.length !== Math.ceil(length / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }
  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return bytes.length === length && encodeBase64(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}
function encodeBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
function encodeNumberList(values) {
  return concatBytes([uint32(values.length), ...values.map(uint32)]);
}
function encodeStringList(values) {
  return concatBytes([
    uint32(values.length),
    ...values.map((value) => {
      const bytes = utf8(value);
      return concatBytes([uint32(bytes.length), bytes]);
    })
  ]);
}
function uint32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}
var TEXT_ENCODER = new TextEncoder;
var utf8 = (value) => TEXT_ENCODER.encode(value);
function concatBytes(parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function isExactRecord(value, keys) {
  if (!isRecord(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-framing.ts
import nacl2 from "tweetnacl";
var NONCE_LENGTH = 24;
var AES_GCM_IV_LENGTH = 12;
var AES_GCM_TAG_LENGTH = 16;
var SESSION_ID_LENGTH = 32;
var HEADER_LENGTH = SESSION_ID_LENGTH + 1 + 1 + 8;
var FRAME_VERSION = 2;
var MAX_COUNTER = (1n << 64n) - 1n;
function sealMobileE2EEV2Frame(args) {
  validateFrameInputs(args.key, args.sessionId, args.counter);
  if (args.cipher === "aes-256-gcm") {
    if (!args.sealAes256Gcm) {
      throw new Error("AES-256-GCM seal primitive is unavailable");
    }
    const iv = encodeAesGcmIv(args);
    const aad = encodeHeader(args);
    return args.sealAes256Gcm(args.payload, iv, args.key, aad);
  }
  const nonce = encodeNonce(args);
  const plaintext = new Uint8Array(HEADER_LENGTH + args.payload.length);
  writeHeader(plaintext, args);
  plaintext.set(args.payload, HEADER_LENGTH);
  const ciphertext = (args.sealSecretbox ?? nacl2.secretbox)(plaintext, nonce, args.key);
  const out = new Uint8Array(NONCE_LENGTH + ciphertext.length);
  out.set(nonce, 0);
  out.set(ciphertext, NONCE_LENGTH);
  return out;
}
function openMobileE2EEV2Frame(args) {
  validateFrameInputs(args.key, args.sessionId, args.expectedCounter);
  const expected = {
    sessionId: args.sessionId,
    direction: args.direction,
    payloadKind: args.payloadKind,
    counter: args.expectedCounter
  };
  if (args.cipher === "aes-256-gcm") {
    if (!args.openAes256Gcm || args.frame.length < AES_GCM_IV_LENGTH + AES_GCM_TAG_LENGTH) {
      return null;
    }
    const iv = encodeAesGcmIv(expected);
    if (!equalBytes(args.frame.subarray(0, AES_GCM_IV_LENGTH), iv)) {
      return null;
    }
    return args.openAes256Gcm(args.frame, iv, args.key, encodeHeader(expected));
  }
  if (args.frame.length < NONCE_LENGTH + nacl2.secretbox.overheadLength + HEADER_LENGTH) {
    return null;
  }
  const nonce = encodeNonce(expected);
  if (!equalBytes(args.frame.subarray(0, NONCE_LENGTH), nonce)) {
    return null;
  }
  const openSecretbox = args.openSecretbox ?? nacl2.secretbox.open;
  const plaintext = openSecretbox(args.frame.subarray(NONCE_LENGTH), nonce, args.key);
  if (!plaintext) {
    return null;
  }
  const header = encodeHeader(expected);
  if (!equalBytes(plaintext.subarray(0, HEADER_LENGTH), header)) {
    return null;
  }
  return plaintext.subarray(HEADER_LENGTH);
}
function writeHeader(target, args) {
  target.set(args.sessionId, 0);
  target[SESSION_ID_LENGTH] = directionByte(args.direction);
  target[SESSION_ID_LENGTH + 1] = payloadKindByte(args.payloadKind);
  writeUint64(target, SESSION_ID_LENGTH + 2, args.counter);
}
function encodeHeader(args) {
  const header = new Uint8Array(HEADER_LENGTH);
  writeHeader(header, args);
  return header;
}
function encodeNonce(args) {
  const nonce = new Uint8Array(NONCE_LENGTH);
  nonce.set(args.sessionId.subarray(0, 12), 0);
  nonce[12] = FRAME_VERSION;
  nonce[13] = directionByte(args.direction);
  nonce[14] = payloadKindByte(args.payloadKind);
  nonce[15] = 0;
  writeUint64(nonce, 16, args.counter);
  return nonce;
}
function encodeAesGcmIv(args) {
  const iv = new Uint8Array(AES_GCM_IV_LENGTH);
  iv[0] = args.sessionId[0];
  iv[1] = args.sessionId[1];
  iv[2] = FRAME_VERSION;
  iv[3] = directionByte(args.direction) << 1 | payloadKindByte(args.payloadKind);
  writeUint64(iv, 4, args.counter);
  return iv;
}
function directionByte(direction) {
  return direction === "mobile-to-desktop" ? 0 : 1;
}
function payloadKindByte(kind) {
  return kind === "text" ? 0 : 1;
}
function validateFrameInputs(key, sessionId, counter) {
  if (key.length !== nacl2.secretbox.keyLength) {
    throw new Error(`Invalid E2EE v2 key length: ${key.length}`);
  }
  if (sessionId.length !== SESSION_ID_LENGTH) {
    throw new Error(`Invalid E2EE v2 session ID length: ${sessionId.length}`);
  }
  if (counter < 0n || counter > MAX_COUNTER) {
    throw new Error(`Invalid E2EE v2 counter: ${counter}`);
  }
}
function writeUint64(target, offset, value) {
  let remaining = value;
  for (let index = 7;index >= 0; index--) {
    target[offset + index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
}
function equalBytes(left, right) {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0;index < left.length; index++) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/mobile-e2ee-v2-node-key-schedule.ts
import { createHash, hkdfSync } from "node:crypto";
var SALT_LABEL = new TextEncoder().encode("orca-mobile-e2ee/v2/salt\x00");
var INFO_LABEL = new TextEncoder().encode("orca-mobile-e2ee/v2/session\x00");
function deriveMobileE2EEV2KeySchedule(args) {
  requireLength(args.sharedSecret, 32, "shared secret");
  requireLength(args.clientNonce, 32, "client nonce");
  requireLength(args.desktopNonce, 32, "desktop nonce");
  const transcriptHash = sha256(args.transcript);
  const salt = sha256(concatBytes2([SALT_LABEL, args.clientNonce, args.desktopNonce]));
  const info = concatBytes2([INFO_LABEL, transcriptHash]);
  const expanded = new Uint8Array(hkdfSync("sha256", args.sharedSecret, salt, info, 96));
  return {
    mobileToDesktopKey: expanded.slice(0, 32),
    desktopToMobileKey: expanded.slice(32, 64),
    sessionId: expanded.slice(64, 96),
    transcriptHash
  };
}
function sha256(bytes) {
  return new Uint8Array(createHash("sha256").update(bytes).digest());
}
function concatBytes2(parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
function requireLength(bytes, expected, label) {
  if (bytes.length !== expected) {
    throw new Error(`Invalid ${label}: expected ${expected} bytes, got ${bytes.length}`);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/paired-e2ee-node-primitives.ts
import { createCipheriv, createDecipheriv } from "node:crypto";
import nacl3 from "tweetnacl";
var TEXT_DECODER = new TextDecoder;
var BASE64_DECODE_TABLE = new Int8Array(128).fill(-1);
{
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (let index = 0;index < alphabet.length; index++) {
    BASE64_DECODE_TABLE[alphabet.charCodeAt(index)] = index;
  }
}
function decodeNodeCanonicalBase64(value, maxEncodedCharacters) {
  const len = value.length;
  if (maxEncodedCharacters !== undefined && len > maxEncodedCharacters || (len & 3) !== 0) {
    return null;
  }
  if (len === 0) {
    return new Uint8Array(0);
  }
  const padding = value.charCodeAt(len - 1) === 61 ? value.charCodeAt(len - 2) === 61 ? 2 : 1 : 0;
  const dataLen = len - padding;
  for (let index = 0;index < dataLen; index++) {
    const code = value.charCodeAt(index);
    if (code >= 128 || BASE64_DECODE_TABLE[code] < 0) {
      return null;
    }
  }
  if (padding > 0) {
    const lastSextet = BASE64_DECODE_TABLE[value.charCodeAt(dataLen - 1)];
    if ((lastSextet & (padding === 2 ? 15 : 3)) !== 0) {
      return null;
    }
  }
  const bytes = Buffer.from(value, "base64");
  return bytes.byteLength === (len >> 2) * 3 - padding ? bytes : null;
}
var AES_GCM_IV_LENGTH2 = 12;
var AES_GCM_TAG_LENGTH2 = 16;
function sealNodeAes256Gcm(plaintext, iv, key, aad) {
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ciphertext = cipher.update(plaintext);
  cipher.final();
  const tag = cipher.getAuthTag();
  const out = new Uint8Array(AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2 + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(tag, AES_GCM_IV_LENGTH2);
  out.set(ciphertext, AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2);
  return out;
}
function openNodeAes256Gcm(frame, iv, key, aad) {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(frame.subarray(AES_GCM_IV_LENGTH2, AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2));
    const plaintext = decipher.update(frame.subarray(AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2));
    decipher.final();
    return new Uint8Array(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
  } catch {
    return null;
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-memory-limits.ts
var REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES = 4 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES = 1024 * 1024;
var REMOTE_RUNTIME_MAX_SEALING_OVERHEAD_BYTES = 128;
var REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES = Math.floor(REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES / 4) * 3 - REMOTE_RUNTIME_MAX_SEALING_OVERHEAD_BYTES;
var REMOTE_RUNTIME_MAX_FILE_WRITE_CONTENT_BYTES = 720 * 1024;
var REMOTE_RUNTIME_MAX_WEBSOCKET_FRAME_BYTES = 8 * 1024 * 1024 + 64;
var REMOTE_RUNTIME_MAX_SUBSCRIPTIONS = 256;
var REMOTE_RUNTIME_MAX_SUBSCRIPTION_PARAM_BYTES = 1024 * 1024;
var REMOTE_RUNTIME_MAX_RETAINED_SUBSCRIPTION_BYTES = 16 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_PENDING_REQUESTS = 256;
var REMOTE_RUNTIME_MAX_PENDING_RPC_BYTES = 32 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_PROCESS_PENDING_REQUESTS = REMOTE_RUNTIME_MAX_PENDING_REQUESTS * 2;
var REMOTE_RUNTIME_MAX_PROCESS_PENDING_RPC_BYTES = REMOTE_RUNTIME_MAX_PENDING_RPC_BYTES * 2;
var REMOTE_RUNTIME_MAX_READY_WAITERS = REMOTE_RUNTIME_MAX_PENDING_REQUESTS + REMOTE_RUNTIME_MAX_SUBSCRIPTIONS;
var REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES = 8 * 1024 * 1024;
var REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES = 82;
var REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_PAYLOAD_BYTES = REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES - REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-desktop-session.ts
var TEXT_DECODER2 = new TextDecoder;
var MAX_MOBILE_E2EE_V2_TEXT_FRAME_BASE64_CHARACTERS = Math.ceil((REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES + REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES) / 3) * 4;

class DesktopMobileE2EEV2Session {
  ready;
  transcriptHashB64;
  mobileToDesktopKey;
  desktopToMobileKey;
  sessionId;
  cipher;
  inboundCounter = 0n;
  outboundCounter = 0n;
  constructor(ready, transcriptHashB64, mobileToDesktopKey, desktopToMobileKey, sessionId, cipher) {
    this.ready = ready;
    this.transcriptHashB64 = transcriptHashB64;
    this.mobileToDesktopKey = mobileToDesktopKey;
    this.desktopToMobileKey = desktopToMobileKey;
    this.sessionId = sessionId;
    this.cipher = cipher;
  }
  static create(args) {
    if (!hasExpectedContext(args.hello, args.expectedContext)) {
      return null;
    }
    const hello = args.hello;
    const serverKeys = nacl4.box.keyPair.fromSecretKey(args.serverSecretKey);
    const randomBytes = args.randomBytes ?? ((length) => nacl4.randomBytes(length));
    const offeredCiphers = Array.isArray(hello.capabilities?.ciphers) ? hello.capabilities.ciphers : undefined;
    const selectedCipher = offeredCiphers ? offeredCiphers.includes("aes-256-gcm") ? "aes-256-gcm" : "xsalsa20-poly1305" : undefined;
    const ready = {
      type: "e2ee_ready",
      v: 2,
      desktopPublicKeyB64: Buffer.from(serverKeys.publicKey).toString("base64"),
      clientNonceB64: hello.clientNonceB64,
      desktopNonceB64: Buffer.from(randomBytes(32)).toString("base64"),
      selection: {
        framing: 2,
        payloadKinds: ["text", "binary"],
        ...selectedCipher ? { cipher: selectedCipher } : {}
      },
      context: hello.context
    };
    const handshake = validateMobileE2EEV2Handshake(hello, ready);
    if (!handshake) {
      return null;
    }
    const sharedSecret = deriveSharedKey(args.serverSecretKey, handshake.clientPublicKey);
    const schedule = deriveMobileE2EEV2KeySchedule({
      sharedSecret,
      transcript: encodeMobileE2EEV2Transcript(handshake),
      clientNonce: handshake.clientNonce,
      desktopNonce: handshake.desktopNonce
    });
    return new DesktopMobileE2EEV2Session(ready, Buffer.from(schedule.transcriptHash).toString("base64"), schedule.mobileToDesktopKey, schedule.desktopToMobileKey, schedule.sessionId, selectedCipher ?? "xsalsa20-poly1305");
  }
  openText(frameB64) {
    const frame = decodeCanonicalBase64(frameB64, MAX_MOBILE_E2EE_V2_TEXT_FRAME_BASE64_CHARACTERS);
    if (!frame) {
      return null;
    }
    const plaintext = this.open(frame, "text");
    return plaintext ? TEXT_DECODER2.decode(plaintext) : null;
  }
  openBinary(frame) {
    return this.open(frame, "binary");
  }
  sealText(plaintext) {
    const sealed = this.seal(Buffer.from(plaintext, "utf8"), "text");
    return Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength).toString("base64");
  }
  sealBinary(plaintext) {
    return this.seal(plaintext, "binary");
  }
  open(frame, payloadKind) {
    const plaintext = openMobileE2EEV2Frame({
      frame,
      key: this.mobileToDesktopKey,
      sessionId: this.sessionId,
      direction: "mobile-to-desktop",
      payloadKind,
      expectedCounter: this.inboundCounter,
      cipher: this.cipher,
      openAes256Gcm: openNodeAes256Gcm
    });
    if (plaintext) {
      this.inboundCounter++;
    }
    return plaintext;
  }
  seal(plaintext, payloadKind) {
    const frame = sealMobileE2EEV2Frame({
      payload: plaintext,
      key: this.desktopToMobileKey,
      sessionId: this.sessionId,
      direction: "desktop-to-mobile",
      payloadKind,
      counter: this.outboundCounter,
      cipher: this.cipher,
      sealAes256Gcm: sealNodeAes256Gcm
    });
    this.outboundCounter++;
    return frame;
  }
}
function hasExpectedContext(hello, expected) {
  if (typeof hello !== "object" || hello === null || !("context" in hello)) {
    return false;
  }
  const context = hello.context;
  if (typeof context !== "object" || context === null) {
    return false;
  }
  const candidate = context;
  return candidate.transport === expected.transport && candidate.relayHostId === expected.relayHostId;
}
function decodeCanonicalBase64(value, maxEncodedCharacters) {
  return decodeNodeCanonicalBase64(value, maxEncodedCharacters);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-desktop-inbound.ts
function handleDesktopMobileE2EEV2Inbound(args) {
  const plaintext = typeof args.raw === "string" ? args.session.openText(args.raw) : args.session.openBinary(args.raw);
  if (plaintext === null) {
    args.onDecryptFailure();
    return;
  }
  args.onDecryptSuccess();
  if (args.awaitingAuth) {
    if (typeof plaintext !== "string") {
      args.onProtocolError();
      return;
    }
    args.onAuth(plaintext);
  } else if (typeof plaintext === "string") {
    args.onText(plaintext);
  } else {
    args.onBinary(plaintext);
  }
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array, separator = "|") {
  return array.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}

class Cached {
  constructor(getter) {
    this._getter = getter;
    this._value = undefined;
  }
  get value() {
    const getter = this._getter;
    if (getter !== undefined) {
      this._value = getter();
      this._getter = undefined;
    }
    return this._value;
  }
}
function cached(getter) {
  return new Cached(getter);
}
function nullish(input) {
  return input === null || input === undefined;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === undefined)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== undefined) {
    if (params?.error !== undefined)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== undefined && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-340282346638528860000000000000000000000, 340282346638528860000000000000000000000],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== undefined) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : undefined;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class && ((value, key) => selected && !selected.has(key) ? value : new Class({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : undefined;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => selected && !selected.has(key) ? value : new Class({ type: "nonoptional", innerType: value }));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a;
    (_a = iss).path ?? (_a.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a;
  for (let i = start;i < issues.length; i++) {
    (_a = issues[i]).schema ?? (_a.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config) {
  var _a;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a = iss).schema ?? (_a.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : undefined;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
  const units = str.length;
  if (!highSurrogate.test(str))
    return units;
  let count = units;
  for (let i = 0;i < units - 1; i++) {
    if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
      count--;
      i++;
    }
  }
  return count;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? undefined : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = undefined;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err) {
        delete this[key];
        broke = broke || outer;
        throw err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: undefined };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/core.js
var _a;
var _zodDesc = { value: undefined, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition;
      }
      try {
        return new Definition;
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition;
}
function $constructor(name, initializer, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = new Set;
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized = protoMembers && new WeakSet;
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = undefined;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer(inst, def);
    if (initialized) {
      const own = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own;
      if (!initialized.has(target)) {
        initialized.add(target);
        members(target, protoMembers);
      }
    }
    const proto = _.prototype;
    for (const k in proto) {
      if (!Object.prototype.hasOwnProperty.call(proto, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;

  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = undefined;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
class $ZodAsyncError extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
}

class $ZodEncodeError extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
}
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: undefined, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = undefined;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, undefined, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error, mapper = (issue) => issue.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error, mapper = (issue) => issue.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error, path = []) => {
    for (const issue of error.issues) {
      if (issue.code === "invalid_union" && issue.errors.length) {
        issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
      } else if (issue.code === "invalid_key") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else if (issue.code === "invalid_element") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else {
        const fullpath = [...path, ...issue.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue));
              i++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node = curr[el];
            if (terminal) {
              node._errors.push(mapper(issue));
            }
            curr = node;
            i++;
          }
        }
      }
    }
  };
  processError(error);
  return fieldErrors;
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError;
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
function failure(Err, issues, ctx) {
  let error;
  return {
    success: false,
    get error() {
      if (!error) {
        error = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = undefined;
        ctx = undefined;
      }
      return error;
    },
    set error(e) {
      error = e;
      issues = undefined;
      ctx = undefined;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = (schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== undefined) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === undefined)
      return false;
  }
  return validateFallback(schema, value, _ctx);
};
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version) => {
  if (!version)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var integer = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a = inst._zod).onattach ?? (_a.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== undefined;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? def.value !== BigInt(0) && payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units > def.maximum ? codePointLength(input) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a, _b;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a = inst._zod).check ?? (_a.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {});
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/doc.js
class Doc {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split(`
`).filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join(`
`)}
};`);
    return factory(...Object.values(this.closed));
  }
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError;
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary) => {
            return handleCanaryResult(canary, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return result.then((result) => runChecks(result, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {}
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_) {}
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === undefined)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);
      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== undefined && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === undefined ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : undefined : undefined;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = globalConfig.memoizer;
  memo?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i = 0;i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result) => handleArrayResult(result, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  const isPresent = key in input;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== undefined && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === undefined) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key]
      });
    }
    return;
  }
  if (result.value === undefined) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = undefined;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, new Set);
        }
        for (const v of field.values)
          propValues[key].add(v);
        if (field.optin !== undefined)
          propValues[key].add(undefined);
      }
    }
    return propValues;
  });
  const isObject2 = isObject;
  const catchall = def.catchall;
  let value;
  const memo = globalConfig.memoizer;
  memo?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== undefined;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject2 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== undefined) ? "optional" : undefined);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : undefined);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results) => {
      return handleUnionResults(results, payload, inst, ctx);
    });
  };
});
function discriminatorMap(def) {
  const map = new Map;
  for (const option of def.options) {
    const values = option._zod.propValues?.[def.discriminator];
    if (!values || values.size === 0)
      throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
    for (const value of values) {
      if (map.has(value)) {
        if (value !== undefined)
          throw new Error(`Duplicate discriminator value "${String(value)}"`);
        map.set(value, null);
      } else {
        map.set(value, option);
      }
    }
  }
  return map;
}
var $ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("$ZodDiscriminatedUnion", (inst, def) => {
  def.inclusive = false;
  $ZodUnion.init(inst, def);
  const _super = inst._zod.parse;
  defineLazyInternal(inst, "propValues", (zod) => {
    const propValues = {};
    let undefinedCount = 0;
    for (const option of zod.def.options) {
      const pv = option._zod.propValues;
      if (!pv || Object.keys(pv).length === 0)
        throw new Error(`Invalid discriminated union option at index "${zod.def.options.indexOf(option)}"`);
      if (pv[zod.def.discriminator]?.has(undefined))
        undefinedCount++;
      for (const [k, v] of Object.entries(pv)) {
        if (!Object.prototype.hasOwnProperty.call(propValues, k)) {
          assignProp(propValues, k, new Set);
        }
        for (const val of v) {
          propValues[k].add(val);
        }
      }
    }
    if (!zod.def.unionFallback && undefinedCount > 1)
      propValues[zod.def.discriminator]?.delete(undefined);
    return propValues;
  });
  def.options.forEach((option, i) => {
    const propShape = rawShape(option._zod.def);
    if (propShape && !Object.prototype.hasOwnProperty.call(propShape, def.discriminator)) {
      throw new Error(`Invalid discriminated union option at index "${i}"`);
    }
  });
  const disc = cached(() => discriminatorMap(def));
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isObject(input)) {
      payload.issues.push({
        code: "invalid_type",
        expected: "object",
        input,
        inst
      });
      return payload;
    }
    const value = input?.[def.discriminator];
    const opt = disc.value.get(value);
    if (opt && (value !== undefined || ctx.direction !== "backward")) {
      return opt._zod.run(payload, ctx);
    }
    if (def.unionFallback || ctx.direction === "backward") {
      return _super(payload, ctx);
    }
    payload.issues.push({
      code: "invalid_union",
      errors: [],
      note: "No matching discriminator",
      discriminator: def.discriminator,
      options: Array.from(disc.value.keys()).filter((value) => disc.value.get(value) !== null),
      input,
      path: [def.discriminator],
      inst
    });
    return payload;
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left, right]) => {
        return handleIntersectionResults(payload, left, right);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0;index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = new Map;
  let unrecIssue;
  const keyIssues = new Map;
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ` + `${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = globalConfig.memoizer;
  memo?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values && !def.partial) {
      payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
      const recordKeys = new Set;
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          if (key === "__proto__")
            continue;
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          if (outKey === "__proto__")
            continue;
          const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result) => {
              if (result.issues.length) {
                payload.issues.push(...prefixIssues(key, result.issues));
              }
              payload.value[outKey] = result.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input) {
        if (!recordKeys.has(key)) {
          if (def.mode === "loose") {
            if (key === "__proto__")
              continue;
            payload.value[key] = input[key];
          } else {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          }
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    } else {
      payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
      let unrecognized;
      for (const key of Reflect.ownKeys(input)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input[key];
          } else if (values) {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const outKey = keyResult.value;
        if (outKey === "__proto__")
          continue;
        const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result) => {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[outKey] = result.value;
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  const values = new Set(def.values);
  inst._zod.values = values;
  defineLazyInternal(inst, "pattern", (zod) => {
    const vals = zod.def.values;
    return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output) => {
        payload.value = output;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError;
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? undefined : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? new Set([...values, undefined]) : undefined;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === undefined) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result) => handleOptionalResult(payload, result));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : undefined;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? new Set([...zod.def.innerType._zod.values, null]) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleDefaultResult(result, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === undefined) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== undefined)) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleNonOptionalResult(result, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === undefined) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleCatchResult(payload, result, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right) => handlePipeResult(right, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left) => handlePipeResult(left, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r) => handleRefineResult(r, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      path: [...inst._zod.def.path ?? []],
      continue: !inst._zod.def.abort
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/memoizer.js
class $ZodCyclicError extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
}
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap;
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve) {
  const cached = recursive.get(inst);
  if (cached !== undefined)
    return cached ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    case "lazy": {
      const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : undefined);
      merge(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    case "template_literal":
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = new WeakMap;
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = undefined;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open.push(entry);
    return empty;
  },
  guard(inst) {
    var _a;
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError;
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === undefined) {
          const walked = isRecursive(inst, new Set, false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input = payload.value;
        if (!isRef(input))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: new WeakMap, backEdges: undefined };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = new WeakSet);
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open.length;
        const result = base(payload, ctx);
        handoff = undefined;
        const entry = open.length > depth ? open.pop() : undefined;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== undefined && isRef(value) && backEdges.has(value);
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    nan: "NaN"
  };
  function getTypeName(type, input) {
    if (type === "number" && typeof input === "number" && !Number.isFinite(input)) {
      return String(input);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue) => {
    switch (issue.code) {
      case "invalid_type": {
        const expected = getTypeName(issue.expected);
        const receivedType = parsedType(issue.input);
        const received = getTypeName(receivedType, issue.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue.values, "|")}`;
      case "too_big": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? "<=" : "<";
        const sizing = getSizing(issue.origin);
        if (sizing)
          return `Too big: expected ${issue.origin ?? "value"} to have ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? ">=" : ">";
        const sizing = getSizing(issue.origin);
        if (sizing) {
          return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${joinValues(issue.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue.origin}`;
      case "invalid_union":
        if (issue.options && Array.isArray(issue.options) && issue.options.length > 0) {
          const opts = issue.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/registries.js
var _a2;
class $ZodRegistry {
  constructor() {
    this._map = new WeakMap;
    this._idmap = new Map;
  }
  add(schema, ..._meta) {
    const meta = _meta[0];
    this._map.set(schema, meta);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.set(meta.id, schema);
    }
    return this;
  }
  clear() {
    this._map = new WeakMap;
    this._idmap = new Map;
    return this;
  }
  remove(schema) {
    const meta = this._map.get(schema);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.delete(meta.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : undefined;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
}
function registry() {
  return new $ZodRegistry;
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
function _string(Class, params) {
  return new Class(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
function _email(Class, params) {
  return new Class({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _guid(Class, params) {
  return new Class({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuid(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuidv4(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
function _uuidv6(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
function _uuidv7(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
function _url(Class, params) {
  return new Class({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _emoji2(Class, params) {
  return new Class({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _nanoid(Class, params) {
  return new Class({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid(Class, params) {
  return new Class({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid2(Class, params) {
  return new Class({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ulid(Class, params) {
  return new Class({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _xid(Class, params) {
  return new Class({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ksuid(Class, params) {
  return new Class({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv4(Class, params) {
  return new Class({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv6(Class, params) {
  return new Class({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv4(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv6(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64(Class, params) {
  return new Class({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64url(Class, params) {
  return new Class({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _e164(Class, params) {
  return new Class({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _jwt(Class, params) {
  return new Class({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _isoDateTime(Class, params) {
  return new Class({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDate(Class, params) {
  return new Class({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _isoTime(Class, params) {
  return new Class({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDuration(Class, params) {
  return new Class({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _number(Class, params) {
  return new Class(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
function _int(Class, params) {
  return new Class({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
function _boolean(Class, params) {
  return new Class({
    type: "boolean",
    ...normalizeParams(params)
  });
}
function _null2(Class, params) {
  return new Class({
    type: "null",
    ...normalizeParams(params)
  });
}
function _unknown(Class) {
  return new Class({
    type: "unknown"
  });
}
function _never(Class, params) {
  return new Class({
    type: "never",
    ...normalizeParams(params)
  });
}
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
function _normalize(form) {
  return _overwrite((input) => input.normalize(form));
}
function _trim() {
  return _overwrite((input) => input.trim());
}
function _toLowerCase() {
  return _overwrite((input) => input.toLowerCase());
}
function _toUpperCase() {
  return _overwrite((input) => input.toUpperCase());
}
function _slugify() {
  return _overwrite((input) => slugify(input));
}
function _array(Class, element, params) {
  return new Class({
    type: "array",
    element,
    ...normalizeParams(params)
  });
}
function _refine(Class, fn, _params) {
  const schema = new Class({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
function _superRefine(fn, params) {
  const ch = _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {}),
    io: params?.io ?? "output",
    counter: 0,
    seen: new Map,
    sharedDefsExtractedFor: undefined,
    sharedEmitDoneFor: undefined,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? undefined
  };
}
function handleUnrepresentable(schema, ctx, json, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === undefined || result === "throw")
    throw new Error(message);
  Object.assign(json, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: undefined, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = undefined;
  ctx.sharedEmitDoneFor = undefined;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta = ctx.metadataRegistry.get(schema);
  if (meta)
    assignProps(result.schema, meta);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a = result.schema).default ?? (_a.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = new Map;
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id) => id);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema = seen.schema;
    for (const key in schema) {
      delete schema[key];
    }
    schema.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error("Cycle detected: " + `#/${seen.cycle?.join("/")}/<root>` + '\n\nSet the `cycles` parameter to `"ref"` to resolve cyclical schemas with defs.');
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== undefined)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === undefined || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members) {
  const objects = [];
  for (const member of members) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required = new Set;
  for (const object of objects) {
    for (const key in object.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === undefined)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object.required ?? [])
      required.add(key);
  }
  const folded = { type: "object", properties };
  if (required.size)
    folded.required = [...required];
  if (objects.every((object) => object.additionalProperties === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object of objects) {
      const constraint = undeclaredConstraint(object);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded.additionalProperties = { allOf: constraints };
  }
  return folded;
}
function foldIntersection(json) {
  const allOf = json.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded = null;
  if (!unions.length) {
    folded = foldObjects(allOf);
  } else {
    const union = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union[k]));
    if (Object.keys(union).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union);
    const branches = union[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded = { [keyword]: branches };
  }
  if (!folded)
    return;
  delete json.allOf;
  assignProps(json, folded);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema = seen.def ?? seen.schema;
    const _cached = { ...schema };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema.allOf = schema.allOf ?? [];
        schema.allOf.push(refSchema);
      } else {
        assignProps(schema, refSchema);
      }
      assignProps(schema, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = new Map;
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json);
          else
            carriers.set(allOf, [json]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json of carriers.get(allOf) ?? [])
          foldIntersection(json);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {}
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== undefined && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {} else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: new Set };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === undefined || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === undefined || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = new Set);
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch of list)
    contributors[ch._zod.def.check]?.(agg, ch._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== undefined)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== undefined)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== undefined)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== undefined)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== undefined)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== undefined) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
};
var exactPatterns = new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time" || laxFormat) {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = new Set;
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== undefined)
      json.multipleOf = first;
    if (rest.length)
      json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  if (def.values.length === 0) {
    json.not = {};
    return;
  }
  const vals = [];
  for (const val of def.values) {
    if (val === undefined) {
      if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      vals.push(Number(val));
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {} else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json.type = "object";
  json.properties = {};
  for (const key in shape) {
    assignProp(json.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field) === undefined : field._zod.optout === undefined) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => ("allOf" in val) && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
  ctx.intersections.push(allOf);
};
function stringifyKeyNames(bySchema, json, visited) {
  if (json.$ref) {
    if (visited.has(json))
      return json;
    visited.add(json);
    const def = bySchema.get(json)?.def;
    if (!def)
      return json;
    const inlined = stringifyKeyNames(bySchema, def, visited);
    return inlined === def ? json : inlined;
  }
  for (const keyword of ["anyOf", "oneOf"]) {
    const branches = json[keyword];
    if (!Array.isArray(branches))
      continue;
    const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
    if (mapped.some((branch, i) => branch !== branches[i]))
      json = { ...json, [keyword]: mapped };
  }
  const types = Array.isArray(json.type) ? json.type : [json.type];
  const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
  const values = json.enum ?? (json.const !== undefined ? [json.const] : undefined);
  if (!numericType && !values?.some((v) => typeof v === "number"))
    return json;
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json;
  if (rest.enum)
    rest.enum = rest.enum.map((v) => typeof v === "number" ? String(v) : v);
  else if (typeof rest.const === "number")
    rest.const = String(rest.const);
  if (!numericType)
    return rest;
  rest.type = "string";
  if (!values)
    rest.pattern = (types.includes("number") ? number : integer).source;
  return rest;
}
var pendingRecords = new WeakMap;
function rewriteKeyNames(ctx) {
  const bySchema = new Map;
  for (const entry of ctx.seen.values()) {
    if (entry.def && !bySchema.has(entry.schema))
      bySchema.set(entry.schema, entry);
  }
  const rewrites = new Map;
  for (const record of pendingRecords.get(ctx) ?? []) {
    const seen = ctx.seen.get(record);
    const names = (seen?.def ?? seen?.schema)?.propertyNames;
    if (!names || names === true || rewrites.has(names))
      continue;
    const rewritten = stringifyKeyNames(bySchema, names, new Set);
    if (rewritten !== names)
      rewrites.set(names, rewritten);
  }
  if (!rewrites.size)
    return;
  for (const entry of ctx.seen.values()) {
    for (const carrier of [entry.schema, entry.def]) {
      const rewritten = carrier && rewrites.get(carrier.propertyNames);
      if (rewritten)
        carrier.propertyNames = rewritten;
    }
  }
}
var recordProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  const keyType = def.keyType;
  const patterns = aggregateChecks(keyType).patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json.patternProperties = {};
    for (const pattern of patterns) {
      assignProp(json.patternProperties, exactPattern(pattern).source, valueSchema);
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json.propertyNames = processSchema(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
      let pending = pendingRecords.get(ctx);
      if (!pending) {
        pending = [];
        pendingRecords.set(ctx, pending);
        ctx.deferred.push(() => rewriteKeyNames(ctx));
      }
      pending.push(schema);
    }
    json.additionalProperties = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType) !== undefined;
  if (keyValues && !def.partial && !omittableOnInput) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json.required = validKeyValues.map(String);
    }
  }
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json.default = value;
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json._prefault = value;
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(undefined);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue) => {
    self.issues.push(issue);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues) => {
    self.issues.push(...issues);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, undefined, {
  Parent: Error
});

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/parse.js
var parse2 = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta) {
    reg.add(this, meta);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(undefined).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  get "~standard"() {
    return hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  },
  parse: function _parse(data, params) {
    return parse2(this, data, params, { callee: _parse });
  },
  parseAsync: async function _parseAsync(data, params) {
    return await parseAsync(this, data, params, { callee: _parseAsync });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode(data, params) {
    return encode(this, data, params, { callee: _encode });
  },
  decode: function _decode(data, params) {
    return decode(this, data, params, { callee: _decode });
  },
  encodeAsync: async function _encodeAsync(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync });
  },
  decodeAsync: async function _decodeAsync(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  get description() {
    return globalRegistry.get(this)?.description;
  },
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor("_ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
}, /* @__PURE__ */ derived({
  format: (inst) => aggregateChecks(inst).format ?? null,
  minLength: (inst) => aggregateChecks(inst).minimum ?? null,
  maxLength: (inst) => aggregateChecks(inst).maximum ?? null
}, {
  regex(...args) {
    return this.check(_regex(...args));
  },
  includes(...args) {
    return this.check(_includes(...args));
  },
  startsWith(...args) {
    return this.check(_startsWith(...args));
  },
  endsWith(...args) {
    return this.check(_endsWith(...args));
  },
  min(...args) {
    return this.check(_minLength(...args));
  },
  max(...args) {
    return this.check(_maxLength(...args));
  },
  length(...args) {
    return this.check(_length(...args));
  },
  nonempty(...args) {
    return this.check(_minLength(1, ...args));
  },
  lowercase(params) {
    return this.check(_lowercase(params));
  },
  uppercase(params) {
    return this.check(_uppercase(params));
  },
  trim() {
    return this.check(_trim());
  },
  normalize(...args) {
    return this.check(_normalize(...args));
  },
  toLowerCase() {
    return this.check(_toLowerCase());
  },
  toUpperCase() {
    return this.check(_toUpperCase());
  },
  slugify() {
    return this.check(_slugify());
  }
}));
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function email2(params) {
  return _email(ZodEmail, params);
}
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor("ZodNumber", (inst, def) => {
  $ZodNumber.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
  inst.isFinite = true;
}, /* @__PURE__ */ derived({
  minValue: (inst) => {
    const { minimum, exclusiveMinimum } = aggregateChecks(inst);
    return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
  },
  maxValue: (inst) => {
    const { maximum, exclusiveMaximum } = aggregateChecks(inst);
    return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
  },
  isInt: (inst) => {
    const { isInt, multipleOf } = aggregateChecks(inst);
    return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
  },
  format: (inst) => aggregateChecks(inst).format ?? null
}, {
  gt(value, params) {
    return this.check(_gt(value, params));
  },
  gte(value, params) {
    return this.check(_gte(value, params));
  },
  min(value, params) {
    return this.check(_gte(value, params));
  },
  lt(value, params) {
    return this.check(_lt(value, params));
  },
  lte(value, params) {
    return this.check(_lte(value, params));
  },
  max(value, params) {
    return this.check(_lte(value, params));
  },
  int(params) {
    return this.check(int(params));
  },
  safe(params) {
    return this.check(int(params));
  },
  positive(params) {
    return this.check(_gt(0, params));
  },
  nonnegative(params) {
    return this.check(_gte(0, params));
  },
  negative(params) {
    return this.check(_lt(0, params));
  },
  nonpositive(params) {
    return this.check(_lte(0, params));
  },
  multipleOf(value, params) {
    return this.check(_multipleOf(value, params));
  },
  step(value, params) {
    return this.check(_multipleOf(value, params));
  },
  finite() {
    return this;
  }
}));
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(mergeDefs(this._zod.def, { catchall: undefined }));
  },
  extend(incoming) {
    return extend(this, incoming);
  },
  safeExtend(incoming) {
    return safeExtend(this, incoming);
  },
  merge(other) {
    return merge(this, other);
  },
  pick(mask) {
    return pick(this, mask);
  },
  omit(mask) {
    return omit(this, mask);
  },
  partial(...args) {
    return partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...normalizeParams(params)
  };
  return new ZodObject(def);
}
function strictObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: never(),
    ...normalizeParams(params)
  });
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...normalizeParams(params)
  });
}
var ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("ZodDiscriminatedUnion", (inst, def) => {
  ZodUnion.init(inst, def);
  $ZodDiscriminatedUnion.init(inst, def);
});
function discriminatedUnion(discriminator, options, params) {
  return new ZodDiscriminatedUnion({
    type: "union",
    options,
    discriminator,
    ...normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...normalizeParams(params)
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output) => {
        payload.value = output;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/app-lifecycle/app-environment.ts
var SLOT = Symbol.for("orca.host.appEnvironment");
function slot() {
  return globalThis;
}
function read() {
  return slot()[SLOT] ?? null;
}
function hasAppEnvironment() {
  return read() !== null;
}
function getAppEnvironment() {
  const current = read();
  if (!current) {
    throw new Error("AppEnvironment not initialized — call setAppEnvironment() during startup before resolving app paths");
  }
  return current;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/app-lifecycle/unshipped-test-switch.ts
function unshippedTestSwitchOn(name) {
  if (hasAppEnvironment() && getAppEnvironment().isPackaged()) {
    return false;
  }
  return typeof process !== "undefined" && process.env?.[name] === "1";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits.ts
var PAIRING_CODE_MAX_CHARACTERS = 128 * 1024;
var PAIRING_INPUT_MAX_CHARACTERS = PAIRING_CODE_MAX_CHARACTERS + 1024;
var PAIRING_ENDPOINT_MAX_CHARACTERS = 16 * 1024;
var PAIRING_DEVICE_TOKEN_MAX_CHARACTERS = 64 * 1024;
var PAIRING_PUBLIC_KEY_MAX_CHARACTERS = 4 * 1024;
var PAIRING_RELAY_URL_MAX_CHARACTERS = 2048;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/host-status/runtime-host-descriptor.ts
var RuntimeHostDescriptorSchema = object({
  installationId: string2().regex(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
  machineBinding: string2().regex(/^[A-Za-z0-9_-]{43}$/).optional()
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/schema/lazy-zod-schema.ts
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
var PairingScopeSchema = lazyZodSchema(() => _enum(["mobile", "runtime"]));
var BASE64URL_16_PATTERN2 = /^[A-Za-z0-9_-]{16}$/;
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
  v: lazyZodSchema(() => literal(1)),
  directorUrl: lazyZodSchema(() => string2().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  cellUrl: lazyZodSchema(() => string2().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  assignmentEpoch: lazyZodSchema(() => number2().int().min(0).max(Number.MAX_SAFE_INTEGER)),
  relayHostId: lazyZodSchema(() => string2().regex(BASE64URL_16_PATTERN2)),
  inviteToken: lazyZodSchema(() => string2().regex(BASE64URL_43_PATTERN)),
  e2eeFraming: lazyZodSchema(() => literal(2))
};
function createPairingOfferSchema(now = () => Date.now()) {
  const relaySchema = object({
    ...PAIRING_RELAY_OFFER_FIELDS,
    inviteExpiresAt: number2().int().refine((value) => {
      const currentTime = now();
      return value > currentTime && value <= currentTime + MAX_INVITE_TTL_MS + INVITE_EXPIRY_CLOCK_SKEW_MS;
    }, "Expected a future invite expiry no more than 10 minutes away")
  });
  return object({
    v: literal(PAIRING_OFFER_VERSION),
    endpoint: string2().min(1).max(PAIRING_ENDPOINT_MAX_CHARACTERS),
    deviceToken: string2().min(1).max(PAIRING_DEVICE_TOKEN_MAX_CHARACTERS),
    publicKeyB64: string2().min(1).max(PAIRING_PUBLIC_KEY_MAX_CHARACTERS),
    pairedDeviceId: string2().min(1).max(128).optional(),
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

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/runtime-relay-endpoint.ts
var RUNTIME_RELAY_PAIRING_TEST_SWITCH = "ORCA_TEST_RUNTIME_RELAY_PAIRING";
function runtimeRelayPairingTestSwitchOn() {
  return unshippedTestSwitchOn(RUNTIME_RELAY_PAIRING_TEST_SWITCH);
}
function hostReadsTokenCapabilities(transport) {
  return transport === "direct" || runtimeRelayPairingTestSwitchOn();
}
var RuntimeRelayReachSchema = lazyZodSchema(() => object({
  cellUrl: PAIRING_RELAY_OFFER_FIELDS.cellUrl,
  relayHostId: PAIRING_RELAY_OFFER_FIELDS.relayHostId,
  inviteToken: PAIRING_RELAY_OFFER_FIELDS.inviteToken,
  inviteExpiresAt: number2().int(),
  directorUrl: PAIRING_RELAY_OFFER_FIELDS.directorUrl.optional(),
  assignmentEpoch: PAIRING_RELAY_OFFER_FIELDS.assignmentEpoch.optional()
}));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/rpc/runtime-rpc-envelope.ts
var MetaSuccess = lazyZodSchema(() => object({
  runtimeId: string2()
}).strip());
var MetaFailure = lazyZodSchema(() => object({
  runtimeId: union([string2(), _null3()])
}).strip().optional());
var Success = lazyZodSchema(() => object({
  id: string2(),
  ok: literal(true),
  result: unknown(),
  _meta: MetaSuccess
}).strip());
var Failure = lazyZodSchema(() => object({
  id: string2(),
  ok: literal(false),
  error: object({
    code: string2(),
    message: string2(),
    data: unknown().optional()
  }).strip(),
  _meta: MetaFailure
}).strip());
var Keepalive = lazyZodSchema(() => object({
  _keepalive: literal(true)
}).strip());
var RuntimeRpcEnvelopeSchema = lazyZodSchema(() => union([Success, Failure, Keepalive]));
var ExpectedRuntimeSourceSchema = lazyZodSchema(() => object({
  sourceId: string2().min(1).max(4096),
  runtimeId: string2().min(1).max(4096)
}));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/json-stream/json-text-structure-limit.ts
class JsonTextStructureCapacityError extends Error {
  resource;
  limit;
  constructor(resource, limit) {
    super(resource === "structuralTokens" ? `JSON structure exceeds ${limit} tokens` : `JSON nesting exceeds ${limit} levels`);
    this.resource = resource;
    this.limit = limit;
    this.name = "JsonTextStructureCapacityError";
  }
}
function assertJsonTextStructureWithinLimits(content, limits) {
  new JsonTextStructureValidator(limits).consume(content);
}

class JsonTextStructureValidator {
  limits;
  structuralTokens = 0;
  depth = 0;
  maximumDepth = 0;
  inString = false;
  escaped = false;
  constructor(limits) {
    this.limits = limits;
    assertLimit(limits.structuralTokens);
    assertLimit(limits.nestingDepth);
  }
  consume(content) {
    let linearString = false;
    for (let index = 0;index < content.length; index += 1) {
      const character = content[index];
      if (this.inString) {
        if (this.escaped) {
          this.escaped = false;
          continue;
        }
        if (!linearString) {
          const quote = content.indexOf('"', index);
          const end = quote === -1 ? content.length : quote;
          let backslashes = 0;
          for (let at = end - 1;at >= index && content[at] === "\\"; at -= 1) {
            backslashes++;
          }
          if (quote === -1) {
            this.escaped = backslashes % 2 !== 0;
            return;
          }
          index = quote;
          if (backslashes % 2 === 0) {
            this.inString = false;
          } else {
            linearString = true;
          }
          continue;
        }
        if (character === "\\") {
          this.escaped = true;
        } else if (character === '"') {
          this.inString = false;
          linearString = false;
        }
        continue;
      }
      if (character === '"') {
        this.inString = true;
        continue;
      }
      if (!isStructuralToken(character)) {
        continue;
      }
      this.structuralTokens++;
      if (this.structuralTokens > this.limits.structuralTokens) {
        throw new JsonTextStructureCapacityError("structuralTokens", this.limits.structuralTokens);
      }
      if (character === "{" || character === "[") {
        this.depth++;
        this.maximumDepth = Math.max(this.maximumDepth, this.depth);
        if (this.depth > this.limits.nestingDepth) {
          throw new JsonTextStructureCapacityError("nestingDepth", this.limits.nestingDepth);
        }
      } else if (character === "}" || character === "]") {
        this.depth = Math.max(0, this.depth - 1);
      }
    }
  }
  usage() {
    return { structuralTokens: this.structuralTokens, nestingDepth: this.maximumDepth };
  }
}
function assertLimit(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("JSON structure limits must be non-negative safe integers");
  }
}
function isStructuralToken(character) {
  return character === "{" || character === "}" || character === "[" || character === "]" || character === "," || character === ":";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-frames.ts
var REMOTE_RUNTIME_JSON_STRUCTURE_LIMITS = {
  structuralTokens: 256 * 1024,
  nestingDepth: 64
};
function parseRemoteRuntimeJsonText(content) {
  assertJsonTextStructureWithinLimits(content, REMOTE_RUNTIME_JSON_STRUCTURE_LIMITS);
  return JSON.parse(content);
}
var REMOTE_RUNTIME_REPLY_JSON_STRUCTURE_LIMITS = {
  structuralTokens: 512 * 1024,
  nestingDepth: 64
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/device-key-proof.ts
import nacl5 from "tweetnacl";
var DOMAIN = "orca-device-proof/v1";
var TRANSCRIPT_HASH_BYTES = 32;
var PUBLIC_KEY_BYTES = 32;
var SIGNATURE_BYTES = 64;
function encodeDeviceProofMessage(purpose, transcriptHash) {
  if (transcriptHash.length !== TRANSCRIPT_HASH_BYTES) {
    throw new Error("device proof needs a 32-byte transcript hash");
  }
  const prefix = new TextEncoder().encode(`${DOMAIN}\x00${purpose}\x00`);
  const message = new Uint8Array(prefix.length + transcriptHash.length);
  message.set(prefix);
  message.set(transcriptHash, prefix.length);
  return message;
}
function decodeCanonicalBase642(value, byteLength) {
  if (typeof value !== "string" || value.length === 0 || value.length > 256) {
    return null;
  }
  try {
    const binary = atob(value);
    if (binary.length !== byteLength || btoa(binary) !== value) {
      return null;
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0;index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}
function isDevicePublicKeyB64(value) {
  return decodeCanonicalBase642(value, PUBLIC_KEY_BYTES) !== null;
}
function isDeviceProofB64(value) {
  return decodeCanonicalBase642(value, SIGNATURE_BYTES) !== null;
}
function verifyDeviceProof(args) {
  const publicKey = decodeCanonicalBase642(args.devicePublicKeyB64, PUBLIC_KEY_BYTES);
  const signature = decodeCanonicalBase642(args.deviceProofB64, SIGNATURE_BYTES);
  const transcriptHash = decodeCanonicalBase642(args.transcriptHashB64, TRANSCRIPT_HASH_BYTES);
  if (!publicKey || !signature || !transcriptHash) {
    return false;
  }
  return nacl5.sign.detached.verify(encodeDeviceProofMessage(args.purpose, transcriptHash), signature, publicKey);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/teammate-view-auth.ts
var isId = (value) => typeof value === "string" && value.length > 0 && value.length <= 128;
function parseTeammateViewAuth(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const fields = new Map(Object.entries(value));
  const keys = [...fields.keys()].sort().join(",");
  const accountId = fields.get("accountId");
  const botId = fields.get("botId");
  if (keys === "accountId" && isId(accountId)) {
    return { accountId };
  }
  return keys === "accountId,botId" && isId(accountId) && isId(botId) ? { accountId, botId } : null;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-auth-validation.ts
var V2_TOKEN_KEYS = "deviceToken,transcriptHashB64,type,v";
var V2_DEVICE_KEY_KEYS = new Set([
  "clientCapabilities",
  "deviceId",
  "deviceProofB64",
  "teammateView"
]);
var MAX_E2EE_AUTH_DEVICE_TOKEN_LENGTH = 512;
function isValidAuthDeviceToken(value) {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_E2EE_AUTH_DEVICE_TOKEN_LENGTH;
}
function classifyE2EEAuth(plaintext, v2Session, v2TokenCapabilities = false) {
  let auth;
  try {
    const parsed = parseRemoteRuntimeJsonText(plaintext);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { kind: "invalid" };
    }
    auth = { ...parsed };
  } catch {
    return { kind: "invalid" };
  }
  if (auth.type !== "e2ee_auth") {
    return { kind: "invalid" };
  }
  if (!v2Session) {
    return isValidAuthDeviceToken(auth.deviceToken) && !("teammateView" in auth) && auth.v === undefined && auth.transcriptHashB64 === undefined && auth.deviceId === undefined && auth.deviceProofB64 === undefined ? {
      kind: "token",
      deviceToken: auth.deviceToken,
      clientCapabilities: auth.clientCapabilities
    } : { kind: "invalid" };
  }
  if (auth.v !== 2 || auth.transcriptHashB64 !== v2Session.transcriptHashB64) {
    return { kind: "invalid" };
  }
  const keys = Object.keys(auth).sort();
  const teammateView = "teammateView" in auth ? parseTeammateViewAuth(auth.teammateView) : undefined;
  const tokenKeys = keys.filter((key) => !(v2TokenCapabilities && key === "clientCapabilities")).filter((key) => !(teammateView && key === "teammateView")).join(",");
  if (tokenKeys === V2_TOKEN_KEYS && isValidAuthDeviceToken(auth.deviceToken)) {
    return {
      kind: "token",
      deviceToken: auth.deviceToken,
      ..."clientCapabilities" in auth ? { clientCapabilities: auth.clientCapabilities } : {},
      ...teammateView ? { teammateView } : {}
    };
  }
  const rest = keys.filter((key) => key !== "type" && key !== "v" && key !== "transcriptHashB64");
  if (teammateView !== null && rest.every((key) => V2_DEVICE_KEY_KEYS.has(key)) && typeof auth.deviceId === "string" && auth.deviceId.length > 0 && auth.deviceId.length <= 128 && isDeviceProofB64(auth.deviceProofB64)) {
    return {
      kind: "device-key",
      deviceId: auth.deviceId,
      deviceProofB64: auth.deviceProofB64,
      clientCapabilities: auth.clientCapabilities,
      ...teammateView ? { teammateView } : {}
    };
  }
  return { kind: "invalid" };
}
function authenticateMobileE2EE(args) {
  const auth = classifyE2EEAuth(args.plaintext, args.v2Session, args.v2TokenCapabilities ?? (args.transport ? hostReadsTokenCapabilities(args.transport) : false));
  if (auth.kind === "token") {
    const device = args.resolveDevice(auth.deviceToken);
    if (device?.deviceToken !== auth.deviceToken) {
      return { ok: false, code: "unauthorized" };
    }
    if (args.v2Session && args.transport === "relay" && auth.clientCapabilities !== undefined && device.scope !== "runtime") {
      return { ok: false, code: "bad_auth" };
    }
    if (auth.teammateView && !mayViewTeammates(device, auth.teammateView)) {
      return { ok: false, code: "bad_auth" };
    }
    return {
      ok: true,
      device: auth.teammateView ? { ...device, teammateView: auth.teammateView } : device,
      clientCapabilities: auth.clientCapabilities
    };
  }
  if (auth.kind === "invalid" || !args.resolveDeviceKey || !args.v2Session) {
    return { ok: false, code: "bad_auth" };
  }
  const resolution = args.resolveDeviceKey(auth.deviceId);
  if (resolution.kind === "unavailable") {
    return { ok: false, code: "registry_unavailable" };
  }
  if (resolution.kind === "unknown") {
    return { ok: false, code: "device_revoked", deviceId: auth.deviceId };
  }
  if (resolution.kind === "not-keyed") {
    return { ok: false, code: "bad_auth" };
  }
  if (resolution.kind === "refused") {
    return { ok: false, code: "unauthorized" };
  }
  const verified = verifyDeviceProof({
    devicePublicKeyB64: resolution.devicePublicKeyB64,
    deviceProofB64: auth.deviceProofB64,
    purpose: "auth",
    transcriptHashB64: args.v2Session.transcriptHashB64
  });
  if (!verified) {
    return { ok: false, code: "bad_proof" };
  }
  if (auth.teammateView && !mayViewTeammates(resolution.device, auth.teammateView)) {
    return { ok: false, code: "bad_auth" };
  }
  return {
    ok: true,
    device: auth.teammateView ? { ...resolution.device, teammateView: auth.teammateView } : resolution.device,
    clientCapabilities: auth.clientCapabilities
  };
}
function mayViewTeammates(device, view) {
  if (device.botShare) {
    return view.botId === undefined;
  }
  return view.botId !== undefined && (device.scope === "runtime" || device.scope === "mobile") && device.parentDeviceId === undefined;
}
function describeMobileE2EEAuthFailure(failure) {
  const closeReason = failure.code === "unauthorized" || failure.code === "device_revoked" ? "Unauthorized" : failure.code === "registry_unavailable" ? "Device registry unavailable" : "Invalid e2ee_auth";
  return {
    sealedError: {
      type: "e2ee_error",
      error: { code: failure.code, ...failure.deviceId ? { deviceId: failure.deviceId } : {} }
    },
    closeReason
  };
}
function decodeMobileE2EEPublicKey(value) {
  try {
    return publicKeyFromBase64(value);
  } catch {
    return null;
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/ws-outbound-priority-lanes.ts
var LANE_COMPACTION_HEAD_THRESHOLD = 64;
function createWsOutboundPriorityLanes() {
  const high = { entries: [], head: 0, count: 0 };
  const normal = { entries: [], head: 0, count: 0 };
  const laneFor = (priority) => priority === "high" ? high : normal;
  const advanceHead = (lane) => {
    while (lane.head < lane.entries.length && !lane.entries[lane.head]?.retained) {
      lane.head += 1;
    }
  };
  const resetLane = (lane) => {
    lane.entries.length = 0;
    lane.head = 0;
    lane.count = 0;
  };
  const compactLane = (lane) => {
    advanceHead(lane);
    if (lane.count === 0) {
      resetLane(lane);
    } else if (lane.head >= LANE_COMPACTION_HEAD_THRESHOLD) {
      lane.entries.splice(0, lane.head);
      lane.head = 0;
    }
  };
  const activeLane = () => {
    if (high.count > 0) {
      advanceHead(high);
      if (high.head < high.entries.length) {
        return high;
      }
    }
    if (normal.count > 0) {
      advanceHead(normal);
      if (normal.head < normal.entries.length) {
        return normal;
      }
    }
    return null;
  };
  const dropLane = (lane) => {
    while (lane.head < lane.entries.length) {
      const entry = lane.entries[lane.head++];
      if (entry?.retained) {
        entry.retained = false;
        entry.frame = null;
        entry.releaseQueuedBytes();
      }
    }
    resetLane(lane);
  };
  return {
    highCount: () => high.count,
    storageSlots: () => high.entries.length + normal.entries.length,
    push(entry) {
      const lane = laneFor(entry.priority);
      lane.entries.push(entry);
      lane.count += 1;
    },
    popNextIf(predicate) {
      const lane = activeLane();
      if (!lane) {
        return null;
      }
      const entry = lane.entries[lane.head];
      if (!entry || !predicate(entry)) {
        return null;
      }
      lane.entries[lane.head++] = undefined;
      lane.count -= 1;
      compactLane(lane);
      return entry;
    },
    removeCanceled(entry) {
      const lane = laneFor(entry.priority);
      lane.count -= 1;
      const index = lane.entries.indexOf(entry, lane.head);
      if (index !== -1) {
        lane.entries[index] = undefined;
      }
      compactLane(lane);
    },
    dropAll() {
      dropLane(high);
      dropLane(normal);
    },
    resetAll() {
      resetLane(high);
      resetLane(normal);
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/ws-outbound-backpressure-queue.ts
var DEFAULT_SOFT_CAP_BYTES = 8 * 1024 * 1024;
var DEFAULT_MAX_QUEUED_BYTES = 64 * 1024 * 1024;
var DEFAULT_MAX_QUEUED_FRAMES = 4096;
var DEFAULT_DRAIN_POLL_MS = 25;
function createWsOutboundBackpressureQueue(options) {
  const softCapBytes = options.softCapBytes ?? DEFAULT_SOFT_CAP_BYTES;
  const maxQueuedBytes = options.maxQueuedBytes ?? DEFAULT_MAX_QUEUED_BYTES;
  const maxFrameBytes = options.maxFrameBytes ?? maxQueuedBytes;
  const maxQueuedFrames = options.maxQueuedFrames ?? DEFAULT_MAX_QUEUED_FRAMES;
  const drainPollMs = options.drainPollMs ?? DEFAULT_DRAIN_POLL_MS;
  const configuredDrainFramesPerTurn = options.maxDrainFramesPerTurn;
  const maxDrainFramesPerTurn = typeof configuredDrainFramesPerTurn === "number" && Number.isSafeInteger(configuredDrainFramesPerTurn) && configuredDrainFramesPerTurn > 0 ? configuredDrainFramesPerTurn : Number.POSITIVE_INFINITY;
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer));
  const bufferedAmount = () => {
    const value = options.getBufferedAmount();
    return Number.isFinite(value) ? value : 0;
  };
  const lanes = createWsOutboundPriorityLanes();
  let queued = 0;
  let queuedFrames = 0;
  let timer = null;
  let overflowed = false;
  let disposed = false;
  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };
  const dropBacklog = () => {
    lanes.dropAll();
    queued = 0;
    queuedFrames = 0;
    stopTimer();
  };
  const failOverflow = (cap) => {
    if (disposed || overflowed) {
      return;
    }
    overflowed = true;
    const evidence = {
      cap,
      queuedBytes: queued,
      queuedFrames,
      maxQueuedBytes,
      maxQueuedFrames,
      maxFrameBytes
    };
    dropBacklog();
    options.onOverflow(evidence);
  };
  const sendFrame = (frame) => {
    try {
      options.send(frame);
      return true;
    } catch {
      failOverflow("sendFailed");
      return false;
    }
  };
  const releaseEntry = (entry) => {
    if (!entry.retained) {
      return false;
    }
    entry.retained = false;
    entry.frame = null;
    queued -= entry.bytes;
    queuedFrames -= 1;
    entry.releaseQueuedBytes();
    return true;
  };
  const cancelEntry = (entry) => {
    if (!releaseEntry(entry)) {
      return false;
    }
    lanes.removeCanceled(entry);
    if (queuedFrames === 0) {
      lanes.resetAll();
      stopTimer();
    }
    return true;
  };
  const drain = () => {
    timer = null;
    if (disposed || overflowed) {
      return;
    }
    if (!options.isWritable()) {
      dropBacklog();
      return;
    }
    let drainedFrames = 0;
    while (!disposed && !overflowed && queuedFrames > 0 && drainedFrames < maxDrainFramesPerTurn) {
      if (bufferedAmount() > softCapBytes) {
        break;
      }
      const entry = lanes.popNextIf((next) => options.canSend?.(next.bytes, true) ?? true);
      if (!entry) {
        break;
      }
      const frame = entry.frame;
      releaseEntry(entry);
      if (!sendFrame(frame)) {
        return;
      }
      drainedFrames += 1;
    }
    if (disposed || overflowed) {
      return;
    }
    if (queuedFrames > 0) {
      const nextDrainDelay = drainedFrames >= maxDrainFramesPerTurn ? 0 : drainPollMs;
      timer = setTimer(drain, nextDrainDelay);
    } else {
      lanes.resetAll();
      stopTimer();
    }
  };
  const isIdle = (bytes) => queuedFrames === 0 && options.isWritable() && bufferedAmount() <= softCapBytes && (options.canSend?.(bytes, false) ?? true);
  const canSendHighImmediately = (bytes) => lanes.highCount() === 0 && options.isWritable() && bufferedAmount() <= softCapBytes && (options.canSend?.(bytes, false) ?? true);
  const enqueueCancelable = (frame, enqueueOptions) => {
    if (disposed || overflowed) {
      return { accepted: false, queued: false, cancel: () => false };
    }
    const bytes = options.byteLengthOf(frame);
    if (!Number.isFinite(bytes) || bytes < 0 || bytes > maxFrameBytes) {
      failOverflow("maxFrameBytes");
      return { accepted: false, queued: false, cancel: () => false };
    }
    const priority = enqueueOptions?.priority ?? "normal";
    if (priority === "high" ? canSendHighImmediately(bytes) : isIdle(bytes)) {
      return {
        accepted: sendFrame(frame),
        queued: false,
        cancel: () => false
      };
    }
    const queuedBytesClaim = options.claimQueuedBytes?.(bytes);
    if (options.claimQueuedBytes && !queuedBytesClaim) {
      failOverflow("claimQueuedBytes");
      return { accepted: false, queued: false, cancel: () => false };
    }
    const entry = {
      frame,
      bytes,
      releaseQueuedBytes: queuedBytesClaim ?? (() => {
        return;
      }),
      retained: true,
      priority
    };
    lanes.push(entry);
    queued += bytes;
    queuedFrames += 1;
    if (queued > maxQueuedBytes || queuedFrames > maxQueuedFrames) {
      failOverflow(queued > maxQueuedBytes ? "maxQueuedBytes" : "maxQueuedFrames");
      return { accepted: false, queued: false, cancel: () => false };
    }
    if (timer === null) {
      timer = setTimer(drain, drainPollMs);
    }
    return {
      accepted: true,
      queued: true,
      cancel: () => cancelEntry(entry)
    };
  };
  return {
    enqueue(frame, enqueueOptions) {
      return enqueueCancelable(frame, enqueueOptions).accepted;
    },
    enqueueCancelable,
    isIdle,
    queuedBytes: () => queued,
    evidence: () => ({
      queuedBytes: queued,
      queuedFrames,
      storageSlots: lanes.storageSlots()
    }),
    dispose() {
      disposed = true;
      dropBacklog();
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/explore/feature-wall-tour-depth.ts
var FEATURE_WALL_TOUR_DEPTH_STEPS = [
  "workspaces",
  "tasks",
  "agents_statuses",
  "agents_usage",
  "agents_orchestration",
  "workbench_terminal",
  "workbench_editor",
  "workbench_browser",
  "review_notes",
  "review_pr_view",
  "review_ship"
];
var FEATURE_WALL_EXIT_ACTIONS = ["done", "dismissed", "onboarding_continue"];
var DEPTH_STEP_RANK = new Map(FEATURE_WALL_TOUR_DEPTH_STEPS.map((step, index) => [step, index]));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/workspace-setup/setup-script-import-providers.ts
var SETUP_SCRIPT_IMPORT_PROVIDERS = [
  "superset",
  "conductor",
  "codex",
  "cmux",
  "cursor",
  "copilot",
  "capy",
  "devcontainer",
  "package-manager"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/workspace/creation/workspace-source.ts
var WORKSPACE_SOURCE_VALUES = [
  "command_palette",
  "sidebar",
  "shortcut",
  "drag_drop",
  "onboarding",
  "terminal_context_menu",
  "unknown"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-property-schemas.ts
var AGENT_KIND_VALUES = [
  "claude-code",
  "claude-agent-teams",
  "codebuddy",
  "openclaude",
  "codex",
  "autohand",
  "opencode",
  "opencode2",
  "mimo-code",
  "minimax-code",
  "pi",
  "omp",
  "prime-agent",
  "qoder",
  "qoder-cn",
  "gemini",
  "antigravity",
  "aider",
  "goose",
  "amp",
  "kilo",
  "kiro",
  "crush",
  "aug",
  "cline",
  "codebuff",
  "freebuff",
  "command-code",
  "continue",
  "cursor",
  "droid",
  "kimi",
  "mistral-vibe",
  "qwen-code",
  "rovo",
  "hermes",
  "openclaw",
  "copilot",
  "grok",
  "devin",
  "ante",
  "jcode",
  "trae",
  "muse",
  "dsh",
  "reasonix",
  "zcode",
  "other"
];
var agentKindSchema = lazyZodSchema(() => _enum(AGENT_KIND_VALUES));
var errorClassSchema = lazyZodSchema(() => _enum(["binary_not_found", "paste_readiness_timeout", "paste_agent_exited", "unknown"]));
var repoMethodSchema = lazyZodSchema(() => _enum(["folder_picker", "clone_url", "drag_drop"]));
var addRepoSetupStepActionSchema = lazyZodSchema(() => _enum(["open_primary", "create_worktree", "configure", "skip", "open_existing", "back"]));
var addRepoExistingWorkspaceSourceSchema = lazyZodSchema(() => _enum([
  "local_folder_picker",
  "runtime_server_path",
  "ssh_remote_path",
  "clone_url",
  "create_project"
]));
var addRepoDefaultCheckoutHandoffSourceSchema = lazyZodSchema(() => _enum([
  "local_folder_picker",
  "runtime_server_path",
  "ssh_remote_path",
  "clone_url",
  "create_project",
  "onboarding_open_folder",
  "onboarding_clone_url",
  "project_added_compat"
]));
var addRepoDefaultCheckoutHandoffResultSchema = lazyZodSchema(() => _enum(["opened_default_checkout", "revealed_project"]));
var addRepoDefaultCheckoutHandoffReasonSchema = lazyZodSchema(() => _enum([
  "loaded_default_checkout",
  "detected_default_checkout",
  "no_authoritative_detection",
  "no_default_checkout",
  "show_detected_default_failed",
  "authoritative_refresh_failed",
  "refreshed_default_missing"
]));
var setupScriptImportProviderSchema = lazyZodSchema(() => _enum(SETUP_SCRIPT_IMPORT_PROVIDERS));
var workspaceCreateErrorClassSchema = lazyZodSchema(() => _enum(["git_failed", "path_collision", "permission_denied", "base_ref_missing", "unknown"]));
var workspaceSourceSchema = lazyZodSchema(() => _enum(WORKSPACE_SOURCE_VALUES));
var launchSourceSchema = lazyZodSchema(() => _enum([
  "command_palette",
  "sidebar",
  "quick_command",
  "tab_bar_quick_launch",
  "task_page",
  "new_workspace_composer",
  "workspace_jump_palette",
  "shortcut",
  "onboarding",
  "diff_notes_send",
  "notes_send",
  "conflict_resolution",
  "source_control_recovery",
  "terminal_context_menu",
  "native_chat",
  "explain_commit",
  "cli",
  "mobile",
  "orchestration",
  "unknown"
]));
var requestKindSchema = lazyZodSchema(() => _enum(["new", "resume", "followup"]));
var featureWallTileIdSchema = lazyZodSchema(() => _enum([
  "tile-01",
  "tile-02",
  "tile-03",
  "tile-04",
  "tile-05",
  "tile-06",
  "tile-07",
  "tile-08",
  "tile-09",
  "tile-10",
  "tile-11",
  "tile-12"
]));
var featureWallOpenSourceSchema = lazyZodSchema(() => _enum(["help_menu", "popup", "onboarding", "unknown"]));
var featureWallWorkflowIdSchema = lazyZodSchema(() => _enum(["tasks", "workspaces", "agents-orchestration", "workbench", "review"]));
var featureWallTourDepthStepSchema = lazyZodSchema(() => _enum(FEATURE_WALL_TOUR_DEPTH_STEPS));
var featureWallExitActionSchema = lazyZodSchema(() => _enum(FEATURE_WALL_EXIT_ACTIONS));
var optInViaSchema = lazyZodSchema(() => _enum(["first_launch_banner", "settings"]));
var SETTINGS_CHANGED_WHITELIST = [
  "editorAutoSave",
  "openLinksInApp",
  "openLinksInAppModifierInverts",
  "openLinksInAppInBackground",
  "terminalLinkActionPopoverEnabled",
  "experimentalMobile",
  "experimentalPet",
  "browserExtensionsEnabled",
  "experimentalActivity",
  "experimentalActivityCenter",
  "experimentalAgentDashboardPopout",
  "experimentalAgentHibernation",
  "experimentalEphemeralVms",
  "botsEnabled",
  "geminiCliOAuthEnabled"
];
var settingsChangedKeySchema = lazyZodSchema(() => _enum(SETTINGS_CHANGED_WHITELIST));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-automatic-account-switch-event-schemas.ts
var AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS = ["claude", "codex", "antigravity"];
var automaticAccountSwitchProviderSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_PROVIDERS));
var AUTOMATIC_ACCOUNT_SWITCH_SURFACES = ["chat", "terminal"];
var automaticAccountSwitchSurfaceSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_SURFACES));
var AUTOMATIC_ACCOUNT_SWITCH_OUTCOMES = [
  "moved",
  "skipped",
  "failed",
  "superseded"
];
var automaticAccountSwitchOutcomeSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_OUTCOMES));
var AUTOMATIC_ACCOUNT_SWITCH_SKIP_REASONS = [
  "no-other-account",
  "all-cooling-down",
  "all-paused",
  "not-signed-in",
  "could-not-check",
  "history-cannot-move"
];
var automaticAccountSwitchSkipReasonSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_SKIP_REASONS));
var AUTOMATIC_ACCOUNT_SWITCH_FAILURE_CLASSES = [
  "threw",
  "select_failed",
  "history_move_failed"
];
var automaticAccountSwitchFailureClassSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_FAILURE_CLASSES));
var AUTOMATIC_ACCOUNT_SWITCH_RUNTIMES = ["local", "remote"];
var automaticAccountSwitchRuntimeSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_RUNTIMES));
var AUTOMATIC_ACCOUNT_SWITCH_CONTINUED_RESULTS = [
  "turn_started",
  "turn_completed",
  "signed_out_onward",
  "limit_again",
  "failed_other",
  "not_continued"
];
var automaticAccountSwitchContinuedResultSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_CONTINUED_RESULTS));
var AUTOMATIC_ACCOUNT_SWITCH_RECOVER_MS_BUCKETS = [
  "<10s",
  "10-60s",
  "1-5m",
  "5-30m",
  ">30m"
];
var automaticAccountSwitchRecoverMsBucketSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCH_RECOVER_MS_BUCKETS));
var automaticAccountSwitchAttemptSchema = lazyZodSchema(() => object({
  provider: automaticAccountSwitchProviderSchema,
  surface: automaticAccountSwitchSurfaceSchema,
  launch_source: launchSourceSchema.optional(),
  outcome: automaticAccountSwitchOutcomeSchema,
  skip_reason: automaticAccountSwitchSkipReasonSchema.optional(),
  failure_class: automaticAccountSwitchFailureClassSchema.optional(),
  onward: boolean2(),
  hop: number2().int().min(0).max(5),
  runtime: automaticAccountSwitchRuntimeSchema
}).strict().refine((payload) => payload.outcome === "skipped" ? payload.skip_reason !== undefined : payload.skip_reason === undefined, {
  message: "skip_reason is required if and only if outcome is skipped",
  path: ["skip_reason"]
}).refine((payload) => payload.outcome === "failed" ? payload.failure_class !== undefined : payload.failure_class === undefined, {
  message: "failure_class is required if and only if outcome is failed",
  path: ["failure_class"]
}));
var automaticAccountSwitchContinuedSchema = lazyZodSchema(() => object({
  provider: automaticAccountSwitchProviderSchema,
  surface: automaticAccountSwitchSurfaceSchema,
  hop: number2().int().min(0).max(5),
  result: automaticAccountSwitchContinuedResultSchema,
  recover_ms_bucket: automaticAccountSwitchRecoverMsBucketSchema.optional()
}).strict().refine((payload) => payload.result === "turn_started" || payload.result === "turn_completed" ? payload.recover_ms_bucket !== undefined : payload.recover_ms_bucket === undefined, {
  message: "recover_ms_bucket is required if and only if the continued turn started or completed",
  path: ["recover_ms_bucket"]
}));
var automaticAccountSwitchLimitReachedSchema = lazyZodSchema(() => object({
  provider: automaticAccountSwitchProviderSchema,
  surface: automaticAccountSwitchSurfaceSchema,
  runtime: automaticAccountSwitchRuntimeSchema,
  automatic_switching_enabled: boolean2()
}).strict());
var AUTOMATIC_ACCOUNT_SWITCHING_SETTING_SOURCES = ["settings"];
var automaticAccountSwitchingSettingSourceSchema = lazyZodSchema(() => _enum(AUTOMATIC_ACCOUNT_SWITCHING_SETTING_SOURCES));
var automaticAccountSwitchingSettingChangedSchema = lazyZodSchema(() => object({
  enabled: boolean2(),
  source: automaticAccountSwitchingSettingSourceSchema
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-agent-share-event-schemas.ts
var AGENT_SHARE_CLOUD_REASONS = [
  "unknown_share",
  "host_not_sharing",
  "invalid_request",
  "rate_limited",
  "signed_out",
  "http_4xx",
  "http_5xx",
  "network"
];
var stage = (name, reasons) => object({ stage: literal(name), reason: _enum(reasons) }).strict();
var agentShareFailedSchema = lazyZodSchema(() => discriminatedUnion("stage", [
  stage("accept", AGENT_SHARE_CLOUD_REASONS),
  stage("host_unreachable", ["pairing_refused", "not_reached"]),
  stage("host_status_unknown", ["network", "http_5xx"]),
  stage("held_send", [...AGENT_SHARE_CLOUD_REASONS, "too_large", "other"]),
  stage("held_not_sent", ["refused"]),
  stage("admission_refused", [
    "bot_not_found",
    "session_not_found",
    "method_not_found",
    "path_not_found",
    "host_window"
  ]),
  stage("held_delivery_refused", [
    "host_key_unavailable",
    "bad_signature",
    "unknown_share",
    "unknown_device",
    "session_not_found",
    "other"
  ]),
  stage("phone_bundle_refused", ["invalid_json", "manifest_contract"])
]));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-codex-history-move-event-schemas.ts
var homeCount = lazyZodSchema(() => number2().int().nonnegative().max(1000));
var codexHistoryMoveStatusSchema = lazyZodSchema(() => object({
  platform: _enum(["darwin", "win32", "linux"]),
  homes: homeCount,
  moved: homeCount,
  stuck_busy: homeCount,
  stuck_no_lock_helper: homeCount,
  stuck_refused: homeCount,
  stuck_incomplete: homeCount,
  stuck_failed: homeCount,
  wsl_homes: homeCount
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-codex-history-copies-event-schemas.ts
var fileCount = lazyZodSchema(() => number2().int().nonnegative().max(1e7));
var codexHistoryCopiesCleanupSchema = lazyZodSchema(() => object({
  platform: _enum(["darwin", "win32"]),
  homes: number2().int().nonnegative().max(1000),
  files_deleted: fileCount,
  mb_reclaimed: fileCount,
  files_restored: fileCount,
  kept_differs: fileCount,
  kept_open: fileCount,
  kept_linked: fileCount,
  kept_missing_original: fileCount,
  kept_changed: fileCount,
  kept_error: fileCount,
  kept_compressed: fileCount,
  kept_busy: fileCount,
  deferred: fileCount,
  stuck_network_volume: number2().int().nonnegative().max(1000),
  stuck_volume_type: number2().int().nonnegative().max(1000),
  max_lock_hold_ms: number2().int().nonnegative().max(60000)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-onboarding-language-schemas.ts
var createProperties = () => ({
  system_language: string2().max(128).nullable(),
  system_language_supported: boolean2(),
  detection_source: _enum(["native", "browser", "browser-fallback"]),
  effective_language: string2().max(256)
});
var onboardingLanguagePickerOpenedSchema = lazyZodSchema(() => object(createProperties()).strict());
var onboardingLanguageChangedSchema = lazyZodSchema(() => object({
  ...createProperties(),
  selected_language: string2().max(256)
}).strict());
var onboardingLanguageRequestedSchema = lazyZodSchema(() => object(createProperties()).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-agent-token-usage-schema.ts
var tokenCount = lazyZodSchema(() => number2().int().nonnegative().max(Number.MAX_SAFE_INTEGER));
var agentTokenCountsSchema = lazyZodSchema(() => object({
  input_tokens: tokenCount,
  output_tokens: tokenCount,
  cached_input_tokens: tokenCount,
  cache_write_input_tokens: tokenCount
}).strict());
var agentTokenProviderSchema = lazyZodSchema(() => _enum(["claude", "codex", "opencode"]));
var agentTokenUsageDailySchema = lazyZodSchema(() => agentTokenCountsSchema.extend({
  provider: agentTokenProviderSchema,
  usage_day: string2().regex(/^\d{4}-\d{2}-\d{2}$/)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-codex-legacy-history-event-schemas.ts
var CODEX_LEGACY_HISTORY_IMPORT_OUTCOMES = [
  "imported",
  "skipped_existing",
  "nothing_to_import",
  "skipped_no_hard_links",
  "failed"
];
var codexLegacyHistoryImportSchema = lazyZodSchema(() => object({
  outcome: _enum(CODEX_LEGACY_HISTORY_IMPORT_OUTCOMES),
  platform: _enum(["darwin", "linux", "win32"])
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-legacy-journal-retirement-schema.ts
var LEGACY_JOURNAL_RETIREMENT_REASONS = [
  "source-inventory",
  "source-recovery",
  "source-orphan",
  "source-queue",
  "source-queued-only-v1",
  "source-corrupt",
  "source-newer",
  "source-history",
  "source-failed",
  "source-oversize"
];
var LEGACY_JOURNAL_RETIREMENT_OUTCOMES = [
  "absent",
  "deferred",
  "refused",
  "proof_complete",
  "delete_failed",
  "deleted",
  "deleted_before",
  "proving"
];
var LEGACY_JOURNAL_RETIREMENT_ERRORS = [
  "none",
  "interrupted",
  "conversion",
  "storage",
  "pending",
  "other"
];
var LEGACY_JOURNAL_DELETE_STEPS = [
  "revalidate",
  "readers",
  "commit",
  "open",
  "stat",
  "lock",
  "unlink",
  "sync",
  "close",
  "helper"
];
var legacyJournalDeleteFailureSchema = lazyZodSchema(() => strictObject({
  delete_step: _enum(LEGACY_JOURNAL_DELETE_STEPS),
  delete_errno: _enum([
    "EBUSY",
    "EPERM",
    "EACCES",
    "ENOENT",
    "EROFS",
    "EIO",
    "ENOSPC",
    "EINVAL",
    "other"
  ])
}));
var LEGACY_JOURNAL_RETIREMENT_DEFERS = [
  "none",
  "not_owner",
  "no_version",
  "same_version",
  "not_reconciled",
  "unsupported_storage",
  "leftover_files"
];
var LEGACY_JOURNAL_RETIREMENT_ARTIFACTS = [
  "unknown",
  "none",
  "source_json",
  "pause_table",
  "both"
];
var COUNT_BUCKETS = [
  "unknown",
  "0",
  "1_10",
  "11_100",
  "101_1000",
  "1001_10000",
  "gt_10000"
];
var LEGACY_JOURNAL_RETIREMENT_BYTES_BUCKETS = [
  "unknown",
  "lt_100mb",
  "100mb_1gb",
  "1gb_10gb",
  "10gb_50gb",
  "gte_50gb"
];
var LEGACY_JOURNAL_RETIREMENT_DURATION_BUCKETS = [
  "unknown",
  "lt_1s",
  "1s_10s",
  "10s_1m",
  "1m_10m",
  "10m_1h",
  "gte_1h"
];
var count = lazyZodSchema(() => _enum(COUNT_BUCKETS));
var legacyJournalRetirementSchema = lazyZodSchema(() => object({
  outcome: _enum(LEGACY_JOURNAL_RETIREMENT_OUTCOMES),
  reason: _enum([...LEGACY_JOURNAL_RETIREMENT_REASONS, "none"]),
  defer: _enum(LEGACY_JOURNAL_RETIREMENT_DEFERS),
  artifact: _enum(LEGACY_JOURNAL_RETIREMENT_ARTIFACTS),
  error: _enum(LEGACY_JOURNAL_RETIREMENT_ERRORS),
  ...legacyJournalDeleteFailureSchema.partial().shape,
  deletes: boolean2(),
  inventory_revision: number2().int().min(0).max(1000),
  completeness: _enum(["unknown", "partial", "complete"]),
  resumed: boolean2(),
  chats_bucket: count,
  already_converted_bucket: count,
  newly_converted_bucket: count,
  deleted_here_bucket: count,
  drafts_bucket: count,
  originals_bucket: count,
  copies_bucket: count,
  source_bytes_bucket: _enum(LEGACY_JOURNAL_RETIREMENT_BYTES_BUCKETS),
  active_ms_bucket: _enum(LEGACY_JOURNAL_RETIREMENT_DURATION_BUCKETS),
  elapsed_ms_bucket: _enum(LEGACY_JOURNAL_RETIREMENT_DURATION_BUCKETS)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-deleted-chats-event-schemas.ts
var DELETED_CHATS_COUNT_BUCKETS = [
  "0",
  "1_10",
  "11_100",
  "101_1000",
  "1001_10000",
  "gt_10000"
];
var DELETED_CHATS_BYTES_BUCKETS = [
  "lt_10mb",
  "10mb_100mb",
  "100mb_1gb",
  "1gb_10gb",
  "gte_10gb"
];
var CHAT_HISTORY_CLEANUP_BYTES_BUCKETS = [
  "0",
  "lt_10mb",
  "10mb_100mb",
  "100mb_1gb",
  "1gb_10gb",
  "gte_10gb"
];
var DELETED_CHATS_DURATION_BUCKETS = [
  "lt_1s",
  "1s_10s",
  "10s_1m",
  "1m_10m",
  "10m_1h",
  "gte_1h"
];
var CHAT_HISTORY_CLEANUP_OUTCOMES = [
  "completed",
  "budget_resumed",
  "skipped_catalog_incomplete",
  "skipped_no_nested_parents",
  "timed_out",
  "failed"
];
var CHAT_HISTORY_CLEANUP_KEPT_REASONS = [
  "none",
  "unsupported_agent",
  "no_writer_locks",
  "open_in_codex",
  "idle_grace",
  "uncopied",
  "active_or_open",
  "resumed_elsewhere",
  "fork_referenced",
  "attached_child",
  "spawned_child",
  "fork_index_incomplete",
  "empty_plain_with_compressed_sibling",
  "archive_restored_during_scan",
  "protected_root",
  "changed_mid_check",
  "unreadable",
  "invalid_stem",
  "codex_reconciliation_skipped",
  "still_allowed_false",
  "listed_claim",
  "not_in_parent",
  "still_exists"
];
var count2 = lazyZodSchema(() => _enum(DELETED_CHATS_COUNT_BUCKETS));
var cleanupBytes = lazyZodSchema(() => _enum(CHAT_HISTORY_CLEANUP_BYTES_BUCKETS));
var duration2 = lazyZodSchema(() => _enum(DELETED_CHATS_DURATION_BUCKETS));
var chatHistoryCleanupRunSchema = lazyZodSchema(() => object({
  trigger: _enum(["startup", "hourly", "settings", "run-now", "cli", "retry"]),
  outcome: _enum(CHAT_HISTORY_CLEANUP_OUTCOMES),
  orca_chats_on: boolean2(),
  transcripts_on: boolean2(),
  nested_parents_bucket: count2,
  orca_chats_deleted_bucket: count2,
  orca_chats_bytes_bucket: cleanupBytes,
  orca_chats_kept_bucket: count2,
  orca_chats_failed_bucket: count2,
  claude_deleted_bucket: count2,
  claude_bytes_bucket: cleanupBytes,
  claude_kept_bucket: count2,
  claude_failed_bucket: count2,
  codex_deleted_bucket: count2,
  codex_bytes_bucket: cleanupBytes,
  codex_kept_bucket: count2,
  codex_failed_bucket: count2,
  other_agents_deleted_bucket: count2,
  other_agents_bytes_bucket: cleanupBytes,
  other_agents_kept_bucket: count2,
  other_agents_failed_bucket: count2,
  out_of_scope_bucket: count2,
  top_kept_reason: _enum(CHAT_HISTORY_CLEANUP_KEPT_REASONS),
  elapsed_ms_bucket: duration2
}).strict());
var deletedChatsDiscardSchema = lazyZodSchema(() => object({
  chats_bucket: count2,
  bytes_bucket: _enum(DELETED_CHATS_BYTES_BUCKETS),
  failed: boolean2(),
  elapsed_ms_bucket: duration2
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-agent-dashboard-event-schemas.ts
var agentDashboardSurfaceSchema = lazyZodSchema(() => _enum(["in_window", "popout"]));
var agentDashboardEnabledSchema = lazyZodSchema(() => object({ enabled: boolean2() }).strict());
var agentDashboardOpenedSchema = lazyZodSchema(() => object({ surface: agentDashboardSurfaceSchema }).strict());
var agentDashboardActiveSchema = lazyZodSchema(() => object({ surface: agentDashboardSurfaceSchema }).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/github/repositories/gh-star-source.ts
var APP_STAR_SOURCE_VALUES = [
  "star_nag",
  "agent_value_moment",
  "onboarding_completed",
  "settings",
  "landing"
];
var appStarSourceSchema = lazyZodSchema(() => _enum(APP_STAR_SOURCE_VALUES));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/interactions/feature-interaction-categories.ts
var FEATURE_INTERACTION_CATEGORIES = [
  "workspace",
  "agent",
  "browser",
  "launcher",
  "task_management",
  "notes",
  "review",
  "setup",
  "settings",
  "automation",
  "terminal",
  "collaboration",
  "resource_management",
  "voice",
  "source_control"
];
var FEATURE_INTERACTION_CATEGORY_BY_ID = {
  "workspace-board": "workspace",
  "workspace-agent-sessions": "workspace",
  "workspace-board-actions": "workspace",
  "cmd-j": "launcher",
  "cmd-j-workspace-open": "launcher",
  "cmd-j-browser-page-open": "launcher",
  "cmd-j-settings-open": "launcher",
  "cmd-j-quick-action": "launcher",
  "cmd-j-create-workspace": "launcher",
  browser: "browser",
  "browser-extensions": "browser",
  "browser-tab-created": "browser",
  "client-hosted-browser": "browser",
  tasks: "task_management",
  "github-tasks": "task_management",
  "gitlab-tasks": "task_management",
  "linear-tasks": "task_management",
  "jira-tasks": "task_management",
  automations: "automation",
  "automation-created": "automation",
  "automation-run": "automation",
  "browser-annotations": "browser",
  "browser-annotations-sent-to-agent": "browser",
  "browser-grab": "browser",
  "markdown-file-created": "notes",
  "workspace-creation": "workspace",
  "projects-collapse-all": "workspace",
  "agent-browser-setup": "setup",
  "agent-browser-use": "agent",
  "ephemeral-vm-setup": "setup",
  "agent-orchestration-setup": "setup",
  "agent-orchestration": "collaboration",
  "mobile-emulator-agent-setup": "setup",
  "ai-commit-generation": "source_control",
  "ai-pr-generation": "source_control",
  "claude-account-switching": "settings",
  "computer-use-setup": "setup",
  "computer-use": "agent",
  "codex-account-switching": "settings",
  "cookie-import": "browser",
  "floating-workspace": "workspace",
  "floating-workspace-hidden": "workspace",
  "mobile-pairing": "collaboration",
  notifications: "settings",
  ports: "resource_management",
  "quick-commands": "launcher",
  "resource-manager": "resource_management",
  "review-notes": "review",
  ssh: "setup",
  "terminal-pane-split": "terminal",
  "terminal-panes": "terminal",
  "terminal-tabs": "terminal",
  "tab-splits": "terminal",
  "usage-tracking": "settings",
  "voice-dictation": "voice",
  "workspace-cleanup": "workspace"
};
function getFeatureInteractionCategory(id) {
  return FEATURE_INTERACTION_CATEGORY_BY_ID[id];
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/interactions/feature-interaction-catalog.ts
var FEATURE_INTERACTIONS = [
  { id: "workspace-board", interaction: "workspace board opened" },
  {
    id: "workspace-agent-sessions",
    interaction: "workspace agent-session surface opened"
  },
  {
    id: "workspace-board-actions",
    interaction: "workspace board card, lane, density, or status action used"
  },
  { id: "cmd-j", interaction: "Cmd+J palette opened" },
  { id: "cmd-j-workspace-open", interaction: "workspace opened from Cmd+J" },
  { id: "cmd-j-browser-page-open", interaction: "browser page opened from Cmd+J" },
  { id: "cmd-j-settings-open", interaction: "settings opened from Cmd+J" },
  { id: "cmd-j-quick-action", interaction: "quick action run from Cmd+J" },
  { id: "cmd-j-create-workspace", interaction: "workspace creation started from Cmd+J" },
  { id: "browser", interaction: "in-app browser opened" },
  { id: "browser-extensions", interaction: "browser extensions toolbar menu opened" },
  { id: "client-hosted-browser", interaction: "client-hosted remote browser page opened" },
  { id: "browser-tab-created", interaction: "browser tab explicitly created" },
  { id: "tasks", interaction: "Tasks page opened" },
  { id: "github-tasks", interaction: "GitHub task item workflow used" },
  { id: "gitlab-tasks", interaction: "GitLab task item workflow used" },
  { id: "linear-tasks", interaction: "Linear task item workflow used" },
  { id: "jira-tasks", interaction: "Jira task item workflow used" },
  { id: "automations", interaction: "Automations page opened" },
  { id: "automation-created", interaction: "automation created" },
  { id: "automation-run", interaction: "automation run queued" },
  { id: "browser-annotations", interaction: "browser annotation added, copied, or cleared" },
  {
    id: "browser-annotations-sent-to-agent",
    interaction: "browser annotations sent to an agent"
  },
  { id: "browser-grab", interaction: "browser element grab or screenshot used" },
  { id: "markdown-file-created", interaction: "untitled markdown file explicitly created" },
  { id: "workspace-creation", interaction: "workspace creation flow opened" },
  {
    id: "projects-collapse-all",
    interaction: "all sidebar projects collapsed or expanded at once"
  },
  { id: "agent-browser-setup", interaction: "Agent Browser Use setup enabled or opened" },
  { id: "agent-browser-use", interaction: "agent browser runtime method used" },
  { id: "ephemeral-vm-setup", interaction: "Ephemeral VMs setup opened or scaffold prompt copied" },
  {
    id: "agent-orchestration-setup",
    interaction: "Agent Orchestration setup enabled or opened"
  },
  { id: "agent-orchestration", interaction: "agent orchestration runtime method used" },
  {
    id: "mobile-emulator-agent-setup",
    interaction: "Mobile Emulator agent CLI or skill setup opened"
  },
  {
    id: "ai-commit-generation",
    interaction: "AI commit message generation enabled or used"
  },
  { id: "ai-pr-generation", interaction: "AI pull request generation used" },
  {
    id: "claude-account-switching",
    interaction: "Claude managed account added, selected, reauthenticated, or removed"
  },
  {
    id: "computer-use-setup",
    interaction: "Computer Use setup or permission flow opened"
  },
  { id: "computer-use", interaction: "computer-use runtime method used" },
  {
    id: "codex-account-switching",
    interaction: "Codex managed account added, selected, reauthenticated, or removed"
  },
  { id: "cookie-import", interaction: "browser cookies imported or cleared" },
  { id: "floating-workspace", interaction: "Floating Workspace opened or configured" },
  {
    id: "floating-workspace-hidden",
    interaction: "Floating Workspace explicitly hidden or disabled"
  },
  { id: "mobile-pairing", interaction: "mobile pairing enabled or QR code generated" },
  { id: "notifications", interaction: "desktop notifications enabled or tested" },
  { id: "ports", interaction: "Ports popover opened, configured, or port action used" },
  { id: "quick-commands", interaction: "terminal quick command created or edited" },
  { id: "resource-manager", interaction: "Resource Manager opened or configured" },
  { id: "review-notes", interaction: "review note added or sent to an agent" },
  {
    id: "ssh",
    interaction: "SSH target added, imported, tested, connected, disconnected, or configured"
  },
  {
    id: "terminal-pane-split",
    interaction: "terminal pane split from the split-pane command"
  },
  {
    id: "terminal-panes",
    interaction: "terminal/editor/browser pane created, resized, or merged"
  },
  {
    id: "terminal-tabs",
    interaction: "workspace tab created, moved, reordered, pinned, renamed, recolored, or closed"
  },
  { id: "tab-splits", interaction: "workspace tab split into another pane" },
  {
    id: "usage-tracking",
    interaction: "Stats & Usage or provider usage details opened or configured"
  },
  { id: "voice-dictation", interaction: "dictation session started" },
  {
    id: "workspace-cleanup",
    interaction: "workspace disk space scan, review, or cleanup action used"
  }
];
var FEATURE_INTERACTION_IDS = FEATURE_INTERACTIONS.map((feature) => feature.id);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/interactions/feature-interaction-usage-buckets.ts
var FEATURE_INTERACTION_USAGE_BUCKETS = [
  "count_1",
  "count_2",
  "count_3_4",
  "count_5_9",
  "count_10_19",
  "count_20_49",
  "count_50_99",
  "count_100_199",
  "count_200_499",
  "count_500_999",
  "count_1000_plus"
];
var FEATURE_INTERACTION_USAGE_BUCKET_INDEX = new Map(FEATURE_INTERACTION_USAGE_BUCKETS.map((bucket, index) => [bucket, index]));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/star-nag-telemetry.ts
var STAR_NAG_OUTCOMES = [
  "shown",
  "star_clicked",
  "direct_star_succeeded",
  "direct_star_failed",
  "opened_repo",
  "later",
  "dismissed",
  "disabled",
  "star_attempted",
  "star_succeeded",
  "star_failed",
  "opened_web",
  "already_starred_suppressed"
];
var STAR_NAG_PROMPT_SOURCES = [
  "threshold",
  "force_show",
  "agent_value_moment",
  "onboarding_completed",
  "update_flow",
  "settings",
  "legacy_threshold"
];
var STAR_NAG_PROMPT_MODES = ["gh", "web"];
var STAR_NAG_AGENT_BUCKETS = ["0-34", "35-69", "70-139", "140-279", "280+"];
var starNagOutcomeSchema = lazyZodSchema(() => _enum(STAR_NAG_OUTCOMES));
var starNagPromptSourceSchema = lazyZodSchema(() => _enum(STAR_NAG_PROMPT_SOURCES));
var starNagPromptModeSchema = lazyZodSchema(() => _enum(STAR_NAG_PROMPT_MODES));
var starNagAgentBucketSchema = lazyZodSchema(() => _enum(STAR_NAG_AGENT_BUCKETS));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/worktree/creation/create-timing-vocabulary.ts
var WORKTREE_CREATE_PHASES = [
  "resolve_name",
  "refresh_base_ref",
  "git_worktree_add",
  "prepared_checkout_claim",
  "prepared_checkout_wait",
  "prepared_checkout_finalize",
  "prepared_checkout_discard",
  "list_created_worktree",
  "persist_metadata",
  "create_symlinks",
  "resolve_shared_directories",
  "resolve_worktreeinclude",
  "create_shared_directories",
  "copy_worktreeinclude",
  "prepare_setup",
  "spawn_startup_terminal"
];
var PREPARED_CHECKOUT_MISS_REASONS = [
  "none_armed",
  "repo_mismatch",
  "base_mismatch",
  "retarget_too_divergent",
  "retarget_unverifiable",
  "workspace_root_mismatch",
  "wsl_distro_mismatch",
  "prepare_failed",
  "finalize_failed",
  "checkout_existing_branch",
  "sparse_checkout"
];
var PREPARED_CHECKOUT_RESETS = ["none", "base_moved", "retargeted"];
var PREPARED_CHECKOUT_ORIGINS = ["prefetch", "rearm", "rearm_then_prefetch"];
var WORKTREE_CREATE_EXECUTION_HOSTS = ["local", "wsl", "ssh"];
var WORKSPACE_CREATE_ENTRY_POINTS = ["app", "runtime"];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-workspace-create-schemas.ts
var durationMsSchema = lazyZodSchema(() => number2().int().nonnegative().optional());
var WORKTREE_COUNT_BUCKETS = [
  "1",
  "2-5",
  "6-20",
  "21-100",
  "101-300",
  "301-1000",
  "1001+"
];
var REPO_FILE_COUNT_BUCKETS = ["<1k", "1k-10k", "10k-100k", "100k-500k", "500k+"];
var POST_CHECKOUT_HOOK_PRESENCE_VALUES = [
  "present",
  "absent",
  "custom_hooks_path",
  "unknown"
];
var phaseDurationProperties = {
  resolve_name_ms: durationMsSchema,
  refresh_base_ref_ms: durationMsSchema,
  git_worktree_add_ms: durationMsSchema,
  prepared_checkout_claim_ms: durationMsSchema,
  prepared_checkout_wait_ms: durationMsSchema,
  prepared_checkout_finalize_ms: durationMsSchema,
  prepared_checkout_discard_ms: durationMsSchema,
  list_created_worktree_ms: durationMsSchema,
  persist_metadata_ms: durationMsSchema,
  create_symlinks_ms: durationMsSchema,
  resolve_shared_directories_ms: durationMsSchema,
  resolve_worktreeinclude_ms: durationMsSchema,
  create_shared_directories_ms: durationMsSchema,
  copy_worktreeinclude_ms: durationMsSchema,
  prepare_setup_ms: durationMsSchema,
  spawn_startup_terminal_ms: durationMsSchema
};
var countSchema = lazyZodSchema(() => number2().int().nonnegative().optional());
var workspaceCreateContextProperties = {
  create_entry_point: lazyZodSchema(() => _enum(WORKSPACE_CREATE_ENTRY_POINTS).optional()),
  execution_host: lazyZodSchema(() => _enum(WORKTREE_CREATE_EXECUTION_HOSTS).optional()),
  concurrent_creates: countSchema,
  concurrent_preparations: countSchema
};
var preparedCheckoutProperties = {
  prepared_checkout: lazyZodSchema(() => _enum(["hit", "miss"]).optional()),
  prepared_checkout_reset: lazyZodSchema(() => _enum(PREPARED_CHECKOUT_RESETS).optional()),
  prepared_checkout_origin: lazyZodSchema(() => _enum(PREPARED_CHECKOUT_ORIGINS).optional()),
  prepared_checkout_build_ms: durationMsSchema,
  prepared_checkout_idle_ms: durationMsSchema,
  prepared_checkout_miss_reason: lazyZodSchema(() => _enum(PREPARED_CHECKOUT_MISS_REASONS).optional())
};
var workspaceCreateMoreSchema = lazyZodSchema(() => object({ action: _enum(["shown", "enabled", "repeat_created"]) }).strict());
var workspaceCreatedTimingProperties = {
  total_ms: durationMsSchema,
  unattributed_ms: durationMsSchema,
  ...phaseDurationProperties,
  ...preparedCheckoutProperties,
  ...workspaceCreateContextProperties,
  worktree_count_bucket: lazyZodSchema(() => _enum(WORKTREE_COUNT_BUCKETS).optional()),
  repo_file_count_bucket: lazyZodSchema(() => _enum(REPO_FILE_COUNT_BUCKETS).optional()),
  post_checkout_hook: lazyZodSchema(() => _enum(POST_CHECKOUT_HOOK_PRESENCE_VALUES).optional())
};
var WORKSPACE_CREATE_FAILED_PHASE_VALUES = [...WORKTREE_CREATE_PHASES, "untimed"];
var workspaceCreateFailedProperties = {
  failed_phase: lazyZodSchema(() => _enum(WORKSPACE_CREATE_FAILED_PHASE_VALUES).optional()),
  total_ms: durationMsSchema,
  ...preparedCheckoutProperties,
  prepared_checkout_wait_ms: durationMsSchema,
  ...workspaceCreateContextProperties
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-app-event-schemas.ts
var nthRepoAddedSchema = lazyZodSchema(() => number2().int().nonnegative().optional());
var appOpenedSchema = lazyZodSchema(() => object({
  nth_repo_added: nthRepoAddedSchema,
  agent_dashboard_enabled: boolean2().optional(),
  bun_aot_runtime_enabled: boolean2().optional(),
  automatic_account_switching: boolean2().optional(),
  tab_close_sampled: boolean2().optional(),
  tab_close_sample_rate: literal(0.1).optional()
}).strict());
var featureInteractionIdSchema = lazyZodSchema(() => _enum(FEATURE_INTERACTION_IDS));
var featureInteractionCategorySchema = lazyZodSchema(() => _enum(FEATURE_INTERACTION_CATEGORIES));
var featureInteractionUsageBucketSchema = lazyZodSchema(() => _enum(FEATURE_INTERACTION_USAGE_BUCKETS));
var featureInteractionUsageBucketSourceSchema = lazyZodSchema(() => _enum(["crossed_now", "observed_existing"]));
var featureInteractionUsageBucketReachedSchema = lazyZodSchema(() => object({
  feature_id: featureInteractionIdSchema,
  feature_category: featureInteractionCategorySchema,
  count_bucket: featureInteractionUsageBucketSchema,
  bucket_source: featureInteractionUsageBucketSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict().refine((value) => getFeatureInteractionCategory(value.feature_id) === value.feature_category, {
  message: "feature_category must match feature_id",
  path: ["feature_category"]
}));
var repoAddedSchema = lazyZodSchema(() => object({
  method: repoMethodSchema,
  is_git_repo: boolean2().optional(),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var appStarredOrcaSchema = lazyZodSchema(() => object({
  source: appStarSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var starNagOutcomeEventSchema = lazyZodSchema(() => object({
  outcome: starNagOutcomeSchema,
  source: starNagPromptSourceSchema,
  mode: starNagPromptModeSchema,
  threshold: number2().int().positive(),
  agents_since_baseline: number2().int().nonnegative(),
  agents_since_baseline_bucket: starNagAgentBucketSchema,
  nth_repo_added: nthRepoAddedSchema,
  next_threshold: number2().int().positive().optional(),
  cooldown_days: number2().int().positive().optional()
}).strict().refine((payload) => payload.next_threshold === undefined || payload.outcome === "dismissed" || payload.outcome === "later", {
  message: "next_threshold is only valid for later or dismissed outcomes",
  path: ["next_threshold"]
}).refine((payload) => payload.cooldown_days === undefined || payload.outcome === "later" || payload.outcome === "dismissed", {
  message: "cooldown_days is only valid for later or dismissed outcomes",
  path: ["cooldown_days"]
}));
var workspaceCreatedSchema = lazyZodSchema(() => object({
  source: workspaceSourceSchema,
  from_existing_branch: boolean2(),
  nth_repo_added: nthRepoAddedSchema,
  ...workspaceCreatedTimingProperties
}).strict());
var agentStartedSchema = lazyZodSchema(() => object({
  semantics_version: literal(2).optional(),
  backend: _enum(["pty", "structured"]).optional(),
  agent_kind: agentKindSchema,
  launch_source: launchSourceSchema,
  request_kind: requestKindSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var agentPromptSentSchema = lazyZodSchema(() => object({
  agent_kind: agentKindSchema,
  launch_source: launchSourceSchema,
  request_kind: requestKindSchema,
  nth_repo_added: nthRepoAddedSchema,
  sample_rate: literal(0.01).optional()
}).strict());
var agentErrorSchema = lazyZodSchema(() => object({
  error_class: errorClassSchema,
  agent_kind: agentKindSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/daemon-lifecycle-telemetry.ts
var DAEMON_REPLACE_REASONS = [
  "unhealthy_resolver",
  "stale_bundle",
  "different_app_path",
  "failed_health_check",
  "severed_tcc_attribution",
  "severed_host_image"
];
var DAEMON_RETIRE_REASONS = ["died_respawn"];
var DAEMON_LIFECYCLE_TRANSITIONS = ["replaced", "retired"];
var DAEMON_LIFECYCLE_SESSION_BUCKETS = ["0", "1", "2-5", "6+", "unknown"];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/daemon/daemon-audit-eligibility.ts
var DAEMON_AUDIT_STATE_VALUES = ["present", "gone", "unknown"];
var DAEMON_AUDIT_GENERATION_ROLE_VALUES = ["current", "legacy"];
var DAEMON_AUDIT_TRIGGER_VALUES = [
  "inventory_answered",
  "inventory_failed",
  "token_missing_after_authenticated_disconnect",
  "transport_closed"
];
var DAEMON_EVIDENCE_SOURCE_VALUES = [
  "authenticated_inventory",
  "boot_identity",
  "endpoint_identity",
  "endpoint_stat",
  "linux_proc_stat",
  "pid_record",
  "process_command_line",
  "process_signal",
  "process_start_time",
  "token_file",
  "windows_cim",
  "windows_named_pipe"
];
var DAEMON_PROCESS_PRESENT_REASON_VALUES = [
  "linux_identity_match",
  "macos_identity_match",
  "windows_identity_match"
];
var DAEMON_PROCESS_GONE_REASON_VALUES = [
  "linux_boot_changed",
  "linux_start_ticks_mismatch",
  "linux_zombie",
  "pid_missing",
  "windows_creation_time_mismatch",
  "windows_process_missing"
];
var DAEMON_PROCESS_UNKNOWN_REASON_VALUES = [
  "command_line_mismatch",
  "command_line_unavailable",
  "exact_identity_unavailable",
  "inspection_failed",
  "linux_identity_incomplete",
  "macos_start_time_mismatch",
  "permission_denied",
  "process_start_time_unavailable",
  "windows_process_start_time_unavailable"
];
var DAEMON_AUDIT_GONE_REASON_VALUES = [
  ...DAEMON_PROCESS_GONE_REASON_VALUES,
  "windows_named_pipe_missing"
];
var DAEMON_AUDIT_REASON_VALUES = [
  "authenticated_inventory",
  "inventory_failed",
  "token_missing_after_authenticated_disconnect",
  "transport_closed",
  ...DAEMON_AUDIT_GONE_REASON_VALUES
];
var DAEMON_AUDIT_PROCESS_REASON_VALUES = [
  ...DAEMON_PROCESS_PRESENT_REASON_VALUES,
  ...DAEMON_PROCESS_GONE_REASON_VALUES,
  ...DAEMON_PROCESS_UNKNOWN_REASON_VALUES,
  "windows_named_pipe_missing"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/daemon-adoption-telemetry.ts
var DAEMON_ADOPTED_APP_VERSION_MATCH = ["same", "different", "unknown"];
var DAEMON_SPAWNER_PATH_CLASSES = [
  "applications",
  "stable-copy",
  "updater-cache",
  "other",
  "missing",
  "unknown"
];
var DAEMON_TCC_ATTRIBUTION_VALUES = ["intact", "severed", "unknown"];
var DAEMON_CODE_IDENTITY_VALUES = [
  "resolved",
  "parked",
  "unresolvable",
  "probe-failed"
];
var DAEMON_PTY_CWD_CLASSES = [
  "documents",
  "desktop",
  "downloads",
  "other-home",
  "outside-home"
];
var MAC_TCC_FOLDER_CLASSES = ["documents", "desktop", "downloads"];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/daemon/daemon-tcc-denial-capture.ts
var TCC_LOG_ACCESS_VALUES = ["ok", "denied", "timeout", "truncated", "error"];
var YES_NO_VALUES = ["yes", "no"];
var REQUIREMENT_FAILURE_VALUES = ["yes", "uncorrelated", "no"];
var TCC_ASKED_VALUES = ["yes", "no", "unknown"];
var TCC_AUTH_VALUES = ["denied", "unknown", "allowed", "limited", "other", "none"];
var TCC_AUTH_REASONS = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "other",
  "none"
];
var TCC_SERVICE_VALUES = [
  "documents",
  "desktop",
  "downloads",
  "all_files",
  "other",
  "none"
];
var SIGNATURE_CHECK_VALUES = ["pass", "fail", "error"];
var HELPER_AGE_BUCKETS = [
  "<1m",
  "1-10m",
  "10-60m",
  "1-6h",
  "6-24h",
  "1-7d",
  "7d+",
  "unknown"
];
var HELPER_ORIGIN_VALUES = ["adopted", "spawned", "unknown"];
var GOOD_READ_COUNT_BUCKETS = ["0", "1", "2-5", "6+"];
var ELAPSED_BUCKETS = [
  "never",
  "<10s",
  "10-60s",
  "1-5m",
  "5-30m",
  "30m-6h",
  "6h+"
];
var FULL_DISK_ACCESS_VALUES = ["granted", "denied", "unsupported", "unknown"];
var FORK_FALLBACK_VALUES = [
  "none",
  "prepare-failed",
  "deadline",
  "bootstrap-refused",
  "exited-before-ready",
  "endpoint-taken",
  "os-too-old",
  "not-eligible",
  "unknown"
];
var FOLDER_FLAG_VALUES = ["yes", "no", "unknown"];
var ICLOUD_MANAGED_VALUES = ["yes", "no", "unknown", "not_applicable"];
var VOLUME_TYPE_VALUES = [
  "apfs",
  "hfs",
  "smbfs",
  "nfs",
  "afpfs",
  "webdav",
  "msdos",
  "exfat",
  "other",
  "unknown"
];
var MINUTE_MS = 60000;
var HOUR_MS = 60 * MINUTE_MS;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/agent-hook-listener/configuration/agent-hook-types.ts
var AGENT_HOOK_TARGETS = [
  "claude",
  "openclaude",
  "codex",
  "qoder",
  "qoder-cn",
  "qwen-code",
  "codebuddy",
  "gemini",
  "antigravity",
  "amp",
  "cursor",
  "droid",
  "command-code",
  "grok",
  "copilot",
  "hermes",
  "devin",
  "kimi",
  "muse",
  "zcode",
  "dsh",
  "jcode",
  "kiro"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/errors/errno-code.ts
var ERRNO_CODE_PATTERN = /^E[A-Z0-9]{1,15}$/;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/rust-native-daemon-launch-details.ts
var RUST_NATIVE_DAEMON_LAUNCH_DETAILS = [
  "spawn_failed",
  "exited_early",
  "connect_failed",
  "ping_failed",
  "private_host_active",
  "connect_timeout",
  "rpc_timeout",
  "adopt_failed",
  "export_incomplete",
  "staged_launch_failed",
  "rebind_failed",
  "other"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-daemon-runtime-event-schemas.ts
var daemonStartFailedSchema = lazyZodSchema(() => object({ error_class: errorClassSchema }).strict());
var runtimeRpcStartErrorClassSchema = lazyZodSchema(() => _enum(["permission_denied", "address_in_use", "storage_unavailable", "invalid_path", "unknown"]));
var runtimeRpcStartFailedSchema = lazyZodSchema(() => object({ error_class: runtimeRpcStartErrorClassSchema }).strict());
var remoteOutboundBudgetCloseSchema = lazyZodSchema(() => object({
  emitter: _enum(["size", "queue"]),
  cap: _enum([
    "maxQueuedBytes",
    "maxQueuedFrames",
    "maxFrameBytes",
    "claimQueuedBytes",
    "sendFailed",
    "bufferedBytes",
    "socketSources"
  ]).optional(),
  top_method: string2().max(80).regex(/^[A-Za-z][\w.]*$/).optional()
}).strict());
var mainThreadHangDetectedSchema = lazyZodSchema(() => object({
  unresponsive_ms: number2().int().nonnegative(),
  self_recovered: boolean2(),
  native_top_frames: array(string2().max(180)).max(24).optional(),
  macos_build: string2().max(64).regex(/^macOS \d+(?:\.\d+){0,3} \([A-Za-z0-9]+\)$/).optional(),
  menu_bar_icon: boolean2().nullable().optional(),
  menu_bar_host: _enum(["helper", "in-process", "in-process-fallback", "helper-gave-up"]).optional(),
  detected_app_version: string2().max(64).optional()
}).strict());
var codexTrustGrantSchema = lazyZodSchema(() => object({
  outcome: _enum(["granted", "fallback", "verify_failed"]),
  host_kind: _enum(["native", "wsl"]),
  lane: _enum(["real-home", "managed"]),
  fallback_reason: _enum([
    "disabled",
    "no-managed-entries",
    "unsupported",
    "unsupported-cached",
    "verify-failed",
    "retry-cached",
    "error"
  ]).optional(),
  error_class: _enum([
    "binary-missing",
    "timeout",
    "entry-failed",
    "early-exit",
    "rpc-failed",
    "unexpected"
  ]).optional(),
  verify_class: _enum([
    "list-mismatch",
    "post-grant-untrusted",
    "post-grant-mismatch",
    "unexpected-key",
    "duplicate-key",
    "coverage"
  ]).optional()
}).strict());
var settingsChangedSchema = lazyZodSchema(() => object({
  setting_key: settingsChangedKeySchema,
  value_kind: _enum(["bool", "enum"])
}).strict());
var codexServerLaunchedSchema = lazyZodSchema(() => object({
  mode: _enum(["shared", "dedicated", "fallback"]),
  reason: _enum([
    "custom_command",
    "windows",
    "tool_front",
    "app_bound",
    "own_run_kept",
    "uncontained"
  ]).optional()
}).strict());
var CODEX_PROBLEM_VERSION_PATTERN = /^\d{1,4}\.\d{1,4}\.\d{1,6}(?![\s\S])/;
var codexSharedServerProblemSchema = lazyZodSchema(() => object({
  reason: _enum([
    "join_failed",
    "crashed",
    "protocol_failure",
    "hang_retired",
    "stop_unproven",
    "system_home_refused"
  ]),
  stage: _enum([
    "spawn",
    "initialize",
    "exited_before_join",
    "announce",
    "fresh_start",
    "other_join",
    "open_unanswered",
    "turn_start_unanswered",
    "request_silent",
    "running",
    "stop"
  ]).optional(),
  error_class: _enum([
    "timeout",
    "executable_missing",
    "spawn_other",
    "exit_code",
    "signal",
    "protocol",
    "stdin_closed",
    "relay_lost",
    "journal",
    "other"
  ]).optional(),
  exit_signal: _enum(["SIGKILL", "SIGTERM", "SIGSEGV", "SIGABRT", "SIGBUS", "other", "none"]).optional(),
  codex_version: union([string2().regex(CODEX_PROBLEM_VERSION_PATTERN), literal("unknown")]).optional(),
  auth_mode: _enum(["chatgpt", "api_key", "other", "unknown"]).optional(),
  relayed: boolean2().optional(),
  server_age: _enum(["lt_15s", "lt_1m", "lt_10m", "lt_1h", "ge_1h"]).optional(),
  chats_on_server: _enum(["1", "2", "3_5", "6_plus"]).optional(),
  reader_paused: boolean2().optional(),
  fallback: _enum(["none", "succeeded", "failed"]).optional()
}).strict());
var profileStateAuthoritySelectedSchema = lazyZodSchema(() => object({
  backend: _enum(["json", "sqlite"]),
  classification: _enum(["neither", "json-only", "sqlite-only", "both"]),
  authority_mode: _enum(["legacy", "sqlite-candidate", "sqlite-established"]),
  runtime: _enum(["desktop", "orcad"]),
  migrated: boolean2()
}).strict());
var hookInstallAgentSchema = lazyZodSchema(() => _enum(AGENT_HOOK_TARGETS));
var agentHookInstallFailedSchema = lazyZodSchema(() => object({
  agent: hookInstallAgentSchema,
  error_message: union([literal("unknown"), string2().regex(ERRNO_CODE_PATTERN)])
}).strict());
var agentHookUnattributedSchema = lazyZodSchema(() => object({ reason: _enum(["empty_pane_key", "unknown_tab_id"]) }).strict());
var agentHookTransportBlockedSchema = lazyZodSchema(() => object({ count: number2().int().nonnegative() }).strict());
var rustNativeDaemonLaunchSchema = lazyZodSchema(() => object({
  daemon: _enum(["terminal_host", "file_watcher"]),
  outcome: _enum(["launched", "handover_succeeded", "fallback_node"]),
  reason: _enum([
    "ok",
    "disabled_env",
    "binary_missing",
    "windows_relocation_failed",
    "relocation_failed",
    "spawn_error",
    "startup_timeout",
    "handover_failed",
    "disabled_after_failure"
  ]),
  detail: _enum(RUST_NATIVE_DAEMON_LAUNCH_DETAILS).optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-daemon-event-schemas.ts
var createDaemonOriginProps = () => ({
  app_version_match: _enum(DAEMON_ADOPTED_APP_VERSION_MATCH),
  spawner_path_class: _enum(DAEMON_SPAWNER_PATH_CLASSES),
  code_identity: _enum(DAEMON_CODE_IDENTITY_VALUES)
});
var daemonAdoptedSchema = lazyZodSchema(() => object({
  ...createDaemonOriginProps(),
  tcc_attribution: _enum(DAEMON_TCC_ATTRIBUTION_VALUES),
  live_session_count_bucket: _enum(DAEMON_LIFECYCLE_SESSION_BUCKETS)
}).strict());
var DAEMON_ASYNC_IO_STALL_DURATION_BUCKETS = ["<1m", "1-5m", "5-30m", "30m+"];
var createDaemonAsyncIoHealthBase = () => ({
  protocol_generation: number2().int().positive().max(1000),
  app_version_match: _enum(DAEMON_ADOPTED_APP_VERSION_MATCH)
});
var daemonAsyncIoHealthSchema = lazyZodSchema(() => {
  const base = createDaemonAsyncIoHealthBase();
  return discriminatedUnion("transition", [
    object({ transition: literal("stalled"), ...base }).strict(),
    object({
      transition: literal("recovered"),
      ...base,
      stalled_for_bucket: _enum(DAEMON_ASYNC_IO_STALL_DURATION_BUCKETS)
    }).strict()
  ]);
});
var daemonPtyCwdVerdictSchema = lazyZodSchema(() => object({ cwd_class: _enum(DAEMON_PTY_CWD_CLASSES), ...createDaemonOriginProps() }).strict());
var daemonPtyCwdDenialCaptureSchema = lazyZodSchema(() => object({
  cwd_class: _enum(MAC_TCC_FOLDER_CLASSES),
  log_access: _enum(TCC_LOG_ACCESS_VALUES),
  tccd_asked: _enum(TCC_ASKED_VALUES),
  auth_value: _enum(TCC_AUTH_VALUES),
  auth_reason: _enum(TCC_AUTH_REASONS),
  service: _enum(TCC_SERVICE_VALUES),
  requirement_failure: _enum(REQUIREMENT_FAILURE_VALUES),
  kernel_deny: _enum(YES_NO_VALUES),
  live_signature: _enum(SIGNATURE_CHECK_VALUES),
  disk_copy_signature: _enum(SIGNATURE_CHECK_VALUES),
  helper_age_bucket: _enum(HELPER_AGE_BUCKETS),
  helper_origin: _enum(HELPER_ORIGIN_VALUES),
  good_reads_bucket: _enum(GOOD_READ_COUNT_BUCKETS),
  since_good_read_bucket: _enum(ELAPSED_BUCKETS),
  since_resume_bucket: _enum(ELAPSED_BUCKETS),
  since_unlock_bucket: _enum(ELAPSED_BUCKETS),
  since_user_active_bucket: _enum(ELAPSED_BUCKETS),
  full_disk_access: _enum(FULL_DISK_ACCESS_VALUES),
  fork_fallback: _enum(FORK_FALLBACK_VALUES),
  folder_dataless: _enum(FOLDER_FLAG_VALUES),
  folder_icloud: _enum(ICLOUD_MANAGED_VALUES),
  volume_type: _enum(VOLUME_TYPE_VALUES)
}).strict());
var daemonFolderAccessNoticeSchema = lazyZodSchema(() => object({
  action: _enum([
    "shown",
    "fix_opened",
    "settings_opened",
    "restart_clicked",
    "dismissed",
    "restart_outcome_fixed",
    "restart_outcome_still_denied",
    "reset_clicked",
    "reset_outcome_allowed",
    "reset_outcome_still_denied",
    "reset_outcome_unknown"
  ]),
  cwd_class: _enum(DAEMON_PTY_CWD_CLASSES)
}).strict());
var daemonLifecycleSchema = lazyZodSchema(() => discriminatedUnion("transition", [
  object({
    transition: literal(DAEMON_LIFECYCLE_TRANSITIONS[0]),
    reason: _enum(DAEMON_REPLACE_REASONS),
    live_session_count_bucket: _enum(DAEMON_LIFECYCLE_SESSION_BUCKETS)
  }).strict(),
  object({
    transition: literal(DAEMON_LIFECYCLE_TRANSITIONS[1]),
    reason: _enum(DAEMON_RETIRE_REASONS),
    live_session_count_bucket: _enum(DAEMON_LIFECYCLE_SESSION_BUCKETS)
  }).strict()
]));
var daemonAuditEligibilityBaseSchema = lazyZodSchema(() => object({
  state: _enum(DAEMON_AUDIT_STATE_VALUES),
  reason: _enum(DAEMON_AUDIT_REASON_VALUES),
  trigger: _enum(DAEMON_AUDIT_TRIGGER_VALUES),
  evidence_sources: array(_enum(DAEMON_EVIDENCE_SOURCE_VALUES)).min(1).max(12),
  protocol_generation: number2().int().positive().max(1000),
  generation_role: _enum(DAEMON_AUDIT_GENERATION_ROLE_VALUES),
  provider: literal("local-daemon"),
  endpoint_kind: _enum(["unix-socket", "windows-named-pipe"]),
  profile_scope: _enum(["configured", "unspecified"]),
  reachability: _enum(["authenticated", "disconnected", "unknown"]),
  inventory_authority: _enum(["authoritative", "unavailable"]),
  process_liveness: _enum(["present", "gone", "unknown"]),
  process_reason: _enum(DAEMON_AUDIT_PROCESS_REASON_VALUES).nullable(),
  endpoint_state: _enum(["missing", "named-pipe", "non-socket", "socket", "unknown"]),
  sample_rate: literal(0.001).optional()
}));
var daemonAuditEligibilitySchema = lazyZodSchema(() => discriminatedUnion("exact_incarnation", [
  daemonAuditEligibilityBaseSchema.extend({
    exact_incarnation: literal("endpoint-identity"),
    exact_incarnation_correlation: string2().regex(/^v1:[0-9a-f]{32}$/)
  }).strict(),
  daemonAuditEligibilityBaseSchema.extend({
    exact_incarnation: literal("endpoint-identity-linux-ticks"),
    exact_incarnation_correlation: string2().regex(/^v1:[0-9a-f]{32}$/)
  }).strict(),
  daemonAuditEligibilityBaseSchema.extend({ exact_incarnation: literal("unavailable") }).strict()
]));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-bun-aot-event-schemas.ts
var bunAotRuntimeLifecycleSchema = lazyZodSchema(() => object({
  action: _enum([
    "toggle_enabled",
    "toggle_disabled",
    "download_started",
    "download_stalled",
    "download_cancelled",
    "download_failed",
    "download_succeeded",
    "removed",
    "boot_active",
    "boot_fallback"
  ]),
  platform: _enum(["darwin", "linux", "win32"]),
  arch: _enum(["arm64", "x64"]),
  duration_ms: number2().int().nonnegative().optional(),
  bytes: number2().int().nonnegative().optional(),
  error_code: string2().max(120).optional()
}).strict());
var bunAotRuntimeHealthSchema = lazyZodSchema(() => object({
  runtime_mode: _enum(["bun_aot", "electron_node"]),
  child_role: _enum(["daemon", "backend", "scanner", "sidecar"]),
  ready_ms: number2().int().nonnegative().optional(),
  rss_mb: number2().int().nonnegative().optional(),
  fallback_reason: string2().max(120).optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/feature-education-telemetry.ts
var FEATURE_EDUCATION_CONTEXTUAL_TOUR_IDS = [
  "workspace-board",
  "workspace-agent-sessions",
  "browser",
  "browser-extensions",
  "client-hosted-browser",
  "tasks",
  "automations",
  "floating-workspace",
  "workspace-creation",
  "projects-collapse-all"
];
var FEATURE_EDUCATION_SOURCES = [
  "workspace_board_visible",
  "workspace_agent_sessions_visible",
  "browser_visible",
  "browser_extensions_visible",
  "client_hosted_browser_visible",
  "tasks_open",
  "automations_open",
  "floating_workspace_visible",
  "workspace_creation_visible",
  "project_header_collapsed",
  "workspace_creation_modal",
  "setup_guide_parallel_work",
  "unknown"
];
var CONTEXTUAL_TOUR_OUTCOMES = ["completed", "skipped", "cancelled"];
var SETUP_GUIDE_SOURCES = [
  "sidebar",
  "contextual_tour",
  "settings",
  "feature_wall",
  "help_menu",
  "unknown"
];
var SETUP_GUIDE_CLOSE_OUTCOMES = ["completed", "dismissed", "interrupted"];
var TERMINAL_PANE_SPLIT_SOURCES = [
  "contextual_tour",
  "keyboard",
  "context_menu",
  "command",
  "unknown"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/explore/feature-wall-setup-steps.ts
var FEATURE_WALL_SETUP_STEPS = [
  {
    id: "two-worktrees",
    name: "Work on two tasks at once",
    subtitle: "Work on two tasks at once",
    description: "Work in 2 different worktrees at once. Each one is isolated (even in the same project). Perfect for working on 2 features at once."
  },
  {
    id: "browser",
    name: "Use Orca's browser",
    subtitle: "Use Orca's browser",
    description: "Browse your web app without leaving Orca. Grab any element and send its exact source and styles to an agent with one click."
  },
  {
    id: "notifications",
    name: "Turn on notifications",
    subtitle: "Turn on notifications",
    description: "Know the moment an agent finishes, needs attention, or gets blocked."
  },
  {
    id: "default-agent",
    name: "Choose your default agent",
    subtitle: "Choose your default agent",
    description: "Start new work faster with your preferred agent already selected."
  },
  {
    id: "agent-capabilities",
    name: "Give agents Orca skills",
    subtitle: "Give agents Orca skills",
    description: "Install the skills agents use to drive Orca's browser, control your computer, and coordinate multi-step work."
  },
  {
    id: "task-sources",
    name: "Connect integrations",
    subtitle: "Connect integrations",
    description: "Start an agent from a task in one click and keep PR status in view."
  },
  {
    id: "setup-script",
    name: "Automate workspace setup",
    subtitle: "Automate workspace setup",
    description: "Run install and setup commands automatically so every new worktree is ready for agents."
  },
  {
    id: "add-two-repos",
    name: "Start work in multiple repos",
    subtitle: "Start work in multiple repos",
    description: "Bring your key repos into Orca so you can start agent work without hunting for folders."
  }
];
var FEATURE_WALL_SETUP_STEP_IDS = FEATURE_WALL_SETUP_STEPS.map((step) => step.id);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-feature-education-event-schemas.ts
var featureEducationSourceSchema = lazyZodSchema(() => _enum(FEATURE_EDUCATION_SOURCES));
var featureEducationContextualTourIdSchema = lazyZodSchema(() => _enum(FEATURE_EDUCATION_CONTEXTUAL_TOUR_IDS));
var setupGuideSourceSchema = lazyZodSchema(() => _enum(SETUP_GUIDE_SOURCES));
var setupGuideCloseOutcomeSchema = lazyZodSchema(() => _enum(SETUP_GUIDE_CLOSE_OUTCOMES));
var setupGuideStepIdSchema = lazyZodSchema(() => _enum(FEATURE_WALL_SETUP_STEP_IDS));
var setupGuideStepIdOrNoneSchema = lazyZodSchema(() => _enum([...FEATURE_WALL_SETUP_STEP_IDS, "none"]));
var terminalPaneSplitSourceSchema = lazyZodSchema(() => _enum(TERMINAL_PANE_SPLIT_SOURCES));
var contextualTourShownSchema = lazyZodSchema(() => object({
  tour_id: featureEducationContextualTourIdSchema,
  source: featureEducationSourceSchema,
  was_feature_previously_interacted: boolean2()
}).strict());
var contextualTourOutcomeSchema = lazyZodSchema(() => object({
  tour_id: featureEducationContextualTourIdSchema,
  source: featureEducationSourceSchema,
  outcome: _enum(CONTEXTUAL_TOUR_OUTCOMES),
  steps_seen: number2().int().min(0).max(8),
  total_steps: number2().int().min(1).max(8),
  furthest_step_index: number2().int().min(1).max(8).optional(),
  defined_step_count: number2().int().min(1).max(8).optional()
}).refine((payload) => payload.steps_seen <= payload.total_steps, {
  message: "steps_seen must be less than or equal to total_steps",
  path: ["steps_seen"]
}).refine((payload) => payload.furthest_step_index === undefined || payload.defined_step_count === undefined || payload.furthest_step_index <= payload.defined_step_count, {
  message: "furthest_step_index must be less than or equal to defined_step_count",
  path: ["furthest_step_index"]
}).refine((payload) => payload.furthest_step_index === undefined === (payload.defined_step_count === undefined), {
  message: "furthest_step_index and defined_step_count must be sent together",
  path: ["defined_step_count"]
}).strict());
var setupGuideOpenedSchema = lazyZodSchema(() => object({
  source: setupGuideSourceSchema,
  initial_completed_count: number2().int().min(0).max(8),
  total_steps: literal(8),
  first_incomplete_step_id: setupGuideStepIdOrNoneSchema
}).strict());
var setupGuideClosedSchema = lazyZodSchema(() => object({
  source: setupGuideSourceSchema,
  outcome: setupGuideCloseOutcomeSchema,
  initial_completed_count: number2().int().min(0).max(8),
  final_completed_count: number2().int().min(0).max(8),
  total_steps: literal(8),
  active_step_id: setupGuideStepIdOrNoneSchema
}).refine((payload) => payload.final_completed_count >= payload.initial_completed_count, {
  message: "final_completed_count must be greater than or equal to initial_completed_count",
  path: ["final_completed_count"]
}).strict());
var setupGuideStepCompletedSchema = lazyZodSchema(() => object({
  step_id: setupGuideStepIdSchema,
  section_id: _enum(["parallel-work", "setup"]),
  completed_count: number2().int().min(1).max(8),
  total_steps: literal(8),
  setup_guide_visible: boolean2()
}).strict());
var terminalPaneSplitSchema = lazyZodSchema(() => object({
  source: terminalPaneSplitSourceSchema,
  direction: _enum(["vertical", "horizontal"])
}).strict());
var editorExternalChangeConflictShownSchema = lazyZodSchema(() => object({
  surface: _enum(["edit", "unstaged-diff"]),
  transport: _enum(["local", "ssh", "runtime"]),
  origin: _enum(["live", "restore"])
}).strict());
var editorExternalChangeConflictActionSchema = lazyZodSchema(() => object({
  action: _enum(["reload", "keep", "compare", "undo_reload", "save_overwrite"]),
  surface: _enum(["edit", "unstaged-diff"]),
  transport: _enum(["local", "ssh", "runtime"])
}).strict());
var toastActionOverModalSchema = lazyZodSchema(() => object({
  toast_id: string2().regex(/^[a-z][a-z-]{0,63}$/),
  modal_kind: _enum(["dialog", "sheet"]),
  raised_by: _enum(["click", "new_toast"])
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/explore/feature-wall-telemetry.ts
var FEATURE_WALL_MAX_DWELL_MS = 86400000;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-native-feature-event-schemas.ts
var nativeChatViewModeSchema = lazyZodSchema(() => _enum(["terminal", "chat"]));
var nativeChatToggledSchema = lazyZodSchema(() => object({
  from_mode: nativeChatViewModeSchema,
  to_mode: nativeChatViewModeSchema,
  agent_kind: agentKindSchema
}).strict());
var nativeChatRuntimeSchema = lazyZodSchema(() => _enum(["local", "remote", "unknown"]));
var nativeChatClientSchema = lazyZodSchema(() => _enum(["desktop", "mobile"]));
var nativeChatMessageSentSchema = lazyZodSchema(() => object({
  agent_kind: agentKindSchema,
  runtime: nativeChatRuntimeSchema,
  client: nativeChatClientSchema
}).strict());
var mobileSessionOpenedSchema = lazyZodSchema(() => object({
  surface: nativeChatViewModeSchema,
  agent_kind: agentKindSchema.optional()
}).strict());
var nativeChatPickerItemAcceptedSchema = lazyZodSchema(() => object({ agent_kind: agentKindSchema, item_kind: _enum(["command", "skill"]) }).strict());
var nativeChatPickerAcceptsDailySchema = lazyZodSchema(() => nativeChatPickerItemAcceptedSchema.extend({
  accept_count: number2().int().positive().max(1e6),
  usage_day: string2().regex(/^\d{4}-\d{2}-\d{2}$/)
}).strict());
var telemetryOptedInSchema = lazyZodSchema(() => object({ via: optInViaSchema }).strict());
var telemetryOptedOutSchema = lazyZodSchema(() => object({ via: optInViaSchema }).strict());
var orcaCliFeatureTipSourceSchema = lazyZodSchema(() => _enum(["app_open", "manual"]));
var orcaCliFeatureTipShownSchema = lazyZodSchema(() => object({
  source: orcaCliFeatureTipSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var orcaCliFeatureTipSetupClickedSchema = lazyZodSchema(() => object({
  source: orcaCliFeatureTipSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var orcaCliFeatureTipSetupResultSchema = lazyZodSchema(() => object({
  source: orcaCliFeatureTipSourceSchema,
  result: _enum(["installed", "needs_attention", "dev_preview", "failed"]),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var cmdJPaletteFeatureTipShownSchema = lazyZodSchema(() => object({
  source: orcaCliFeatureTipSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var cmdJPaletteFeatureTipAcknowledgedSchema = lazyZodSchema(() => object({
  source: orcaCliFeatureTipSourceSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var chatUiLaunchTipExperimentVersionSchema = lazyZodSchema(() => _enum(["corner-card-v2", "corner-card-v3"]).optional());
var chatUiFeatureTipVariantSchema = lazyZodSchema(() => _enum(["chat_ui_off", "chat_ui_on"]));
var chatUiFeatureTipShownSchema = lazyZodSchema(() => object({
  launch_tip_experiment_version: chatUiLaunchTipExperimentVersionSchema,
  variant: chatUiFeatureTipVariantSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var chatUiFeatureTipActionSchema = lazyZodSchema(() => object({
  launch_tip_experiment_version: chatUiLaunchTipExperimentVersionSchema,
  variant: chatUiFeatureTipVariantSchema,
  action: _enum([
    "use_chat_ui",
    "stay_in_terminal",
    "switch_to_terminal",
    "open_settings",
    "open_live_switching",
    "live_switching_shown",
    "dismissed"
  ]),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var chatUiFeatureTipExposureSchema = lazyZodSchema(() => object({
  launch_tip_experiment_version: chatUiLaunchTipExperimentVersionSchema,
  variant: chatUiFeatureTipVariantSchema,
  launch_tip_cohort: _enum([
    "control",
    "treatment",
    "treatment-live-switch",
    "treatment-swapped-buttons",
    "treatment-center",
    "unassigned"
  ]),
  shown: boolean2(),
  targeting: _enum(["all", "eligible-harnesses", "not-switched"]).optional(),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var agentDefaultSurfaceChangedSchema = lazyZodSchema(() => object({
  from_mode: nativeChatViewModeSchema,
  to_mode: nativeChatViewModeSchema,
  source: _enum(["launch_card", "settings"]),
  launch_tip_shown: boolean2().optional(),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var featureWallOpenedSchema = lazyZodSchema(() => object({
  source: featureWallOpenSourceSchema
}).strict());
var featureWallClosedSchema = lazyZodSchema(() => object({
  dwell_ms: number2().int().min(0).max(FEATURE_WALL_MAX_DWELL_MS),
  source: featureWallOpenSourceSchema.optional(),
  exit_action: featureWallExitActionSchema.optional(),
  furthest_step: featureWallTourDepthStepSchema.optional(),
  last_group_id: featureWallWorkflowIdSchema.optional(),
  visited_workflow_count: number2().int().min(0).max(5).optional(),
  visited_substep_count: number2().int().min(0).max(9).optional(),
  completed_workflow_count: number2().int().min(0).max(5).optional(),
  completed_substep_count: number2().int().min(0).max(9).optional()
}).strict());
var featureWallTileFocusedSchema = lazyZodSchema(() => object({
  tile_id: featureWallTileIdSchema
}).strict());
var featureWallTileClickedSchema = lazyZodSchema(() => object({
  tile_id: featureWallTileIdSchema
}).strict());
var featureWallGroupSelectedSchema = lazyZodSchema(() => object({
  group_id: featureWallWorkflowIdSchema,
  source: featureWallOpenSourceSchema
}).strict());
var featureWallFeatureSelectedSchema = lazyZodSchema(() => object({
  group_id: featureWallWorkflowIdSchema,
  tile_id: featureWallTileIdSchema,
  source: featureWallOpenSourceSchema
}).strict());
var featureWallDocsClickedSchema = lazyZodSchema(() => object({
  group_id: featureWallWorkflowIdSchema,
  tile_id: featureWallTileIdSchema,
  source: featureWallOpenSourceSchema
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-onboarding-foundation-schemas.ts
var ONBOARDING_TELEMETRY_LEGACY_MAX_STEP = 7;
var onboardingStepSchema = lazyZodSchema(() => number2().int().min(1).max(ONBOARDING_TELEMETRY_LEGACY_MAX_STEP));
var onboardingPathSchema = lazyZodSchema(() => _enum(["open_folder", "clone_url", "add_project_modal"]));
var onboardingFailureReasonSchema = lazyZodSchema(() => _enum(["invalid_path", "clone_failed", "cancelled", "unknown"]));
var onboardingValueKindSchema = lazyZodSchema(() => _enum([
  "agent",
  "theme",
  "notifications",
  "agent_setup",
  "integrations",
  "windows_terminal",
  "tour",
  "repo"
]));
var onboardingTourOutcomeSchema = lazyZodSchema(() => _enum(["skipped_intro", "started_partial", "completed_inline"]));
var onboardingTaskSourcesGithubStatusSchema = lazyZodSchema(() => _enum(["connected", "not_authenticated", "not_installed", "checking", "unknown"]));
var onboardingTaskSourcesLinearStatusSchema = lazyZodSchema(() => _enum(["connected", "not_connected", "checking", "unknown"]));
var onboardingTaskSourcesExitActionSchema = lazyZodSchema(() => _enum(["continue", "skip_to_project_setup"]));
var onboardingWindowsTerminalShellSchema = lazyZodSchema(() => _enum(["powershell", "command_prompt", "git_bash", "wsl", "other"]));
var onboardingWindowsTerminalRightClickSchema = lazyZodSchema(() => _enum(["paste", "menu"]));
var onboardingWindowsTerminalExitActionSchema = lazyZodSchema(() => _enum(["continue", "skip_to_project_setup"]));
var onboardingChecklistItemSchema = lazyZodSchema(() => _enum([
  "addedRepo",
  "addedFolder",
  "choseAgent",
  "ranFirstAgent",
  "ranSecondAgentOnSameTask",
  "triedCmdJ",
  "shapedSidebar",
  "reviewedDiff",
  "openedPr",
  "openedFile",
  "ranAgentOnFile"
]));
var onboardingFeatureSetupFeatureSchema = lazyZodSchema(() => _enum(["browser_use", "computer_use", "orchestration", "linear_tickets"]));
var onboardingFeatureSetupSelectionSchema = {
  browser_use: lazyZodSchema(() => boolean2()),
  computer_use: lazyZodSchema(() => boolean2()),
  linear_tickets: lazyZodSchema(() => boolean2()),
  orchestration: lazyZodSchema(() => boolean2()),
  selected_count: lazyZodSchema(() => number2().int().min(0).max(3))
};
var onboardingFeatureSetupSelectedCountRefinement = {
  path: ["selected_count"],
  message: "selected_count must match selected feature flags"
};
function hasMatchingOnboardingFeatureSetupSelectedCount(props) {
  const selectedCount = (props.browser_use ? 1 : 0) + (props.computer_use ? 1 : 0) + (props.orchestration ? 1 : 0);
  return props.selected_count === selectedCount;
}
var cohortSchema = lazyZodSchema(() => _enum(["fresh_install", "upgrade_backfill"]).optional());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-onboarding-event-schemas.ts
var advancedViaSchema = lazyZodSchema(() => _enum(["button", "keyboard"]).optional());
var onboardingStartedSchema = lazyZodSchema(() => object({ resumed_from_step: onboardingStepSchema.optional(), cohort: cohortSchema }).strict());
var onboardingStepViewedSchema = lazyZodSchema(() => object({
  step: onboardingStepSchema,
  value_kind: onboardingValueKindSchema,
  cohort: cohortSchema
}).strict());
var onboardingStepCompletedSchema = lazyZodSchema(() => object({
  step: onboardingStepSchema,
  value_kind: onboardingValueKindSchema,
  duration_ms: number2().int().nonnegative().optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict());
var onboardingStepSkippedSchema = lazyZodSchema(() => object({
  step: onboardingStepSchema,
  value_kind: onboardingValueKindSchema,
  duration_ms: number2().int().nonnegative().optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict());
function validateOnboardingTourOutcome(props, ctx) {
  if (props.outcome !== "skipped_intro") {
    return;
  }
  for (const key of [
    "tour_dwell_ms",
    "furthest_step",
    "visited_workflow_count",
    "visited_substep_count",
    "completed_workflow_count",
    "completed_substep_count"
  ]) {
    if (props[key] !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is only valid after the inline tour starts`
      });
    }
  }
}
var onboardingTourOutcomeEventSchema = lazyZodSchema(() => object({
  outcome: onboardingTourOutcomeSchema,
  intro_duration_ms: number2().int().min(0).max(FEATURE_WALL_MAX_DWELL_MS).optional(),
  tour_dwell_ms: number2().int().min(0).max(FEATURE_WALL_MAX_DWELL_MS).optional(),
  furthest_step: featureWallTourDepthStepSchema.optional(),
  visited_workflow_count: number2().int().min(0).max(5).optional(),
  visited_substep_count: number2().int().min(0).max(9).optional(),
  completed_workflow_count: number2().int().min(0).max(5).optional(),
  completed_substep_count: number2().int().min(0).max(9).optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict().superRefine(validateOnboardingTourOutcome));
var onboardingStep4PathClickedSchema = lazyZodSchema(() => object({ path: onboardingPathSchema, cohort: cohortSchema }).strict());
var onboardingStep4PathFailedSchema = lazyZodSchema(() => object({
  path: onboardingPathSchema,
  reason: onboardingFailureReasonSchema,
  cohort: cohortSchema
}).strict());
var onboardingTaskSourcesSnapshotSchema = lazyZodSchema(() => object({
  github_status: onboardingTaskSourcesGithubStatusSchema,
  linear_status: onboardingTaskSourcesLinearStatusSchema,
  exit_action: onboardingTaskSourcesExitActionSchema,
  duration_ms: number2().int().nonnegative().optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict());
var onboardingWindowsTerminalSnapshotSchema = lazyZodSchema(() => object({
  default_shell: onboardingWindowsTerminalShellSchema,
  right_click_behavior: onboardingWindowsTerminalRightClickSchema,
  exit_action: onboardingWindowsTerminalExitActionSchema,
  duration_ms: number2().int().nonnegative().optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict());
var onboardingCompletedSchema = lazyZodSchema(() => object({
  path: onboardingPathSchema.or(literal("workspace")),
  total_duration_ms: number2().int().nonnegative(),
  cohort: cohortSchema
}).strict());
var onboardingDismissedSchema = lazyZodSchema(() => object({
  last_step: onboardingStepSchema,
  duration_ms: number2().int().nonnegative().optional(),
  advanced_via: advancedViaSchema,
  cohort: cohortSchema
}).strict());
var activationChecklistItemCompletedSchema = lazyZodSchema(() => object({
  item: onboardingChecklistItemSchema,
  time_since_completed_ms: number2().int().nonnegative()
}).strict());
var pathSourceSchema = lazyZodSchema(() => _enum(["shell_hydrate", "sync_seed_only"]));
var pathFailureReasonSchema = lazyZodSchema(() => _enum(["none", "no_shell", "timeout", "spawn_error", "empty_path"]));
var onboardingAgentPickedSchema = lazyZodSchema(() => object({
  agent_kind: agentKindSchema,
  on_path: boolean2(),
  detected_count: number2().int().nonnegative(),
  detection_state: _enum(["complete", "pending"]),
  from_collapsed_section: boolean2(),
  path_source: pathSourceSchema.optional(),
  path_failure_reason: pathFailureReasonSchema.optional(),
  cohort: cohortSchema
}).strict());
var ghosttyDiscoveryStateSchema = lazyZodSchema(() => _enum(["found", "absent", "imported"]));
var onboardingGhosttyDiscoveredSchema = lazyZodSchema(() => object({
  state: ghosttyDiscoveryStateSchema,
  field_group_count_bucket: _enum(["0", "1-3", "4-7", "8+"]),
  cohort: cohortSchema
}).strict());
var onboardingGhosttyImportClickedSchema = lazyZodSchema(() => object({ cohort: cohortSchema }).strict());
var onboardingGhosttyImportFailedSchema = lazyZodSchema(() => object({
  reason: _enum(["no_config", "empty_diff", "unknown"]),
  cohort: cohortSchema
}).strict());
var onboardingFeatureSetupToggledSchema = lazyZodSchema(() => object({
  feature: onboardingFeatureSetupFeatureSchema,
  selected: boolean2(),
  cohort: cohortSchema
}).strict());
var onboardingFeatureSetupRunSchema = lazyZodSchema(() => object({
  ...onboardingFeatureSetupSelectionSchema,
  cli_touched: boolean2(),
  skill_install_result: _enum([
    "installed",
    "needs_attention",
    "update_server",
    "connect_host",
    "failed"
  ]),
  computer_use_permissions_opened: boolean2(),
  warning_count: number2().int().nonnegative(),
  cohort: cohortSchema
}).refine(hasMatchingOnboardingFeatureSetupSelectedCount, onboardingFeatureSetupSelectedCountRefinement).strict());
var onboardingFeatureSetupTerminalOpenedSchema = lazyZodSchema(() => object({ ...onboardingFeatureSetupSelectionSchema, cohort: cohortSchema }).refine(hasMatchingOnboardingFeatureSetupSelectedCount, onboardingFeatureSetupSelectedCountRefinement).strict());
var onboardingFeatureSetupTerminalInteractedSchema = lazyZodSchema(() => object({
  ...onboardingFeatureSetupSelectionSchema,
  method: _enum(["keyboard", "pointer"]),
  cohort: cohortSchema
}).refine(hasMatchingOnboardingFeatureSetupSelectedCount, onboardingFeatureSetupSelectedCountRefinement).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/nested-repo-telemetry.ts
var NESTED_REPO_TELEMETRY_MAX_REPO_COUNT = 500;
var NESTED_REPO_TELEMETRY_SURFACES = ["onboarding", "sidebar"];
var NESTED_REPO_TELEMETRY_RUNTIME_KINDS = ["local", "runtime", "ssh"];
var NESTED_REPO_SCAN_RESULTS = [
  "review_shown",
  "git_repo",
  "no_nested_repos",
  "scan_failed"
];
var NESTED_REPO_IMPORT_ACTIONS = [
  "import_project",
  "import_group",
  "import_separate",
  "open_as_folder",
  "back"
];
var NESTED_REPO_IMPORT_OUTCOMES = ["success", "partial_failure", "failed"];
var NESTED_REPO_COUNT_BUCKETS = ["0", "1", "2-3", "4-7", "8-15", "16+"];
function capNestedRepoTelemetryCount(count) {
  if (!Number.isFinite(count)) {
    return 0;
  }
  return Math.max(0, Math.min(NESTED_REPO_TELEMETRY_MAX_REPO_COUNT, Math.floor(count)));
}
function bucketNestedRepoTelemetryCount(count) {
  const capped = capNestedRepoTelemetryCount(count);
  if (capped === 0) {
    return "0";
  }
  if (capped === 1) {
    return "1";
  }
  if (capped <= 3) {
    return "2-3";
  }
  if (capped <= 7) {
    return "4-7";
  }
  if (capped <= 15) {
    return "8-15";
  }
  return "16+";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-repository-event-schemas.ts
var existingWorkspaceCountSchema = lazyZodSchema(() => number2().int().min(1).max(50));
var addRepoExistingWorkspaceContextSchema = {
  source: addRepoExistingWorkspaceSourceSchema,
  existing_workspace_count: existingWorkspaceCountSchema,
  existing_linked_workspace_count: number2().int().min(0).max(50)
};
var addRepoSetupStepActionEventSchema = lazyZodSchema(() => object({
  action: addRepoSetupStepActionSchema,
  source: addRepoExistingWorkspaceSourceSchema.optional(),
  existing_workspace_count: existingWorkspaceCountSchema.optional(),
  existing_linked_workspace_count: number2().int().min(0).max(50).optional(),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var addRepoExistingWorkspacesDetectedSchema = lazyZodSchema(() => object({
  ...addRepoExistingWorkspaceContextSchema,
  main_workspace_count: number2().int().min(0).max(50),
  branch_named_workspace_count: number2().int().min(0).max(50),
  detached_workspace_count: number2().int().min(0).max(50),
  custom_named_workspace_count: number2().int().min(0).max(50),
  sparse_workspace_count: number2().int().min(0).max(50),
  nth_repo_added: nthRepoAddedSchema
}).strict());
var addRepoDefaultCheckoutHandoffSchema = lazyZodSchema(() => object({
  source: addRepoDefaultCheckoutHandoffSourceSchema,
  result: addRepoDefaultCheckoutHandoffResultSchema,
  reason: addRepoDefaultCheckoutHandoffReasonSchema,
  nth_repo_added: nthRepoAddedSchema
}).strict());
var workspaceCreateFailedSchema = lazyZodSchema(() => object({
  source: workspaceSourceSchema,
  error_class: workspaceCreateErrorClassSchema,
  nth_repo_added: nthRepoAddedSchema,
  ...workspaceCreateFailedProperties
}).strict());
var setupScriptPromptModeSchema = lazyZodSchema(() => _enum(["import_available", "configure_needed"]));
var setupScriptCountBucketSchema = lazyZodSchema(() => _enum(["0", "1", "2-3", "4+"]));
var setupScriptPromptContextSchema = {
  mode: setupScriptPromptModeSchema,
  provider: setupScriptImportProviderSchema.optional(),
  file_count_bucket: setupScriptCountBucketSchema,
  unsupported_field_count_bucket: setupScriptCountBucketSchema,
  has_shared_hooks: boolean2(),
  nth_repo_added: nthRepoAddedSchema
};
function validateSetupScriptPromptProvider(props, ctx) {
  if (props.mode === "import_available" && props.provider === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["provider"],
      message: "provider is required when a setup candidate is available"
    });
  }
  if (props.mode === "configure_needed" && props.provider !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["provider"],
      message: "provider is only valid when a setup candidate is available"
    });
  }
}
var setupScriptPromptShownSchema = lazyZodSchema(() => object(setupScriptPromptContextSchema).strict().superRefine(validateSetupScriptPromptProvider));
var setupScriptDetectedSaveActions = [
  "save_detected_setup_clicked",
  "save_detected_setup_completed",
  "save_detected_setup_failed"
];
function isSetupScriptDetectedSaveAction(action) {
  return setupScriptDetectedSaveActions.includes(action);
}
function validateSetupScriptPromptAction(props, ctx) {
  validateSetupScriptPromptProvider(props, ctx);
  const isDetectedSave = isSetupScriptDetectedSaveAction(props.action);
  if (isDetectedSave && props.provider !== "package-manager") {
    ctx.addIssue({
      code: "custom",
      path: ["provider"],
      message: "detected setup save actions require the package-manager provider"
    });
  }
  if (isDetectedSave && props.edited_before_save === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["edited_before_save"],
      message: "edited_before_save is required for detected setup save actions"
    });
  }
  if (!isDetectedSave && props.edited_before_save !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["edited_before_save"],
      message: "edited_before_save is only valid for detected setup save actions"
    });
  }
}
var setupScriptPromptActionSchema = lazyZodSchema(() => object({
  ...setupScriptPromptContextSchema,
  action: _enum([
    "import_completed",
    "import_failed",
    "configure_clicked",
    "dismissed",
    ...setupScriptDetectedSaveActions
  ]),
  edited_before_save: boolean2().optional()
}).strict().superRefine(validateSetupScriptPromptAction));
var nestedRepoTelemetrySurfaceSchema = lazyZodSchema(() => _enum(NESTED_REPO_TELEMETRY_SURFACES));
var nestedRepoTelemetryRuntimeKindSchema = lazyZodSchema(() => _enum(NESTED_REPO_TELEMETRY_RUNTIME_KINDS));
var nestedRepoCountSchema = lazyZodSchema(() => number2().int().min(0).max(NESTED_REPO_TELEMETRY_MAX_REPO_COUNT));
var nestedRepoCountBucketSchema = lazyZodSchema(() => _enum(NESTED_REPO_COUNT_BUCKETS));
var nestedRepoScanResultSchema = lazyZodSchema(() => _enum(NESTED_REPO_SCAN_RESULTS));
var nestedRepoImportActionSchema = lazyZodSchema(() => _enum(NESTED_REPO_IMPORT_ACTIONS));
var nestedRepoImportOutcomeSchema = lazyZodSchema(() => _enum(NESTED_REPO_IMPORT_OUTCOMES));
var nestedRepoScanPathKindSchema = lazyZodSchema(() => _enum(["git_repo", "non_git_folder"]));
var nestedRepoImportModeSchema = lazyZodSchema(() => _enum(["project", "group", "separate"]));
var nestedRepoAttemptIdSchema = lazyZodSchema(() => string2().uuid());
function validateNestedRepoCountBucket(props, countKey, bucketKey, ctx) {
  const count = props[countKey];
  const bucket = props[bucketKey];
  if (typeof count !== "number" || typeof bucket !== "string") {
    return;
  }
  if (bucketNestedRepoTelemetryCount(count) !== bucket) {
    ctx.addIssue({
      code: "custom",
      path: [bucketKey],
      message: `${bucketKey} must match ${countKey}`
    });
  }
}
function validateNestedRepoCountBuckets(props, ctx) {
  validateNestedRepoCountBucket(props, "found_count", "found_count_bucket", ctx);
  validateNestedRepoCountBucket(props, "selected_count", "selected_count_bucket", ctx);
  validateNestedRepoCountBucket(props, "imported_count", "imported_count_bucket", ctx);
  validateNestedRepoCountBucket(props, "already_known_count", "already_known_count_bucket", ctx);
  validateNestedRepoCountBucket(props, "failed_count", "failed_count_bucket", ctx);
}
var nestedRepoTelemetryBaseSchema = {
  attempt_id: nestedRepoAttemptIdSchema,
  surface: nestedRepoTelemetrySurfaceSchema,
  runtime_kind: nestedRepoTelemetryRuntimeKindSchema,
  nth_repo_added: nthRepoAddedSchema
};
var addRepoNestedScanResultSchema = lazyZodSchema(() => object({
  ...nestedRepoTelemetryBaseSchema,
  result: nestedRepoScanResultSchema,
  selected_path_kind: nestedRepoScanPathKindSchema.optional(),
  found_count: nestedRepoCountSchema,
  found_count_bucket: nestedRepoCountBucketSchema,
  truncated: boolean2(),
  timed_out: boolean2()
}).strict().superRefine(validateNestedRepoCountBuckets));
var addRepoNestedImportActionSchema = lazyZodSchema(() => object({
  ...nestedRepoTelemetryBaseSchema,
  action: nestedRepoImportActionSchema,
  found_count: nestedRepoCountSchema,
  found_count_bucket: nestedRepoCountBucketSchema,
  selected_count: nestedRepoCountSchema,
  selected_count_bucket: nestedRepoCountBucketSchema,
  all_selected: boolean2()
}).strict().superRefine(validateNestedRepoCountBuckets));
var addRepoNestedImportResultSchema = lazyZodSchema(() => object({
  ...nestedRepoTelemetryBaseSchema,
  mode: nestedRepoImportModeSchema,
  outcome: nestedRepoImportOutcomeSchema,
  found_count: nestedRepoCountSchema,
  found_count_bucket: nestedRepoCountBucketSchema,
  selected_count: nestedRepoCountSchema,
  selected_count_bucket: nestedRepoCountBucketSchema,
  imported_count: nestedRepoCountSchema,
  imported_count_bucket: nestedRepoCountBucketSchema,
  already_known_count: nestedRepoCountSchema,
  already_known_count_bucket: nestedRepoCountBucketSchema,
  failed_count: nestedRepoCountSchema,
  failed_count_bucket: nestedRepoCountBucketSchema,
  all_selected: boolean2()
}).strict().superRefine(validateNestedRepoCountBuckets));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/plugins/installation/plugin-id-format.ts
var PLUGIN_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var DANGEROUS_PLUGIN_NAMES = new Set(["__proto__", "prototype", "constructor"]);
var PLUGIN_ID_MAX_LENGTH = 64;
function isSafePluginId(id) {
  return typeof id === "string" && id.length <= PLUGIN_ID_MAX_LENGTH && PLUGIN_ID_RE.test(id) && !DANGEROUS_PLUGIN_NAMES.has(id);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/plugins/frames/plugin-tab-key.ts
function isQualifiedPluginKey(value) {
  const parts = value.split(".");
  if (parts.length !== 2) {
    return false;
  }
  return isSafePluginId(parts[0]) && isSafePluginId(parts[1]);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-plugin-event-schemas.ts
var PLUGIN_TELEMETRY_CATALOGS = ["official", "community"];
var PLUGIN_INSTALL_KINDS = ["install", "update", "reinstall"];
var PLUGIN_INSTALL_TRIGGERS = ["catalog", "deep_link", "auto_update"];
var pluginKeySchema = lazyZodSchema(() => string2().max(129).refine(isQualifiedPluginKey));
var pluginInstalledSchema = lazyZodSchema(() => object({
  plugin_key: pluginKeySchema,
  version: string2().max(64).regex(/^[0-9A-Za-z.+-]+$/),
  catalog: _enum(PLUGIN_TELEMETRY_CATALOGS),
  kind: _enum(PLUGIN_INSTALL_KINDS),
  trigger: _enum(PLUGIN_INSTALL_TRIGGERS)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/browser/extensions/browser-extensions-banner.ts
var browserExtensionsBannerSchema = lazyZodSchema(() => _enum(["none", "plain_bring", "colored_bring", "plain_everyday", "colored_everyday"]));
var browserExtensionsBannerAssignmentSchema = lazyZodSchema(() => object({
  banner: browserExtensionsBannerSchema,
  assignedAt: number2().int().positive(),
  hadExtensions: boolean2(),
  reported: boolean2().optional()
}));
var BROWSER_EXTENSIONS_WEB_STORE_SOURCES = ["banner", "toolbar_menu", "settings"];
var browserExtensionsEventSchemas = {
  browser_extensions_banner_assigned: lazyZodSchema(() => object({ banner: browserExtensionsBannerSchema, had_extensions: boolean2() }).strict()),
  browser_extensions_banner_action: lazyZodSchema(() => object({ action: _enum(["open_web_store", "got_it", "close"]) }).strict()),
  browser_extensions_web_store_opened: lazyZodSchema(() => object({ source: _enum(BROWSER_EXTENSIONS_WEB_STORE_SOURCES) }).strict()),
  browser_extension_installed: lazyZodSchema(() => object({ source: _enum(["web_store", "unpacked"]) }).strict()),
  browser_extension_used: lazyZodSchema(() => object({}).strict())
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-protected-milestone-schemas.ts
var milestoneInstallCohortSchema = lazyZodSchema(() => _enum(["fresh", "existing"]));
var firstAgentInteractionSourceSchema = lazyZodSchema(() => _enum(["orca_send", "native_chat", "mobile_chat", "unattributed_prompt"]));
var meaningfulActivityTriggerSchema = lazyZodSchema(() => _enum([
  "agent_started",
  "orca_send",
  "native_chat",
  "mobile_chat",
  "workspace_created",
  "terminal_input"
]));
var firstAgentInteractionSchema = lazyZodSchema(() => object({
  source: firstAgentInteractionSourceSchema,
  agent_kind: agentKindSchema,
  install_cohort: milestoneInstallCohortSchema
}).strict());
var meaningfulActivityDaySchema = lazyZodSchema(() => object({
  trigger: meaningfulActivityTriggerSchema,
  install_cohort: milestoneInstallCohortSchema
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-ssh-runtime-event-schemas.ts
var GLIBC_MINORS = [
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30",
  "31",
  "32",
  "33",
  "34",
  "35",
  "36",
  "37",
  "38",
  "39",
  "40",
  "41",
  "42"
];
var SSH_RUNTIME_GLIBC_MINOR_VALUES = [
  "none",
  "below_17",
  ...GLIBC_MINORS,
  "above_42"
];
var HOST_NODE_MAJORS = [
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30"
];
var SSH_RUNTIME_HOST_NODE_MAJOR_VALUES = [...HOST_NODE_MAJORS, "above_30"];
var SSH_RUNTIME_REFUSAL_VALUES = [
  "none",
  "noexec",
  "missing_lib",
  "libc_floor",
  "illegal_instruction",
  "wrong_libc",
  "security_software",
  "windows_host_unsupported",
  "target_unresolved",
  "artifacts_unavailable",
  "runtime_unavailable",
  "host_node_missing",
  "install_failed"
];
var SSH_RUNTIME_DURATION_BUCKETS = ["lt_5s", "5s_15s", "15s_60s", "gte_60s"];
var SSH_RUNTIME_OUTCOME_VALUES = ["resolved", "unverifiable", "failed"];
var sshRemoteRuntimeResolvedSchema = lazyZodSchema(() => object({
  rung: _enum(["a", "b", "c", "d", "legacy"]),
  host_os: _enum(["linux", "darwin", "win32"]),
  host_arch: _enum(["x64", "arm64"]),
  host_libc: _enum(["glibc", "musl", "none", "unknown"]),
  glibc_minor: _enum(SSH_RUNTIME_GLIBC_MINOR_VALUES),
  first_refusal: _enum(SSH_RUNTIME_REFUSAL_VALUES),
  self_test: _enum(["passed", "refused", "failed", "unverifiable", "not_run"]),
  runtime_transfer: _enum(["uploaded", "cached", "none"]),
  host_node_major: _enum(SSH_RUNTIME_HOST_NODE_MAJOR_VALUES).optional(),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS),
  outcome: _enum(SSH_RUNTIME_OUTCOME_VALUES)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-wsl-usage-event-schemas.ts
var WSL_USAGE_COUNT_BUCKETS = ["0", "1", "2-5", "6-20", "21+"];
var countBucketSchema = lazyZodSchema(() => _enum(WSL_USAGE_COUNT_BUCKETS));
var wslUsageSnapshotSchema = lazyZodSchema(() => object({
  wsl_installed: boolean2(),
  wsl_version: string2().regex(/^\d{1,3}\.\d{1,3}$/).optional(),
  distro_registry_readable: boolean2(),
  distros_installed: countBucketSchema,
  distros_running: countBucketSchema.optional(),
  distros_wsl1: countBucketSchema,
  distros_wsl2: countBucketSchema,
  projects_wsl_total: countBucketSchema,
  projects_wsl_distro_fs: countBucketSchema,
  projects_wsl_windows_drive: countBucketSchema,
  projects_wsl_windows_drive_wsl_worktrees: countBucketSchema.optional(),
  projects_wsl_git: countBucketSchema,
  projects_wsl_folder: countBucketSchema,
  project_distros_used: countBucketSchema,
  wsl_hosts_gate_open: boolean2(),
  wsl_hosts_gate_state: _enum(["open", "serve-only", "closed"]).optional(),
  wsl_hosts_policy: _enum(["allow", "block", "missing"]).optional(),
  wsl_hosts_moved_projects: _enum(["keep", "bring-back"]).optional(),
  wsl_move_auto_move: _enum(["off", "on", "rollout_in", "rollout_out"]).optional(),
  bridge_projects: countBucketSchema.optional(),
  bridge_projects_moved: countBucketSchema.optional(),
  bridge_projects_wsl1: countBucketSchema.optional(),
  bridge_projects_wsl2: countBucketSchema.optional(),
  bridge_projects_move_none: countBucketSchema.optional(),
  bridge_projects_move_in_progress: countBucketSchema.optional(),
  bridge_projects_move_parked: countBucketSchema.optional(),
  bridge_projects_move_declined: countBucketSchema.optional(),
  bridge_projects_move_failed: countBucketSchema.optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-worktree-card-event-schemas.ts
var worktreeCardStyleSchema = lazyZodSchema(() => _enum(["classic", "new", "v1", "v2"]));
var worktreeCardsIntroFromStyleSchema = lazyZodSchema(() => _enum(["classic", "v1", "v2"]));
var worktreeCardsIntroActionSchema = lazyZodSchema(() => object({
  action: _enum(["shown", "flipped", "kept", "dismissed"]),
  switch_position: worktreeCardStyleSchema,
  from_style: worktreeCardsIntroFromStyleSchema
}).strict());
var worktreeCardStyleChangedSchema = lazyZodSchema(() => object({
  style: worktreeCardStyleSchema,
  source: _enum(["intro_note", "options_menu", "settings"])
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-app-rail-event-schemas.ts
var APP_RAIL_WIDTH_BUCKETS = [
  "lt_1280",
  "1280_1439",
  "1440_1679",
  "1680_1919",
  "1920_2559",
  "gte_2560"
];
var widthBucketSchema = lazyZodSchema(() => _enum(APP_RAIL_WIDTH_BUCKETS));
var appRailAutoHideToggledSchema = lazyZodSchema(() => object({
  auto_hide: boolean2(),
  source: _enum(["hide_handle", "customize_menu"]),
  window_width_bucket: widthBucketSchema,
  screen_width_bucket: widthBucketSchema,
  sample_rate: literal(0.2)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-ssh-host-server-event-schemas.ts
var SSH_HOST_SERVER_OUTCOME_VALUES = ["managed", "deployed", "converted", "relay"];
var UNAVAILABLE_REASONS = [
  "ssh_tunnel_unavailable",
  "unsupported_host",
  "artifacts_unavailable",
  "libc_unidentified",
  "runtime_self_test",
  "runtime_noexec",
  "windows_build_unsupported",
  "windows_no_extractor",
  "security_software",
  "native_preflight"
];
var SSH_HOST_SERVER_REASON_VALUES = [
  "connected",
  "updated",
  "update_deferred",
  "update_failed",
  "update_host_newer",
  "update_rolled_back",
  "update_check_failed",
  "deployed",
  "converted",
  "source_changed",
  "relay_terminals_live",
  "relay_terminals_unverifiable",
  ...UNAVAILABLE_REASONS,
  "refused",
  "deferred",
  "failed",
  "other"
];
var SSH_HOST_SERVER_REFUSAL_VALUES = [
  "none",
  "already_managed",
  "terminals",
  "target_not_found",
  "in_progress",
  "direct_ssh_connected",
  "preflight_blocked",
  "owned_by_deploy",
  "fenced_unverifiable",
  "stale_journal",
  "other"
];
var SSH_HOST_SERVER_FAILURE_VALUES = [
  ...UNAVAILABLE_REASONS,
  "activation_recovery_required",
  "candidate_preflight_failed",
  "candidate_preflight_unanswered",
  "candidate_launch_failed",
  "incumbent_identity_unverifiable",
  "outgoing_stop_incomplete",
  "activation_build_mismatch",
  "activation_daemon_absent",
  "activation_daemon_degraded",
  "activation_no_health",
  "activation_no_persistent_terminals",
  "activation_no_readiness",
  "activation_not_listening",
  "activation_pty_self_test_failed",
  "update_daemon_protocol_unverifiable",
  "update_ends_in_process_terminals",
  "update_strands_live_terminals",
  "update_terminal_census_unavailable",
  "update_terminals_running",
  "windows_launch_refused",
  "windows_command_line_unsafe",
  "other"
];
var createHostFields = () => ({
  host_os: _enum(["linux", "darwin", "win32", "unknown"]),
  host_arch: _enum(["x64", "arm64", "unknown"]),
  host_libc: _enum(["glibc", "musl", "none", "unknown"])
});
var SSH_HOST_SERVER_TRANSPORT_VALUES = [
  "tcp_forward",
  "stdio_bridge",
  "none",
  "unknown"
];
var SSH_HOST_SERVER_MOVE_OUTCOME_VALUES = [
  "offered",
  "moved",
  "stayed",
  "refused_live",
  "refused_unverifiable",
  "failed"
];
var sshHostServerDecidedSchema = lazyZodSchema(() => object({
  outcome: _enum(SSH_HOST_SERVER_OUTCOME_VALUES),
  transport: _enum(SSH_HOST_SERVER_TRANSPORT_VALUES),
  reason: _enum(SSH_HOST_SERVER_REASON_VALUES),
  refusal: _enum(SSH_HOST_SERVER_REFUSAL_VALUES),
  recorded: boolean2(),
  ...createHostFields(),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS)
}).strict());
var sshHostServerConversionSchema = lazyZodSchema(() => object({
  phase: _enum(["started", "committed", "failed"]),
  failure: _enum(["none", "deferred", "refused", "error"]),
  refusal: _enum(SSH_HOST_SERVER_REFUSAL_VALUES),
  failure_code: _enum(["none", ...SSH_HOST_SERVER_FAILURE_VALUES]),
  ...createHostFields(),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS)
}).strict());
var sshHostServerDeployFailedSchema = lazyZodSchema(() => object({
  context: _enum(["deploy", "conversion"]),
  failure: _enum(["deferred", "error"]),
  failure_code: _enum(SSH_HOST_SERVER_FAILURE_VALUES),
  ...createHostFields(),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS)
}).strict());
var sshHostServerMoveSchema = lazyZodSchema(() => object({
  outcome: _enum(SSH_HOST_SERVER_MOVE_OUTCOME_VALUES),
  ...createHostFields()
}).strict());
var SSH_HOST_SERVER_LEGACY_RELAY_BRIDGE_TERMINAL_VALUES = [
  "none",
  "1",
  "2_4",
  "5_9",
  "10_plus"
];
var sshHostServerLegacyRelayBridgeSchema = lazyZodSchema(() => object({
  phase: _enum(["connected", "terminal_exited", "active"]),
  terminals: _enum(SSH_HOST_SERVER_LEGACY_RELAY_BRIDGE_TERMINAL_VALUES),
  ...createHostFields()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/schemas/telemetry-wsl-move-event-schemas.ts
var WSL_MOVE_REFUSAL_VALUES = [
  "none",
  "unavailable",
  "already_running",
  "undo_running",
  "already_in_flight",
  "nothing_new",
  "host_unavailable",
  "host_update_required",
  "terminals_blocked",
  "export_incomplete",
  "manifest_too_large",
  "pause_failed",
  "scope_changed",
  "cancelled",
  "finished_earlier_move",
  "other"
];
var WSL_MOVE_PHASE_VALUES = [
  "none",
  "before_stage",
  "destination_staged",
  "blobs_transferred",
  "destination_committed"
];
var WSL_MOVE_RESET_REASON_VALUES = [
  "none",
  "staged_claim_conflict",
  "repository_path_conflict",
  "host_unreachable",
  "distro_unregistered",
  "stage_rejected",
  "blob_rejected",
  "commit_rejected",
  "terminals_started",
  "exit_unverifiable",
  "other"
];
var WSL_MOVE_BYTES_BUCKETS = [
  "0",
  "lt_1mb",
  "1mb_10mb",
  "10mb_100mb",
  "gte_100mb"
];
var WSL_MOVE_INITIATOR_VALUES = ["auto", "user"];
var WSL_MOVE_RECORDED_INITIATOR_VALUES = [...WSL_MOVE_INITIATOR_VALUES, "unknown"];
var WSL_MOVE_AGE_BUCKETS = ["lt_1h", "1h_24h", "1d_7d", "7d_30d", "gte_30d"];
var wslMoveSchema = lazyZodSchema(() => object({
  outcome: _enum(["started", "finished", "reset", "refused", "waiting_for_host"]),
  refusal: _enum(WSL_MOVE_REFUSAL_VALUES),
  phase: _enum(WSL_MOVE_PHASE_VALUES),
  reset_reason: _enum(WSL_MOVE_RESET_REASON_VALUES),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS),
  bytes_bucket: _enum(WSL_MOVE_BYTES_BUCKETS),
  initiator: _enum(WSL_MOVE_INITIATOR_VALUES).optional()
}).strict());
var WSL_MOVE_ORCHESTRATOR_TRIGGER_VALUES = [
  "connect",
  "project_opened",
  "startup",
  "user",
  "timer"
];
var WSL_MOVE_ORCHESTRATOR_TRANSITION_VALUES = [
  "idle",
  "pending",
  "deferred",
  "started",
  "waiting_for_host",
  "backoff",
  "parked",
  "done",
  "distro_gone",
  "restore_offered",
  "distro_replaced"
];
var WSL_MOVE_ORCHESTRATOR_PARK_REASON_VALUES = [
  "none",
  "export_incomplete",
  "manifest_too_large",
  "host_update_required",
  "attempts_exhausted",
  "not_now",
  "declined",
  "removal_pending",
  "stuck",
  "finish_pending"
];
var WSL_MOVE_ORCHESTRATOR_ATTEMPT_BUCKETS = ["0", "1", "2_3", "gte_4"];
var wslMoveOrchestratorSchema = lazyZodSchema(() => object({
  trigger: _enum(WSL_MOVE_ORCHESTRATOR_TRIGGER_VALUES),
  transition: _enum(WSL_MOVE_ORCHESTRATOR_TRANSITION_VALUES),
  refusal: _enum(WSL_MOVE_REFUSAL_VALUES),
  reset_reason: _enum(WSL_MOVE_RESET_REASON_VALUES),
  park_reason: _enum(WSL_MOVE_ORCHESTRATOR_PARK_REASON_VALUES),
  attempt_bucket: _enum(WSL_MOVE_ORCHESTRATOR_ATTEMPT_BUCKETS)
}).strict());
var WSL_MOVE_UNDO_OUTCOME_VALUES = [
  "released",
  "not_moved",
  "superseded",
  "move_running",
  "host_still_running",
  "host_unreachable",
  "unsaved_files",
  "failed",
  "threw",
  "other"
];
var wslMoveUndoSchema = lazyZodSchema(() => object({
  outcome: _enum(WSL_MOVE_UNDO_OUTCOME_VALUES),
  duration_bucket: _enum(SSH_RUNTIME_DURATION_BUCKETS),
  initiator: _enum(WSL_MOVE_RECORDED_INITIATOR_VALUES).optional(),
  since_move_bucket: _enum(["none", ...WSL_MOVE_AGE_BUCKETS]).optional(),
  undo_kind: _enum(["use_here", "restore"]).optional()
}).strict());
var wslMoveHostHealthSchema = lazyZodSchema(() => object({
  outcome: _enum(["connected", "failed"]),
  since_move_bucket: _enum(["lt_1h", "1h_24h", "1d_7d"]),
  initiator: _enum(WSL_MOVE_RECORDED_INITIATOR_VALUES)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/telemetry-event-registry.ts
var eventSchemas = {
  agent_dashboard_active: agentDashboardActiveSchema,
  agent_dashboard_enabled: agentDashboardEnabledSchema,
  agent_dashboard_opened: agentDashboardOpenedSchema,
  app_opened: appOpenedSchema,
  app_starred_orca: appStarredOrcaSchema,
  star_nag_outcome: starNagOutcomeEventSchema,
  feature_interaction_usage_bucket_reached: featureInteractionUsageBucketReachedSchema,
  first_agent_interaction: firstAgentInteractionSchema,
  meaningful_activity_day: meaningfulActivityDaySchema,
  repo_added: repoAddedSchema,
  add_repo_setup_step_action: addRepoSetupStepActionEventSchema,
  add_repo_existing_workspaces_detected: addRepoExistingWorkspacesDetectedSchema,
  add_repo_default_checkout_handoff: addRepoDefaultCheckoutHandoffSchema,
  add_repo_nested_scan_result: addRepoNestedScanResultSchema,
  add_repo_nested_import_action: addRepoNestedImportActionSchema,
  add_repo_nested_import_result: addRepoNestedImportResultSchema,
  workspace_created: workspaceCreatedSchema,
  workspace_create_failed: workspaceCreateFailedSchema,
  workspace_create_more: workspaceCreateMoreSchema,
  setup_script_prompt_shown: setupScriptPromptShownSchema,
  setup_script_prompt_action: setupScriptPromptActionSchema,
  agent_token_usage_daily: agentTokenUsageDailySchema,
  agent_started: agentStartedSchema,
  agent_prompt_sent: agentPromptSentSchema,
  agent_error: agentErrorSchema,
  agent_hook_install_failed: agentHookInstallFailedSchema,
  agent_hook_unattributed: agentHookUnattributedSchema,
  agent_hook_transport_blocked: agentHookTransportBlockedSchema,
  daemon_start_failed: daemonStartFailedSchema,
  rust_native_daemon_launch: rustNativeDaemonLaunchSchema,
  bun_aot_runtime_lifecycle: bunAotRuntimeLifecycleSchema,
  bun_aot_runtime_health: bunAotRuntimeHealthSchema,
  main_thread_hang_detected: mainThreadHangDetectedSchema,
  daemon_lifecycle: daemonLifecycleSchema,
  daemon_adopted: daemonAdoptedSchema,
  daemon_async_io_health: daemonAsyncIoHealthSchema,
  daemon_pty_cwd_denied: daemonPtyCwdVerdictSchema,
  daemon_pty_cwd_readable: daemonPtyCwdVerdictSchema,
  daemon_pty_cwd_denial_capture: daemonPtyCwdDenialCaptureSchema,
  daemon_folder_access_notice: daemonFolderAccessNoticeSchema,
  daemon_audit_eligibility: daemonAuditEligibilitySchema,
  runtime_rpc_start_failed: runtimeRpcStartFailedSchema,
  remote_outbound_budget_close: remoteOutboundBudgetCloseSchema,
  profile_state_authority_selected: profileStateAuthoritySelectedSchema,
  codex_trust_grant: codexTrustGrantSchema,
  codex_server_launched: codexServerLaunchedSchema,
  codex_shared_server_problem: codexSharedServerProblemSchema,
  settings_changed: settingsChangedSchema,
  worktree_card_style_changed: worktreeCardStyleChangedSchema,
  worktree_cards_intro_action: worktreeCardsIntroActionSchema,
  app_rail_auto_hide_toggled: appRailAutoHideToggledSchema,
  native_chat_toggled: nativeChatToggledSchema,
  native_chat_message_sent: nativeChatMessageSentSchema,
  native_chat_prompt_submitted: nativeChatMessageSentSchema,
  native_chat_picker_item_accepted: nativeChatPickerItemAcceptedSchema,
  native_chat_picker_accepts_daily: nativeChatPickerAcceptsDailySchema,
  mobile_session_opened: mobileSessionOpenedSchema,
  telemetry_opted_in: telemetryOptedInSchema,
  telemetry_opted_out: telemetryOptedOutSchema,
  orca_cli_feature_tip_shown: orcaCliFeatureTipShownSchema,
  orca_cli_feature_tip_setup_clicked: orcaCliFeatureTipSetupClickedSchema,
  orca_cli_feature_tip_setup_result: orcaCliFeatureTipSetupResultSchema,
  cmd_j_palette_feature_tip_shown: cmdJPaletteFeatureTipShownSchema,
  cmd_j_palette_feature_tip_acknowledged: cmdJPaletteFeatureTipAcknowledgedSchema,
  chat_ui_feature_tip_shown: chatUiFeatureTipShownSchema,
  chat_ui_feature_tip_action: chatUiFeatureTipActionSchema,
  chat_ui_feature_tip_exposure: chatUiFeatureTipExposureSchema,
  agent_default_surface_changed: agentDefaultSurfaceChangedSchema,
  feature_wall_opened: featureWallOpenedSchema,
  feature_wall_closed: featureWallClosedSchema,
  feature_wall_tile_focused: featureWallTileFocusedSchema,
  feature_wall_tile_clicked: featureWallTileClickedSchema,
  feature_wall_group_selected: featureWallGroupSelectedSchema,
  feature_wall_feature_selected: featureWallFeatureSelectedSchema,
  feature_wall_docs_clicked: featureWallDocsClickedSchema,
  onboarding_language_picker_opened: onboardingLanguagePickerOpenedSchema,
  onboarding_language_changed: onboardingLanguageChangedSchema,
  onboarding_language_requested: onboardingLanguageRequestedSchema,
  onboarding_started: onboardingStartedSchema,
  onboarding_step_viewed: onboardingStepViewedSchema,
  onboarding_step_completed: onboardingStepCompletedSchema,
  onboarding_step_skipped: onboardingStepSkippedSchema,
  onboarding_tour_outcome: onboardingTourOutcomeEventSchema,
  onboarding_step4_path_clicked: onboardingStep4PathClickedSchema,
  onboarding_step4_path_failed: onboardingStep4PathFailedSchema,
  onboarding_task_sources_snapshot: onboardingTaskSourcesSnapshotSchema,
  onboarding_windows_terminal_snapshot: onboardingWindowsTerminalSnapshotSchema,
  onboarding_completed: onboardingCompletedSchema,
  onboarding_dismissed: onboardingDismissedSchema,
  onboarding_agent_picked: onboardingAgentPickedSchema,
  onboarding_ghostty_discovered: onboardingGhosttyDiscoveredSchema,
  onboarding_ghostty_import_clicked: onboardingGhosttyImportClickedSchema,
  onboarding_ghostty_import_failed: onboardingGhosttyImportFailedSchema,
  onboarding_feature_setup_toggled: onboardingFeatureSetupToggledSchema,
  onboarding_feature_setup_run: onboardingFeatureSetupRunSchema,
  onboarding_feature_setup_terminal_opened: onboardingFeatureSetupTerminalOpenedSchema,
  onboarding_feature_setup_terminal_interacted: onboardingFeatureSetupTerminalInteractedSchema,
  activation_checklist_item_completed: activationChecklistItemCompletedSchema,
  contextual_tour_shown: contextualTourShownSchema,
  contextual_tour_outcome: contextualTourOutcomeSchema,
  setup_guide_opened: setupGuideOpenedSchema,
  setup_guide_closed: setupGuideClosedSchema,
  setup_guide_step_completed: setupGuideStepCompletedSchema,
  terminal_pane_split: terminalPaneSplitSchema,
  toast_action_over_modal: toastActionOverModalSchema,
  editor_external_change_conflict_shown: editorExternalChangeConflictShownSchema,
  editor_external_change_conflict_action: editorExternalChangeConflictActionSchema,
  ssh_remote_runtime_resolved: sshRemoteRuntimeResolvedSchema,
  ssh_host_server_decided: sshHostServerDecidedSchema,
  ssh_host_server_conversion: sshHostServerConversionSchema,
  ssh_host_server_deploy_failed: sshHostServerDeployFailedSchema,
  agent_share_failed: agentShareFailedSchema,
  ssh_host_server_move: sshHostServerMoveSchema,
  ssh_host_server_legacy_relay_bridge: sshHostServerLegacyRelayBridgeSchema,
  wsl_move: wslMoveSchema,
  wsl_move_orchestrator: wslMoveOrchestratorSchema,
  wsl_move_undo: wslMoveUndoSchema,
  wsl_move_host_health: wslMoveHostHealthSchema,
  wsl_usage_snapshot: wslUsageSnapshotSchema,
  codex_legacy_history_import: codexLegacyHistoryImportSchema,
  legacy_journal_retirement: legacyJournalRetirementSchema,
  chat_history_cleanup_run: chatHistoryCleanupRunSchema,
  deleted_chats_discard: deletedChatsDiscardSchema,
  plugin_installed: pluginInstalledSchema,
  codex_history_move_status: codexHistoryMoveStatusSchema,
  codex_history_copies_cleanup: codexHistoryCopiesCleanupSchema,
  automatic_account_switch_attempt: automaticAccountSwitchAttemptSchema,
  automatic_account_switch_continued: automaticAccountSwitchContinuedSchema,
  automatic_account_switch_limit_reached: automaticAccountSwitchLimitReachedSchema,
  automatic_account_switching_setting_changed: automaticAccountSwitchingSettingChangedSchema,
  ...browserExtensionsEventSchemas
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/event-sampling.ts
import { createHash as createHash2 } from "node:crypto";
var PROTECTED_MILESTONE_EVENTS = new Set([
  "first_agent_interaction",
  "meaningful_activity_day"
]);
function isProtectedMilestoneEvent(name) {
  return PROTECTED_MILESTONE_EVENTS.has(name);
}
var chatMessageSentDay = new Map;
function chatClient(props) {
  return props !== null && typeof props === "object" && "client" in props && props.client === "mobile" ? "mobile" : "desktop";
}
var utcDayNumber = (now) => Math.floor(now / 86400000);
var TENTH_SAMPLED_EVENTS = new Set([
  "profile_state_authority_selected",
  "wsl_usage_snapshot",
  "add_repo_nested_scan_result",
  "daemon_adopted",
  "daemon_pty_cwd_readable"
]);
var unattributedHookReasonsSeen = new Set;
function stringProp(props, key) {
  if (props === null || typeof props !== "object") {
    return;
  }
  const value = key === "fallback_reason" ? "fallback_reason" in props && props.fallback_reason : ("reason" in props) && props.reason;
  return typeof value === "string" ? value : undefined;
}
function isCreateMoreSampled(installId) {
  return installId !== undefined && createHash2("sha256").update(`workspace_create_more:${installId}`).digest().readUInt32BE(0) % 3 === 0;
}
function telemetryEventSampleRate(name, props, now, savedTelemetry) {
  if (name === "native_chat_message_sent") {
    const client = chatClient(props);
    let day = chatMessageSentDay.get(client);
    if (day === undefined) {
      day = savedTelemetry()?.chatMessageSentDays?.[client] ?? -1;
      chatMessageSentDay.set(client, day);
    }
    return day === utcDayNumber(now) ? 0.1 : 1;
  }
  if (name === "agent_prompt_sent" || name === "native_chat_prompt_submitted") {
    return 0.01;
  }
  if (name === "workspace_create_more") {
    return isCreateMoreSampled(savedTelemetry()?.installId) ? 1 : 0;
  }
  if (name === "daemon_audit_eligibility") {
    return 0.001;
  }
  if (TENTH_SAMPLED_EVENTS.has(name)) {
    return 0.1;
  }
  if (name === "codex_trust_grant") {
    return stringProp(props, "fallback_reason") === "retry-cached" ? 0.01 : 1;
  }
  if (name === "agent_hook_unattributed") {
    return unattributedHookReasonsSeen.has(stringProp(props, "reason") ?? "") ? 0 : 1;
  }
  return 1;
}
function noteTelemetryEventQueued(name, props, now, store) {
  if (name === "agent_hook_unattributed") {
    unattributedHookReasonsSeen.add(stringProp(props, "reason") ?? "");
    return;
  }
  if (name !== "native_chat_message_sent") {
    return;
  }
  const client = chatClient(props);
  const day = utcDayNumber(now);
  if (chatMessageSentDay.get(client) === day) {
    return;
  }
  chatMessageSentDay.set(client, day);
  const telemetry = store.getSettings().telemetry;
  if (!telemetry) {
    return;
  }
  try {
    store.updateSettings({
      telemetry: {
        ...telemetry,
        chatMessageSentDays: { ...telemetry.chatMessageSentDays, [client]: day }
      }
    });
  } catch (err) {
    console.warn("[telemetry] failed to persist chat sampling day", err);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/burst-cap.ts
var PER_EVENT_DEFAULT_CAPACITY = 30;
var PER_EVENT_AGENT_ERROR_CAPACITY = 20;
var WINDOW_MS = 60000;
var PER_SESSION_CEILING = 1000;
var perEventBuckets = new Map;
var perSessionCount = 0;
var perSessionWarned = false;
function hasTelemetrySessionBudget() {
  return perSessionCount < PER_SESSION_CEILING;
}
function capacityFor(name) {
  return name === "agent_error" ? PER_EVENT_AGENT_ERROR_CAPACITY : PER_EVENT_DEFAULT_CAPACITY;
}
function getOrCreateBucket(name, now) {
  let bucket = perEventBuckets.get(name);
  if (!bucket) {
    const capacity = capacityFor(name);
    bucket = { tokens: capacity, capacity, lastRefill: now, warned: false };
    perEventBuckets.set(name, bucket);
    return bucket;
  }
  const elapsed = now - bucket.lastRefill;
  if (elapsed > 0) {
    const refill = elapsed / WINDOW_MS * bucket.capacity;
    bucket.tokens = Math.min(bucket.capacity, bucket.tokens + refill);
    bucket.lastRefill = now;
  }
  return bucket;
}
function consumeBurstToken(name) {
  if (!Object.hasOwn(eventSchemas, name)) {
    return false;
  }
  const now = performance.now();
  const bucket = getOrCreateBucket(name, now);
  if (bucket.tokens < 1) {
    if (!bucket.warned) {
      bucket.warned = true;
      console.warn(`[telemetry] per-event burst cap hit for '${name}'; dropping further events`);
    }
    return false;
  }
  if (isProtectedMilestoneEvent(name)) {
    bucket.tokens -= 1;
    return true;
  }
  if (!hasTelemetrySessionBudget()) {
    if (!perSessionWarned) {
      perSessionWarned = true;
      console.warn(`[telemetry] per-session event ceiling (${PER_SESSION_CEILING}) hit; dropping further events`);
    }
    return false;
  }
  bucket.tokens -= 1;
  perSessionCount += 1;
  return true;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/telemetry-day.ts
function utcDayIndex(now = Date.now()) {
  return Math.floor(now / 86400000);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/telemetry-settings-types.ts
var TELEMETRY_INSTALL_ID_MAX_LENGTH = 64;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/telemetry/telemetry-event-classification.ts
var COHORT_EXTENDED_EVENTS = [
  "app_opened",
  "app_starred_orca",
  "star_nag_outcome",
  "feature_interaction_usage_bucket_reached",
  "repo_added",
  "add_repo_setup_step_action",
  "add_repo_existing_workspaces_detected",
  "add_repo_default_checkout_handoff",
  "add_repo_nested_scan_result",
  "add_repo_nested_import_action",
  "add_repo_nested_import_result",
  "workspace_created",
  "workspace_create_failed",
  "setup_script_prompt_shown",
  "setup_script_prompt_action",
  "agent_started",
  "agent_prompt_sent",
  "agent_error",
  "orca_cli_feature_tip_shown",
  "orca_cli_feature_tip_setup_clicked",
  "orca_cli_feature_tip_setup_result",
  "cmd_j_palette_feature_tip_shown",
  "cmd_j_palette_feature_tip_acknowledged",
  "chat_ui_feature_tip_shown",
  "chat_ui_feature_tip_action",
  "chat_ui_feature_tip_exposure",
  "agent_default_surface_changed"
];
var COHORT_EXTENDED_SET = new Set(COHORT_EXTENDED_EVENTS);
var ONBOARDING_COHORT_EVENTS = [
  "onboarding_started",
  "onboarding_step_viewed",
  "onboarding_step_completed",
  "onboarding_step_skipped",
  "onboarding_tour_outcome",
  "onboarding_step4_path_clicked",
  "onboarding_step4_path_failed",
  "onboarding_task_sources_snapshot",
  "onboarding_windows_terminal_snapshot",
  "onboarding_completed",
  "onboarding_dismissed",
  "onboarding_agent_picked",
  "onboarding_ghostty_discovered",
  "onboarding_ghostty_import_clicked",
  "onboarding_ghostty_import_failed",
  "onboarding_feature_setup_toggled",
  "onboarding_feature_setup_run",
  "onboarding_feature_setup_terminal_opened",
  "onboarding_feature_setup_terminal_interacted"
];
var ONBOARDING_COHORT_SET = new Set(ONBOARDING_COHORT_EVENTS);
var commonPropsSchema = lazyZodSchema(() => object({
  app_version: string2().max(64),
  platform: string2().max(64),
  arch: string2().max(64),
  os_release: string2().max(64),
  install_id: string2().min(1).max(TELEMETRY_INSTALL_ID_MAX_LENGTH),
  session_id: string2().min(1).max(64),
  orca_channel: _enum(["stable", "rc"]),
  onboarding_language_v1: _enum(["control", "treatment"]).optional(),
  onboarding_agent_surface_v1: _enum(["control", "treatment"]).optional(),
  chat_ui_launch_tip_v1: _enum([
    "control",
    "treatment",
    "treatment-live-switch",
    "treatment-swapped-buttons",
    "treatment-center"
  ]).optional(),
  chat_ui_launch_tip_button_emphasis_v1: _enum(["normal", "swapped"]).optional(),
  chat_ui_launch_tip_rollout_v1: _enum(["control", "treatment"]).optional(),
  chat_ui_launch_tip_targeting_v1: _enum(["all", "eligible-harnesses", "not-switched"]).optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/validator.ts
var WARN_WINDOW_MS = 60000;
var WARN_CACHE_MAX_ENTRIES = 256;
var lastWarnAt = new Map;
function pruneWarnCache(now) {
  for (const [key, at] of lastWarnAt) {
    if (now - at >= WARN_WINDOW_MS) {
      lastWarnAt.delete(key);
    }
  }
  while (lastWarnAt.size > WARN_CACHE_MAX_ENTRIES) {
    const oldest = lastWarnAt.keys().next();
    if (oldest.done) {
      break;
    }
    lastWarnAt.delete(oldest.value);
  }
}
function warnRateLimited(key, message) {
  const now = Date.now();
  pruneWarnCache(now);
  const prev = lastWarnAt.get(key);
  if (prev !== undefined && now - prev < WARN_WINDOW_MS) {
    return;
  }
  lastWarnAt.delete(key);
  lastWarnAt.set(key, now);
  pruneWarnCache(now);
  console.warn(`[telemetry] ${message}`);
}
function validate2(name, props) {
  const schema = eventSchemas[name];
  if (!schema) {
    const reason = `unknown event: ${String(name)}`;
    warnRateLimited(`unknown:${String(name)}`, reason);
    return { ok: false, reason };
  }
  const parsed = schema.safeParse(props);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? issue.path.join(".") : "<root>";
    const reason = `${String(name)}: ${path}: ${issue?.message ?? "invalid"}`;
    warnRateLimited(String(name), reason);
    return { ok: false, reason };
  }
  return { ok: true, props: parsed.data };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/protected-milestones.ts
var SOURCE_EVENTS = new Set([
  "agent_started",
  "agent_prompt_sent",
  "native_chat_prompt_submitted",
  "workspace_created"
]);
var UNATTRIBUTED_LAUNCH_SOURCES = new Set([
  "orchestration",
  "cli",
  "unknown"
]);
var cursor = null;
var session = null;
function observationDay(name, now = Date.now()) {
  if (!SOURCE_EVENTS.has(name)) {
    return null;
  }
  const day = utcDayIndex(now);
  if (!cursor || cursor.activityDay < day) {
    return day;
  }
  const canStillInteract = !cursor.firstInteractionDone && name !== "agent_started" && name !== "workspace_created";
  return canStillInteract ? day : null;
}
function parseObservation(name, props) {
  if (name === "terminal_input") {
    return { name };
  }
  if (name === "agent_started") {
    const parsed = eventSchemas.agent_started.safeParse(props);
    return parsed.success ? { name, props: parsed.data } : null;
  }
  if (name === "agent_prompt_sent") {
    const parsed = eventSchemas.agent_prompt_sent.safeParse(props);
    return parsed.success ? { name, props: parsed.data } : null;
  }
  if (name === "native_chat_prompt_submitted") {
    const parsed = eventSchemas.native_chat_prompt_submitted.safeParse(props);
    return parsed.success ? { name, props: parsed.data } : null;
  }
  if (name === "workspace_created") {
    const parsed = eventSchemas.workspace_created.safeParse(props);
    return parsed.success ? { name, props: parsed.data } : null;
  }
  return null;
}
function interactionSource(observation) {
  if (observation.name === "native_chat_prompt_submitted") {
    return observation.props.client === "mobile" ? "mobile_chat" : "native_chat";
  }
  if (observation.name === "agent_prompt_sent") {
    return UNATTRIBUTED_LAUNCH_SOURCES.has(observation.props.launch_source) ? "unattributed_prompt" : "orca_send";
  }
  return null;
}
function activityTrigger(observation) {
  if (observation.name === "terminal_input") {
    return "terminal_input";
  }
  if (observation.name === "agent_started") {
    return observation.props.request_kind === "new" && !UNATTRIBUTED_LAUNCH_SOURCES.has(observation.props.launch_source) ? "agent_started" : null;
  }
  if (observation.name === "workspace_created") {
    return observation.props.source === "unknown" ? null : "workspace_created";
  }
  const source = interactionSource(observation);
  return source === "unattributed_prompt" ? null : source;
}
function hydrate(saved) {
  const persisted = {
    firstInteractionDone: saved?.firstAgentInteractionDay !== undefined,
    activityDay: saved?.meaningfulActivityDay ?? -1
  };
  cursor = {
    firstInteractionDone: persisted.firstInteractionDone || cursor?.firstInteractionDone === true,
    activityDay: Math.max(persisted.activityDay, cursor?.activityDay ?? -1)
  };
  return cursor;
}
function earnedProtectedMilestones(name, props, telemetry, day) {
  const observation = parseObservation(name, props);
  if (!observation) {
    return [];
  }
  const current = hydrate(telemetry?.protectedMilestones);
  const install_cohort = telemetry?.protectedMilestones?.installCohort ?? "existing";
  const earned = [];
  const source = interactionSource(observation);
  if (source && (observation.name === "agent_prompt_sent" || observation.name === "native_chat_prompt_submitted") && !current.firstInteractionDone) {
    earned.push({
      name: "first_agent_interaction",
      props: { source, agent_kind: observation.props.agent_kind, install_cohort }
    });
  }
  const trigger = activityTrigger(observation);
  if (trigger && current.activityDay < day) {
    earned.push({ name: "meaningful_activity_day", props: { trigger, install_cohort } });
  }
  return earned;
}
function acceptProtectedMilestone(milestone, telemetry, day) {
  const current = hydrate(telemetry?.protectedMilestones);
  const saved = telemetry?.protectedMilestones ?? {};
  if (milestone === "first_agent_interaction") {
    current.firstInteractionDone = true;
    return { ...saved, firstAgentInteractionDay: saved.firstAgentInteractionDay ?? day };
  }
  current.activityDay = Math.max(current.activityDay, day);
  return { ...saved, meaningfulActivityDay: current.activityDay };
}
function record2(name, props, settings, day) {
  if (!session) {
    return;
  }
  const { store, enqueue } = session;
  for (const milestone of earnedProtectedMilestones(name, props, settings.telemetry, day)) {
    if (!consumeBurstToken(milestone.name)) {
      continue;
    }
    const validated = validate2(milestone.name, milestone.props);
    if (!validated.ok) {
      continue;
    }
    try {
      enqueue(milestone.name, validated.props);
    } catch (err) {
      console.warn("[telemetry] protected milestone capture failed", err);
      continue;
    }
    const telemetry = store.getSettings().telemetry;
    const protectedMilestones = acceptProtectedMilestone(milestone.name, telemetry, day);
    if (!telemetry) {
      continue;
    }
    try {
      store.updateSettings({ telemetry: { ...telemetry, protectedMilestones } });
    } catch (err) {
      console.warn("[telemetry] failed to persist protected milestone cursor", err);
    }
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/usage/reporting/range-query/usage-calendar-range.ts
function shiftDay(day, days) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/orca-profiles/orca-managed-auth-gate.ts
var MAX_CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/app-lifecycle/identity/app-version.ts
function parseVersion(value) {
  const normalized = value.trim().replace(/^v/i, "");
  const match = normalized.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/);
  if (!match) {
    return null;
  }
  return {
    core: [match[1], match[2], match[3]],
    prerelease: match[4]?.split(".") ?? []
  };
}
function isValidAppVersion(value) {
  return parseVersion(value) !== null;
}
function compareIdentifiers(left, right) {
  const leftNumeric = /^\d+$/.test(left);
  const rightNumeric = /^\d+$/.test(right);
  if (leftNumeric && rightNumeric) {
    const leftDigits = left.replace(/^0+(?=\d)/, "");
    const rightDigits = right.replace(/^0+(?=\d)/, "");
    return leftDigits.length - rightDigits.length || compareAscii(leftDigits, rightDigits);
  }
  if (leftNumeric) {
    return -1;
  }
  if (rightNumeric) {
    return 1;
  }
  return compareAscii(left, right);
}
function compareAscii(left, right) {
  return left === right ? 0 : left < right ? -1 : 1;
}
function compareAppVersions(left, right) {
  const leftVersion = parseVersion(left);
  const rightVersion = parseVersion(right);
  if (!leftVersion || !rightVersion) {
    return 0;
  }
  for (let index = 0;index < leftVersion.core.length; index += 1) {
    const leftPart = leftVersion.core[index];
    const rightPart = rightVersion.core[index];
    const comparison = compareIdentifiers(leftPart, rightPart);
    if (comparison !== 0) {
      return comparison;
    }
  }
  const leftPrerelease = leftVersion.prerelease;
  const rightPrerelease = rightVersion.prerelease;
  if (leftPrerelease.length === 0 && rightPrerelease.length === 0) {
    return 0;
  }
  if (leftPrerelease.length === 0) {
    return 1;
  }
  if (rightPrerelease.length === 0) {
    return -1;
  }
  for (let index = 0;index < Math.max(leftPrerelease.length, rightPrerelease.length); index += 1) {
    const leftPart = leftPrerelease[index];
    const rightPart = rightPrerelease[index];
    if (leftPart === undefined) {
      return -1;
    }
    if (rightPart === undefined) {
      return 1;
    }
    const comparison = compareIdentifiers(leftPart, rightPart);
    if (comparison !== 0) {
      return comparison;
    }
  }
  return 0;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/orca-profiles/orca-cloud-team-policy.ts
var ORCA_CLOUD_TEAM_SETTINGS = "team_settings";
function getGoverningTeamCapabilities(capabilities) {
  return capabilities?.flags?.[ORCA_CLOUD_TEAM_SETTINGS] === true && capabilities.teamPolicy?.orgIds?.length ? capabilities : undefined;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/orca-profiles/cloud-session/profile-cloud-session-identity.ts
function sessionBelongsToProfile(session, cloud) {
  return !session.identity || !cloud || session.identity.userId === cloud.userId;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/orca-profiles/managed-policy/managed-policy-reader.ts
var import_process_host = __toESM(require_run_process());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/text/byte-order-mark.ts
var BYTE_ORDER_MARK = String.fromCharCode(65279);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/orcad-distribution/orcad-artifacts.ts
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

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/runtime/install-sibling-require.ts
import { createRequire as createRequire2 } from "node:module";
import { dirname, join } from "node:path";
function installSiblingRequire(fallbackFilename) {
  return createRequire2(isBunCompiledExecutable() ? join(dirname(process.execPath), "package.json") : fallbackFilename);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/windows/windows-native-registry.ts
var __dirname = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/windows", __filename = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/windows/windows-native-registry.ts";
var requireFromMain = installSiblingRequire(__filename);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/orca-profiles/managed-policy/managed-policy-state.ts
var currentState = { status: "none" };
function getActiveManagedPolicy() {
  return currentState.status === "active" ? currentState.policy : undefined;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/orca-profiles/cloud-auth/active-team-capabilities.ts
var active;
var listeners = new Set;
function getActiveCloudSession() {
  const cloud = active?.profile.cloud;
  const session = active?.session;
  return cloud && session && sessionBelongsToProfile(session, cloud) ? session : undefined;
}
function getActiveTeamCapabilities() {
  return getGoverningTeamCapabilities(getActiveCloudSession()?.capabilities);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/consent.ts
var CI_ENV_VARS = [
  "CI",
  "GITHUB_ACTIONS",
  "GITLAB_CI",
  "CIRCLECI",
  "TRAVIS",
  "BUILDKITE",
  "JENKINS_URL",
  "TEAMCITY_VERSION"
];
var warnedMisconfigured = new Set;
function warnOnceMisconfigured(name, raw) {
  if (warnedMisconfigured.has(name)) {
    return;
  }
  warnedMisconfigured.add(name);
  process.stderr.write(`[telemetry] ${name}=${JSON.stringify(raw)} is not a recognized truthy value ` + `(expected "1" or "true"); treating as unset.
`);
}
function isEnvVarTruthy(name) {
  const v = process.env[name];
  if (!v) {
    return false;
  }
  const normalized = v.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") {
    return true;
  }
  warnOnceMisconfigured(name, v);
  return false;
}
function resolveEnvOverride() {
  if (getActiveManagedPolicy()?.disableTelemetry === true || getActiveTeamCapabilities()?.teamPolicy?.disableTelemetry === true) {
    return { effective: "disabled", reason: "orca_disabled" };
  }
  if (isEnvVarTruthy("DO_NOT_TRACK")) {
    return { effective: "disabled", reason: "do_not_track" };
  }
  if (isEnvVarTruthy("ORCA_TELEMETRY_DISABLED")) {
    return { effective: "disabled", reason: "orca_disabled" };
  }
  if (CI_ENV_VARS.some((v) => process.env[v] !== undefined && process.env[v] !== "")) {
    return { effective: "disabled", reason: "ci" };
  }
  return null;
}
function resolveConsent(settings) {
  const envOverride = resolveEnvOverride();
  if (envOverride) {
    return envOverride;
  }
  const t = settings.telemetry;
  if (!t) {
    return { effective: "pending_banner" };
  }
  if (t.optedIn === true) {
    return { effective: "enabled" };
  }
  if (t.optedIn === false) {
    return { effective: "disabled", reason: "user_opt_out" };
  }
  return { effective: "pending_banner" };
}
function isBeforeSharingResumed(telemetry, day) {
  const resumedDay = telemetry?.sharingResumedDay;
  return resumedDay !== undefined && day <= shiftDay(resumedDay, 1);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/feature-education/feature-tips.ts
var CHAT_UI_HERE_EXTRA_SEEN_IDS = ["chat-ui-here-rollout-v1", "chat-ui-here-v2"];
var FEATURE_TIPS = [
  {
    id: "chat-ui-here",
    priority: "new",
    title: "Chat UI is here",
    description: "Agents can now open as a chat, with rich messages, visuals and images.",
    action: "use-chat-ui",
    ctaLabel: "Use Chat UI",
    completedByFeatureInteractions: []
  },
  {
    id: "bots-teammate",
    priority: "new",
    title: "Your AI teammate",
    description: "Ask it in a thread. It runs the work, gets it reviewed and brings back a pull request.",
    action: "create-bot",
    ctaLabel: "Create a bot",
    completedByFeatureInteractions: []
  },
  {
    id: "agent-session-search",
    priority: "new",
    title: "Search every agent session",
    description: "Find any past conversation by what was said in it, then pick up where the agent left off.",
    action: "enable-session-search",
    ctaLabel: "Enable session search",
    completedByFeatureInteractions: []
  },
  {
    id: "orca-cli",
    priority: "new",
    title: "Let agents drive Orca with the Orca CLI",
    description: "Enable agents to coordinate child worktrees and communicate between worktrees.",
    action: "setup-cli",
    ctaLabel: "Install CLI & Skills",
    completedByFeatureInteractions: []
  },
  {
    id: "cmd-j-palette",
    priority: "new",
    title: "Jump to a worktree with <shortcut>",
    description: "Search worktrees, switch tabs, tweak settings, or spin up a new worktree, all without leaving the keyboard.",
    action: "learn-cmd-j-palette",
    ctaLabel: "Got it",
    completedByFeatureInteractions: []
  },
  {
    id: "voice-dictation",
    priority: "unseen",
    title: "Dictate into any pane",
    description: "Start voice dictation in any focused pane, then use the shortcut again to stop.",
    action: "enable-voice",
    ctaLabel: "Set up dictation",
    completedByFeatureInteractions: ["voice-dictation"]
  }
];
var FEATURE_TIP_IDS = FEATURE_TIPS.map((tip) => tip.id);
var FEATURE_TIP_SEEN_IDS = [
  ...FEATURE_TIP_IDS,
  ...CHAT_UI_HERE_EXTRA_SEEN_IDS
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/network-proxy.ts
var PROXY_URL_FAILURE_COPY = {
  tooLong: "Proxy URL is too long.",
  invalid: "Enter a valid proxy URL.",
  unsupportedProtocol: "Use an http, https, socks, socks4, or socks5 proxy URL.",
  missingHost: "Proxy URL must include a host."
};
function proxyUrlFailure(code) {
  return { ok: false, value: "", message: PROXY_URL_FAILURE_COPY[code], code };
}
var PROXY_URL_MAX_LENGTH = 2048;
var PROXY_BYPASS_RULES_MAX_LENGTH = 4096;
var PROXY_PROTOCOLS = new Set(["http:", "https:", "socks:", "socks4:", "socks5:"]);
var URL_SCHEME_RE = /^([a-z][a-z0-9+.-]*):(\/?)/i;
var PROXY_ENV_KEYS = [
  "HTTPS_PROXY",
  "https_proxy",
  "ALL_PROXY",
  "all_proxy",
  "HTTP_PROXY",
  "http_proxy"
];
var NO_PROXY_ENV_KEYS = ["NO_PROXY", "no_proxy"];
var PROXY_ENVIRONMENT_KEYS = [...PROXY_ENV_KEYS, ...NO_PROXY_ENV_KEYS];
function formatProxyUrl(url) {
  const auth = url.username || url.password ? `${url.username}${url.password ? `:${url.password}` : ""}@` : "";
  return `${url.protocol}//${auth}${url.host}`;
}
function normalizeProxyUrl(value) {
  if (typeof value !== "string") {
    return { ok: true, value: "" };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: "" };
  }
  if (trimmed.length > PROXY_URL_MAX_LENGTH) {
    return proxyUrlFailure("tooLong");
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return proxyUrlFailure("invalid");
  }
  if (!PROXY_PROTOCOLS.has(parsed.protocol)) {
    return proxyUrlFailure("unsupportedProtocol");
  }
  if (!parsed.hostname) {
    return proxyUrlFailure("missingHost");
  }
  return { ok: true, value: formatProxyUrl(parsed) };
}
function normalizeProxyBypassRules(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.slice(0, PROXY_BYPASS_RULES_MAX_LENGTH).split(/[;,\n]/).map((rule) => rule.trim()).filter(Boolean).join(";");
}
function withDefaultHttpProxyScheme(rawProxy) {
  const scheme = URL_SCHEME_RE.exec(rawProxy);
  const hasScheme = scheme !== null && (scheme[2] === "/" || PROXY_PROTOCOLS.has(`${scheme[1].toLowerCase()}:`));
  return hasScheme ? rawProxy : `http://${rawProxy}`;
}
function firstNonEmptyEnv(env, keys) {
  for (const key of keys) {
    const value = env[key]?.trim();
    if (value) {
      return value;
    }
  }
  return null;
}
function buildConfiguredProxyEnv(settings) {
  const proxy = normalizeProxyUrl(settings?.httpProxyUrl);
  if (!proxy.ok || !proxy.value) {
    return {};
  }
  const env = {
    HTTP_PROXY: proxy.value,
    HTTPS_PROXY: proxy.value,
    ALL_PROXY: proxy.value,
    http_proxy: proxy.value,
    https_proxy: proxy.value,
    all_proxy: proxy.value
  };
  const bypassRules = normalizeProxyBypassRules(settings?.httpProxyBypassRules);
  const noProxy = bypassRules ? bypassRules.replaceAll(";", ",") : "";
  env.NO_PROXY = noProxy;
  env.no_proxy = noProxy;
  return env;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/env-proxy-websocket-agent.ts
import WebSocket from "ws";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/proxy-bypass-rules.ts
import { BlockList, isIP } from "node:net";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/execution-host/execution-host.ts
var LOCAL_EXECUTION_HOST_ID = "local";
var LOCAL_PARSED_EXECUTION_HOST = Object.freeze({
  kind: "local",
  id: LOCAL_EXECUTION_HOST_ID
});
var parsedExecutionHostCache = new Map;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/browser/navigation/unknown-scheme-search.ts
var SEARCH_OPERATOR_PROTOCOLS = new Set([
  "site:",
  "cache:",
  "link:",
  "related:",
  "inurl:",
  "intitle:",
  "from:",
  "to:"
]);
var OBFUSCATED_SEPARATOR = "(?:[\\s\\u00ad\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2064\\ufeff]|%[0-9a-f]{2})*";
var PORT_GUARD_PATTERN = new RegExp(`^\\d+${OBFUSCATED_SEPARATOR}(?:[/\\\\?#]|$)`, "i");
var HOST_LABEL = "[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?";
var IPV4_HOST = "(?:\\d{1,3}\\.){3}\\d{1,3}";
var DOTTED_DOMAIN_HOST = `(?:${HOST_LABEL}\\.)+(?=[a-z0-9_-]*[a-z])${HOST_LABEL}\\.?`;
var PORT_HOST = `(?:${HOST_LABEL}(?:\\.${HOST_LABEL})*\\.?|\\[[0-9a-f:.]+\\])`;
var AUTHORITY_HOST_PATTERN = new RegExp(`^(?:${DOTTED_DOMAIN_HOST}|${IPV4_HOST}|localhost|\\[[0-9a-f:.]+\\]|${PORT_HOST}:\\d+)${OBFUSCATED_SEPARATOR}$`, "i");

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/loopback-address.ts
function isCanonicalIpv4Loopback(host) {
  const octets = host.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^\d{1,3}$/.test(octet))) {
    return false;
  }
  const values = octets.map(Number);
  return values[0] === 127 && values.every((value, index) => value >= 0 && value <= 255 && octets[index] === String(value));
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/browser/navigation/browser-url.ts
function normalizeCertificateHostname(hostname) {
  const lower = hostname.trim().toLowerCase();
  const unbracketed = lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
  return unbracketed.endsWith(".") ? unbracketed.slice(0, -1) : unbracketed;
}
function isValidDnsName(name) {
  if (name.length === 0 || name.length > 253) {
    return false;
  }
  return name.split(".").every((label) => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}
function isEligibleLocalCertificateHost(hostname) {
  const normalized = normalizeCertificateHostname(hostname);
  if (normalized === "::1" || isCanonicalIpv4Loopback(normalized)) {
    return true;
  }
  if (!isValidDnsName(normalized)) {
    return false;
  }
  return normalized === "localhost" || normalized.endsWith(".localhost");
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/proxy-bypass-rules.ts
var IMPLICIT_BYPASS_ADDRESSES = new BlockList;
IMPLICIT_BYPASS_ADDRESSES.addSubnet("127.0.0.0", 8, "ipv4");
IMPLICIT_BYPASS_ADDRESSES.addAddress("::1", "ipv6");
IMPLICIT_BYPASS_ADDRESSES.addSubnet("::ffff:127.0.0.0", 104, "ipv6");
IMPLICIT_BYPASS_ADDRESSES.addSubnet("169.254.0.0", 16, "ipv4");
IMPLICIT_BYPASS_ADDRESSES.addSubnet("fe80::", 10, "ipv6");
function matchesImplicitBypassRules(host) {
  const family = isIP(host);
  return family === 0 ? isEligibleLocalCertificateHost(host) : IMPLICIT_BYPASS_ADDRESSES.check(host, family === 4 ? "ipv4" : "ipv6");
}
function normalizeHost(host) {
  const lower = host.trim().toLowerCase();
  return stripTrailingDot(lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower);
}
function matchesProxyBypassRules(target, rules, style) {
  const host = normalizeHost(target.host);
  const implicit = matchesImplicitBypassRules(host);
  const decisive = rules.split(";").map((rule) => rule.trim().toLowerCase()).filter(Boolean).findLast((rule) => rule === "<-loopback>" ? implicit : matchesBypassRule(host, target.port, rule, style));
  return decisive === undefined ? implicit : decisive !== "<-loopback>";
}
var SCHEME_PORTS = { http: "80", ws: "80", https: "443", wss: "443" };
function matchesBypassRule(host, port, rule, style) {
  if (rule === "*") {
    return true;
  }
  if (rule === "<local>") {
    return !host.includes(".") && !host.includes(":");
  }
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//.exec(rule)?.[1];
  const withoutScheme = scheme ? rule.slice(scheme.length + 3) : rule;
  const cidr = /^\[?([0-9a-f:.]+)\]?\/(\d{1,3})$/.exec(withoutScheme);
  if (cidr) {
    return matchesCidr(host, cidr[1], Number(cidr[2]));
  }
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(withoutScheme);
  const hostPort = bracketed ? null : /^([^:]+):(\d+)$/.exec(withoutScheme);
  const ruleHost = bracketed?.[1] ?? hostPort?.[1] ?? withoutScheme;
  const rulePort = bracketed?.[2] ?? hostPort?.[2] ?? (scheme ? SCHEME_PORTS[scheme] : undefined);
  if (scheme && rulePort === undefined) {
    return false;
  }
  if (rulePort !== undefined && Number(rulePort) !== port) {
    return false;
  }
  const ruleFamily = isIP(ruleHost);
  if (ruleFamily !== 0) {
    return matchesCidr(host, ruleHost, ruleFamily === 4 ? 32 : 128);
  }
  const pattern = stripTrailingDot(ruleHost.startsWith(".") ? `*${ruleHost}` : ruleHost);
  if (pattern.includes("*")) {
    return matchesHostGlob(host, pattern) || style === "no-proxy" && pattern.startsWith("*.") && host === pattern.slice(2);
  }
  return style === "chromium" ? host === pattern : host === pattern || host.endsWith(`.${pattern}`);
}
function matchesHostGlob(host, pattern) {
  if (pattern.startsWith("*") && !pattern.includes("*", 1) && !/[\r\n\u2028\u2029]/.test(host)) {
    return host.endsWith(pattern.slice(1));
  }
  const source = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${source}$`).test(host);
}
function stripTrailingDot(host) {
  return host.endsWith(".") ? host.slice(0, -1) : host;
}
function matchesCidr(host, network, prefix) {
  const family = isIP(network);
  if (family === 0 || isIP(host) !== family || prefix > (family === 4 ? 32 : 128)) {
    return false;
  }
  const type = family === 4 ? "ipv4" : "ipv6";
  const range = new BlockList;
  range.addSubnet(network, prefix, type);
  return range.check(host, type);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/http-connect-tunnel.ts
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP as isIP2 } from "node:net";
import { PassThrough } from "node:stream";
import { connect as tlsConnect } from "node:tls";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/timers/unref-timer.ts
function unrefTimer(timer) {
  const handle = timer;
  if (typeof handle === "object" && handle !== null && "unref" in handle && typeof handle.unref === "function") {
    handle.unref();
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/http-connect-tunnel.ts
var DEFAULT_PROXY_CONNECT_TIMEOUT_MS = 15000;
var TARGET_TLS_KEYS = ["ca", "cert", "key", "passphrase", "pfx", "checkServerIdentity"];
function invokeConnectError(callback, error) {
  const closed = new PassThrough;
  closed.destroy();
  callback(error, closed);
}
function targetTlsOptions(options) {
  const set = TARGET_TLS_KEYS.filter((key) => options[key] !== undefined);
  return {
    rejectUnauthorized: options.rejectUnauthorized ?? true,
    ...Object.fromEntries(set.map((key) => [key, options[key]]))
  };
}
function unbracketHost(host) {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}
function formatHostForAuthority(host) {
  return isIP2(host) === 6 ? `[${host}]` : host;
}
function parseExplicitPort(rawPort, defaultPort) {
  return rawPort === undefined || rawPort === null || rawPort === "" ? defaultPort : Number(rawPort);
}
function isValidPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}
function decodeCredential(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
function buildProxyAuthorizationHeader(proxyUrl) {
  if (!proxyUrl.username && !proxyUrl.password) {
    return null;
  }
  const credentials = `${decodeCredential(proxyUrl.username)}:${decodeCredential(proxyUrl.password)}`;
  return `Basic ${Buffer.from(credentials).toString("base64")}`;
}
function openHttpConnectTunnel(params, callback) {
  const { proxyUrl, isSecure, targetHost, targetPort, options, signal } = params;
  if (!targetHost || /[\s\r\n]/.test(targetHost) || !isValidPort(targetPort)) {
    invokeConnectError(callback, new Error("Invalid proxy target"));
    return () => {
      return;
    };
  }
  if (signal?.aborted) {
    invokeConnectError(callback, new Error("Proxy CONNECT aborted"));
    return () => {
      return;
    };
  }
  const proxyHost = unbracketHost(proxyUrl.hostname);
  const proxyPort = parseExplicitPort(proxyUrl.port, proxyUrl.protocol === "https:" ? 443 : 80);
  const proxyDisplay = `${formatHostForAuthority(proxyHost)}:${proxyPort}`;
  const authority = `${formatHostForAuthority(targetHost)}:${targetPort}`;
  const headers = { Host: authority };
  const proxyAuth = buildProxyAuthorizationHeader(proxyUrl);
  if (proxyAuth) {
    headers["Proxy-Authorization"] = proxyAuth;
  }
  const requestOptions = {
    host: proxyHost,
    port: proxyPort,
    method: "CONNECT",
    path: authority,
    headers,
    agent: false
  };
  const proxyRequest = proxyUrl.protocol === "https:" ? httpsRequest({ ...requestOptions, servername: isIP2(proxyHost) ? "" : proxyHost }) : httpRequest(requestOptions);
  let settled = false;
  const timeoutMs = typeof params.timeoutMs === "number" && Number.isFinite(params.timeoutMs) && params.timeoutMs > 0 ? params.timeoutMs : DEFAULT_PROXY_CONNECT_TIMEOUT_MS;
  const onSignalAbort = () => {
    fail(new Error("Proxy CONNECT aborted"));
  };
  const fail = (error, socket) => {
    if (settled) {
      socket?.destroy();
      return;
    }
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", onSignalAbort);
    socket?.destroy();
    proxyRequest.destroy();
    invokeConnectError(callback, error);
  };
  const timer = setTimeout(() => {
    fail(new Error(`Proxy CONNECT handshake timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  unrefTimer(timer);
  signal?.addEventListener("abort", onSignalAbort, { once: true });
  proxyRequest.once("connect", (response, socket, head) => {
    if (settled) {
      socket.destroy();
      return;
    }
    if (response.statusCode !== 200) {
      fail(new Error(`Proxy CONNECT to ${authority} via ${proxyDisplay} rejected with status ${response.statusCode ?? "unknown"}`), socket);
      return;
    }
    if (socket.destroyed) {
      fail(new Error("Proxy CONNECT socket closed before tunnel became ready"), socket);
      return;
    }
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", onSignalAbort);
    socket.setTimeout(0);
    if (head.length > 0) {
      socket.unshift(head);
    }
    if (!isSecure) {
      callback(null, socket);
      return;
    }
    const rawServername = typeof options.servername === "string" && options.servername.length > 0 ? options.servername : targetHost;
    let tlsSocket;
    try {
      tlsSocket = tlsConnect({
        socket,
        host: targetHost,
        servername: isIP2(rawServername) ? "" : rawServername,
        ...targetTlsOptions(options)
      });
    } catch (error) {
      socket.destroy();
      invokeConnectError(callback, error instanceof Error ? error : new Error(String(error)));
      return;
    }
    callback(null, tlsSocket);
  });
  proxyRequest.on("error", (error) => {
    fail(error);
  });
  proxyRequest.end();
  return () => fail(new Error("Proxy CONNECT aborted"));
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/network/websocket/env-proxy-websocket-agent.ts
var SECURE_PROXY_ENV_KEYS = ["https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"];
var PLAIN_PROXY_ENV_KEYS = ["http_proxy", "HTTP_PROXY", "all_proxy", "ALL_PROXY"];
var ALL_PROXY_ENV_KEYS = [...SECURE_PROXY_ENV_KEYS, "http_proxy", "HTTP_PROXY"];
var ALLOWED_TARGET_PROTOCOLS = new Set(["wss:", "ws:", "https:", "http:"]);
function resolveEnvProxyForUrl(targetUrl, env = process.env) {
  if (!firstNonEmptyEnv(env, ALL_PROXY_ENV_KEYS)) {
    return null;
  }
  let parsedTarget;
  try {
    parsedTarget = targetUrl instanceof URL ? targetUrl : new URL(targetUrl);
  } catch {
    return null;
  }
  if (!ALLOWED_TARGET_PROTOCOLS.has(parsedTarget.protocol)) {
    return null;
  }
  const isSecure = parsedTarget.protocol === "wss:" || parsedTarget.protocol === "https:";
  const rawProxy = firstNonEmptyEnv(env, isSecure ? SECURE_PROXY_ENV_KEYS : PLAIN_PROXY_ENV_KEYS);
  if (!rawProxy) {
    return null;
  }
  const normalized = normalizeProxyUrl(withDefaultHttpProxyScheme(rawProxy));
  if (!normalized.ok || !normalized.value) {
    return null;
  }
  const proxyUrl = new URL(normalized.value);
  if (proxyUrl.protocol !== "http:" && proxyUrl.protocol !== "https:") {
    return null;
  }
  const proxyPort = parseExplicitPort(proxyUrl.port, proxyUrl.protocol === "https:" ? 443 : 80);
  if (!isValidPort(proxyPort)) {
    return null;
  }
  const targetHost = unbracketHost(parsedTarget.hostname);
  const targetPort = parseExplicitPort(parsedTarget.port, isSecure ? 443 : 80);
  const rawNoProxy = env.no_proxy?.trim() || env.NO_PROXY?.trim() || "";
  const bypassRules = normalizeProxyBypassRules(rawNoProxy.replace(/\s+/g, ","));
  if (matchesProxyBypassRules({ host: targetHost, port: targetPort }, bypassRules, "no-proxy")) {
    return null;
  }
  return { proxyUrl, targetUrl: parsedTarget };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/node-env-proxy-request.ts
import { PassThrough as PassThrough2 } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/node-env-proxy-agent-pool.ts
import {
  Agent as HttpAgent,
  request as httpRequest2
} from "node:http";
import {
  Agent as HttpsAgent,
  request as httpsRequest2
} from "node:https";
import { isIP as isIP3 } from "node:net";
var DEFAULT_USER_AGENT = "node";
var MAX_POOLED_AGENTS = 16;
var IDLE_SOCKET_TIMEOUT_MS = 30000;
var MAX_FREE_SOCKETS_PER_KEY = 16;

class PooledHttpsConnectProxyAgent extends HttpsAgent {
  proxyUrl;
  pendingAborts = new Set;
  destroyed = false;
  constructor(proxyUrl) {
    super({
      keepAlive: true,
      timeout: IDLE_SOCKET_TIMEOUT_MS,
      maxSockets: Infinity,
      maxFreeSockets: MAX_FREE_SOCKETS_PER_KEY
    });
    this.proxyUrl = new URL(proxyUrl.href);
  }
  hasPendingConnects() {
    return this.pendingAborts.size > 0;
  }
  destroy() {
    this.destroyed = true;
    const aborts = [...this.pendingAborts];
    this.pendingAborts.clear();
    for (const abort of aborts) {
      abort();
    }
    super.destroy();
  }
  createConnection(options, callback) {
    if (!callback) {
      return;
    }
    const connectSignal = options.connectSignal;
    delete options.connectSignal;
    if (this.destroyed) {
      invokeConnectError(callback, new Error("Proxy CONNECT aborted"));
      return;
    }
    const targetHost = unbracketHost(options.host ?? "");
    const targetPort = parseExplicitPort(options.port, 443);
    let done = false;
    let cancel = () => {
      return;
    };
    cancel = openHttpConnectTunnel({
      proxyUrl: this.proxyUrl,
      isSecure: true,
      targetHost,
      targetPort,
      options,
      signal: connectSignal
    }, (err, stream) => {
      done = true;
      this.pendingAborts.delete(cancel);
      callback(err, stream);
    });
    if (!done) {
      this.pendingAborts.add(cancel);
    }
    return;
  }
}
var pooledAgents = new Map;
function proxyPoolKey(kind, proxyUrl) {
  const proxyPort = parseExplicitPort(proxyUrl.port, proxyUrl.protocol === "https:" ? 443 : 80);
  return [
    kind,
    proxyUrl.protocol,
    unbracketHost(proxyUrl.hostname),
    String(proxyPort),
    proxyUrl.username,
    proxyUrl.password
  ].join("\x00");
}
function hasInFlightWork(agent) {
  if (Object.values(agent.sockets).some((list) => (list?.length ?? 0) > 0)) {
    return true;
  }
  if (Object.values(agent.requests).some((list) => (list?.length ?? 0) > 0)) {
    return true;
  }
  return agent instanceof PooledHttpsConnectProxyAgent && agent.hasPendingConnects();
}
function destroyFreeSockets(agent) {
  for (const sockets of Object.values(agent.freeSockets)) {
    sockets?.forEach((socket) => socket.destroy());
  }
}
function retireAgent(agent) {
  agent.maxFreeSockets = 0;
  destroyFreeSockets(agent);
  if (!hasInFlightWork(agent)) {
    agent.destroy();
  }
}
function getOrCreateAgent(key, create) {
  const existing = pooledAgents.get(key);
  if (existing) {
    pooledAgents.delete(key);
    pooledAgents.set(key, existing);
    return existing;
  }
  const agent = create();
  pooledAgents.set(key, agent);
  if (pooledAgents.size > MAX_POOLED_AGENTS) {
    const oldestKey = pooledAgents.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = pooledAgents.get(oldestKey);
      pooledAgents.delete(oldestKey);
      if (oldest) {
        retireAgent(oldest);
      }
    }
  }
  return agent;
}
function getPooledHttpsProxyAgent(proxyUrl) {
  return getOrCreateAgent(proxyPoolKey("https-tunnel", proxyUrl), () => new PooledHttpsConnectProxyAgent(proxyUrl));
}
function getPooledHttpProxyAgent(proxyUrl) {
  const agentOptions = {
    keepAlive: true,
    timeout: IDLE_SOCKET_TIMEOUT_MS,
    maxSockets: Infinity,
    maxFreeSockets: MAX_FREE_SOCKETS_PER_KEY
  };
  return getOrCreateAgent(proxyPoolKey("http-forward", proxyUrl), () => proxyUrl.protocol === "https:" ? new HttpsAgent(agentOptions) : new HttpAgent(agentOptions));
}
function dropIdleProxySockets(proxyUrl, targetUrl) {
  const kind = targetUrl.protocol === "https:" ? "https-tunnel" : "http-forward";
  const agent = pooledAgents.get(proxyPoolKey(kind, proxyUrl));
  if (agent) {
    destroyFreeSockets(agent);
  }
}
function openProxiedRequest(proxyUrl, targetUrl, method, headers, connectSignal) {
  const outgoingHeaders = Object.fromEntries(headers);
  outgoingHeaders["accept-encoding"] ??= "identity";
  outgoingHeaders["user-agent"] ??= DEFAULT_USER_AGENT;
  if (targetUrl.protocol === "https:") {
    delete outgoingHeaders["proxy-authorization"];
    const port = targetUrl.port ? Number(targetUrl.port) : 443;
    const opts = {
      agent: getPooledHttpsProxyAgent(proxyUrl),
      port,
      method,
      headers: outgoingHeaders,
      connectSignal
    };
    return httpsRequest2(targetUrl, opts);
  }
  const proxyHost = unbracketHost(proxyUrl.hostname);
  const proxyPort = parseExplicitPort(proxyUrl.port, proxyUrl.protocol === "https:" ? 443 : 80);
  const absoluteTarget = new URL(targetUrl.href);
  absoluteTarget.hash = "";
  outgoingHeaders.host ??= targetUrl.host;
  const proxyAuth = buildProxyAuthorizationHeader(proxyUrl);
  if (proxyAuth) {
    outgoingHeaders["proxy-authorization"] = proxyAuth;
  } else {
    delete outgoingHeaders["proxy-authorization"];
  }
  const opts = {
    host: proxyHost,
    port: proxyPort,
    method,
    path: absoluteTarget.href,
    headers: outgoingHeaders,
    agent: getPooledHttpProxyAgent(proxyUrl)
  };
  return proxyUrl.protocol === "https:" ? httpsRequest2({ ...opts, servername: isIP3(proxyHost) ? "" : proxyHost }) : httpRequest2(opts);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/readable-web-body.ts
var NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/node-env-proxy-request.ts
var DEFAULT_IDLE_TIMEOUT_MS = 300000;
var IDEMPOTENT_METHODS = new Set(["GET", "HEAD", "OPTIONS", "PUT", "DELETE"]);
var REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
var abortReason = (signal) => signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
var isStaleSocketError = (error) => ("code" in error) && (error.code === "ECONNRESET" || error.code === "EPIPE" || error.code === "ECONNABORTED");
function wrapDecodedStream(response, encoding) {
  const enc = encoding?.trim().toLowerCase();
  const makeDecoder = enc === "gzip" || enc === "x-gzip" ? createGunzip : enc === "deflate" ? createInflate : enc === "br" ? createBrotliDecompress : null;
  if (!makeDecoder) {
    return { stream: response, decoded: false };
  }
  if (response.headers["content-length"]?.trim() === "0") {
    return { stream: response, decoded: true };
  }
  const out = new PassThrough2;
  let decoder = null;
  response.on("error", (error) => {
    decoder?.destroy(error);
    out.destroy(error);
  });
  response.on("data", (chunk) => {
    if (out.destroyed || chunk.length === 0) {
      return;
    }
    if (!decoder) {
      decoder = makeDecoder();
      decoder.on("error", (error) => out.destroy(error));
      decoder.pipe(out);
    }
    if (!decoder.write(chunk)) {
      response.pause();
      decoder.once("drain", () => response.resume());
    }
  });
  response.on("end", () => {
    if (!out.destroyed) {
      (decoder ?? out).end();
    }
  });
  out.on("close", () => {
    decoder?.destroy();
    if (!response.readableEnded) {
      response.destroy();
    }
  });
  return { stream: out, decoded: true };
}
function toManagedWebBody(stream, response, req, cleanup) {
  stream.on("error", () => {
    return;
  });
  const chunks = stream[Symbol.asyncIterator]();
  const teardown = () => {
    if (stream !== response) {
      stream.destroy();
    }
    response.destroy();
    req.destroy();
    cleanup();
  };
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await chunks.next();
        if (done) {
          cleanup();
          controller.close();
        } else {
          controller.enqueue(value);
        }
      } catch (error) {
        teardown();
        controller.error(error);
      }
    },
    cancel: teardown
  });
}
function buildWebResponse(response, method, req, cleanup, onStream) {
  const status = response.statusCode ?? 0;
  const responseHeaders = new Headers;
  for (let i = 0;i < response.rawHeaders.length; i += 2) {
    responseHeaders.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
  }
  const bodyless = NULL_BODY_STATUSES.has(status) || method === "HEAD";
  let webBody = null;
  if (!bodyless) {
    const { stream, decoded } = wrapDecodedStream(response, response.headers["content-encoding"]);
    onStream(stream);
    if (decoded) {
      responseHeaders.delete("content-encoding");
      responseHeaders.delete("content-length");
    }
    webBody = toManagedWebBody(stream, response, req, cleanup);
  }
  const webResponse = new Response(webBody, {
    headers: responseHeaders,
    status,
    statusText: response.statusMessage
  });
  if (bodyless) {
    response.once("end", cleanup);
    response.once("close", cleanup);
    response.once("error", cleanup);
    response.resume();
  }
  return webResponse;
}
function sendProxiedHttpRequest(proxyUrl, targetUrl, options) {
  const { method, headers, body, signal, rejectRedirect } = options;
  if (signal?.aborted) {
    return Promise.reject(abortReason(signal));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let cleaned = false;
    let activeReq = null;
    let activeConnectAbort = null;
    let activeResponse = null;
    let activeStream = null;
    const cleanup = () => {
      if (!cleaned) {
        cleaned = true;
        signal?.removeEventListener("abort", onAbort);
      }
    };
    const destroyActive = (error) => {
      activeConnectAbort?.abort(error);
      if (activeStream && activeStream !== activeResponse) {
        activeStream.destroy(error);
      }
      activeResponse?.destroy(error);
      activeReq?.destroy(error);
    };
    const fail = (error) => {
      cleanup();
      if (!settled) {
        settled = true;
        reject(error);
      }
    };
    const onAbort = () => {
      const reason = abortReason(signal);
      destroyActive(reason instanceof Error ? reason : new Error(String(reason)));
      fail(reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const send = (mayResend) => {
      let attemptAnswered = false;
      let attemptInformed = false;
      let attemptTimedOut = false;
      const connectAbort = new AbortController;
      let req;
      try {
        req = openProxiedRequest(proxyUrl, targetUrl, method, headers, connectAbort.signal);
      } catch (error) {
        destroyActive();
        fail(error);
        return;
      }
      activeReq = req;
      activeConnectAbort = connectAbort;
      req.on("information", () => {
        attemptInformed = true;
      });
      req.setTimeout(DEFAULT_IDLE_TIMEOUT_MS, () => {
        if (cleaned || req !== activeReq) {
          return;
        }
        attemptTimedOut = true;
        const error = new Error(`Proxied request timed out after ${DEFAULT_IDLE_TIMEOUT_MS}ms`);
        destroyActive(error);
        fail(error);
      });
      req.on("error", (error) => {
        if (req !== activeReq) {
          return;
        }
        if (mayResend && !settled && !attemptAnswered && !attemptInformed && !attemptTimedOut && !signal?.aborted && req.reusedSocket && IDEMPOTENT_METHODS.has(method) && isStaleSocketError(error)) {
          dropIdleProxySockets(proxyUrl, targetUrl);
          send(false);
          return;
        }
        destroyActive(error);
        fail(error);
      });
      req.once("response", (response) => {
        if (settled || req !== activeReq) {
          response.destroy();
          return;
        }
        attemptAnswered = true;
        activeResponse = response;
        const status = response.statusCode ?? 0;
        if (rejectRedirect && REDIRECT_STATUSES.has(status)) {
          destroyActive();
          fail(new TypeError(`Unexpected redirect (${status})`));
          return;
        }
        try {
          const webResponse = buildWebResponse(response, method, req, cleanup, (stream) => {
            activeStream = stream;
          });
          settled = true;
          resolve(webResponse);
        } catch (error) {
          destroyActive();
          fail(error);
        }
      });
      try {
        req.end(body);
      } catch (error) {
        destroyActive();
        fail(error);
      }
    };
    send(true);
  });
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/node-env-proxy-fetch.ts
var MAX_REDIRECTS = 20;
var PROXY_KEYS = [
  "https_proxy",
  "HTTPS_PROXY",
  "http_proxy",
  "HTTP_PROXY",
  "all_proxy",
  "ALL_PROXY"
];
var BODY_HEADERS = [
  "content-length",
  "content-type",
  "content-encoding",
  "content-language",
  "content-location"
];
var hasEnvProxy = (env) => PROXY_KEYS.some((key) => Boolean(env[key]?.trim()));
function resolveHttpProxy(targetUrl, env) {
  const resolved = resolveEnvProxyForUrl(targetUrl, env);
  return resolved && (resolved.targetUrl.protocol === "http:" || resolved.targetUrl.protocol === "https:") ? resolved : null;
}
function stampResponseMeta(response, finalUrl, redirected) {
  const clean = new URL(finalUrl.href);
  clean.hash = "";
  Object.defineProperties(response, {
    url: { value: clean.href },
    redirected: { value: redirected }
  });
  return response;
}
function snapshotMutableBody(body) {
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const view = body instanceof ArrayBuffer ? new Uint8Array(body) : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return new Uint8Array(view);
  }
  if (body instanceof URLSearchParams) {
    return new URLSearchParams(body);
  }
  if (body instanceof FormData) {
    const copy = new FormData;
    body.forEach((value, key) => copy.append(key, value));
    return copy;
  }
  return body;
}
async function readRequestBody(request, signal) {
  if (!signal || request.body === null) {
    return new Uint8Array(await request.arrayBuffer());
  }
  const reader = request.body.getReader();
  if (signal.aborted) {
    await reader.cancel(abortReason(signal)).catch(() => {
      return;
    });
    throw abortReason(signal);
  }
  const onAbort = () => {
    reader.cancel(abortReason(signal)).catch(() => {
      return;
    });
  };
  signal.addEventListener("abort", onAbort, { once: true });
  const chunks = [];
  let total = 0;
  try {
    for (;; ) {
      const { done, value } = await reader.read();
      if (signal.aborted) {
        throw abortReason(signal);
      }
      if (done) {
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  chunks.reduce((offset, chunk) => (combined.set(chunk, offset), offset + chunk.byteLength), 0);
  return combined;
}
var dropsRedirectBody = (status, method) => status === 303 && method !== "GET" && method !== "HEAD" || (status === 301 || status === 302) && method === "POST";
function advanceRedirect(currentUrl, currentMethod, headers, body, status, location, hasUnreplayableBody) {
  const nextUrl = new URL(location, currentUrl);
  if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
    throw new TypeError(`Unsupported redirect protocol: ${nextUrl.protocol}`);
  }
  headers.delete("host");
  headers.delete("proxy-authorization");
  if (nextUrl.origin !== currentUrl.origin) {
    headers.delete("authorization");
    headers.delete("cookie");
  }
  if (dropsRedirectBody(status, currentMethod)) {
    BODY_HEADERS.forEach((name) => headers.delete(name));
    return { url: nextUrl, method: "GET", body: undefined };
  }
  if (hasUnreplayableBody) {
    throw new TypeError(`Cannot follow ${status} redirect for a request whose body was already sent`);
  }
  return { url: nextUrl, method: currentMethod, body };
}
async function fetchWithNodeEnvProxy(input, init, env = process.env) {
  if (!hasEnvProxy(env)) {
    return globalThis.fetch(input, init);
  }
  const initialResolved = resolveHttpProxy(input, env);
  const redirectMode = init?.redirect ?? "follow";
  if (!initialResolved && redirectMode !== "follow") {
    return globalThis.fetch(input, init);
  }
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) {
    throw abortReason(signal);
  }
  let currentUrl;
  let currentMethod;
  let headers;
  let body;
  let resolved;
  let redirects = 0;
  if (!initialResolved) {
    try {
      currentUrl = input instanceof URL ? input : new URL(input);
    } catch {
      return globalThis.fetch(input, init);
    }
    if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
      return globalThis.fetch(input, init);
    }
    const initialMethod = init?.method;
    const initialHeaders = new Headers(init?.headers);
    const stableBody = snapshotMutableBody(init?.body);
    const direct = await globalThis.fetch(input, {
      ...init,
      method: initialMethod,
      headers: initialHeaders,
      body: stableBody,
      redirect: "manual"
    });
    const location = direct.headers.get("location");
    if (!REDIRECT_STATUSES.has(direct.status) || !location) {
      return direct;
    }
    await direct.body?.cancel().catch(() => {
      return;
    });
    currentMethod = (initialMethod ?? "GET").toUpperCase();
    const isStreamBody = stableBody instanceof ReadableStream;
    let replayableBody;
    if (!dropsRedirectBody(direct.status, currentMethod) && stableBody != null && !isStreamBody) {
      const materialized = new Request(currentUrl, {
        method: initialMethod,
        headers: initialHeaders,
        body: stableBody
      });
      headers = new Headers(materialized.headers);
      replayableBody = await readRequestBody(materialized, signal);
    } else {
      headers = new Headers(initialHeaders);
    }
    ({
      url: currentUrl,
      method: currentMethod,
      body
    } = advanceRedirect(currentUrl, currentMethod, headers, replayableBody, direct.status, location, isStreamBody));
    resolved = resolveHttpProxy(currentUrl, env);
    redirects = 1;
  } else {
    const request = init ? new Request(input, { ...init, signal: undefined }) : new Request(input);
    currentUrl = initialResolved.targetUrl;
    currentMethod = request.method.toUpperCase();
    headers = new Headers(request.headers);
    body = currentMethod === "GET" || currentMethod === "HEAD" || request.body === null ? undefined : await readRequestBody(request, signal);
    resolved = initialResolved;
  }
  for (;; redirects += 1) {
    const response = resolved ? await sendProxiedHttpRequest(resolved.proxyUrl, resolved.targetUrl, {
      method: currentMethod,
      headers,
      body,
      signal,
      rejectRedirect: redirectMode === "error"
    }) : await globalThis.fetch(currentUrl, {
      method: currentMethod,
      headers,
      body,
      redirect: "manual",
      signal
    });
    const location = response.headers.get("location");
    if (!REDIRECT_STATUSES.has(response.status) || redirectMode === "manual" || redirectMode !== "error" && !location) {
      return stampResponseMeta(response, currentUrl, redirects > 0);
    }
    await response.body?.cancel().catch(() => {
      return;
    });
    if (redirectMode === "error" || redirects >= MAX_REDIRECTS) {
      throw new TypeError(redirectMode === "error" ? `Unexpected redirect (${response.status})` : `Too many redirects (>${MAX_REDIRECTS})`);
    }
    ({
      url: currentUrl,
      method: currentMethod,
      body
    } = advanceRedirect(currentUrl, currentMethod, headers, body, response.status, location, false));
    resolved = resolveHttpProxy(currentUrl, env);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/network/http-client.ts
async function fetchThroughNodeProxy(proxy, url, init) {
  const normalized = normalizeProxyUrl(proxy.httpProxyUrl);
  if (!normalized.ok || !normalized.value) {
    throw new Error("Proxy settings are invalid");
  }
  const proxyUrl = new URL(normalized.value);
  if (proxyUrl.protocol !== "http:" && proxyUrl.protocol !== "https:") {
    throw new Error(`Unsupported proxy protocol for headless fetch: ${proxyUrl.protocol}`);
  }
  const port = proxyUrl.port ? Number(proxyUrl.port) : proxyUrl.protocol === "https:" ? 443 : 80;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Proxy settings are invalid");
  }
  return fetchWithNodeEnvProxy(url, init, buildConfiguredProxyEnv(proxy));
}
var nodeHttpClient = {
  fetch: (url, init) => fetchWithNodeEnvProxy(url, init),
  appliesConfiguredProxy: false,
  fetchThroughProxy: fetchThroughNodeProxy,
  proxySession: () => null
};
var current = nodeHttpClient;
function getMainHttpClient() {
  return current;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/posthog-transport.ts
var POSTHOG_FLUSH_AT = 20;
var POSTHOG_FLUSH_INTERVAL_MS = 1e4;
function shouldOptOutSdkAtInit(consent) {
  return consent.effective === "disabled";
}
var sdk = null;
var sdkLoad = null;
function loadPostHogSdk() {
  return sdkLoad ??= Promise.resolve().then(() => (init_index_node(), exports_index_node)).then((module) => {
    sdk = module;
  });
}
var isPostHogSdkLoaded = () => sdk !== null;
function createPostHogClient(writeKey, consent) {
  if (!sdk) {
    throw new Error("PostHog SDK is not loaded");
  }
  const client = new sdk.PostHog(writeKey, {
    host: "https://us.i.posthog.com",
    flushAt: POSTHOG_FLUSH_AT,
    flushInterval: POSTHOG_FLUSH_INTERVAL_MS,
    disableGeoip: true,
    maxQueueSize: 5000,
    fetch: (url, options) => getMainHttpClient().fetch(url, { ...options, credentials: "omit" })
  });
  if (shouldOptOutSdkAtInit(consent)) {
    client.optOut();
  }
  return client;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/posthog-client-start.ts
var writeKey = null;
var storeRef = null;
var firstFlushTimer = null;
var heldCaptures = [];
function isStartDeferred() {
  return writeKey !== null;
}
function holdCapture(message, start) {
  heldCaptures.push({ ...message, timestamp: new Date });
  if (heldCaptures.length >= POSTHOG_FLUSH_AT) {
    start();
    return;
  }
  if (firstFlushTimer) {
    return;
  }
  firstFlushTimer = setTimeout(() => {
    firstFlushTimer = null;
    start().then((client) => client?.flush()).catch((err) => console.warn("[telemetry] first flush failed:", err));
  }, POSTHOG_FLUSH_INTERVAL_MS);
  firstFlushTimer.unref?.();
}
function consentAllows() {
  return storeRef !== null && resolveConsent(storeRef.getSettings()).effective === "enabled";
}
function retireFirstFlushDeadline() {
  if (firstFlushTimer) {
    clearTimeout(firstFlushTimer);
    firstFlushTimer = null;
  }
}
function replayHeld(client, held) {
  let enqueued = 0;
  const stopListening = client.on("capture", (payload) => {
    if (payload !== null && typeof payload === "object" && ++enqueued >= POSTHOG_FLUSH_AT) {
      stopListening();
      retireFirstFlushDeadline();
    }
  });
  for (const message of held) {
    client.capture(message);
  }
}
function takeStart() {
  if (writeKey === null) {
    return null;
  }
  const held = heldCaptures.splice(0);
  const start = { writeKey, held: consentAllows() ? held : [] };
  writeKey = null;
  return start;
}
function resetStart() {
  writeKey = null;
  storeRef = null;
  heldCaptures.length = 0;
  retireFirstFlushDeadline();
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/picker-accept-rollup.ts
var utcDay = (now) => Math.floor(now / 86400000);
function save(store, telemetry, day, counts) {
  try {
    store.updateSettings({ telemetry: { ...telemetry, pickerAccepts: { day, counts } } });
    return true;
  } catch (err) {
    console.warn("[telemetry] failed to save picker counts", err);
    return false;
  }
}
function flushPickerAccepts(now, store, emit) {
  const telemetry = store?.getSettings().telemetry;
  const saved = telemetry?.pickerAccepts;
  if (!store || !telemetry || !saved || saved.day === utcDay(now) || saved.counts.length === 0) {
    return true;
  }
  if (!save(store, telemetry, utcDay(now), [])) {
    return false;
  }
  const usageDay = new Date(saved.day * 86400000).toISOString().slice(0, 10);
  if (isBeforeSharingResumed(telemetry, usageDay)) {
    return true;
  }
  for (const [agentKind, itemKind, count] of saved.counts) {
    emit("native_chat_picker_accepts_daily", {
      agent_kind: agentKind,
      item_kind: itemKind,
      accept_count: count,
      usage_day: usageDay
    });
  }
  return true;
}
function rollUpPickerAccept(props, now, store, emit) {
  if (!flushPickerAccepts(now, store, emit)) {
    return false;
  }
  const parsed = nativeChatPickerItemAcceptedSchema.safeParse(props);
  const telemetry = store.getSettings().telemetry;
  if (!parsed.success || !telemetry) {
    return false;
  }
  const accept = parsed.data;
  const saved = telemetry.pickerAccepts;
  const today = saved?.day === utcDay(now) ? saved.counts : [];
  let counted = false;
  const counts = today.map(([agentKind, itemKind, count]) => {
    const match = agentKind === accept.agent_kind && itemKind === accept.item_kind;
    counted ||= match;
    return [agentKind, itemKind, match ? count + 1 : count];
  });
  if (!counted) {
    counts.push([accept.agent_kind, accept.item_kind, 1]);
  }
  return save(store, telemetry, utcDay(now), counts);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/agent-dashboard-active-days.ts
var trackedDashboardActiveDays = new Map;
function getDashboardActiveSurface(name, props) {
  if (name !== "agent_dashboard_active" || !props || typeof props !== "object" || !("surface" in props)) {
    return null;
  }
  return props.surface === "in_window" || props.surface === "popout" ? props.surface : null;
}
function isDashboardActiveDayTracked(surface, day) {
  return (trackedDashboardActiveDays.get(surface) ?? -1) >= day;
}
function resolveTrackedDashboardActive(name, props, now) {
  const surface = getDashboardActiveSurface(name, props);
  if (!surface) {
    return null;
  }
  const day = Math.floor(now / 86400000);
  return { surface, day, alreadyTracked: isDashboardActiveDayTracked(surface, day) };
}
function shouldSkipPersistedDashboardActiveDay(settings, surface, day) {
  if (settings.experimentalAgentDashboardPopout !== true) {
    return true;
  }
  const savedDay = settings.telemetry?.agentDashboardActiveDays?.[surface] ?? -1;
  if (savedDay >= day) {
    trackedDashboardActiveDays.set(surface, savedDay);
    return true;
  }
  return false;
}
function saveDashboardActiveDay(store, settings, surface, day) {
  if (!settings.telemetry) {
    return;
  }
  trackedDashboardActiveDays.set(surface, day);
  try {
    store.updateSettings({
      telemetry: {
        ...settings.telemetry,
        agentDashboardActiveDays: { ...settings.telemetry.agentDashboardActiveDays, [surface]: day }
      }
    });
  } catch (err) {
    console.warn("[telemetry] failed to persist dashboard daily usage limit", err);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-write/windows-retry-file-operations.ts
var sleepBuffer = new Int32Array(new SharedArrayBuffer(4));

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

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-retry-budget.ts
var HARDENING_RETRY_CEILING_MS = 30 * 60000;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts
import { createRequire as createRequire3 } from "node:module";
import { basename, dirname as dirname3, isAbsolute as isAbsolute3, join as join2, relative as relative2, toNamespacedPath } from "node:path";
import { pathToFileURL } from "node:url";
var __dirname = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage", __filename = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts";
var compiledExecutable = isBunCompiledExecutable();
var nativeLookupDirectory = compiledExecutable ? dirname3(process.execPath) : basename(__dirname) === "secure-storage" && (basename(__filename) === "windows-security-addon.ts" || basename(__filename) === "windows-security-addon.js") ? join2(__dirname, "..") : __dirname;
var requireFromHere = createRequire3(compiledExecutable ? join2(nativeLookupDirectory, "package.json") : nativeLookupDirectory === __dirname ? __filename : new URL(`../${basename(__filename)}`, pathToFileURL(__filename)));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-file.ts
var UNSUPPORTED_DIRECTORY_FSYNC_CODES = new Set(["EINVAL", "ENOTSUP", "EOPNOTSUPP"]);
var hardenedPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
var hardenedDirectoryPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-content/node-bounded-file-reader.ts
var MIN_GROWTH_BYTES = 64 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/host-store/runtime-e2ee-keypair-file.ts
var MAX_E2EE_KEYPAIR_FILE_BYTES = 8 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/updater/releases/updater-fallback.ts
var import_semver = __toESM(require_semver2());
function parseComparableSemver(value) {
  const parsed = import_semver.parse(value.trim().replace(/^V/, "v"));
  return parsed?.prerelease.some((id) => typeof id === "string" && /^\d+$/.test(id)) ? null : parsed;
}
function compareVersions(left, right) {
  const leftSemver = parseComparableSemver(left);
  const rightSemver = parseComparableSemver(right);
  return leftSemver && rightSemver ? leftSemver.compare(rightSemver) : compareAppVersions(left, right);
}
var isValidVersion = isValidAppVersion;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/filesystem/local-file-io/local-regular-file-read.ts
import { constants as constants2 } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/filesystem/asar-transparent-fs.ts
var __filename = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/filesystem/asar-transparent-fs.ts";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/filesystem/local-file-io/local-regular-file-read.ts
var LOCAL_READ_OPEN_FLAGS = constants2.O_RDONLY | (constants2.O_NONBLOCK ?? 0);
var LOCAL_WRITE_PROBE_FLAGS = constants2.O_WRONLY | (constants2.O_NONBLOCK ?? 0);
var READ_CHUNK_BYTES = 1024 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/updater/rollout/rollout-flags.ts
var BAKED_ON = new Set([
  "journal-stored-output-writes",
  "journal-text-tail-writes"
]);
var BAKED_OFF = new Set(["legacy-journal-delete"]);
var rolloutFlagEntrySchema = lazyZodSchema(() => object({
  state: _enum(["default", "off", "on"]),
  percent: number2().min(0).max(100).optional(),
  minVersion: string2().refine(isValidVersion).optional(),
  maxVersion: string2().refine(isValidVersion).optional()
}).refine((entry) => entry.minVersion === undefined || entry.maxVersion === undefined || compareVersions(entry.minVersion, entry.maxVersion) <= 0));
var campaignRolloutSchema = lazyZodSchema(() => object({
  rollout: object({
    version: literal(1),
    flags: record(string2(), unknown())
  })
}));
var listeners2 = new Set;
var MAX_CACHE_BYTES = 64 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/telemetry/client.ts
var TELEMETRY_ENABLED = true;
var BUILD_IDENTITY = typeof ORCA_BUILD_IDENTITY !== "undefined" ? ORCA_BUILD_IDENTITY : globalThis.ORCA_BUILD_IDENTITY ?? null;
var WRITE_KEY = typeof ORCA_POSTHOG_WRITE_KEY !== "undefined" ? ORCA_POSTHOG_WRITE_KEY : globalThis.ORCA_POSTHOG_WRITE_KEY ?? null;
var IS_OFFICIAL_BUILD = (BUILD_IDENTITY === "stable" || BUILD_IDENTITY === "rc") && typeof WRITE_KEY === "string" && WRITE_KEY.length > 0;
var posthog = null;
var commonProps = null;
var shuttingDown = false;
var storeRef2 = null;
var telemetryAdmissionListeners = new Set;
async function startPostHogClient() {
  if (!posthog && isStartDeferred()) {
    await loadPostHogSdk().catch((err) => {
      resetStart();
      console.warn("[telemetry] PostHog SDK failed to load:", err);
    });
  }
  return ensurePostHogClient();
}
function ensurePostHogClient() {
  const start = posthog || !isPostHogSdkLoaded() ? null : takeStart();
  if (!start || !storeRef2) {
    return posthog;
  }
  try {
    posthog = createPostHogClient(start.writeKey, resolveConsent(storeRef2.getSettings()));
    replayHeld(posthog, start.held);
  } catch (err) {
    console.warn("[telemetry] PostHog client failed to start or replay held events:", err);
  }
  return posthog;
}
var telemetrySettings = () => storeRef2?.getSettings().telemetry;
function track(name, props) {
  if (!IS_OFFICIAL_BUILD || !TELEMETRY_ENABLED) {
    return false;
  }
  const now = Date.now();
  const sampleRate = telemetryEventSampleRate(name, props, now, telemetrySettings);
  if (shuttingDown || !posthog && !isStartDeferred() || !commonProps || !storeRef2 || posthog?.optedOut) {
    return false;
  }
  const sampledOut = sampleRate < 1 && Math.random() >= sampleRate;
  const milestoneDay = observationDay(name);
  if (sampledOut && milestoneDay === null) {
    return false;
  }
  const dashboardActive = resolveTrackedDashboardActive(name, props, now);
  if (dashboardActive?.alreadyTracked) {
    return false;
  }
  const withinBudget = !sampledOut && consumeBurstToken(name);
  if (!withinBudget && milestoneDay === null) {
    return false;
  }
  const settings = storeRef2.getSettings();
  const consent = resolveConsent(settings);
  if (consent.effective !== "enabled") {
    return false;
  }
  const result = validate2(name, props);
  if (!result.ok) {
    return false;
  }
  if (milestoneDay !== null) {
    record2(name, result.props, settings, milestoneDay);
  }
  if (!withinBudget) {
    return false;
  }
  if (dashboardActive && shouldSkipPersistedDashboardActiveDay(settings, dashboardActive.surface, dashboardActive.day)) {
    return false;
  }
  const mainOwnedProps = name === "app_opened" ? {
    agent_dashboard_enabled: settings.experimentalAgentDashboardPopout === true,
    bun_aot_runtime_enabled: settings.experimentalBunAotRuntime === true,
    automatic_account_switching: settings.automaticAccountSwitching === true
  } : sampleRate < 1 ? { sample_rate: sampleRate } : {};
  if (name === "native_chat_picker_item_accepted") {
    return rollUpPickerAccept(result.props, now, storeRef2, track);
  }
  enqueueCapture(name, { ...result.props, ...mainOwnedProps });
  noteTelemetryEventQueued(name, result.props, now, storeRef2);
  if (dashboardActive) {
    saveDashboardActiveDay(storeRef2, settings, dashboardActive.surface, dashboardActive.day);
  }
  return true;
}
function enqueueCapture(name, props) {
  if (!commonProps) {
    throw new Error("telemetry common props missing");
  }
  const message = {
    distinctId: commonProps.install_id,
    event: name,
    properties: { ...commonProps, ...props, $process_person_profile: false }
  };
  if (posthog) {
    posthog.capture(message);
  } else {
    holdCapture(message, startPostHogClient);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/workspace-layout/layout-owner-startup.ts
var LAYOUT_OWNER_BUILD_ENABLED = typeof ORCA_LAYOUT_OWNER !== "undefined" && ORCA_LAYOUT_OWNER === "main";
var LAYOUT_OWNER_ENV = "ORCA_LAYOUT_OWNER";
var LAYOUT_OWNER_RESOLVED_ENV = "ORCA_LAYOUT_OWNER_RESOLVED";
var LAYOUT_OWNER_GLOBAL = "__orcaLayoutOwner";
var LAYOUT_OWNER_META_NAME = "orca-layout-owner";
function parseLayoutOwner(value) {
  const word = typeof value === "string" ? value.trim() : "";
  return word === "main" || word === "window" ? word : null;
}
function readStartupLayoutOwner(scope, warn) {
  const raw = readRawStartupLayoutOwner(scope);
  if (raw === undefined) {
    return "window";
  }
  const owner = parseLayoutOwner(raw);
  if (!owner) {
    warn(`[layout-owner] unknown layout owner ${JSON.stringify(raw)}; using the window path`);
  }
  return owner ?? "window";
}
function readRawStartupLayoutOwner(scope) {
  if (scope[LAYOUT_OWNER_GLOBAL] !== undefined) {
    return scope[LAYOUT_OWNER_GLOBAL];
  }
  const meta = scope.document?.querySelector(`meta[name="${LAYOUT_OWNER_META_NAME}"]`);
  if (meta) {
    return meta.getAttribute("content") ?? undefined;
  }
  const env = scope.process?.env;
  return env?.[LAYOUT_OWNER_RESOLVED_ENV] ?? env?.[LAYOUT_OWNER_ENV];
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/workspace-layout/layout-owner-switch.ts
var ORCA_LAYOUT_OWNER_IS_MAIN = typeof ORCA_LAYOUT_OWNER !== "undefined" && ORCA_LAYOUT_OWNER === "main" && readStartupLayoutOwner(globalThis, (message) => console.warn(message)) === "main";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-agent-session-methods.ts
var MOBILE_AGENT_SESSION_RPC_METHODS = [
  "agentSession.createSupport",
  "agentSession.agents",
  "agentSession.create",
  "agentSession.ensure",
  "agentSession.reveal",
  "agentSession.send",
  "agentSession.cancel",
  "agentSession.continueInterrupted",
  "agentSession.queuedMessageSend",
  "agentSession.queuedMessageDelete",
  "agentSession.queuedMessageMove",
  "agentSession.queuedMessageUpdate",
  "agentSession.queuedMessageEditHold",
  "agentSession.queuedMessagesResume",
  "agentSession.queuedMessagesSendAll",
  "agentSession.close",
  "agentSession.delete",
  "agentSession.rename",
  "agentSession.respondToApproval",
  "agentSession.respondToQuestion",
  "agentSession.setOption",
  "agentSession.handoffStatus",
  "agentSession.options",
  "agentSession.modelCatalog",
  "agentSession.conversationCommand",
  "agentSession.threadGoal",
  "agentSession.commands",
  "agentSession.mcp",
  "agentSession.accountUsage",
  "agentSession.history",
  "agentSession.currentRequests",
  "agentSession.subscribe",
  "agentSession.unsubscribe",
  "agentSession.liveTextShown",
  "agentSession.subscribeStatus",
  "agentSession.readVisual",
  "agentSession.readVisualImage",
  "agentSession.item",
  "agentSession.sendRecorded",
  "agentSession.earlierOperations",
  "agentSession.rewind",
  "agentSession.rewindCheckpoint",
  "agentSession.restartResumable",
  "agentSession.restartContinue",
  "agentSession.restartLaunchSettled",
  "agentSession.restartResumableDismiss",
  "agentSession.cancelUsageLimitContinue",
  "agentSession.skipAsyncQuestions",
  "agentSessionAttachment.uploadStart",
  "agentSessionAttachment.uploadAppend",
  "agentSessionAttachment.uploadCommit",
  "agentSessionAttachment.uploadAbort",
  "agentSessionAttachment.read",
  "agentSessionAttachment.readTextChunk",
  "agentSession.hold",
  "agentSession.release"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/bots/bot-agents.ts
var BOT_AGENTS = [
  "claude",
  "codex",
  "antigravity",
  "grok",
  "opencode",
  "omp",
  "pi",
  "cursor",
  "hermes",
  "copilot",
  "opencode2",
  "kimi",
  "kiro",
  "aug",
  "goose",
  "kilo",
  "mimo-code",
  "gemini",
  "droid",
  "qwen-code",
  "cline",
  "devin",
  "codebuddy",
  "dsh",
  "qoder-cn"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/bots/bot-team-shares.ts
var BOT_MAX_SHARES = 50;
var MAX_SHARE_EMAIL_LENGTH = 254;
function normalizeShareEmail(email) {
  return email.trim().toLowerCase();
}
var BotShareIdSchema = lazyZodSchema(() => string2().regex(/^[A-Za-z0-9_-]{1,128}$/));
var BotShareEmailSchema = lazyZodSchema(() => email2().max(MAX_SHARE_EMAIL_LENGTH).refine((email) => email === normalizeShareEmail(email)));
var BotShareSchema = lazyZodSchema(() => discriminatedUnion("kind", [
  object({
    kind: literal("account"),
    shareId: BotShareIdSchema,
    accountId: string2().min(1).max(128),
    name: string2().min(1).optional(),
    email: BotShareEmailSchema,
    addedAt: number2(),
    acceptedAt: number2().optional(),
    declinedAt: number2().optional(),
    homeSessionId: string2().min(1).optional(),
    homeStartedAt: number2().optional().catch(undefined),
    homeAgent: object({ sessionId: string2().min(1), agent: _enum(BOT_AGENTS) }).optional().catch(undefined)
  }),
  object({
    kind: literal("invite"),
    shareId: BotShareIdSchema,
    email: BotShareEmailSchema,
    addedAt: number2(),
    emailedAt: number2().optional()
  })
]));
function botItemActivityMarksSchema() {
  return record(string2().min(1), object({
    seen: number2().int().positive().optional(),
    cleared: number2().int().positive().optional(),
    unread: number2().int().positive().optional()
  }).strict());
}
var BotSharePeopleFields = {
  itemsSeenBy: lazyZodSchema(() => record(string2(), number2().int().nonnegative()).optional().catch(undefined)),
  itemsClearedBy: lazyZodSchema(() => record(string2(), number2().int().nonnegative()).optional().catch(undefined)),
  itemActivityMarksBy: lazyZodSchema(() => record(string2(), botItemActivityMarksSchema()).optional().catch(undefined)),
  shareViewer: lazyZodSchema(() => object({
    accountId: string2(),
    ownerName: string2().nullable().transform((value) => value?.trim() || null),
    ownerHomeSessionId: string2().optional(),
    ownerHomeStartedAt: number2().optional().catch(undefined),
    teammates: array(object({
      accountId: string2(),
      name: string2().transform((value) => value.trim()),
      joined: literal(true).optional(),
      homeSessionId: string2().optional(),
      homeStartedAt: number2().optional().catch(undefined)
    }))
  }).optional().catch(undefined))
};
var BotSharesSchema = lazyZodSchema(() => array(unknown()).transform((entries) => entries.flatMap((entry) => BotShareSchema.safeParse(entry).data ?? []).slice(0, BOT_MAX_SHARES)));
var BOT_SHARES_FULL = `An agent can be shared with up to ${BOT_MAX_SHARES} people.`;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/bots/agent-card-contract.ts
var CardId = lazyZodSchema(() => string2().min(1).max(32));
var AgentCardSchema = lazyZodSchema(() => object({
  mascot: CardId.optional(),
  color: CardId.optional(),
  outfit: CardId.optional(),
  services: array(CardId).max(8).optional()
}).optional().catch(undefined));

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/bots/bot-share-phone.ts
var Id = lazyZodSchema(() => string2().min(1).max(128));
var Name = lazyZodSchema(() => string2().min(1).max(200));
var SealKey = lazyZodSchema(() => string2().regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/));
var BotShareCredentialHashSchema = lazyZodSchema(() => string2().regex(/^[A-Za-z0-9_-]{43}$/));
var BotShareProvisionPhoneParams = lazyZodSchema(() => object({
  devicePublicKey: string2().refine(isDevicePublicKeyB64, "Invalid device key"),
  sealKey: SealKey,
  credentialHash: BotShareCredentialHashSchema
}));
var BotShareProvisionedPhone = lazyZodSchema(() => object({ deviceId: Id, sealedOffer: string2().min(1) }));
var BotShareRevokePhoneParams = lazyZodSchema(() => object({ deviceId: Id }));
var SHARED_BOTS_PHONE_LIST_METHOD = "sharedBots.phone.list";
var SHARED_BOTS_PHONE_PROVISION_METHOD = "sharedBots.phone.provision";
var SharedBotPhoneShare = lazyZodSchema(() => object({
  shareId: BotShareIdSchema,
  botId: Id,
  botName: Name,
  ownerName: Name,
  environmentId: Id,
  accountId: Id.optional()
}));
var SharedBotPhoneRequest = lazyZodSchema(() => object({
  shareId: BotShareIdSchema,
  botId: Id,
  botName: Name,
  ownerName: Name,
  botPurpose: string2().min(1).max(1000).optional(),
  agentCard: AgentCardSchema
}));
var SharedBotsPhoneList = lazyZodSchema(() => object({
  shares: array(SharedBotPhoneShare),
  requests: array(SharedBotPhoneRequest).max(50).optional()
}));
var SHARED_BOTS_PHONE_ACCEPT_METHOD = "sharedBots.phone.accept";
var SHARED_BOTS_PHONE_DECLINE_METHOD = "sharedBots.phone.decline";
var SharedBotsPhoneAnswerParams = lazyZodSchema(() => object({ shareId: BotShareIdSchema }));
var SharedBotsPhoneAnswer = lazyZodSchema(() => object({ answered: boolean2() }));
var SharedBotsPhoneProvisionParams = lazyZodSchema(() => BotShareProvisionPhoneParams.extend({
  shareId: BotShareIdSchema
}));
var SharedBotPhoneGrant = SharedBotPhoneShare.extend({
  v: lazyZodSchema(() => literal(1)),
  connectorOrigin: lazyZodSchema(() => string2().url().max(2048)),
  hostKey: SealKey,
  sealedOffer: lazyZodSchema(() => string2().min(1))
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/sidebar-list/feed/sidebar-inputs-switch.ts
var ORCA_SIDEBAR_INPUTS_IS_MAIN = typeof ORCA_SIDEBAR_INPUTS !== "undefined" && ORCA_SIDEBAR_INPUTS === "main";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-host-update-methods.ts
var MOBILE_HOST_UPDATE_RPC_METHODS = [
  "agentCliUpdate.check",
  "agentCliUpdate.run",
  "updater.getStatus",
  "updater.check",
  "updater.download",
  "updater.install",
  "updater.restartImpact"
];
var MOBILE_MANAGED_SERVER_RPC_METHODS = [
  "managedServer.status",
  "managedServer.update"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-paired-desktop-methods.ts
var PAIRED_DESKTOP_METHODS = [
  "mobileWeb.bundle.brotliRange",
  "mobileWeb.bundle.chunk",
  "mobileWeb.bundle.localeCatalog",
  "mobileWeb.bundle.manifest",
  "mobileWeb.bundle.range",
  "notifications.getMissedSince",
  "notifications.registerPush",
  "notifications.subscribe",
  "notifications.testPush",
  "notifications.unregisterPush",
  "notifications.unsubscribe",
  "pairing.getEndpoints",
  "pairing.getDirectEndpoints",
  "pairing.provisionRelay",
  "pairing.registerDeviceKey",
  "pairing.exchangeTicket",
  SHARED_BOTS_PHONE_LIST_METHOD,
  SHARED_BOTS_PHONE_PROVISION_METHOD,
  SHARED_BOTS_PHONE_ACCEPT_METHOD,
  SHARED_BOTS_PHONE_DECLINE_METHOD,
  "mobileRelay.hosts.list",
  "mobileRelay.hosts.worktrees",
  "mobileRelay.hosts.unwatchRows",
  "mobileRelay.projectSections",
  "speech.dictation.cancel",
  "speech.dictation.chunk",
  "speech.dictation.finish",
  "speech.dictation.setup",
  "speech.dictation.start",
  "speech.models.delete",
  "speech.models.download",
  "speech.models.list",
  "runtime.clientCapabilities.update",
  "runtime.clientEvents.subscribe",
  "runtime.clientEvents.unsubscribe",
  "diagnostics.memory",
  "stats.summary",
  "ui.get",
  "ui.recordFeatureInteraction",
  "ui.set",
  "accounts.consumeCodexResetCredit",
  "accounts.useClaudeResetGrant",
  "accounts.hostSignInCancel",
  "accounts.hostSignInStart",
  "accounts.hostSignInSubmitCode",
  "accounts.hostSignInWait",
  "accounts.list",
  "accounts.renameClaude",
  "accounts.renameCodex",
  "accounts.selectClaude",
  "accounts.selectCodex",
  "accounts.selectCodexForTarget",
  "accounts.selectData",
  "accounts.subscribe",
  "accounts.unsubscribe",
  "github.project.addIssueCommentBySlug",
  "github.project.clearItemField",
  "github.project.deleteIssueCommentBySlug",
  "github.project.listAccessible",
  "github.project.listAssignableUsersBySlug",
  "github.project.listIssueTypesBySlug",
  "github.project.listLabelsBySlug",
  "github.project.listViews",
  "github.project.resolveRef",
  "github.project.updateIssueBySlug",
  "github.project.updateIssueCommentBySlug",
  "github.project.updateIssueTypeBySlug",
  "github.project.updateItemField",
  "github.project.updatePullRequestBySlug",
  "github.project.viewTable",
  "github.project.workItemDetailsBySlug",
  "settings.get",
  "settings.getTerminalQuickCommands",
  "settings.mutateNativeChatSessionOptions",
  "settings.update",
  "settings.updateTerminalQuickCommands",
  "terminal.getAutoRestoreFit",
  "terminal.setAutoRestoreFit",
  "sidebarInputs.repoIcons",
  ...MOBILE_MANAGED_SERVER_RPC_METHODS,
  ...ORCA_SIDEBAR_INPUTS_IS_MAIN ? ["ui.setCollapsed", "sidebarInputs.read"] : []
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-bot-methods.ts
var MOBILE_BOT_RPC_METHODS = [
  "bots.access.decide",
  "bots.access.list",
  "bots.access.redeem",
  "bots.activity",
  "bots.agentChoices",
  "bots.avatar.read",
  "bots.avatar.upload",
  "bots.chat.open",
  "bots.chat.reset",
  "bots.chatTree",
  "bots.chats",
  "bots.chats.own",
  "bots.chats.search",
  "bots.chats.seen",
  "bots.chats.unseen",
  "bots.composio.add",
  "bots.composio.app",
  "bots.composio.apps",
  "bots.composio.cancelConnect",
  "bots.composio.checkLimit",
  "bots.composio.connect",
  "bots.composio.connections",
  "bots.composio.declineKey",
  "bots.composio.disconnect",
  "bots.composio.eventsByHand",
  "bots.composio.eventsStatus",
  "bots.composio.key",
  "bots.composio.remove",
  "bots.composio.removeKey",
  "bots.composio.setKey",
  "bots.composio.setUpEvents",
  "bots.composio.startSetup",
  "bots.composio.status",
  "bots.connect.cancel",
  "bots.connect.redeem",
  "bots.connect.start",
  "bots.connect.wait",
  "bots.create",
  "bots.delete",
  "bots.github.setDefaultBot",
  "bots.github.state",
  "bots.github.unlink",
  "bots.github.users",
  "bots.googleSetup.answer",
  "bots.googleSetup.read",
  "bots.googleSetup.start",
  "bots.groups.create",
  "bots.groups.delete",
  "bots.groups.list",
  "bots.groups.newThread",
  "bots.groups.read",
  "bots.groups.renameThread",
  "bots.groups.reorder",
  "bots.groups.send",
  "bots.groups.stop",
  "bots.groups.turnRows",
  "bots.groups.update",
  "bots.import.sources",
  "bots.items.owner.comment",
  "bots.items.owner.list",
  "bots.items.owner.opened",
  "bots.items.owner.show",
  "bots.items.owner.snooze",
  "bots.items.owner.status",
  "bots.kickoff.retry",
  "bots.linear.members",
  "bots.linear.setDefaultBot",
  "bots.linear.state",
  "bots.linear.unlink",
  "bots.list",
  "bots.lookAround.lookNow",
  "bots.lookAround.set",
  "bots.memory.edit",
  "bots.memory.forget",
  "bots.memory.history",
  "bots.memory.undo",
  "bots.offer.answer",
  "bots.request.outcome",
  "bots.roster",
  "bots.sendRunAgain",
  "bots.session.start",
  "bots.share.prepare",
  "bots.share.publish",
  "bots.share.review",
  "bots.share.status",
  "bots.share.stop",
  "bots.share.view",
  "bots.skillProjects.scan",
  "bots.slack.adoptApp",
  "bots.slack.forgetGrant",
  "bots.slack.handOff",
  "bots.slack.members",
  "bots.slack.remove",
  "bots.slack.saveGrant",
  "bots.slack.setPostAs",
  "bots.slack.setUpApp",
  "bots.slack.state",
  "bots.suggestions.dismiss",
  "bots.suggestions.start",
  "bots.takeOver",
  "bots.tidyUp.get",
  "bots.tidyUp.now",
  "bots.tidyUp.undo",
  "bots.tools.add",
  "bots.tools.cancelProblems",
  "bots.tools.connect",
  "bots.tools.context",
  "bots.tools.details",
  "bots.tools.finishSignIn",
  "bots.tools.list",
  "bots.tools.problems",
  "bots.tools.remove",
  "bots.tools.setHostMcpServers",
  "bots.tools.signIn.cancel",
  "bots.tools.signIn.finish",
  "bots.tools.signIn.start",
  "bots.tools.signIn.wait",
  "bots.tools.signInStatus",
  "bots.tools.update",
  "bots.upNext.seen",
  "bots.upNext.unseen",
  "bots.update",
  "google.bot.set",
  "google.client.export",
  "google.client.import",
  "google.default.set",
  "google.disconnect",
  "google.finishSignIn",
  "google.signIn.cancel",
  "google.signIn.start",
  "google.signIn.wait",
  "google.status",
  "webhooks.calls",
  "webhooks.card",
  "webhooks.delete",
  "webhooks.list",
  "webhooks.pause",
  "webhooks.reveal",
  "webhooks.rotate",
  "webhooks.sample",
  "webhooks.secret"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-mcp-server-methods.ts
var MOBILE_MCP_SERVER_RPC_METHODS = [
  "mcpServers.add",
  "mcpServers.agentFiles.allow",
  "mcpServers.cancelProblems",
  "mcpServers.copy",
  "mcpServers.details",
  "mcpServers.discover",
  "mcpServers.list",
  "mcpServers.move",
  "mcpServers.previewPaste",
  "mcpServers.problems",
  "mcpServers.remove",
  "mcpServers.sessions.restart",
  "mcpServers.sessions.stale",
  "mcpServers.setAgentEnabled",
  "mcpServers.setSharedProcess",
  "mcpServers.setWorkspaces",
  "mcpServers.signIn.cancel",
  "mcpServers.signIn.finish",
  "mcpServers.signIn.start",
  "mcpServers.signIn.wait",
  "mcpServers.signOut",
  "mcpServers.update"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-orca-account-methods.ts
var MOBILE_ORCA_ACCOUNT_RPC_METHODS = [
  "orcaAccount.selectOrg",
  "orcaAccount.signIn.cancel",
  "orcaAccount.signIn.complete",
  "orcaAccount.signIn.start",
  "orcaAccount.signIn.wait",
  "orcaAccount.signOut",
  "orcaAccount.status",
  "orcaAccount.subscribe",
  "orcaAccount.unsubscribe"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-project-methods.ts
var MOBILE_PROJECT_RPC_METHODS = [
  "folderWorkspace.delete",
  "folderWorkspace.list",
  "projectGroup.list",
  "project.list",
  "projectHostSetup.list",
  "repo.baseRefDefault",
  "repo.gitAvailable",
  "repo.hooks",
  "repo.list",
  "repo.saveSparsePreset",
  "repo.searchRefs",
  "repo.sparsePresets",
  "repo.update",
  "repo.add",
  "repo.checkCloneTarget",
  "repo.clone",
  "repo.cloneCancellable",
  "repo.cloneCancel",
  "repo.create",
  "repo.defaultCreateParent",
  "folderWorkspace.create"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-tracker-methods.ts
var DEFAULT_SCOPE_HOST_METHODS = [
  "jira.attachmentImage",
  "jira.connect",
  "jira.getIssue",
  "jira.issueComments",
  "jira.listIssues",
  "jira.searchIssues",
  "jira.status",
  "linear.addIssueComment",
  "linear.agentSearchIssues",
  "linear.connect",
  "linear.createIssue",
  "linear.createProject",
  "linear.getCustomView",
  "linear.getIssue",
  "linear.getProject",
  "linear.issueComments",
  "linear.issueContext",
  "linear.listCustomViewIssues",
  "linear.listCustomViewProjects",
  "linear.listCustomViews",
  "linear.listIssues",
  "linear.listProjectIssues",
  "linear.listProjects",
  "linear.listTeams",
  "linear.mcpListIssues",
  "linear.searchIssues",
  "linear.selectWorkspace",
  "linear.status",
  "linear.teamLabels",
  "linear.teamMembers",
  "linear.teamStates",
  "linear.updateIssue"
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-method-routing.ts
var EXECUTION_HOST_METHODS = [
  ...MOBILE_ORCA_ACCOUNT_RPC_METHODS,
  "pairing.delegatedMobileDevice.createOffer",
  "ui.getJiraQuickFilters",
  "ui.setJiraQuickFilters",
  "ui.getJiraSavedFilters",
  "ui.mutateJiraSavedFilters",
  "accounts.antigravityList",
  "accounts.antigravitySelect",
  "agent.launch",
  "agent.launchReplay",
  "agent.list",
  "agent.read",
  "agent.send",
  "agent.show",
  "agent.wait",
  "agentActivity.clear",
  "agentActivity.setRead",
  "agentTeams.prepareLaunch",
  "agentTeams.tmuxCompat",
  ...MOBILE_BOT_RPC_METHODS,
  ...MOBILE_MCP_SERVER_RPC_METHODS,
  ...MOBILE_HOST_UPDATE_RPC_METHODS,
  "connector.slackMirror.set",
  "connector.slackMirror.post",
  "connector.slackMirror.status",
  "aiVault.listSessions",
  "aiVault.prepareSessionHandoffPrompt",
  "aiVault.prepareSessionResume",
  "aiVault.resolveSessionTitles",
  "aiVault.searchSessions",
  "aiVault.searchStatus",
  "automation.list",
  "automation.show",
  "automation.create",
  "automation.update",
  "automation.delete",
  "automation.runNow",
  "automation.runs",
  "browser.back",
  "browser.certificate.proceed",
  "browser.dialogAccept",
  "browser.dialogDismiss",
  "browser.forward",
  "browser.goto",
  "browser.keyboardInsertText",
  "browser.keypress",
  "browser.mouseClick",
  "browser.mouseDown",
  "browser.mouseMove",
  "browser.mouseUp",
  "browser.mouseWheel",
  "browser.pagePromptAnswer",
  "browser.profileList",
  "browser.reload",
  "browser.screencast",
  "browser.screencast.ack",
  "browser.screencast.unsubscribe",
  "browser.stop",
  "browser.tabCreate",
  "browser.viewport",
  "clipboard.abortImageUpload",
  "clipboard.appendImageUploadChunk",
  "clipboard.commitImageUpload",
  "clipboard.saveImageAsTempFile",
  "clipboard.startImageUpload",
  "files.browseServerDir",
  "files.createFile",
  "files.list",
  "files.open",
  "files.openDiff",
  "files.pathsExist",
  "files.read",
  "files.readChatImage",
  "files.readChunk",
  "files.readDir",
  "files.readDocPreview",
  "files.readPreview",
  "files.readTerminalArtifact",
  "files.readTerminalArtifactChunk",
  "files.readTerminalArtifactPreview",
  "files.resolveTerminalPath",
  "files.search",
  "files.searchPaths",
  "files.uploadBegin",
  "files.saveChunk",
  "files.uploadCommit",
  "files.saveAbort",
  "files.stat",
  "files.statTerminalArtifact",
  "files.writeIfUnchanged",
  "files.writeTerminalArtifact",
  "files.copy",
  "files.createDir",
  "files.delete",
  "files.rename",
  "git.abortMerge",
  "git.abortRebase",
  "git.atRiskLocalFiles",
  "git.branchCompare",
  "git.branchDiff",
  "git.bulkStage",
  "git.bulkUnstage",
  "git.cancelGenerateCommitMessage",
  "git.cancelGeneratePullRequestFields",
  "git.checkIgnored",
  "git.checkout",
  "git.commit",
  "git.commitCompare",
  "git.commitDiff",
  "git.completeMerge",
  "git.diff",
  "git.discard",
  "git.discoverCommitMessageModels",
  "git.fastForward",
  "git.fetch",
  "git.forkSync",
  "git.generateCommitMessage",
  "git.generatePullRequestFields",
  "git.history",
  "git.localBranches",
  "git.pull",
  "git.push",
  "git.rebaseFromBase",
  "git.remoteCommitUrl",
  "git.resolveConflict",
  "git.stage",
  "git.status",
  "git.unstage",
  "git.upstreamStatus",
  "github.addIssueComment",
  "github.addPRReviewComment",
  "github.addPRReviewCommentReply",
  "github.countWorkItems",
  "github.createIssue",
  "github.uploadAttachment",
  "github.listAssignableUsers",
  "github.listLabels",
  "github.listWorkItems",
  "github.markPRDraft",
  "github.markPRReadyForReview",
  "github.mergePR",
  "github.prCheckDetails",
  "github.prChecks",
  "github.prComments",
  "github.prFileContents",
  "github.prForBranch",
  "github.removePRReviewers",
  "github.repoIssueSource",
  "github.repoSlug",
  "github.requestPRReviewers",
  "github.rerunPRChecks",
  "github.resolveReviewThread",
  "github.setPRAutoMerge",
  "github.setPRFileViewed",
  "github.updateIssue",
  "github.updatePR",
  "github.updatePRState",
  "github.updatePRTitle",
  "github.workItem",
  "github.workItemByOwnerRepo",
  "github.workItemDetails",
  "gitlab.addIssueComment",
  "gitlab.addMRComment",
  "gitlab.createIssue",
  "gitlab.jobTrace",
  "gitlab.listAssignableUsers",
  "gitlab.listWorkItems",
  "gitlab.mergeMR",
  "gitlab.resolveMRDiscussion",
  "gitlab.retryJob",
  "gitlab.todos",
  "gitlab.updateIssue",
  "gitlab.updateMR",
  "gitlab.updateMRReviewers",
  "gitlab.updateMRState",
  "gitlab.workItemByPath",
  "gitlab.workItemDetails",
  "host.gitBash.isAvailable",
  "host.platform",
  "host.pwsh.isAvailable",
  "host.wsl.isAvailable",
  "host.wsl.listDistros",
  "preflight.check",
  "preflight.detectAgents",
  "preflight.installedAgents",
  "preflight.detectRemoteAgents",
  "preflight.refreshAgents",
  "hostedReview.create",
  "hostedReview.createStacked",
  "hostedReview.detectProvider",
  "hostedReview.forBranch",
  "hostedReview.getCreationEligibility",
  "linear.resolveCurrentIssue",
  "markdown.readTab",
  "markdown.saveTab",
  "nativeChat.readSession",
  "nativeChat.subscribe",
  "nativeChat.unsubscribe",
  "orchestration.partyLocation",
  "orchestration.partyOpen",
  "orchestration.workerApprovalsSubscribe",
  "orchestration.workerApprovalsUnsubscribe",
  "orchestration.approvalAnswer",
  "orchestration.workerDockRead",
  "orchestration.workerDockSubscribe",
  "pairedServerAsks.list",
  "pairedServerAsks.decide",
  "orchestration.workerTerminalUserInput",
  "orchestration.workerChatTouch",
  "orchestration.workerAutoClose",
  "orchestration.workerKeepOpen",
  ...MOBILE_PROJECT_RPC_METHODS,
  "settings.getAgentLaunch",
  "skills.discover",
  "ssh.connect",
  "ssh.getState",
  "ssh.listRemovedTargetLabels",
  "ssh.listTargetSummaries",
  "ssh.listTargets",
  "status.get",
  "session.readTerminalScrollback",
  "session.tabs.activate",
  "session.tabs.close",
  "session.tabs.closeLifecycle",
  "session.tabs.createTerminal",
  "session.tabs.list",
  "session.tabs.openFile",
  "session.tabs.terminalShellChoices",
  "session.tabs.listAll",
  "session.tabs.move",
  ...ORCA_LAYOUT_OWNER_IS_MAIN ? ["session.tabs.reopenClosed"] : [],
  "session.tabs.subscribe",
  "session.tabs.subscribeAll",
  "session.tabs.unsubscribe",
  "session.tabs.unsubscribeAll",
  ...MOBILE_AGENT_SESSION_RPC_METHODS,
  "terminal.ackOutput",
  "terminal.adoptOrphans",
  "terminal.agentStatus",
  "terminal.clearBuffer",
  "terminal.close",
  "terminal.closeAll",
  "terminal.closeTab",
  "terminal.create",
  "terminal.createAgentSession",
  "terminal.ensureAgentSession",
  "terminal.focus",
  "terminal.inspectProcess",
  "terminal.isRunningAgent",
  "terminal.list",
  "terminal.multiplex",
  "terminal.openInputSession",
  "terminal.read",
  "terminal.rename",
  "terminal.send",
  "terminal.setDisplayMode",
  "terminal.subscribe",
  "terminal.unsubscribe",
  "terminal.updateViewport",
  "terminal.wait",
  "worktree.activate",
  "worktree.create",
  "worktree.forceDeleteBranch",
  "worktree.lineageList",
  "worktree.list",
  "worktree.listRetiredNames",
  "worktree.prefetchCreateBase",
  "worktree.ps",
  "worktree.resolveMrBase",
  "worktree.resolvePrBase",
  "worktree.rm",
  "worktree.runApprovedSetup",
  "worktree.set",
  "worktree.show",
  "worktree.sleep"
];
var MOBILE_RPC_METHOD_ROUTES = new Map([
  ...PAIRED_DESKTOP_METHODS.map((method) => [method, "paired-desktop"]),
  ...DEFAULT_SCOPE_HOST_METHODS.map((method) => [method, "default-scope-host"]),
  ...EXECUTION_HOST_METHODS.map((method) => [method, "execution-host"])
]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/server/runtime-rpc-mobile-method-allowlist.ts
var MOBILE_RPC_METHOD_ALLOWLIST = new Set(MOBILE_RPC_METHOD_ROUTES.keys());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/json-stream/json-rpc-record-prefix.ts
function readJsonStringEnd(value, start) {
  if (value[start] !== '"') {
    return null;
  }
  let escaped = false;
  for (let index = start + 1;index < value.length; index += 1) {
    const character = value[index];
    if (escaped) {
      escaped = false;
    } else if (character === "\\") {
      escaped = true;
    } else if (character === '"') {
      return index + 1;
    }
  }
  return null;
}
function skipJsonContainer(value, start) {
  const opening = value[start];
  const closing = opening === "{" ? "}" : opening === "[" ? "]" : null;
  if (!closing) {
    return null;
  }
  const stack = [closing];
  let escaped = false;
  let inString = false;
  for (let index = start + 1;index < value.length; index += 1) {
    const character = value[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{") {
      stack.push("}");
    } else if (character === "[") {
      stack.push("]");
    } else if (character === stack.at(-1)) {
      stack.pop();
      if (stack.length === 0) {
        return index + 1;
      }
    }
  }
  return null;
}
function skipJsonLiteral(value, start) {
  for (const literal of ["true", "false", "null"]) {
    if (value.startsWith(literal, start)) {
      return start + literal.length;
    }
  }
  return null;
}
function leadingJsonProperties(prefix, options = {}) {
  return leadingJsonEnvelope(prefix, options).properties;
}
function leadingJsonEnvelope(prefix, options = {}) {
  const properties = [];
  let complete = false;
  let cursor = 0;
  const skipWhitespace = () => {
    while (/\s/.test(prefix[cursor] ?? "")) {
      cursor += 1;
    }
  };
  const next = () => {
    skipWhitespace();
    complete = prefix[cursor] === "}";
    cursor += 1;
    return prefix[cursor - 1] === ",";
  };
  skipWhitespace();
  if (prefix[cursor] !== "{") {
    return { properties, complete };
  }
  cursor += 1;
  while (properties.length < (options.maxFields ?? 8)) {
    skipWhitespace();
    const keyEnd = readJsonStringEnd(prefix, cursor);
    if (keyEnd === null) {
      break;
    }
    let key;
    try {
      key = JSON.parse(prefix.slice(cursor, keyEnd));
    } catch {
      break;
    }
    cursor = keyEnd;
    skipWhitespace();
    if (prefix[cursor] !== ":") {
      break;
    }
    cursor += 1;
    skipWhitespace();
    if (prefix[cursor] === "{" || prefix[cursor] === "[") {
      properties.push({ key: String(key) });
      if (options.stopAtContainer) {
        complete = true;
        break;
      }
      const valueEnd = skipJsonContainer(prefix, cursor);
      if (valueEnd === null) {
        break;
      }
      cursor = valueEnd;
      if (!next()) {
        break;
      }
      continue;
    }
    const literalEnd = skipJsonLiteral(prefix, cursor);
    if (literalEnd !== null) {
      properties.push({ key: String(key) });
      cursor = literalEnd;
      if (!next()) {
        break;
      }
      continue;
    }
    const stringEnd = readJsonStringEnd(prefix, cursor);
    if (stringEnd !== null) {
      try {
        properties.push({ key: String(key), value: JSON.parse(prefix.slice(cursor, stringEnd)) });
      } catch {
        break;
      }
      cursor = stringEnd;
      if (!next()) {
        break;
      }
      continue;
    }
    const rest = prefix.slice(cursor);
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(rest);
    const numberEnd = cursor + (match?.[0].length ?? 0);
    if (!match || !/[\s,}]/.test(prefix[numberEnd] ?? "")) {
      if (match || /^-?$/.test(rest)) {
        properties.push({ key: String(key), unreadableNumber: true });
      }
      break;
    }
    properties.push({ key: String(key), value: Number(match[0]) });
    cursor = numberEnd;
    if (!next()) {
      break;
    }
  }
  return { properties, complete };
}
function classifyJsonRpcPrefix(prefix) {
  const properties = leadingJsonProperties(prefix);
  const method = properties.find((property) => property.key === "method")?.value;
  const idProperty = properties.find((property) => property.key === "id");
  const id = idProperty?.value;
  if (typeof method === "string" && (typeof id === "number" || typeof id === "string")) {
    return { kind: "server-request", id, method };
  }
  if (typeof id === "number" && properties.some((property) => property.key === "result" || property.key === "error")) {
    return { kind: "response", id };
  }
  if (typeof id === "number" || idProperty?.unreadableNumber) {
    return { kind: "response-unknown" };
  }
  if (typeof method === "string" && properties.some((property) => property.key === "params")) {
    return { kind: "notification", method };
  }
  return { kind: "unknown" };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-outbound-admission.ts
function resolveMobileE2EEReplyMethod(override, fallback) {
  return override === undefined ? fallback : MOBILE_RPC_METHOD_ALLOWLIST.has(override) ? override : "other";
}
function mobileE2EEReplyMethod(request) {
  const envelope = classifyJsonRpcPrefix(request.slice(0, 512));
  const method = "method" in envelope ? envelope.method : undefined;
  return resolveMobileE2EEReplyMethod(method, "other");
}
function trackMobileE2EEOutboundBudgetClose(close) {
  try {
    track("remote_outbound_budget_close", close);
  } catch {}
}
function mobileE2EETextPayloadAdmissionBytes(value) {
  const bytes = Buffer.byteLength(value, "utf8");
  return bytes <= REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES ? bytes : Number.POSITIVE_INFINITY;
}
function isMobileE2EETextPayloadWithinLimit(value) {
  return Number.isFinite(mobileE2EETextPayloadAdmissionBytes(value));
}
function mobileE2EEBinaryPayloadAdmissionBytes(value, maxBytes = REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_PAYLOAD_BYTES) {
  return value.byteLength <= maxBytes ? value.byteLength : Number.POSITIVE_INFINITY;
}
function isLegacyMobileE2EEBinaryPayloadWithinLimit(value) {
  return value.byteLength <= REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES;
}
function createLegacyMobileE2EEReplyQueue(args) {
  return createWsOutboundBackpressureQueue({
    send: (frame) => typeof frame === "string" ? args.ws.send(frame) : args.ws.send(frame, { binary: true }),
    byteLengthOf: (frame) => typeof frame === "string" ? frame.length : frame.byteLength,
    getBufferedAmount: () => args.ws.bufferedAmount,
    isWritable: () => args.isKeyed() && args.ws.readyState === args.ws.OPEN,
    canSend: (bytes) => args.socketMemory.canSend(bytes),
    claimQueuedBytes: (bytes) => args.memoryBudget.claimQueuedBytes(bytes),
    onOverflow: args.onOverflow
  });
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-desktop-outbound.ts
var MOBILE_E2EE_V2_SOFT_CAP_BYTES = 512 * 1024;
function desktopMobileE2EEV2PlaintextAdmissionBytes(item) {
  const bytes = item.kind === "text" ? item.byteLength !== undefined ? item.byteLength <= REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES ? item.byteLength : Number.POSITIVE_INFINITY : mobileE2EETextPayloadAdmissionBytes(item.plaintext) : mobileE2EEBinaryPayloadAdmissionBytes(item.plaintext, REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES);
  return Number.isFinite(bytes) ? bytes + REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES : bytes;
}
function desktopMobileE2EEV2OutboundItemBytes(item) {
  const sealedBytes = desktopMobileE2EEV2PlaintextAdmissionBytes(item);
  if (!Number.isFinite(sealedBytes)) {
    return sealedBytes;
  }
  if (item.kind === "binary" && sealedBytes > REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES) {
    return Number.POSITIVE_INFINITY;
  }
  return sealedBytes;
}
function createDesktopMobileE2EEV2OutboundQueue(args) {
  return createWsOutboundBackpressureQueue({
    send: (item) => {
      if (item.kind === "text") {
        args.ws.send(args.session.sealText(item.plaintext));
      } else {
        const sealed = args.session.sealBinary(item.plaintext);
        args.ws.send(Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength), {
          binary: true
        });
      }
    },
    byteLengthOf: desktopMobileE2EEV2OutboundItemBytes,
    getBufferedAmount: () => args.ws.bufferedAmount,
    isWritable: () => args.ws.readyState === args.ws.OPEN,
    canSend: (bytes) => args.socketMemory.canSend(bytes),
    claimQueuedBytes: (bytes) => args.memoryBudget.claimQueuedBytes(bytes),
    softCapBytes: MOBILE_E2EE_V2_SOFT_CAP_BYTES,
    onOverflow: args.onOverflow
  });
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-outbound-memory-budget.ts
var MOBILE_E2EE_PROCESS_MAX_BUFFERED_BYTES = 32 * 1024 * 1024;
var MOBILE_E2EE_PROCESS_MAX_QUEUED_BYTES = 128 * 1024 * 1024;
var MOBILE_E2EE_PROCESS_MAX_QUEUED_FRAMES = 16384;
var MOBILE_E2EE_PROCESS_MAX_SOCKET_SOURCES = 256;
function createMobileE2EEOutboundMemoryBudget(options) {
  const maxBufferedBytes = options?.maxBufferedBytes ?? MOBILE_E2EE_PROCESS_MAX_BUFFERED_BYTES;
  const maxQueuedBytes = options?.maxQueuedBytes ?? MOBILE_E2EE_PROCESS_MAX_QUEUED_BYTES;
  const maxQueuedFrames = options?.maxQueuedFrames ?? MOBILE_E2EE_PROCESS_MAX_QUEUED_FRAMES;
  const maxSocketSources = options?.maxSocketSources ?? MOBILE_E2EE_PROCESS_MAX_SOCKET_SOURCES;
  const bufferedSources = new Set;
  let queuedBytes = 0;
  let queuedFrames = 0;
  const bufferedBytes = () => {
    let total = 0;
    for (const read of bufferedSources) {
      try {
        const value = read();
        if (Number.isFinite(value) && value > 0) {
          total += value;
        }
      } catch {}
    }
    return total;
  };
  return {
    claimQueuedBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes < 0 || queuedFrames >= maxQueuedFrames || queuedBytes + bytes > maxQueuedBytes) {
        return null;
      }
      queuedBytes += bytes;
      queuedFrames += 1;
      return createRelease(() => {
        queuedBytes -= bytes;
        queuedFrames -= 1;
      });
    },
    registerBufferedAmount(readBufferedAmount) {
      if (bufferedSources.size >= maxSocketSources) {
        return null;
      }
      bufferedSources.add(readBufferedAmount);
      let registered = true;
      return {
        canSend: (bytes) => registered && Number.isFinite(bytes) && bytes >= 0 && bytes <= maxBufferedBytes - bufferedBytes(),
        release: createRelease(() => {
          registered = false;
          bufferedSources.delete(readBufferedAmount);
        })
      };
    },
    evidence: () => ({
      bufferedBytes: bufferedBytes(),
      queuedBytes,
      queuedFrames,
      sockets: bufferedSources.size
    })
  };
}
function createRelease(release) {
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    release();
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-compressed-frame.ts
import { gzipSync } from "node:zlib";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-compressed-frame.ts
var COMPRESSED_FRAMES_CLIENT_CAPABILITY = "transport.compressed-frames.v1";
function compressedFramesDisabled() {
  return typeof process !== "undefined" && process.env?.ORCA_DISABLE_MOBILE_COMPRESSED_FRAMES === "1";
}
var COMPRESSED_FRAME_KIND = 122;
var COMPRESSED_FRAME_HEADER_BYTES = 6;
var PAYLOAD_KIND_BYTES = { text: 1, binary: 2 };
var COMPRESSED_FRAME_MIN_BYTES = 1024;
function encodeCompressedFrame(args) {
  const frame = new Uint8Array(COMPRESSED_FRAME_HEADER_BYTES + args.gzipped.byteLength);
  const view = new DataView(frame.buffer);
  view.setUint8(0, COMPRESSED_FRAME_KIND);
  view.setUint8(1, PAYLOAD_KIND_BYTES[args.payloadKind]);
  view.setUint32(2, args.inflatedByteLength, true);
  frame.set(args.gzipped, COMPRESSED_FRAME_HEADER_BYTES);
  return frame;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-v2-compressed-frame.ts
function compressMobileE2EEV2Item(item, clientCapabilities, options) {
  const eligible = item.kind === "text" || options?.compressible === true;
  if (!eligible || compressedFramesDisabled() || item.plaintext.length < COMPRESSED_FRAME_MIN_BYTES || !clientCapabilities.includes(COMPRESSED_FRAMES_CLIENT_CAPABILITY)) {
    return item;
  }
  const payload = item.kind === "text" ? Buffer.from(item.plaintext, "utf8") : item.plaintext;
  const gzipped = gzipSync(payload, { level: 1 });
  if (gzipped.byteLength + COMPRESSED_FRAME_HEADER_BYTES >= payload.byteLength) {
    return item;
  }
  return {
    kind: "binary",
    plaintext: encodeCompressedFrame({
      payloadKind: item.kind,
      inflatedByteLength: payload.byteLength,
      gzipped
    })
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-desktop-outbound-owner.ts
var HIGH_PRIORITY_MOBILE_E2EE_RPC_METHODS = [
  "status.get",
  "agentSession.send",
  "agentSession.cancel",
  "agentSession.continueInterrupted",
  "agentSession.respondToApproval",
  "agentSession.respondToQuestion",
  "agentSession.queuedMessageSend",
  "agentSession.queuedMessageDelete",
  "agentSession.queuedMessageMove",
  "agentSession.queuedMessageUpdate",
  "agentSession.queuedMessageEditHold",
  "agentSession.queuedMessagesResume",
  "agentSession.queuedMessagesSendAll",
  "agentSession.liveTextShown",
  "terminal.send",
  "terminal.ackOutput",
  "terminal.focus"
];
var HIGH_PRIORITY_MOBILE_E2EE_METHODS = new Set([
  "control",
  ...HIGH_PRIORITY_MOBILE_E2EE_RPC_METHODS
]);
function isHighPriorityMobileE2EEMethod(method) {
  return HIGH_PRIORITY_MOBILE_E2EE_METHODS.has(method);
}

class MobileE2EEDesktopOutboundOwner {
  ws;
  isLegacyKeyed;
  onClose;
  clientCapabilities;
  memoryBudget;
  socketMemory;
  legacyQueue = null;
  v2Queue = null;
  backlogBytes = new Map;
  constructor(ws, isLegacyKeyed, onClose, clientCapabilities, memoryBudget = createMobileE2EEOutboundMemoryBudget()) {
    this.ws = ws;
    this.isLegacyKeyed = isLegacyKeyed;
    this.onClose = onClose;
    this.clientCapabilities = clientCapabilities;
    this.memoryBudget = memoryBudget;
    this.socketMemory = memoryBudget.registerBufferedAmount(() => ws.bufferedAmount);
  }
  sendLegacyFrame(frame) {
    if (this.socketMemory?.canSend(frame.length) !== true || this.ws.readyState !== this.ws.OPEN) {
      this.overflow(this.socketMemory ? "bufferedBytes" : "socketSources", "control");
      return false;
    }
    this.ws.send(frame);
    return true;
  }
  enqueueLegacyText(frame, method) {
    const queue = this.legacy();
    return queue ? this.enqueue(queue, frame, frame.length, method) : false;
  }
  enqueueLegacyBinary(bytes, sharedKey, method, options) {
    const queue = this.legacy();
    if (!queue) {
      return false;
    }
    if (options?.dropWhenBacklogged && !queue.isIdle(bytes.byteLength + 40)) {
      return "backlogged";
    }
    const sealed = Buffer.from(encryptBytes(bytes, sharedKey));
    return this.enqueue(queue, sealed, sealed.byteLength, method);
  }
  enqueueV2(plain, session, method, options) {
    const plainBytes = desktopMobileE2EEV2PlaintextAdmissionBytes(plain);
    if (!Number.isFinite(plainBytes)) {
      this.onClose({ emitter: "size", cap: "maxFrameBytes", top_method: method });
      return false;
    }
    if (!this.socketMemory) {
      this.overflow("socketSources");
      return false;
    }
    this.v2Queue ??= createDesktopMobileE2EEV2OutboundQueue({
      ws: this.ws,
      session,
      memoryBudget: this.memoryBudget,
      socketMemory: this.socketMemory,
      onOverflow: (evidence) => this.overflow(evidence.cap)
    });
    if (options?.dropWhenBacklogged && !this.v2Queue.isIdle(plainBytes)) {
      return "backlogged";
    }
    const itemWithBytes = plain.kind === "text" ? { ...plain, byteLength: plainBytes - REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES } : plain;
    const item = compressMobileE2EEV2Item(itemWithBytes, this.clientCapabilities.current, options);
    const bytes = desktopMobileE2EEV2OutboundItemBytes(item);
    if (!Number.isFinite(bytes)) {
      this.onClose({ emitter: "size", cap: "maxFrameBytes", top_method: method });
      return false;
    }
    if (options?.dropWhenBacklogged && !this.v2Queue.isIdle(bytes)) {
      return "backlogged";
    }
    const priority = plain.kind === "text" && isHighPriorityMobileE2EEMethod(method) ? "high" : "normal";
    return this.enqueue(this.v2Queue, item, bytes, method, priority);
  }
  enqueue(queue, frame, bytes, method, priority = "normal") {
    if (queue.queuedBytes() === 0) {
      this.backlogBytes.clear();
    }
    this.backlogBytes.set(method, (this.backlogBytes.get(method) ?? 0) + bytes);
    return queue.enqueue(frame, { priority });
  }
  overflow(cap, method) {
    let top;
    for (const entry of this.backlogBytes) {
      if (!top || entry[1] > top[1]) {
        top = entry;
      }
    }
    const topMethod = method ?? top?.[0];
    this.onClose({ emitter: "queue", cap, ...topMethod ? { top_method: topMethod } : {} });
  }
  legacy() {
    if (!this.socketMemory) {
      this.overflow("socketSources");
      return null;
    }
    this.legacyQueue ??= createLegacyMobileE2EEReplyQueue({
      ws: this.ws,
      isKeyed: this.isLegacyKeyed,
      memoryBudget: this.memoryBudget,
      socketMemory: this.socketMemory,
      onOverflow: (evidence) => this.overflow(evidence.cap)
    });
    return this.legacyQueue;
  }
  dispose() {
    this.legacyQueue?.dispose();
    this.legacyQueue = null;
    this.v2Queue?.dispose();
    this.v2Queue = null;
    this.socketMemory?.release();
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/mobile-e2ee-legacy-reply-senders.ts
function createLegacyReplySenders(args) {
  const defaultMethod = mobileE2EEReplyMethod(args.request);
  return {
    text: (response, replyMethod) => {
      const sharedKey = args.getSharedKey();
      if (!sharedKey || args.ws.readyState !== args.ws.OPEN) {
        return;
      }
      const method = resolveMobileE2EEReplyMethod(replyMethod, defaultMethod);
      if (!isMobileE2EETextPayloadWithinLimit(response)) {
        args.onOversize({ emitter: "size", cap: "maxFrameBytes", top_method: method });
        return;
      }
      args.outbound.enqueueLegacyText(encrypt(response, sharedKey), method);
    },
    binary: (response, options) => {
      const sharedKey = args.getSharedKey();
      if (!sharedKey || args.ws.readyState !== args.ws.OPEN) {
        return false;
      }
      const method = resolveMobileE2EEReplyMethod(options?.method, defaultMethod);
      if (!isLegacyMobileE2EEBinaryPayloadWithinLimit(response)) {
        args.onOversize({ emitter: "size", cap: "maxFrameBytes", top_method: method });
        return false;
      }
      return args.outbound.enqueueLegacyBinary(response, sharedKey, method, options);
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/rpc-contract/host-management/runtime-client-capabilities-params.ts
var MAX_RUNTIME_CLIENT_CAPABILITIES = 256;
var MAX_RUNTIME_CLIENT_CAPABILITY_LENGTH = 128;
var ClientCapabilitiesUpdate = lazyZodSchema(() => object({
  clientCapabilities: array(string2().min(1).max(MAX_RUNTIME_CLIENT_CAPABILITY_LENGTH)).max(MAX_RUNTIME_CLIENT_CAPABILITIES)
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/callers/runtime-client-capabilities.ts
function parseRuntimeClientCapabilities(value) {
  if (!Array.isArray(value) || value.length > MAX_RUNTIME_CLIENT_CAPABILITIES) {
    return [];
  }
  const capabilities = value.filter((capability) => typeof capability === "string" && capability.length > 0 && capability.length <= MAX_RUNTIME_CLIENT_CAPABILITY_LENGTH);
  return capabilities.length === value.length ? capabilities : [];
}

class RuntimeClientCapabilities {
  capabilities = [];
  observers = new Set;
  get current() {
    return this.capabilities;
  }
  replace(value) {
    const next = parseRuntimeClientCapabilities(value);
    if (new Set(next).size === new Set(this.capabilities).size && next.every((capability) => this.capabilities.includes(capability))) {
      return;
    }
    const previous = this.capabilities;
    this.capabilities = next;
    for (const observer of this.observers) {
      try {
        observer(previous);
      } catch (error) {
        console.warn("[runtime] capability observer failed", error);
      }
    }
  }
  dispose() {
    this.observers.clear();
  }
  observe(observer) {
    this.observers.add(observer);
    return () => {
      this.observers.delete(observer);
    };
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/main/runtime/rpc/mobile/e2ee/e2ee-channel.ts
var MAX_CONSECUTIVE_DECRYPT_FAILURES = 5;

class E2EEChannel {
  state = "awaiting_hello";
  sharedKey = null;
  consecutiveFailures = 0;
  handshakeTimer = null;
  ws;
  serverSecretKey;
  resolvers;
  onReady;
  onError;
  transportContext;
  requireV2;
  outbound;
  v2Session = null;
  messageHandler = null;
  binaryMessageHandler = null;
  deviceToken = null;
  get transcriptHashB64() {
    return this.v2Session?.transcriptHashB64 ?? null;
  }
  authenticatedDevice = null;
  capabilitySource = new RuntimeClientCapabilities;
  constructor(ws, options) {
    this.ws = ws;
    this.serverSecretKey = options.serverSecretKey;
    this.resolvers = options;
    this.onReady = options.onReady;
    this.onError = options.onError;
    this.transportContext = options.transportContext ?? { transport: "direct" };
    this.requireV2 = options.requireV2 ?? false;
    this.outbound = new MobileE2EEDesktopOutboundOwner(ws, () => Boolean(this.sharedKey), (close) => this.closeForOutboundBudget(close), this.capabilitySource, options.outboundMemoryBudget);
    if (options.initialV2Session) {
      this.v2Session = options.initialV2Session;
      this.state = "awaiting_auth";
    }
    this.handshakeTimer = setTimeout(() => {
      this.onError(4002, "E2EE handshake timeout");
    }, PAIRED_E2EE_HANDSHAKE_DEADLINE_MS);
  }
  onMessage(handler) {
    this.messageHandler = handler;
  }
  onBinaryMessage(handler) {
    this.binaryMessageHandler = handler;
  }
  handleRawMessage(raw) {
    if (this.state === "awaiting_hello") {
      if (typeof raw !== "string") {
        this.onError(4001, "Invalid handshake message");
        return;
      }
      this.handleHello(raw);
      return;
    }
    if (this.v2Session) {
      this.handleV2RawMessage(raw);
      return;
    }
    const sharedKey = this.sharedKey;
    if (!sharedKey) {
      return;
    }
    if (typeof raw !== "string") {
      const plaintextBytes = decryptBytes(raw, sharedKey);
      if (plaintextBytes === null) {
        this.trackDecryptFailure();
        return;
      }
      this.consecutiveFailures = 0;
      if (this.state !== "ready") {
        this.onError(4001, "Invalid binary message before authentication");
        return;
      }
      this.binaryMessageHandler?.(plaintextBytes);
      return;
    }
    const plaintext = decrypt(raw, sharedKey);
    if (plaintext === null) {
      this.trackDecryptFailure();
      return;
    }
    this.consecutiveFailures = 0;
    if (this.state === "awaiting_auth") {
      this.handleAuth(plaintext);
      return;
    }
    const reply = createLegacyReplySenders({
      ws: this.ws,
      outbound: this.outbound,
      request: plaintext,
      getSharedKey: () => this.sharedKey,
      onOversize: (close) => this.closeForOutboundBudget(close)
    });
    this.messageHandler?.(plaintext, reply.text, reply.binary);
  }
  trackDecryptFailure() {
    if (this.state === "awaiting_auth") {
      if (this.v2Session) {
        this.onError(4003, "Decryption failed before authentication");
      } else {
        this.onError(4001, "Unauthorized");
      }
    } else if (++this.consecutiveFailures >= MAX_CONSECUTIVE_DECRYPT_FAILURES) {
      this.onError(4003, "Too many decryption failures");
    }
  }
  handleHello(raw) {
    let hello;
    try {
      const parsed = parseRemoteRuntimeJsonText(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return this.onError(4001, "Invalid handshake message");
      }
      hello = { ...parsed };
    } catch {
      return this.onError(4001, "Invalid handshake message");
    }
    if (hello.type === "e2ee_hello" && hello.v === 2) {
      const session = DesktopMobileE2EEV2Session.create({
        hello,
        serverSecretKey: this.serverSecretKey,
        expectedContext: this.transportContext
      });
      if (!session) {
        this.onError(4001, "Invalid e2ee_hello v2");
        return;
      }
      this.v2Session = session;
      this.state = "awaiting_auth";
      if (this.ws.readyState === this.ws.OPEN) {
        this.ws.send(JSON.stringify(session.ready));
      }
      return;
    }
    if (this.requireV2) {
      this.onError(4001, "E2EE v2 required");
      return;
    }
    if (hello.type !== "e2ee_hello" || typeof hello.publicKeyB64 !== "string") {
      this.onError(4001, "Invalid e2ee_hello");
      return;
    }
    const clientPublicKey = decodeMobileE2EEPublicKey(hello.publicKeyB64);
    if (!clientPublicKey) {
      this.onError(4001, "Invalid public key");
      return;
    }
    this.sharedKey = deriveSharedKey(this.serverSecretKey, clientPublicKey);
    this.state = "awaiting_auth";
    if (this.ws.readyState === this.ws.OPEN) {
      this.ws.send(JSON.stringify({ type: "e2ee_ready" }));
    }
  }
  handleAuth(plaintext) {
    const authentication = authenticateMobileE2EE({
      plaintext,
      v2Session: this.v2Session,
      transport: this.transportContext.transport,
      resolveDevice: this.resolvers.resolveAuthenticatedDevice,
      resolveDeviceKey: this.resolvers.resolveAuthenticatedDeviceKey
    });
    if (!authentication.ok) {
      const failure = describeMobileE2EEAuthFailure(authentication);
      this.sendEncryptedControl(failure.sealedError);
      this.onError(4001, failure.closeReason);
      return;
    }
    const authenticatedDevice = authentication.device;
    this.capabilitySource.replace(authentication.clientCapabilities);
    this.deviceToken = authenticatedDevice.deviceToken ?? null;
    this.authenticatedDevice = authenticatedDevice;
    this.state = "ready";
    clearTimeout(this.handshakeTimer ?? undefined);
    this.handshakeTimer = null;
    this.onReady(this, authenticatedDevice);
    this.sendEncryptedControl(this.v2Session ? { type: "e2ee_authenticated", v: 2, transcriptHashB64: this.v2Session.transcriptHashB64 } : { type: "e2ee_authenticated" });
  }
  handleV2RawMessage(raw) {
    handleDesktopMobileE2EEV2Inbound({
      session: this.v2Session,
      raw,
      awaitingAuth: this.state === "awaiting_auth",
      onDecryptFailure: () => this.trackDecryptFailure(),
      onDecryptSuccess: () => this.consecutiveFailures = 0,
      onAuth: (plaintext) => this.handleAuth(plaintext),
      onBinary: (plaintext) => this.binaryMessageHandler?.(plaintext),
      onText: (plaintext) => {
        const method = mobileE2EEReplyMethod(plaintext);
        const send = (item, override, opt) => this.enqueueV2(item, resolveMobileE2EEReplyMethod(override, method), opt);
        this.messageHandler?.(plaintext, (res, replyMethod) => send({ kind: "text", plaintext: res }, replyMethod), (res, opt) => send({ kind: "binary", plaintext: res }, opt?.method, opt));
      },
      onProtocolError: () => this.onError(4001, "Invalid binary message before authentication")
    });
  }
  enqueueV2(item, method, options) {
    if (!this.v2Session || this.ws.readyState !== this.ws.OPEN) {
      return false;
    }
    return this.outbound.enqueueV2(item, this.v2Session, method, options);
  }
  closeForOutboundBudget(close) {
    trackMobileE2EEOutboundBudgetClose(close);
    this.onError(1013, "Outbound reply buffer overflow");
  }
  sendEncryptedControl(message) {
    if (this.v2Session) {
      this.enqueueV2({ kind: "text", plaintext: JSON.stringify(message) }, "control");
    } else if (this.ws.readyState === this.ws.OPEN && this.sharedKey) {
      const frame = encrypt(JSON.stringify(message), this.sharedKey);
      this.outbound.sendLegacyFrame(frame);
    }
  }
  destroy() {
    this.capabilitySource.dispose();
    if (this.handshakeTimer) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    this.sharedKey = this.authenticatedDevice = this.v2Session = null;
    this.messageHandler = this.binaryMessageHandler = null;
    this.outbound.dispose();
  }
}
export {
  E2EEChannel
};
