/** Wire shapes for automations that start when something happens in a connected app: a routine whose schedule is an
 * app event, delivered by a Composio trigger on one of the person's connected accounts. Pure: the renderer, the server
 * and the Grok importer all read it. */

export type AppEventConfigValue = string | number | boolean;

/** A routine schedule that runs when a connected app reports an event. It never has a next run time. */
export interface AppEventSchedule {
  type: "app_event";
  /** The Composio toolkit slug, e.g. "github". */
  toolkit: string;
  /** The Composio trigger type slug, e.g. "GITHUB_PULL_REQUEST_EVENT". */
  trigger: string;
  /** The event's name as Composio shows it, for display only. */
  eventName?: string;
  /** Values for the trigger type's own config fields (repository, channel, search query…): Composio filters with them. */
  config?: Record<string, AppEventConfigValue>;
  /** Run only when the event's text contains this, ignoring case. Checked by Openpals after delivery. */
  match?: string;
  /** The Composio connected account. Missing: the toolkit's first active account. Never carried by a package. */
  accountId?: string;
}

/** One config field of a trigger type, as the "New automation" form shows it. */
export interface AppEventField {
  key: string;
  title: string;
  description?: string;
  type: "string" | "number" | "boolean";
  required: boolean;
  choices?: string[];
}

/** One event a connected app can report (`GET /api/app-events/triggers?toolkit=`). */
export interface AppEventTriggerType {
  slug: string;
  toolkit: string;
  name: string;
  description?: string;
  fields: AppEventField[];
}

export const APP_EVENT_LIMITS = { configKeys: 20, value: 500, match: 200, eventName: 120 } as const;

const TOOLKIT = /^[a-z0-9][a-z0-9_]{0,63}$/;
const TRIGGER = /^[A-Z0-9][A-Z0-9_]{2,127}$/;
const CONFIG_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const ACCOUNT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
/** A trigger field whose value is a credential: an automation never stores one. */
const SECRET_FIELD = /token|secret|password|passwd|api_?key|apikey|authorization|credential|private_?key/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
function oneLine(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    out += code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

export function isSecretField(key: string): boolean {
  return SECRET_FIELD.test(key);
}

/** The schedule as stored: slugs checked, empty values dropped, text clipped. Throws a sentence a person can act on. */
export function normalizeAppEventSchedule(value: unknown): AppEventSchedule {
  if (!isRecord(value) || value.type !== "app_event") throw new Error("Choose an app and an event");
  const toolkit = typeof value.toolkit === "string" ? value.toolkit.trim().toLowerCase() : "";
  if (!TOOLKIT.test(toolkit)) throw new Error("Choose a connected app for this automation");
  const trigger = typeof value.trigger === "string" ? value.trigger.trim().toUpperCase() : "";
  if (!TRIGGER.test(trigger)) throw new Error("Choose which event starts this automation");
  const config: Record<string, AppEventConfigValue> = {};
  if (value.config !== undefined && value.config !== null) {
    if (!isRecord(value.config)) throw new Error("Event filters must be named values");
    for (const [key, raw] of Object.entries(value.config)) {
      if (!CONFIG_KEY.test(key)) throw new Error(`"${key.slice(0, 40)}" is not a filter this event has`);
      if (isSecretField(key)) throw new Error("An automation never stores a password, key or token; leave that filter out");
      if (raw === null || raw === undefined) continue;
      if (typeof raw === "boolean" || (typeof raw === "number" && Number.isFinite(raw))) config[key] = raw;
      else if (typeof raw === "string") {
        const text = raw.trim();
        if (text.length > APP_EVENT_LIMITS.value) throw new Error(`The ${key} filter is too long`);
        if (text) config[key] = text;
      } else throw new Error(`The ${key} filter must be text, a number or yes/no`);
    }
    if (Object.keys(config).length > APP_EVENT_LIMITS.configKeys) throw new Error("This event has too many filters");
  }
  const match = typeof value.match === "string" ? oneLine(value.match) : "";
  if (match.length > APP_EVENT_LIMITS.match) throw new Error("The \"only when it mentions\" text is too long");
  const eventName = typeof value.eventName === "string" ? oneLine(value.eventName).slice(0, APP_EVENT_LIMITS.eventName) : "";
  const accountId = typeof value.accountId === "string" ? value.accountId.trim() : "";
  if (accountId && !ACCOUNT_ID.test(accountId)) throw new Error("Choose one of your connected accounts");
  return {
    type: "app_event",
    toolkit,
    trigger,
    ...(eventName ? { eventName } : {}),
    ...(Object.keys(config).length ? { config } : {}),
    ...(match ? { match } : {}),
    ...(accountId ? { accountId } : {}),
  };
}

/** "GITHUB_PULL_REQUEST_EVENT" → "Pull request event": a readable name when Composio gives none. */
export function triggerLabel(slug: string, toolkit = ""): string {
  const words = slug.toLowerCase().split("_").filter(Boolean);
  const prefix = toolkit.toLowerCase().split("_").filter(Boolean);
  while (prefix.length && words[0] === prefix[0]) { words.shift(); prefix.shift(); }
  const text = words.join(" ").replace(/\btrigger\b/g, "").trim() || slug;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The form fields of a trigger type's JSON-schema config: top-level scalars only, secrets left out. */
export function triggerFields(schema: unknown): AppEventField[] {
  if (!isRecord(schema) || !isRecord(schema.properties)) return [];
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === "string") : []);
  return Object.entries(schema.properties).flatMap(([key, raw]): AppEventField[] => {
    if (!CONFIG_KEY.test(key) || isSecretField(key) || !isRecord(raw)) return [];
    const kinds = [raw.type, ...(Array.isArray(raw.anyOf) ? raw.anyOf.map((option) => (isRecord(option) ? option.type : undefined)) : [])]
      .flat().filter((kind): kind is string => typeof kind === "string" && kind !== "null");
    const type = kinds.includes("string") ? "string" : kinds.includes("boolean") ? "boolean" : kinds.some((kind) => kind === "number" || kind === "integer") ? "number" : null;
    if (!type) return [];
    const choices = Array.isArray(raw.enum) ? raw.enum.filter((choice): choice is string => typeof choice === "string").slice(0, 50) : [];
    const title = typeof raw.title === "string" && raw.title.trim() ? oneLine(raw.title).slice(0, 80) : triggerLabel(key.toUpperCase());
    const description = typeof raw.description === "string" ? oneLine(raw.description).slice(0, 300) : "";
    return [{ key, title, type, required: required.has(key), ...(description ? { description } : {}), ...(choices.length ? { choices } : {}) }];
  });
}

