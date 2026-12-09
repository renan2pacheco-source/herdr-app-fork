// Install at ~/.commandcode/mods/herdr-status.ts; Command Code loads global mods in new sessions.
type HerdrState = "working" | "done" | "idle" | "error";
type CommandCodeMod = {
  on(event: string, handler: () => void): unknown;
};
type WriteStatus = (sequence: string) => unknown;

const sequence = (state: HerdrState) => "\u001b]7501;state=" + state + ":app=command-code\u001b\\";

export function install(cmd: CommandCodeMod, write: WriteStatus = (value) => process.stdout.write(value)) {
  const report = (state: HerdrState) => write(sequence(state));
  cmd.on("session_start", () => report("idle"));
  cmd.on("run_start", () => report("working"));
  cmd.on("run_end", () => report("done"));
  cmd.on("run_error", () => report("error"));
  cmd.on("interrupted", () => report("idle"));
  cmd.on("session_shutdown", () => report("idle"));
}

export default function herdrStatus(cmd: CommandCodeMod) {
  install(cmd);
}
