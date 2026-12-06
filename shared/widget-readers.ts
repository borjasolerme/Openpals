// How one prop of a bot-authored widget node is read: the limits, the refusal, and the readers every node shares.

/** Past any of these, model input is refused with the path of the problem. */
export const WIDGET_LIMITS = {
  bytes: 32_000,
  nodes: 250,
  depth: 10,
  listItems: 40,
  options: 40,
  fields: 20,
  tableRows: 60,
  tableCols: 8,
  chartRows: 100,
  chartSeries: 4,
  images: 6,
  text: 2_000,
  markdown: 6_000,
  title: 120,
  caption: 240,
  label: 80,
  actionPayloadBytes: 2_000,
  fieldValue: 2_000,
  fallback: 1_500,
} as const;

export class WidgetInputError extends Error {}

export function fail(path: string, message: string): never {
  throw new WidgetInputError(`${path}: ${message}`);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

// A reader turns one raw prop into its canonical value. `undefined` drops the
// prop (a lenient miss: an unknown token, a CSS value this app does not take).
// A reader throws only where a silently dropped value would post a broken or
// misleading card (a missing label, a bad action, a password field).

export type Reader = (raw: unknown, path: string) => unknown;

export function text(max: number, mode: "optional" | "required" | "nonEmpty" = "optional"): Reader {
  return (raw, path) => {
    if (raw === undefined || raw === null) return mode === "optional" ? undefined : fail(path, "is required");
    if (typeof raw !== "string" && typeof raw !== "number") return fail(path, "must be a string");
    const value = String(raw).trim();
    if (value.length > max) return fail(path, `must be at most ${max} characters`);
    if (!value && mode === "nonEmpty") return fail(path, "must not be blank");
    if (!value && mode === "optional") return undefined;
    return value;
  };
}

/** One line of text: a label, a title, a placeholder. A run of whitespace,
 * line breaks included, becomes one space, so nothing a bot writes into a
 * label can add a line to the message a press is recorded as. */
export function line(max: number, mode: "optional" | "required" | "nonEmpty" = "optional"): Reader {
  const read = text(max, mode);
  return (raw, path) => read(typeof raw === "string" ? raw.replace(/\s+/g, " ") : raw, path);
}

export function oneOf(...values: string[]): Reader {
  return (raw) => (typeof raw === "string" && values.includes(raw) ? raw : undefined);
}

export function mapped(map: Record<string, string>): Reader {
  return (raw) => (typeof raw === "string" && Object.hasOwn(map, raw) ? map[raw] : undefined);
}

export const on: Reader = (raw) => (raw === true ? true : undefined);
/** For props whose default is on: only an explicit `false` is kept. */
export const off: Reader = (raw) => (raw === false ? false : undefined);

export function integer(min: number, max: number): Reader {
  return (raw) => {
    const value = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
    return typeof value === "number" && Number.isFinite(value) ? clamp(Math.round(value), min, max) : undefined;
  };
}

export function decimal(min: number, max: number): Reader {
  return (raw) => {
    const value = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
    return typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : undefined;
  };
}

/** The longest url a widget action or image may carry. */
export const WEB_URL_MAX = 2_000;

export function isWebUrl(value: unknown, protocols: string[]): value is string {
  if (typeof value !== "string" || value.length > WEB_URL_MAX) return false;
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export const imageSrc: Reader = (raw, path) => (isWebUrl(raw, ["https:"]) ? raw : fail(path, "must be an https url"));
