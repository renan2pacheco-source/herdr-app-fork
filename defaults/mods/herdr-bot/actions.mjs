// Bot agent catalog adapted from stablyai/orca's src/shared/bots/bot-agents.ts
// at a8a43c9e7cecfd6f0df81c9352e8ac3a1b24853f (MIT; see LICENSE).
export const BOT_AGENTS = [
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
  "qoder-cn",
];

const BOT_AGENT_PRIORITY = BOT_AGENTS.flatMap((agent) =>
  agent === "antigravity" ? [] : agent === "pi" ? [agent, "antigravity"] : [agent],
);

export function availableBotAgents(programs) {
  return BOT_AGENT_PRIORITY.flatMap((key) => {
    const program = programs.find((candidate) => candidate.key === key && candidate.installed);
    return program ? [program] : [];
  });
}

export function readBotProfile(raw) {
  try {
    const value = JSON.parse(raw);
    if (
      !value
      || typeof value.name !== "string"
      || typeof value.purpose !== "string"
      || typeof value.agent !== "string"
    ) return null;

    const name = value.name.trim();
    const purpose = value.purpose.trim();
    if (
      !name
      || name.length > 64
      || !purpose
      || purpose.length > 500
      || !BOT_AGENTS.includes(value.agent)
    ) return null;

    return { name, purpose, agent: value.agent };
  } catch {
    return null;
  }
}

export function botFirstTurn(bot, task) {
  const request = String(task ?? "").trim();
  if (!request || request.length > 4000) {
    throw new Error("A tarefa deve ter entre 1 e 4000 caracteres.");
  }
  return `Você é ${bot.name}. ${bot.purpose}\n\n${request}`;
}
