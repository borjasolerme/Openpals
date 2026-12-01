import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { WORDS, updateNoticeWords } from "./update-words.mjs";

const catalog = (code) => JSON.parse(readFileSync(new URL(`../src/locales/${code}.json`, import.meta.url), "utf8"));

describe("the update notice's words in main", () => {
  it("match the app's catalogs word for word", () => {
    for (const [code, words] of Object.entries(WORDS)) {
      const strings = catalog(code);
      for (const [key, text] of Object.entries(words)) expect([code, key, strings[key]]).toEqual([code, key, text]);
    }
    expect(Object.keys(WORDS.es)).toEqual(Object.keys(WORDS.en));
  });

  it("follow the app's language, with English for any other", () => {
    expect(updateNoticeWords("es-MX", "Openpals")).toEqual({
      title: "Actualización de Openpals disponible", body: "Hay una versión nueva. Abre Ajustes para actualizar y reiniciar.",
    });
    expect(updateNoticeWords("", "Openpals").title).toBe("Openpals update available");
    expect(updateNoticeWords("de", "Openpals").title).toBe("Openpals update available");
    expect(updateNoticeWords(null, "Openpals").body).toBe("A new version is ready. Open Settings to update and restart.");
  });
});
