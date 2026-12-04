// The apps a Grok Bot used, by name. Grok Bot's built-in plugins export no address, so a name is all there is: a name this
// knows becomes the matching app in Connected apps, one click away; any other stays a name to look for.
import { CURATED_CONNECTOR_SLUGS } from "./connector-curated.ts";

export interface GrokPlanApp {
  name: string;
  /** The Connected apps (Composio) app with this name, when there is one. */
  toolkit?: string;
}

const squash = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "");

const ALIASES: Record<string, string> = {
  x: "twitter", xtwitter: "twitter", twitterx: "twitter",
  gcal: "googlecalendar", calendar: "googlecalendar", googlemeetcalendar: "googlecalendar",
  gdrive: "googledrive", drive: "googledrive",
  sheets: "googlesheets", gsheets: "googlesheets",
  docs: "googledocs", gdocs: "googledocs",
  googlemail: "gmail",
  atlassianjira: "jira", jiracloud: "jira",
};
const KNOWN = new Map<string, string>([
  ...CURATED_CONNECTOR_SLUGS.map((slug) => [slug, slug] as const),
  ...Object.entries(ALIASES),
]);
/** Words around an app's name in a plugin list that do not change which app it is. */
const DECORATION = /\b(?:mcp|server|connector|integration|plugin|app|api)\b/gi;
/** Plugins that bundle other apps: their name in brackets lists the apps inside. */
const BUNDLES = new Set(["composio", "pipedream", "mcp", "tools", "apps", "integrations"]);

/** The Connected apps app a plugin's name refers to, or undefined. */
export function grokAppToolkit(name: string): string | undefined {
  return KNOWN.get(squash(name)) ?? KNOWN.get(squash(name.replace(DECORATION, "")));
}

/** A plugin as the apps in it: "Composio (Granola, Gmail, Google Sheets)" is three apps, "X (Twitter)" one. */
export function grokAppParts(name: string): string[] {
  const bracket = /^(.*?)\s*[([]\s*(.+?)\s*[)\]]\s*$/.exec(name);
  const listed = (text: string) => text.split(/\s*(?:,|;|\s\/\s|\s&\s|\sand\s)\s*/i).map((part) => part.trim()).filter(Boolean);
  if (bracket) {
    const inside = listed(bracket[2]!);
    if (inside.length > 1 || BUNDLES.has(squash(bracket[1]!))) return inside;
    return [name.trim()];
  }
  const parts = listed(name);
  return parts.length > 1 && parts.every((part) => grokAppToolkit(part)) ? parts : [name.trim()];
}

/** Each app once: by its Connected apps app when it has one, by its name otherwise. */
export function grokPlanApps(names: readonly string[]): GrokPlanApp[] {
  const seen = new Map<string, GrokPlanApp>();
  for (const name of names.flatMap(grokAppParts)) {
    const toolkit = grokAppToolkit(name);
    const key = toolkit ?? squash(name);
    if (key && !seen.has(key)) seen.set(key, toolkit ? { name, toolkit } : { name });
  }
  return [...seen.values()];
}
