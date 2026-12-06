// Ready-made widget nodes for shopping, places and payments: a bot gives the facts, and each renderer owns the layout.
import { decimal, fail, imageSrc, integer, isRecord, isWebUrl, line, oneOf, WIDGET_LIMITS, type Reader } from "./widget-readers.ts";
import type { WidgetNode } from "./widget.ts";

/** An amount is written the way it is shown, currency included ("$12.50"); nothing here adds or converts money. */
const AMOUNT_MAX = 40;
const RECEIPT_ITEMS_MAX = 40;

export interface ReceiptItem {
  name: string;
  amount: string;
  quantity?: number;
}

/** The lines under a receipt's items, in the order they are drawn; `total` closes them. */
export const RECEIPT_SUMS = ["subtotal", "discount", "shipping", "tax", "tip"] as const;

const optional = (read: Reader): Reader => (raw, path) => (raw === undefined || raw === null || raw === "" ? undefined : read(raw, path));
const webUrl = optional((raw, path) => (isWebUrl(raw, ["http:", "https:"]) ? raw : fail(path, "must be an http or https url")));
const image = optional(imageSrc);
const name = line(WIDGET_LIMITS.title, "nonEmpty");
const amount = line(AMOUNT_MAX);
const rating: Reader = (raw, path) => {
  const stars = decimal(0, 5)(raw, path);
  return typeof stars === "number" ? Math.round(stars * 10) / 10 : undefined;
};
const reviews = integer(0, 1_000_000_000);

const receiptItems: Reader = (raw, path) => {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > RECEIPT_ITEMS_MAX) return fail(path, `needs 1 to ${RECEIPT_ITEMS_MAX} items, each {name, quantity?, amount}`);
  return raw.map((entry, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(entry)) return fail(at, "must be {name, quantity?, amount}");
    const item: ReceiptItem = {
      name: name(entry.name, `${at}.name`) as string,
      amount: line(AMOUNT_MAX, "nonEmpty")(entry.amount ?? entry.price, `${at}.amount`) as string,
    };
    const quantity = integer(1, 9_999)(entry.quantity ?? entry.qty, `${at}.quantity`);
    if (typeof quantity === "number") item.quantity = quantity;
    return item;
  });
};

const STATUS_COLORS = ["secondary", "success", "danger", "warning", "info"];
const STATUS_WORDS: ReadonlyArray<readonly [color: string, words: RegExp]> = [
  ["success", /\b(paid|complete|completed|confirmed|delivered|settled)\b/i],
  ["danger", /\b(failed|declined|cancell?ed|overdue|unpaid)\b/i],
  ["warning", /\b(pending|processing|due|awaiting|draft|open)\b/i],
  ["info", /\b(refunded|refund|shipped)\b/i],
];

export const COMMERCE_SPECS: Record<string, { props: Record<string, Reader> }> = {
  Product: { props: { name, price: amount, image, url: webUrl, shop: line(WIDGET_LIMITS.label), rating, reviews } },
  Place: { props: { name, image, rating, reviews, address: line(WIDGET_LIMITS.caption), price: amount, url: webUrl, mapUrl: webUrl } },
  Receipt: {
    props: {
      merchant: name, caption: line(WIDGET_LIMITS.caption), status: line(WIDGET_LIMITS.label), statusColor: oneOf(...STATUS_COLORS), items: receiptItems,
      subtotal: amount, discount: amount, shipping: amount, tax: amount, tip: amount, total: line(AMOUNT_MAX, "nonEmpty"),
    },
  },
};

const TILE_TYPES = new Set(["Product", "Place"]);
export const isWidgetTile = (node: { type?: unknown }): boolean => typeof node.type === "string" && TILE_TYPES.has(node.type);

/** Other spellings a model reaches for. An unknown prop is dropped without a word, so these would vanish unnoticed. */
const ALIASES: Record<string, readonly string[]> = { name: ["title"], image: ["imageUrl", "img"], url: ["link", "href"], merchant: ["store", "shop"] };

