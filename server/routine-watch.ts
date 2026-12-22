// A watch: what a routine checks, as fields a bot fills in, never code. Openpals writes the program that reads it, so
// a watch runs, is tested, approved and falls back exactly like a script.
import { scriptWatch, WATCH_HEADER } from "../shared/routine-watch-mark.ts";
import type { RoutineScript, RoutineScriptJson } from "../shared/routines.ts";

export const WATCH_OPS = ["new_items", "diff", "crossed", "stale"] as const;
export type WatchOp = (typeof WATCH_OPS)[number];
export const WATCH_FILTER_OPS = ["eq", "ne", "in", "contains", "matches", "gt", "lt"] as const;
type WatchFilterOp = (typeof WATCH_FILTER_OPS)[number];

export interface WatchFilter { field: string; op: WatchFilterOp; value: RoutineScriptJson }

export interface RoutineWatch {
  /** The connected app read, or `server`: one of them, never both. */
  app?: string;
  /** An MCP server the person added. */
  server?: string;
  tool: string;
  args?: { [key: string]: RoutineScriptJson };
  account?: string;
  items?: string;
  id?: string;
  fields?: string[];
  filter?: WatchFilter[];
  op: WatchOp;
  value?: string;
  above?: number;
  below?: number;
  staleMinutes?: number;
  page?: { sizeArg?: string; size?: number; tokenArg?: string; tokenField?: string; pages?: number };
}

const LIMITS = { fields: 12, filters: 8, pages: 5, size: 50, pattern: 200, path: 120 } as const;
const SLUG = /^[a-z0-9_-]{1,64}$/i;
const TOOL = /^[A-Z0-9_]{1,128}$/;
const SERVER_TOOL = /^[\w./:-]{1,128}$/;

const refuse = (message: string): never => { throw Object.assign(new Error(`watch: ${message}`), { status: 400 }); };
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const path = (value: unknown, name: string): string | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !value.trim() || value.length > LIMITS.path) return refuse(`${name} must be a field path such as "messages" or "data.items"`);
  return value.trim();
};
const count = (value: unknown, name: string, max: number): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max) return refuse(`${name} must be a whole number from 1 to ${max}`);
  return value as number;
};
const finite = (value: unknown, name: string): number | undefined => {
  if (value === undefined || value === null) return undefined;
  return typeof value === "number" && Number.isFinite(value) ? value : refuse(`${name} must be a number`);
};

function readFilter(value: unknown): WatchFilter {
  if (!record(value)) return refuse("each filter is { field, op, value }");
  const field = path(value.field, "filter field") ?? refuse("each filter names its field");
  const op = WATCH_FILTER_OPS.find((candidate) => candidate === value.op) ?? refuse(`filter op is one of ${WATCH_FILTER_OPS.join(", ")}`);
  if (op === "in" && !Array.isArray(value.value)) refuse("an in filter takes a list as its value");
  if (op === "matches") {
    if (typeof value.value !== "string" || value.value.length > LIMITS.pattern) refuse(`a matches filter takes a pattern of at most ${LIMITS.pattern} characters`);
    try { new RegExp(value.value as string, "i"); } catch { refuse(`the pattern ${JSON.stringify(value.value)} is not a valid regular expression`); }
  }
  if ((op === "gt" || op === "lt") && typeof value.value !== "number") refuse(`a ${op} filter takes a number`);
  return { field, op, value: (value.value ?? null) as RoutineScriptJson };
}

/** What a watch reads: a connected app's tool, or a tool of an added server. */
function readSource(input: Record<string, unknown>): { app: string; tool: string } | { server: string; tool: string } {
  if (input.server !== undefined) {
    if (input.app !== undefined) refuse("name app or server, not both");
    if (input.account !== undefined) refuse("account goes with app: an added server has its own sign-in");
    const server = typeof input.server === "string" && SLUG.test(input.server) ? input.server : refuse("server is the added MCP server's name, such as linear");
    return { server, tool: typeof input.tool === "string" && SERVER_TOOL.test(input.tool) ? input.tool : refuse("tool is that server's tool, such as list_issues") };
  }
  const app = typeof input.app === "string" && SLUG.test(input.app) ? input.app.toLowerCase() : refuse("app is the connected app's toolkit, such as gmail or github; or name an added MCP server as server");
  return { app, tool: typeof input.tool === "string" && TOOL.test(input.tool) ? input.tool : refuse("tool is that app's tool slug, such as GMAIL_FETCH_EMAILS") };
}