/** What a Grok Bot routine's trigger names, as a Composio trigger: null for anything with no Composio counterpart. */
export function grokEventSchedule(trigger: string, details: string): AppEventSchedule | null {
  const kind = trigger.trim().toLowerCase();
  const text = details.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(text);
  if (kind === "github") {
    const repo = /(?:github\.com\/)?\b([A-Za-z0-9][\w.-]{0,38})\/([\w.-]{1,100})\b/.exec(details);
    const slug = has(/\bissues?\b/) && !has(/\b(pull request|pr|merge[ds]?)\b/) ? "GITHUB_ISSUE_ADDED_EVENT"
      : has(/\b(commit|commits|push|pushed)\b/) && !has(/\b(pull request|pr)\b/) ? "GITHUB_COMMIT_EVENT"
        : "GITHUB_PULL_REQUEST_EVENT";
    return normalizeAppEventSchedule({ type: "app_event", toolkit: "github", trigger: slug, config: repo ? { owner: repo[1], repo: repo[2]!.replace(/\.git$/, "") } : undefined });
  }
  if (kind === "slack") {
    const channel = /\b([CG][A-Z0-9]{8,12})\b/.exec(details)?.[1];
    const phrase = /(?:phrase|says|mentions|contains)\s*[:]?\s*['"“‘]([^'"”’]{2,80})['"”’]/i.exec(details)?.[1]?.trim();
    return normalizeAppEventSchedule({ type: "app_event", toolkit: "slack", trigger: "SLACK_CHANNEL_MESSAGE_RECEIVED", config: channel ? { channel_id: channel } : undefined, match: phrase });
  }
  if (kind === "linear") {
    const slug = has(/\bcomments?\b/) ? "LINEAR_COMMENT_EVENT_TRIGGER"
      : has(/\b(assign(ed|s)?|updated?|status|moved|changed)\b/) ? "LINEAR_ISSUE_UPDATED_TRIGGER"
        : "LINEAR_ISSUE_CREATED_TRIGGER";
    return normalizeAppEventSchedule({ type: "app_event", toolkit: "linear", trigger: slug });
  }
  if (kind === "email" || kind === "gmail" || kind === "mail") {
    const sender = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/.exec(details)?.[0];
    return normalizeAppEventSchedule({ type: "app_event", toolkit: "gmail", trigger: "GMAIL_NEW_GMAIL_MESSAGE", config: sender ? { query: `from:${sender}` } : undefined });
  }
  return null;
}