export function commerceSource(type: string, raw: Record<string, unknown>): Record<string, unknown> {
  if (!Object.hasOwn(COMMERCE_SPECS, type)) return raw;
  const source = { ...raw };
  for (const [prop, others] of Object.entries(ALIASES)) {
    if (!Object.hasOwn(COMMERCE_SPECS[type]!.props, prop) || source[prop] !== undefined) continue;
    const other = others.find((key) => source[key] !== undefined && !Object.hasOwn(COMMERCE_SPECS[type]!.props, key));
    if (other) source[prop] = source[other];
  }
  return source;
}

function hostOf(url: unknown): string | undefined {
  try {
    return typeof url === "string" ? new URL(url).hostname.replace(/^www\./i, "") || undefined : undefined;
  } catch {
    return undefined;
  }
}

/** What a renderer would otherwise have to work out: a product's shop is its link's host, a status has a colour. */
export function finishCommerceNode(node: WidgetNode): void {
  if (node.type === "Product" && node.shop === undefined) {
    const host = hostOf(node.url);
    if (host) node.shop = host;
  }
  if (node.type === "Receipt" && typeof node.status === "string" && node.statusColor === undefined) {
    const status = node.status;
    node.statusColor = STATUS_WORDS.find(([, words]) => words.test(status))?.[0] ?? "secondary";
  }
}

/** Tiles written straight into a column sit side by side: a run of two or more becomes one Row. */
export function tileRows(children: unknown[]): unknown[] {
  const out: unknown[] = [];
  let run: unknown[] = [];
  const close = () => {
    out.push(...(run.length > 1 ? [{ type: "Row", children: run }] : run));
    run = [];
  };
  for (const child of children) {
    if (isRecord(child) && isWidgetTile(child)) run.push(child);
    else {
      close();
      out.push(child);
    }
  }
  close();
  return out;
}

export interface CommerceLink {
  /** The node's id for its own page, the id and ".map" for its place on a map. */
  ref: string;
  label: string;
  url: string;
}

/** Security: the only addresses a tile opens, each already checked as http or https; they open on the device and are never sent. */
export function commerceLinks(node: WidgetNode): CommerceLink[] {
  if (!isWidgetTile(node) || typeof node.name !== "string") return [];
  const links: CommerceLink[] = [];
  if (typeof node.url === "string") links.push({ ref: node.id, label: node.name, url: node.url });
  if (typeof node.mapUrl === "string") links.push({ ref: `${node.id}.map`, label: `Map: ${node.name}`, url: node.mapUrl });
  return links;
}

const stars = (node: WidgetNode): string => (typeof node.rating === "number"
  ? `${node.rating}★${typeof node.reviews === "number" ? ` (${node.reviews})` : ""}`
  : "");

const SUM_WORDS: Record<(typeof RECEIPT_SUMS)[number], string> = { subtotal: "Subtotal", discount: "Discount", shipping: "Shipping", tax: "Tax", tip: "Tip" };

/** The plain-text reading of a commerce node, one line each; undefined for any other node. */
export function commerceLines(node: WidgetNode): string[] | undefined {
  const words = (...keys: string[]) => keys.map((key) => (typeof node[key] === "string" ? node[key] as string : ""));
  if (node.type === "Product") return [[...words("name", "price", "shop"), stars(node)].filter(Boolean).join(" · ")];
  if (node.type === "Place") return [[...words("name"), stars(node), ...words("address", "price")].filter(Boolean).join(" · ")];
  if (node.type !== "Receipt") return undefined;
  const items = Array.isArray(node.items) ? node.items as ReceiptItem[] : [];
  return [
    words("merchant", "status", "caption").filter(Boolean).join(" · "),
    ...items.map((item) => `${item.quantity && item.quantity > 1 ? `${item.quantity} × ` : ""}${item.name}: ${item.amount}`),
    ...RECEIPT_SUMS.flatMap((key) => (typeof node[key] === "string" ? [`${SUM_WORDS[key]}: ${node[key] as string}`] : [])),
    `Total: ${words("total")[0]}`,
  ];
}