/** A watch as a bot sends it, checked, or why not. */
export function readWatch(input: unknown): RoutineWatch {
  if (!record(input)) return refuse("send an object: { app or server, tool, args, op, ... }");
  const known = new Set(["app", "server", "tool", "args", "account", "items", "id", "fields", "filter", "op", "value", "above", "below", "staleMinutes", "page"]);
  const unknown = Object.keys(input).find((key) => !known.has(key));
  if (unknown) refuse(`${unknown} is not a watch field`);
  const source = readSource(input);
  const { tool } = source;
  if (tool.startsWith("COMPOSIO_")) refuse("Composio's own tools are not available to a watch");
  if (input.args !== undefined && !record(input.args)) refuse("args must be an object");
  const op = WATCH_OPS.find((candidate) => candidate === input.op) ?? refuse(`op is one of ${WATCH_OPS.join(", ")}`);
  const fields = input.fields === undefined ? undefined : Array.isArray(input.fields) && input.fields.length <= LIMITS.fields
    ? input.fields.map((field) => path(field, "each field") ?? refuse("fields are field paths")) : refuse(`fields is a list of at most ${LIMITS.fields} field paths`);
  const filter = input.filter === undefined ? undefined : Array.isArray(input.filter) && input.filter.length <= LIMITS.filters
    ? input.filter.map(readFilter) : refuse(`filter is a list of at most ${LIMITS.filters} conditions`);
  const above = finite(input.above, "above"), below = finite(input.below, "below");
  if (op === "crossed" && above === undefined && below === undefined) refuse("a crossed watch needs above or below");
  const staleMinutes = count(input.staleMinutes, "staleMinutes", 60 * 24 * 30);
  if (op === "stale" && staleMinutes === undefined) refuse("a stale watch needs staleMinutes");
  let page: RoutineWatch["page"];
  if (input.page !== undefined) {
    if (!record(input.page)) refuse("page is { sizeArg, size, tokenArg, tokenField, pages }");
    const raw = input.page as Record<string, unknown>;
    page = {
      ...(raw.sizeArg === undefined ? {} : { sizeArg: path(raw.sizeArg, "page.sizeArg") }),
      ...(raw.size === undefined ? {} : { size: count(raw.size, "page.size", LIMITS.size) }),
      ...(raw.tokenArg === undefined ? {} : { tokenArg: path(raw.tokenArg, "page.tokenArg") }),
      ...(raw.tokenField === undefined ? {} : { tokenField: path(raw.tokenField, "page.tokenField") }),
      ...(raw.pages === undefined ? {} : { pages: count(raw.pages, "page.pages", LIMITS.pages) }),
    };
    if (Boolean(page.sizeArg) !== Boolean(page.size)) refuse("page.sizeArg and page.size go together");
    if (Boolean(page.tokenArg) !== Boolean(page.tokenField)) refuse("page.tokenArg and page.tokenField go together");
  }
  const optional = {
    args: input.args as RoutineWatch["args"], account: typeof input.account === "string" && input.account.trim() ? input.account.trim() : undefined,
    items: path(input.items, "items"), id: path(input.id, "id"), fields, filter, value: path(input.value, "value"), above, below, staleMinutes, page,
  };
  return { ...source, op, ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)) } as RoutineWatch;
}

