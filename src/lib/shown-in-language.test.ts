import { afterEach, describe, expect, it } from "vitest";

import { aiName } from "./ai-name";
import { BOT_ROLES } from "./bot-roles";
import { loadLocale, setLocale } from "./i18n";
import { capacityStatus } from "./memory";
import { matchesReadyBot, readyBot, readyBotTemplate } from "./ready-bots";
import { catalogCopy, type TeamCatalogEntry } from "./team-catalog";

const team = (over: Partial<TeamCatalogEntry>): TeamCatalogEntry => ({
  slug: "team", name: "Team", summary: "A bot shared from MausBot.", category: "Community", manifest: "", readme: "",
  members: 1, skills: [], requires: { apps: [] }, ...over,
});

afterEach(() => { setLocale("en"); });

describe("texts that start as English data", () => {
  it("name the server's own AI accounts in the shown language, and leave brands and the person's names alone", async () => {
    expect(aiName("ChatGPT plan")).toBe("ChatGPT plan");
    await loadLocale("es");
    expect(aiName("ChatGPT plan")).toBe("Plan de ChatGPT");
    expect(aiName("Claude")).toBe("Claude");
    expect(aiName("Borja account")).toBe("Borja account");
  });

  it("follow the language in ready-made bots, starting roles and the bot they create", async () => {
    const plant = readyBot("plant-care")!, role = BOT_ROLES.find(({ id }) => id === "research")!;
    expect([plant.title, role.title]).toEqual(["Plant care log", "Researcher"]);
    await loadLocale("es");
    expect([plant.title, role.title]).toEqual(["Diario de plantas", "Investigador"]);
    expect(matchesReadyBot(plant, "diario")).toBe(true);
    const defaults = { profile: { name: "", modelSelection: { instanceId: "claude", model: "opus" } }, memory: {}, skills: [], routines: [] };
    expect(readyBotTemplate(defaults as unknown as Parameters<typeof readyBotTemplate>[0], plant).profile.title).toBe("Diario de plantas");
  });

  it("translate the outcome shared teams get by default, and keep one its author wrote", async () => {
    await loadLocale("es");
    expect(catalogCopy(team({ outcome: "Recreate this team without copying chat history or private settings." })).outcome)
      .toBe("Recrea este equipo sin copiar el historial de chat ni los ajustes privados.");
    expect(catalogCopy(team({ outcome: "Get a concise overview of your day." })).outcome).toBe("Get a concise overview of your day.");
  });

  it("say in the shown language how much memory is not loading", async () => {
    await loadLocale("es");
    const index = { lines: 201, bytes: 2_048, maxLines: 200, maxBytes: 24_000, loadedLines: 200, loadedBytes: 2_000, truncated: true, hash: "" };
    expect(capacityStatus(index).warning).toContain("1 línea no se está cargando");
  });
});
