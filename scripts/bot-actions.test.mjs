import { describe, expect, it } from "bun:test";
import {
  availableBotAgents,
  botFirstTurn,
  botCatalogNeedsMigration,
  readBotCatalog,
  readBotProfile,
  upsertBotProfile,
} from "../defaults/mods/herdr-bot/actions.mjs";

const layout = await Bun.file(new URL("../defaults/layouts/main.json", import.meta.url)).json();
const avatar = await Bun.file(new URL("../defaults/mods/herdr-bot/assets/ram.json", import.meta.url)).json();
const avatarSvg = await Bun.file(new URL("../defaults/mods/herdr-bot/assets/ram.svg", import.meta.url)).text();

describe("Herdr bot actions", () => {
  it("places the bot launcher in the left sidebar below its lists", () => {
    const sidebar = layout.children.find((node) => node.id === "sidebar");
    const botIndex = sidebar.children.findIndex((node) => node.id === "sidebar-bots");
    expect(sidebar.children[botIndex]).toMatchObject({
      id: "sidebar-bots",
      type: "block",
      size: { px: 46 },
      content: { mod: "herdr-bot" },
    });
    expect(sidebar.children[botIndex - 1].id).toBe("sidebar-lists");

    const work = layout.children.find((node) => node.id === "work");
    expect(work.children[0]).toMatchObject({
      id: "tabs",
      type: "block",
      size: { px: 46 },
      content: { mod: "sheet-tabs" },
    });
  });

  it("ships the Open Bot Avatar ram as a static SVG backed by its generated definition", () => {
    expect(avatar).toMatchObject({ version: 1, id: "ram", name: "Ram" });
    expect(avatarSvg).toContain(`<path d="${avatar.body.path}"`);
    expect(avatarSvg).toContain('stroke="#80502f"');
    expect(avatarSvg).toContain('fill="#b8794d"');
    expect(avatarSvg.match(/<ellipse/g)).toHaveLength(2);
  });

  it("offers installed agents in Orca's bot-agent priority order", () => {
    const agents = availableBotAgents([
      { key: "claude", name: "Claude Code", run: ["claude"], installed: true },
      { key: "codex", name: "Codex", run: ["codex"], installed: false },
      { key: "pi", name: "Pi", run: ["pi"], installed: true },
      { key: "unknown", name: "Unknown", run: ["unknown"], installed: true },
    ]);

    expect(agents.map((agent) => agent.key)).toEqual(["claude", "pi"]);
  });

  it("uses the bot's purpose as stable context for each new chat", () => {
    expect(
      botFirstTurn(
        { name: "Scout", purpose: "Investigue bugs e reporte evidências." },
        "Analise o bug de login.",
      ),
    ).toContain("Você é Scout. Investigue bugs e reporte evidências.\n\nAnalise o bug de login.");
  });

  it("rejects a persisted profile whose agent is not in Orca's catalog", () => {
    expect(
      readBotProfile(
        JSON.stringify({ name: "Scout", purpose: "Investigar", agent: "unknown" }),
      ),
    ).toBeNull();
  });

  it("migrates the legacy Ram profile and reads multiple saved bots", () => {
    expect(readBotCatalog(null, JSON.stringify({
      name: "Ram", purpose: "Ajudante", agent: "claude",
    }))).toEqual([{ id: "ram", name: "Ram", purpose: "Ajudante", agent: "claude" }]);
    expect(readBotCatalog(JSON.stringify([
      { id: "ram", name: "Ram", purpose: "Ajudante", agent: "claude" },
      { id: "scout", name: "Scout", purpose: "Pesquisa", agent: "codex" },
    ]))).toHaveLength(2);
    expect(botCatalogNeedsMigration("{corrupt", JSON.stringify({
      name: "Ram", purpose: "Ajudante", agent: "claude",
    }))).toBe(true);
    expect(botCatalogNeedsMigration(JSON.stringify([
      { id: "ram", name: "Ram", purpose: "Ajudante", agent: "claude" },
    ]), JSON.stringify({
      name: "Ram", purpose: "Ajudante", agent: "claude",
    }))).toBe(false);
  });

  it("updates one bot by id without dropping the others", () => {
    const bots = [
      { id: "ram", name: "Ram", purpose: "Ajudante", agent: "claude" },
    ];
    expect(upsertBotProfile(bots, {
      id: "scout", name: "Scout", purpose: "Pesquisa", agent: "codex",
    })).toEqual([...bots, {
      id: "scout", name: "Scout", purpose: "Pesquisa", agent: "codex",
    }]);
    expect(upsertBotProfile([...bots, {
      id: "scout", name: "Old", purpose: "Old", agent: "claude",
    }], { id: "scout", name: "Scout", purpose: "Pesquisa", agent: "codex" })).toHaveLength(2);
    expect(() => upsertBotProfile(bots, {
      id: "", name: "Scout", purpose: "Pesquisa", agent: "codex",
    })).toThrow("Perfil de bot inválido.");
  });
});
