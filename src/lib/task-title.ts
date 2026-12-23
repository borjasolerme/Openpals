import { t } from "./i18n";

const FACTORY_TITLES: ReadonlySet<string> = new Set(["New thread", "New task"]);

/** Localize a factory title while preserving titles chosen by the user. */
export function localizedTaskTitle(title: string): string {
  return FACTORY_TITLES.has(title) ? t("task.newShort") : title;
}
