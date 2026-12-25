// Experimental / fixture-only OpenCode plugin for Herdr OSC 7577 session identity.
// Note: The OpenCode plugin hook surface (`event`, `dispose`/`onDispose`, `session.created`,
// `session.updated`, `session.deleted`, `tui.session.select`, `parentID`, `directory`/`worktree`)
// is implemented against local fixtures and has NOT been verified against live `@opencode-ai/plugin`
// type declarations in this sandboxed environment.
import { createOsc7577Reporter, isValidSessionId } from "../shared/osc7577.mjs";

const NON_TUI_MODES = new Set(["run", "serve", "web", "attach"]);

function isNonTuiMode(argv, ctx) {
  if (Array.isArray(argv)) {
    for (const arg of argv) {
      if (typeof arg !== "string" || arg.length === 0) continue;
      if (NON_TUI_MODES.has(arg)) return true;
      if (arg === "--attach" || arg.startsWith("--attach=")) return true;
    }
  }
  if (ctx?.attached === true) return true;
  if (typeof ctx?.mode === "string" && NON_TUI_MODES.has(ctx.mode)) return true;
  return false;
}

function extractSessionInfo(event) {
  const props = event?.properties;
  if (!props || typeof props !== "object") return null;
  const info = props.info && typeof props.info === "object"
    ? props.info
    : props.session && typeof props.session === "object"
      ? props.session
      : props;
  const id = info.id ?? props.sessionID ?? props.id;
  if (typeof id !== "string" || id.length === 0) return null;
  const parentID = typeof info.parentID === "string" && info.parentID.length > 0 ? info.parentID : null;
  const directory = typeof info.directory === "string"
    ? info.directory
    : typeof props.directory === "string"
      ? props.directory
      : undefined;
  return { id, parentID, directory };
}

export function createHerdrOsc7577Plugin(options = {}) {
  const getArgv = () => options.argv ?? process.argv.slice(2);
  const getCwd = options.getCwd ?? (() => process.cwd());

  return async function herdrOsc7577Plugin(ctx = {}) {
    if (isNonTuiMode(getArgv(), ctx)) {
      return {};
    }

    const osc = createOsc7577Reporter({
      sink: options.sink,
      env: options.env,
      pid: options.pid,
      now: options.now,
      terminator: options.terminator,
    });

    const sessions = new Map();
    let rootSessionId = null;

    // Provenance check: walk parentID chain in `sessions` up to a known root (parentID === null).
    // Fail closed (return null) on unknown session, orphan parentID, or cycle.
    function resolveRootId(startId) {
      let current = startId;
      const visited = new Set();
      while (current) {
        if (visited.has(current)) return null;
        visited.add(current);
        const entry = sessions.get(current);
        if (!entry) return null;
        if (!entry.parentID) return current;
        current = entry.parentID;
      }
      return null;
    }

    function reportRoot(sessionId, directory) {
      if (!isValidSessionId(sessionId)) return false;
      const cwd = directory ?? sessions.get(sessionId)?.directory ?? ctx?.directory ?? ctx?.worktree ?? getCwd();
      const reported = osc.report({ argv: ["opencode", "--session", sessionId], cwd });
      if (reported) {
        rootSessionId = sessionId;
      }
      return reported;
    }

    function clearRoot() {
      const cleared = osc.clear();
      rootSessionId = null;
      return cleared;
    }

    async function event({ event: ev } = {}) {
      const type = ev?.type;
      if (typeof type !== "string") return;

      if (type === "session.created" || type === "session.updated") {
        const info = extractSessionInfo(ev);
        if (!info) return;
        const prev = sessions.get(info.id);
        sessions.set(info.id, {
          id: info.id,
          parentID: info.parentID ?? prev?.parentID ?? null,
          directory: info.directory ?? prev?.directory,
        });
        // Unselected roots and child sessions never select or overwrite active root identity.
        // Only refresh if this is already the explicitly selected root.
        if (rootSessionId !== null && info.id === rootSessionId && !info.parentID) {
          reportRoot(rootSessionId, info.directory);
        }
        return;
      }

      if (type === "tui.session.select") {
        const info = extractSessionInfo(ev);
        if (!info) return;
        const known = sessions.get(info.id);
        const parentID = info.parentID ?? known?.parentID ?? null;
        if (parentID) {
          // Selecting a child requires a proven parent chain to a known root; never use child's directory.
          sessions.set(info.id, {
            id: info.id,
            parentID,
            directory: info.directory ?? known?.directory,
          });
          const provenRoot = resolveRootId(info.id);
          if (!provenRoot) return;
          reportRoot(provenRoot, sessions.get(provenRoot)?.directory);
          return;
        }
        sessions.set(info.id, {
          id: info.id,
          parentID: null,
          directory: info.directory ?? known?.directory,
        });
        reportRoot(info.id, info.directory ?? known?.directory);
        return;
      }

      if (type === "session.deleted") {
        const info = extractSessionInfo(ev);
        if (!info) return;
        sessions.delete(info.id);
        if (info.id === rootSessionId) {
          clearRoot();
        }
      }
    }

    // Generic `dispose()`, `reload`, and ambiguous `shutdown` (e.g. SIGTERM/reboot) preserve
    // active identity; only `session.deleted` of root or explicit `replaced` clears OSC 7577.
    function onDispose(details) {
      const reason = details?.reason;
      if (reason === "replaced" || details?.explicit === true) {
        clearRoot();
      }
      sessions.clear();
    }

    return {
      event,
      dispose: onDispose,
      onDispose,
    };
  };
}

export const HerdrOsc7577Plugin = createHerdrOsc7577Plugin();
export default HerdrOsc7577Plugin;