/** The program every watch runs: it reads `args.watch`, so only its first lines (the app call) differ per watch. */
const EVALUATOR = String.raw`const w = args.watch;
const get = (value, at) => !at ? value : String(at).split(".").reduce((part, key) => part == null ? undefined : part[key], value);
const firstList = (value, depth) => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object" || depth > 3) return undefined;
  for (const key of Object.keys(value)) { const found = firstList(value[key], depth + 1); if (found) return found; }
  return undefined;
};
const page = w.page || {};
const items = [];
let data, token;
for (let n = 0; n < (page.pages || 1); n++) {
  const callArgs = { ...(w.args || {}) };
  if (page.sizeArg) callArgs[page.sizeArg] = page.size;
  if (token) callArgs[page.tokenArg] = token;
  data = await read(callArgs);
  const list = w.items ? get(data, w.items) : firstList(data, 0);
  if (list !== undefined && list !== null && !Array.isArray(list)) throw new Error("items " + JSON.stringify(w.items) + " is not a list in " + w.tool + "'s answer");
  if (list) items.push(...list);
  token = page.tokenField ? get(data, page.tokenField) : undefined;
  if (!token) break;
}
const text = (value) => String(value ?? "").toLowerCase();
const passes = (item) => (w.filter || []).every((f) => {
  const v = get(item, f.field);
  if (f.op === "eq") return v === f.value;
  if (f.op === "ne") return v !== f.value;
  if (f.op === "in") return f.value.includes(v);
  if (f.op === "contains") return Array.isArray(v) ? v.includes(f.value) : text(v).includes(text(f.value));
  if (f.op === "matches") return new RegExp(f.value, "i").test(String(v ?? ""));
  if (f.op === "gt") return Number(v) > f.value;
  if (f.op === "lt") return Number(v) < f.value;
  return false;
});
const cut = (value) => typeof value === "string" && value.length > 400 ? value.slice(0, 400) + "…" : value;
const shown = (item) => w.fields ? Object.fromEntries(w.fields.map((f) => [f, cut(get(item, f))])) : JSON.parse(JSON.stringify(item, (key, value) => cut(value)));
const idOf = (item) => { const id = get(item, w.id || "id"); return id === undefined || id === null ? JSON.stringify(shown(item)).slice(0, 200) : String(id); };
const hash = (value) => { let h = 2166136261; const s = JSON.stringify(value) ?? ""; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const report = (what, list, extra) => {
  const body = { watch: (w.app || w.server) + " " + w.tool, what, count: list.length, ...(extra || {}), items: [] };
  for (const item of list.slice(0, 20)) { body.items.push(shown(item)); if (JSON.stringify(body).length > 7000) { body.items.pop(); body.more = list.length - body.items.length; break; } }
  return { prompt: JSON.stringify(body, null, 1) };
};
const kept = items.filter(passes);
const before = state || {};
console.log("Read " + items.length + " items, " + kept.length + " after filters.");
if (w.op === "new_items" || w.op === "stale") {
  const seen = new Set(before.seen || []);
  const fresh = before.seen ? kept.filter((item) => !seen.has(idOf(item))) : [];
  const ids = [...new Set([...kept.map(idOf), ...(before.seen || [])])].slice(0, 400);
  const lastNewAt = fresh.length || !before.seen ? now : before.lastNewAt ?? now;
  if (!before.seen) console.log("First look: " + kept.length + " items noted; only later ones count.");
  if (w.op === "new_items") return fresh.length ? { state: { seen: ids }, send: report("new items", fresh) } : { state: { seen: ids } };
  const stale = now - lastNewAt >= w.staleMinutes * 60000;
  const next = { seen: ids, lastNewAt, ...(stale ? { staleFired: true } : {}) };
  return stale && !before.staleFired ? { state: next, send: report("nothing new for " + w.staleMinutes + " minutes", []) } : { state: next };
}
if (w.op === "diff") {
  const single = w.value !== undefined;
  const hashes = single ? { value: hash(get(data, w.value)) } : Object.fromEntries(kept.slice(0, 300).map((item) => [idOf(item), hash(shown(item))]));
  if (!before.hashes) { console.log("First look: noted how it is now; only changes count."); return { state: { hashes } }; }
  if (single) return hashes.value === before.hashes.value ? { state: { hashes } } : { state: { hashes }, send: report("changed", [], { value: cut(get(data, w.value)) }) };
  const changed = kept.filter((item) => before.hashes[idOf(item)] !== undefined && before.hashes[idOf(item)] !== hashes[idOf(item)]);
  const added = kept.filter((item) => before.hashes[idOf(item)] === undefined);
  const removed = Object.keys(before.hashes).filter((id) => hashes[id] === undefined);
  if (!changed.length && !added.length && !removed.length) return { state: { hashes } };
  return { state: { hashes }, send: report("changed", [...changed, ...added], { changed: changed.length, added: added.length, removed: removed.slice(0, 20) }) };
}
const value = w.value !== undefined ? Number(get(data, w.value)) : kept.length;
if (!Number.isFinite(value)) throw new Error("value " + JSON.stringify(w.value) + " is not a number in " + w.tool + "'s answer");
const over = (w.above !== undefined && value > w.above) || (w.below !== undefined && value < w.below);
return over && before.over !== true ? { state: { over, value }, send: report((w.above !== undefined ? "above " + w.above : "below " + w.below) + ": " + value, kept) } : { state: { over, value } };`;

/** The program a watch runs: its call written out, so the person approves exactly that app or server and tool. */
export function watchProgram(watch: RoutineWatch): string {
  const account = watch.account === undefined ? "" : `, ${JSON.stringify(watch.account)}`;
  const call = watch.server === undefined ? `tools.app(${JSON.stringify(watch.app)}, ${JSON.stringify(watch.tool)}, callArgs${account})` : `tools.mcp(${JSON.stringify(watch.server)}, ${JSON.stringify(watch.tool)}, callArgs)`;
  return `${WATCH_HEADER}\nconst read = (callArgs) => ${call};\n${EVALUATOR}`;
}

/** A watch as the routine request takes it: the program Openpals wrote, with the watch as its args. */
export function watchScript(input: unknown): { code: string; args: { watch: RoutineScriptJson } } {
  const watch = readWatch(input);
  return { code: watchProgram(watch), args: { watch: watch as unknown as RoutineScriptJson } };
}

/** The watch a saved script was written from, if it is one. */
export function watchOf(script: Pick<RoutineScript, "code" | "args"> | undefined): RoutineWatch | undefined {
  return scriptWatch(script) as RoutineWatch | undefined;
}
