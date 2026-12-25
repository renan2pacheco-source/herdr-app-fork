import { createHash } from "node:crypto";

const OPEN = "\u001b]7577;";
const DEFAULT_TERMINATOR = "\u001b\\";
const LIMIT = 8192;
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
const SESSION_ID_RE = /^[A-Za-z0-9._-]+$/;
const MAX_SESSION_ID_LEN = 128;

const ALLOWED_COMMANDS = new Map([
  ["agy", "--conversation"],
  ["commandcode", "--session"],
  ["opencode", "--session"],
]);

function isPositiveU32(value) {
  return Number.isInteger(value) && value >= 1 && value <= 0xffffffff;
}

function isPositiveTime(value) {
  return Number.isInteger(value) && value >= 1;
}

function isValidToken(token) {
  return typeof token === "string" && token.length > 0 && !CONTROL_RE.test(token);
}

function isValidTerminator(terminator) {
  return terminator === "\u0007" || terminator === "\u001b\\";
}

function isValidCommandArg(arg) {
  if (typeof arg !== "string" || arg.length === 0 || CONTROL_RE.test(arg)) return false;
  if (arg.startsWith("/") || /^[A-Za-z]:[\\/]/.test(arg)) return true;
  return !arg.startsWith("-") && !arg.includes("/") && !arg.includes("\\");
}

function sha256Mac(body, token) {
  return createHash("sha256").update(body, "utf8").update(":").update(token, "utf8").digest("hex");
}

function frame(body, token, terminator) {
  const mac = sha256Mac(body, token);
  const seq = `${OPEN}${body}:mac=${mac}${terminator}`;
  return Buffer.byteLength(seq, "utf8") <= LIMIT ? seq : null;
}

export function isValidSessionId(id) {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= MAX_SESSION_ID_LEN &&
    !id.startsWith("-") &&
    !id.includes("..") &&
    SESSION_ID_RE.test(id)
  );
}

export function isValidCwd(cwd) {
  if (typeof cwd !== "string" || cwd.length === 0 || CONTROL_RE.test(cwd)) return false;
  const isAbs = cwd.startsWith("/") || /^[A-Za-z]:[\\/]/.test(cwd) || cwd.startsWith("\\\\");
  if (!isAbs) return false;
  return !cwd.split(/[\\/]/).includes("..");
}

export function isValidResumeArgv(argv) {
  if (!Array.isArray(argv) || argv.length !== 3) return false;
  const [cmd, flag, id] = argv;
  return ALLOWED_COMMANDS.get(cmd) === flag && isValidSessionId(id);
}

export function encodeOsc7577Set({ pid, time, argv, cwd = undefined, token, terminator = DEFAULT_TERMINATOR }) {
  if (!isValidToken(token) || !isPositiveU32(pid) || !isPositiveTime(time) || !isValidTerminator(terminator)) {
    return null;
  }
  if (!Array.isArray(argv) || argv.length === 0 || argv.length > 64 || !isValidCommandArg(argv[0])) {
    return null;
  }
  const encodedArgs = [];
  for (const arg of argv) {
    if (typeof arg !== "string" || CONTROL_RE.test(arg)) return null;
    encodedArgs.push(Buffer.from(arg, "utf8").toString("base64"));
  }
  let body = `pid=${pid}:time=${time}:argv=${encodedArgs.join(",")}`;
  if (cwd !== undefined && cwd !== null) {
    if (!isValidCwd(cwd)) return null;
    body += `:cwd=${Buffer.from(cwd, "utf8").toString("base64")}`;
  }
  return frame(body, token, terminator);
}

export function encodeOsc7577Clear({ pid, time, token, terminator = DEFAULT_TERMINATOR }) {
  if (!isValidToken(token) || !isPositiveU32(pid) || !isPositiveTime(time) || !isValidTerminator(terminator)) {
    return null;
  }
  return frame(`pid=${pid}:time=${time}:clear=1`, token, terminator);
}

export function createOsc7577Reporter({
  sink = (seq) => process.stdout.write(seq),
  env = process.env,
  pid = () => process.pid,
  now = () => Math.floor(Date.now() / 1000),
  terminator = DEFAULT_TERMINATOR,
} = {}) {
  let activeKey = null;

  const resolvePid = () => (typeof pid === "function" ? pid() : pid);
  const resolveNow = () => (typeof now === "function" ? now() : now);
  const readToken = () => env?.OSC7577_TOKEN;

  function report({ argv, cwd }) {
    if (!isValidResumeArgv(argv) || !isValidCwd(cwd)) return false;
    const nextKey = `${argv.join("\0")}\0${cwd}`;
    if (nextKey === activeKey) return false;
    const seq = encodeOsc7577Set({
      pid: resolvePid(),
      time: resolveNow(),
      argv,
      cwd,
      token: readToken(),
      terminator,
    });
    if (!seq) return false;
    sink(seq);
    activeKey = nextKey;
    return true;
  }

  function clear() {
    if (activeKey === null) return false;
    const seq = encodeOsc7577Clear({
      pid: resolvePid(),
      time: resolveNow(),
      token: readToken(),
      terminator,
    });
    if (!seq) return false;
    sink(seq);
    activeKey = null;
    return true;
  }

  return {
    report,
    clear,
    hasActive: () => activeKey !== null,
  };
}
