// Install at ~/.commandcode/mods/herdr-status.ts.
// Packaging note (do NOT install automatically): this mod imports ../shared/osc7577.mjs,
// so any future installation/packaging must place defaults/shared/osc7577.mjs at
// ~/.commandcode/shared/osc7577.mjs (or bundle both in a Command Code mod package).
import { createOsc7577Reporter } from "../shared/osc7577.mjs";

type HerdrState = "working" | "done" | "idle" | "error";
type RunStartEvent = {
  sessionId?: string;
};
type SessionEndEvent = {
  reason?: "shutdown" | "replaced" | "reload" | string;
};
type CommandCodeMod = {
  cwd?: string;
  on(event: "session_start" | "run_end" | "run_error" | "interrupted" | "session_shutdown", handler: () => void): unknown;
  on(event: "run_start", handler: (payload?: RunStartEvent) => void): unknown;
  on(event: string, handler: (payload?: never) => void): unknown;
  hooks?(hooks: {
    onSessionEnd?: (payload: SessionEndEvent) => void;
  }): unknown;
};
type WriteStatus = (sequence: string) => unknown;
type HerdrStatusOptions = {
  env?: Record<string, string | undefined>;
  pid?: number | (() => number);
  now?: number | (() => number);
  terminator?: string;
};

const sequence = (state: HerdrState) => "\u001b]7501;state=" + state + ":app=command-code\u001b\\";

export function install(
  cmd: CommandCodeMod,
  write: WriteStatus = (value) => process.stdout.write(value),
  options: HerdrStatusOptions = {},
) {
  const report = (state: HerdrState) => write(sequence(state));
  const osc = createOsc7577Reporter({
    sink: write,
    env: options.env,
    pid: options.pid,
    now: options.now,
    terminator: options.terminator,
  });

  cmd.on("session_start", () => report("idle"));
  cmd.on("run_start", (payload?: RunStartEvent) => {
    report("working");
    const sessionId = payload?.sessionId;
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    osc.report({ argv: ["commandcode", "--session", sessionId], cwd: cmd.cwd });
  });
  cmd.on("run_end", () => report("done"));
  cmd.on("run_error", () => report("error"));
  cmd.on("interrupted", () => report("idle"));
  // `session_shutdown` carries no `reason` (unlike `onSessionEnd`), so it must NOT clear
  // OSC 7577 unconditionally; preserve identity if `cmd.hooks` is absent.
  cmd.on("session_shutdown", () => report("idle"));

  // Clear only on `replaced` (prior identity explicitly replaced). Both `reload` and `shutdown`
  // preserve active identity because `shutdown` can fire on SIGTERM/reboot/host teardown;
  // Core distinguishes deliberate exit/kill from host loss.
  if (typeof cmd.hooks === "function") {
    cmd.hooks({
      onSessionEnd: ({ reason } = {}) => {
        if (reason === "replaced") {
          osc.clear();
        }
      },
    });
  }
}

export default function herdrStatus(cmd: CommandCodeMod) {
  install(cmd);
}
