import { expect, test } from "bun:test";
import { install } from "../defaults/command-code/herdr-status.ts";

test("maps Command Code lifecycle events to Herdr agent statuses", () => {
  const handlers = new Map<string, () => void>();
  const reports: string[] = [];
  install({ on: (event: string, handler: () => void) => handlers.set(event, handler) }, (text: string) => reports.push(text));

  for (const event of ["session_start", "run_start", "run_end", "run_error", "interrupted", "session_shutdown"]) {
    handlers.get(event)?.();
  }

  expect(reports).toEqual([
    "\u001b]7501;state=idle:app=command-code\u001b\\",
    "\u001b]7501;state=working:app=command-code\u001b\\",
    "\u001b]7501;state=done:app=command-code\u001b\\",
    "\u001b]7501;state=error:app=command-code\u001b\\",
    "\u001b]7501;state=idle:app=command-code\u001b\\",
    "\u001b]7501;state=idle:app=command-code\u001b\\",
  ]);
});
