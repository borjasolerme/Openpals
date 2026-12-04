// The update notice's words, for main's own system notification. The packaged app ships the renderer's catalog only
// inside its page bundle, so main keeps these keys itself; a test holds them equal to src/locales.

export const WORDS = Object.freeze({
  en: Object.freeze({
    "settings.updates.notice.title": "{app} update available",
    "settings.updates.notice.body": "A new version is ready. Open Settings to update and restart.",
  }),
  es: Object.freeze({
    "settings.updates.notice.title": "Actualización de {app} disponible",
    "settings.updates.notice.body": "Hay una versión nueva. Abre Ajustes para actualizar y reiniciar.",
  }),
});

/** The notice's title and body in `locale` (a tag such as "es" or "es-MX"), English for any language without them. */
export function updateNoticeWords(locale, app) {
  const code = typeof locale === "string" ? locale.toLowerCase().split("-")[0] : "";
  const words = { ...WORDS.en, ...(Object.hasOwn(WORDS, code) ? WORDS[code] : {}) };
  const fill = (text) => text.replaceAll("{app}", app);
  return { title: fill(words["settings.updates.notice.title"]), body: fill(words["settings.updates.notice.body"]) };
}
