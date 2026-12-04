import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import en from "./en.json";
import { localeChoices } from "./index";

const folder = dirname(fileURLToPath(import.meta.url));
const pack = (code: string): Record<string, string> => JSON.parse(readFileSync(join(folder, `${code}.json`), "utf8"));

/** Screens every shipped language shows whole: a missing key there falls back to English mid-screen. */
const COMPLETE = [
  "automations.newBox.", "automations.event.", "automations.calendar.", "onboarding.ai.", "grokMove.", "document.",
  "settings.updates.", "workComputer.", "lending.", "workPlace.", "sharedLogins.",
];
const COMPLETE_KEYS = ["automations.back", "automations.copyAddressFailed", "app.openBotList"];

describe("languages the app ships", () => {
  const shipped = localeChoices.map(({ code }) => code).filter((code) => code !== "en");
  const keys = Object.keys(en).filter((key) => COMPLETE.some((prefix) => key.startsWith(prefix)) || COMPLETE_KEYS.includes(key));

  it.each(shipped)("%s translates the trigger picker, Connect an AI, the move from Grok Bot and the document viewer", (code) => {
    const translated = pack(code);
    expect(keys.filter((key) => !translated[key])).toEqual([]);
  });

  it("Spanish names the app-event trigger and the other ways to connect in Spanish", () => {
    const es = pack("es");
    for (const key of ["automations.newBox.onAppEvent", "onboarding.ai.otherWays"] as const) {
      expect(es[key], key).toBeTruthy();
      expect(es[key], key).not.toBe(en[key]);
    }
  });
});
