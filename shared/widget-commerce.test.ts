import { describe, expect, it } from "vitest";

import { WIDGET_SAMPLES } from "./widget-samples.ts";
import { parseWidgetInput, resolveWidgetAction, widgetActions, widgetToText, WIDGET_LIMITS, type WidgetNode, type WidgetRoot } from "./widget.ts";

function parsed(input: unknown): WidgetRoot {
  const result = parseWidgetInput(input);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

function refusal(input: unknown): string {
  const result = parseWidgetInput(input);
  if (result.ok) throw new Error("expected a refusal");
  return result.error;
}

const all = (root: WidgetNode): WidgetNode[] => [root, ...(root.children ?? []).flatMap(all)];
const only = (root: WidgetRoot, type: string) => all(root).filter((node) => node.type === type);
const product = (more: Record<string, unknown> = {}) => ({ type: "Product", name: "Stoneware mug", price: "$18.00", ...more });

describe("a product", () => {
  it("keeps what it was given and names its shop by its link's host", () => {
    const [mug] = only(parsed(product({ image: "https://img.example/mug.jpg", url: "https://www.kiln-and-clay.example/mugs/1", rating: 4.64, reviews: "212" })), "Product");
    expect(mug).toMatchObject({
      name: "Stoneware mug", price: "$18.00", image: "https://img.example/mug.jpg", url: "https://www.kiln-and-clay.example/mugs/1",
      shop: "kiln-and-clay.example", rating: 4.6, reviews: 212,
    });
    expect(only(parsed(product({ url: "https://kiln-and-clay.example", shop: "Kiln & Clay" })), "Product")[0]!.shop).toBe("Kiln & Clay");
    expect(only(parsed(product()), "Product")[0]).not.toHaveProperty("shop");
  });

  it("holds a rating to five stars, and writes a number given as a price", () => {
    const [mug] = only(parsed(product({ rating: 9, price: 18 })), "Product");
    expect(mug).toMatchObject({ rating: 5, price: "18" });
    expect(only(parsed(product({ rating: "great" })), "Product")[0]).not.toHaveProperty("rating");
  });

  it("refuses one with no name, a picture that is not https, and a link that is not a web address", () => {
    expect(refusal({ type: "Product", price: "$18" })).toBe("widget.children[0].name: is required.");
    expect(refusal(product({ image: "http://img.example/mug.jpg" }))).toBe("widget.children[0].image: must be an https url.");
    expect(refusal(product({ image: "/tmp/mug.jpg" }))).toBe("widget.children[0].image: must be an https url.");
    expect(refusal(product({ url: "javascript:alert(1)" }))).toBe("widget.children[0].url: must be an http or https url.");
    expect(refusal(product({ url: "file:///etc/passwd" }))).toBe("widget.children[0].url: must be an http or https url.");
  });

  it("reads the spellings a model reaches for, and never lets one replace the prop itself", () => {
    const [mug] = only(parsed({ type: "Product", title: "Stoneware mug", imageUrl: "https://img.example/mug.jpg", link: "https://kiln-and-clay.example/mugs/1" }), "Product");
    expect(mug).toMatchObject({ name: "Stoneware mug", image: "https://img.example/mug.jpg", url: "https://kiln-and-clay.example/mugs/1" });
    expect(only(parsed(product({ title: "Another name" })), "Product")[0]!.name).toBe("Stoneware mug");
  });

  it("opens its link on the device: the press is never sent", () => {
    const root = parsed(WIDGET_SAMPLES.productTiles);
    const links = widgetActions(root);
    expect(links.map((entry) => entry.label)).toEqual(["Stoneware mug, 350 ml", "35 mm rangefinder film camera, refurbished", "Leather court heels"]);
    expect(links.every((entry) => entry.client === true && entry.action.type === "open_url")).toBe(true);
    expect(links[0]!.action.payload).toEqual({ url: "https://kiln-and-clay.example/mugs/stoneware-350" });
    expect(resolveWidgetAction({ v: 1, root }, links[0]!.ref, {})).toMatchObject({ ok: false, status: 400 });
  });

  it("counts its picture against the widget's images", () => {
    const tiles = Array.from({ length: WIDGET_LIMITS.images + 1 }, (_, index) => product({ name: `Mug ${index}`, image: `https://img.example/${index}.jpg` }));
    expect(refusal({ type: "Card", children: tiles })).toContain(`the widget has more than ${WIDGET_LIMITS.images} images`);
    expect(parseWidgetInput({ type: "Card", children: tiles.slice(1) }).ok).toBe(true);
  });
});

describe("tiles in a column", () => {
  it("puts a run of two or more side by side in one Row, and leaves a lone tile and a Row alone", () => {
    const card = parsed({ type: "Card", children: [{ type: "Text", value: "Picks" }, product({ name: "A" }), product({ name: "B" }), { type: "Divider" }, product({ name: "C" })] });
    expect(card.children!.map((child) => child.type)).toEqual(["Text", "Row", "Divider", "Product"]);
    expect(card.children![1]!.children!.map((tile) => tile.name)).toEqual(["A", "B"]);
    const row = parsed({ type: "Card", children: [{ type: "Row", children: [product({ name: "A" }), product({ name: "B" })] }] });
    expect(row.children!.map((child) => child.type)).toEqual(["Row"]);
    expect(row.children![0]!.children!.map((tile) => tile.type)).toEqual(["Product", "Product"]);
  });

  it("gives every node an id in document order, the new Row included", () => {
    const card = parsed({ type: "Card", children: [product({ name: "A" }), product({ name: "B" })] });
    expect(all(card).map((node) => node.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });
});

describe("a place", () => {
  it("offers its page and its map as two links that open on the device", () => {
    const root = parsed(WIDGET_SAMPLES.hotelStay);
    const [place] = only(root, "Place");
    expect(place).toMatchObject({ name: "Canalside House", rating: 4.6, reviews: 1204, address: "Dijver 12, 8000 Bruges", price: "$180 / night" });
    const links = widgetActions(root).filter((entry) => entry.client);
    expect(links.map((entry) => [entry.ref, entry.label])).toEqual([[place!.id, "Canalside House"], [`${place!.id}.map`, "Map: Canalside House"]]);
    expect(widgetActions(root).filter((entry) => !entry.client).map((entry) => entry.label)).toEqual(["Book 2 nights", "Show other hotels"]);
  });

  it("refuses a map link that is not a web address", () => {
    expect(refusal({ type: "Place", name: "Canalside House", mapUrl: "geo:51.2,3.2" })).toBe("widget.children[0].mapUrl: must be an http or https url.");
  });
});

describe("a receipt", () => {
  const receipt = (more: Record<string, unknown> = {}) => ({ type: "Receipt", merchant: "Corner Bakery", items: [{ name: "Sourdough loaf", quantity: 2, amount: "$13.00" }], total: "$13.00", ...more });

  it("keeps its lines as written and colours a status it knows", () => {
    const [order] = only(parsed(WIDGET_SAMPLES.checkout), "Receipt");
    expect(order).toMatchObject({ merchant: "Corner Bakery", status: "Awaiting payment", statusColor: "warning", subtotal: "$40.50", discount: "-$4.05", tax: "$2.92", total: "$39.37" });
    expect(order!.items).toEqual([
      { name: "Sourdough loaf", amount: "$13.00", quantity: 2 },
      { name: "Cinnamon buns, box of four", amount: "$14.00", quantity: 1 },
      { name: "Oat flat white", amount: "$13.50", quantity: 3 },
    ]);
    const colour = (status: string, statusColor?: string) => only(parsed(receipt({ status, statusColor })), "Receipt")[0]!.statusColor;
    expect(colour("Paid")).toBe("success");
    expect(colour("Payment failed")).toBe("danger");
    expect(colour("Unpaid")).toBe("danger");
    expect(colour("Refunded")).toBe("info");
    expect(colour("Pagado")).toBe("secondary");
    expect(colour("Pagado", "success")).toBe("success");
    expect(only(parsed(receipt()), "Receipt")[0]).not.toHaveProperty("statusColor");
  });

  it("reads qty and price on an item, and a line with no quantity", () => {
    const [order] = only(parsed(receipt({ items: [{ name: "Loaf", qty: 2, price: 13 }, { name: "Delivery", amount: "$3.50" }] })), "Receipt");
    expect(order!.items).toEqual([{ name: "Loaf", amount: "13", quantity: 2 }, { name: "Delivery", amount: "$3.50" }]);
  });

  it("refuses one with no merchant, no items, an item with no amount, or no total", () => {
    expect(refusal(receipt({ merchant: undefined }))).toBe("widget.children[0].merchant: is required.");
    expect(refusal(receipt({ items: [] }))).toBe("widget.children[0].items: needs 1 to 40 items, each {name, quantity?, amount}.");
    expect(refusal(receipt({ items: "2 loaves" }))).toContain("widget.children[0].items: needs 1 to 40 items");
    expect(refusal(receipt({ items: [{ name: "Loaf" }] }))).toBe("widget.children[0].items[0].amount: is required.");
    expect(refusal(receipt({ items: ["Loaf"] }))).toBe("widget.children[0].items[0]: must be {name, quantity?, amount}.");
    expect(refusal(receipt({ total: undefined }))).toBe("widget.children[0].total: is required.");
  });

  it("pays through the card's confirm, which sends no hidden values", () => {
    const root = parsed(WIDGET_SAMPLES.checkout);
    expect(resolveWidgetAction({ v: 1, root }, "confirm", {})).toMatchObject({ ok: true, text: "Pay $39.37", action: { type: "order.pay", payload: { order: 1042 } } });
  });
});

describe("the readable version", () => {
  it("reads each tile on a line of its own", () => {
    expect(widgetToText(parsed(WIDGET_SAMPLES.productTiles))).toBe([
      "**Gift ideas under $150** · Three picks that ship this week",
      "Stoneware mug, 350 ml · $18.00 · kiln-and-clay.example · 4.6★ (212)",
      "35 mm rangefinder film camera, refurbished · $149.00 · second-shutter.example · 4.8★ (57)",
      "Leather court heels · $89.00 · Atelier Nord · 4.2★ (1304)",
    ].join("\n"));
  });

  it("reads a place, then the buttons under it", () => {
    expect(widgetToText(parsed(WIDGET_SAMPLES.hotelStay))).toBe("Canalside House · 4.6★ (1204) · Dijver 12, 8000 Bruges · $180 / night\n[Book 2 nights] [Show other hotels]");
  });

  it("reads a receipt line by line, down to its total", () => {
    expect(widgetToText(parsed(WIDGET_SAMPLES.receipt))).toBe([
      "Northline Rail · Paid · Booking NR-58213 · 14 Oct 2026",
      "Bruges to Brussels, 2 adults: €30.80",
      "Seat reservation: €4.00",
      "Subtotal: €34.80",
      "Tax: €2.09",
      "Total: €36.89",
    ].join("\n"));
    expect(widgetToText(parsed(WIDGET_SAMPLES.checkout))).toContain("2 × Sourdough loaf: $13.00");
  });
});
