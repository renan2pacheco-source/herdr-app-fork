const TERMINAL_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_/-]{0,63}$/;

export function createHcReadOnlyAdapter(hcBin = process.env.HERDR_HC_BIN || "hc") {
  return async (args: string[]): Promise<unknown> => {
    let fixedArgs: string[];
    if (args.length === 2 && args[0] === "ls" && args[1] === "--json") {
      fixedArgs = ["ls", "--json"];
    } else if (
      args.length === 3 &&
      args[0] === "get" &&
      args[1] === "--json" &&
      TERMINAL_ID_RE.test(args[2] ?? "")
    ) {
      fixedArgs = ["get", "--json", args[2]!];
    } else {
      throw new Error("hc_adapter_forbidden_args");
    }

    const proc = Bun.spawnSync([hcBin, ...fixedArgs], {
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
    });
    if (proc.exitCode !== 0) {
      const err = new TextDecoder().decode(proc.stderr).trim();
      throw new Error(err || `hc exited with ${proc.exitCode}`);
    }
    const out = new TextDecoder().decode(proc.stdout);
    return JSON.parse(out);
  };
}
