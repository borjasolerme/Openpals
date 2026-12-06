// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BotEditorStore, type useStore } from "@/state/store";
import type { Message } from "@/state/store-types";
import { t } from "@/lib/i18n";
import { WIDGET_SAMPLES } from "../../../shared/widget-samples";
import { parseWidgetInput, type WidgetRoot } from "../../../shared/widget";
import { WidgetMessage } from "./WidgetMessage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function tree(input: unknown): WidgetRoot {
  const parsed = parseWidgetInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
const openExternal = vi.fn(async (_url: string) => {});
const store = { state: {}, dispatch: vi.fn(), flushBotPatches: vi.fn(async () => null) } as unknown as ReturnType<typeof useStore>;

let host: HTMLDivElement;
let root: Root;

function mount(input: unknown) {
  const message: Message = { id: "w1", role: "bot", kind: "widget", at: 1, text: "", widget: { v: 1, root: tree(input) } };
  act(() => root.render(createElement(BotEditorStore, { value: store, children: createElement(WidgetMessage, { botId: "scout", threadId: "t1", message }) })));
}

const find = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const all = <T extends Element = HTMLElement>(selector: string) => Array.from(host.querySelectorAll<T>(selector));
const press = (element: HTMLElement) => act(async () => { element.click(); });
const loadImages = () => act(() => find<HTMLButtonElement>(`button[title="${t("attach.externalHidden")}"]`)!.click());

beforeEach(() => {
  fetchMock.mockReset();
  openExternal.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("ogb", { openExternal });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("product tiles", () => {
  it("draws the widget on the shared card surface", () => {
    mount(WIDGET_SAMPLES.productTiles);
    expect(find('[data-widget="w1"] > div')!.className).toContain("chat-card");
  });

  it("sets them side by side in one row that scrolls, each a link named by the product and its price", () => {
    mount(WIDGET_SAMPLES.productTiles);
    const row = find('[data-widget-tiles]')!;
    expect(row.getAttribute("role")).toBe("list");
    expect(row.className).toContain("overflow-x-auto");
    const tiles = all('[role="listitem"] > [role="link"]');
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Stoneware mug, 350 ml, $18.00", "35 mm rangefinder film camera, refurbished, $149.00", "Leather court heels, $89.00",
    ]);
    expect(tiles.every((tile) => tile.tabIndex === 0)).toBe(true);
    expect(tiles[0]!.textContent).toContain("kiln-and-clay.example");
    expect(tiles[2]!.textContent).toContain("Atelier Nord");
    expect(tiles[0]!.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Rated 4.6 out of 5 by 212 people");
  });

  it("opens a tile's shop on a click or Enter, on this device, and posts nothing", async () => {
    mount(WIDGET_SAMPLES.productTiles);
    const [mug, camera] = all('[role="link"]');
    expect(mug!.title).toBe("https://kiln-and-clay.example/mugs/stoneware-350");
    await press(mug!);
    expect(openExternal).toHaveBeenLastCalledWith("https://kiln-and-clay.example/mugs/stoneware-350");
    await act(async () => { camera!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(openExternal).toHaveBeenLastCalledWith("https://second-shutter.example/cameras/rangefinder-35");
    expect(openExternal).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps each picture behind Load image, which loads without opening the shop, in a square it holds from the start", async () => {
    mount(WIDGET_SAMPLES.productTiles);
    expect(find("img")).toBeNull();
    const gate = find<HTMLButtonElement>(`button[title="${t("attach.externalHidden")}"]`)!;
    expect(Number.parseFloat(gate.style.aspectRatio)).toBe(1);
    await press(gate);
    expect(openExternal).not.toHaveBeenCalled();
    const images = all<HTMLImageElement>("img");
    expect(images.map((image) => image.getAttribute("src"))).toEqual([
      "https://picsum.photos/id/30/600/600", "https://picsum.photos/id/250/600/600", "https://picsum.photos/id/21/600/600",
    ]);
    expect(images[0]!.alt).toBe("Stoneware mug, 350 ml");
    expect(Number.parseFloat(images[0]!.style.aspectRatio)).toBe(1);
    expect(images[0]!.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("draws a tile with no link as plain content, and no picture frames when no tile has a picture", () => {
    mount({ type: "Card", children: [{ type: "Product", name: "Mug", price: "$18" }, { type: "Product", name: "Bowl", price: "$24" }] });
    expect(all('[role="link"]')).toHaveLength(0);
    expect(all('[role="listitem"]')).toHaveLength(2);
    expect(find('[data-widget-tiles] svg')).toBeNull();
    expect(host.textContent).toContain("Mug$18");
  });

  it("holds a place for the missing picture when another tile has one", () => {
    mount({ type: "Card", children: [{ type: "Product", name: "Mug", image: "https://img.example/mug.jpg" }, { type: "Product", name: "Bowl" }] });
    const [, bowl] = all('[role="listitem"]');
    expect(Number.parseFloat(bowl!.querySelector<HTMLElement>('[aria-hidden="true"]')!.style.aspectRatio)).toBe(1);
  });
});

describe("a place", () => {
  it("draws the picture edge to edge at 16:9, then the name, price, rating and address", () => {
    mount(WIDGET_SAMPLES.hotelStay);
    const place = find('[data-widget-place]')!;
    expect(place.textContent).toContain("Canalside House");
    expect(place.textContent).toContain("$180 / night");
    expect(place.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Rated 4.6 out of 5 by 1,204 people");
    const gate = place.querySelector<HTMLButtonElement>(`button[title="${t("attach.externalHidden")}"]`)!;
    expect(Number.parseFloat(gate.style.aspectRatio)).toBeCloseTo(16 / 9);
    expect(gate.style.marginLeft).toBe("-16px");
    expect(gate.style.marginTop).toBe("-16px");
  });

  it("opens its page from Open and its map from the address", async () => {
    mount(WIDGET_SAMPLES.hotelStay);
    const open = all<HTMLButtonElement>("button").find((button) => button.textContent?.trim() === "Open")!;
    await press(open);
    expect(openExternal).toHaveBeenLastCalledWith("https://canalside-house.example/rooms/canal-view");
    const map = find<HTMLButtonElement>('button[aria-label="Open a map of Dijver 12, 8000 Bruges"]')!;
    await press(map);
    expect(openExternal).toHaveBeenLastCalledWith("https://www.openstreetmap.org/?mlat=51.2054&mlon=3.2262#map=17/51.2054/3.2262");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("draws several as tiles, each opening its own page", async () => {
    mount(WIDGET_SAMPLES.placeOptions);
    const tiles = all('[role="listitem"] > [role="link"]');
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual(["Trattoria del Vicolo, $$", "The Boathouse, $$$", "Café Lumière, $"]);
    await loadImages();
    expect(Number.parseFloat(all<HTMLImageElement>("img")[0]!.style.aspectRatio)).toBeCloseTo(4 / 3);
    await press(tiles[1]!);
    expect(openExternal).toHaveBeenLastCalledWith("https://the-boathouse.example/menu");
  });

  it("names a map link with no address, and shows a plain address when there is no map", () => {
    mount({ type: "Place", name: "Pier 3", mapUrl: "https://www.openstreetmap.org/#map=17/51.2/3.2" });
    expect(all<HTMLButtonElement>("button").map((button) => button.textContent?.trim())).toEqual(["Map"]);
    mount({ type: "Place", name: "Pier 3", address: "Riverside" });
    expect(all("button")).toHaveLength(0);
    expect(host.textContent).toContain("Riverside");
  });
});

describe("a receipt", () => {
  it("lists the items with their quantities, then the sums in order, then the total", () => {
    mount(WIDGET_SAMPLES.checkout);
    const receipt = find('[data-widget-receipt]')!;
    expect(all('ul[aria-label="Items"] > li').map((item) => item.textContent)).toEqual([
      "2 ×Sourdough loaf$13.00", "1 ×Cinnamon buns, box of four$14.00", "3 ×Oat flat white$13.50",
    ]);
    expect(Array.from(receipt.querySelectorAll("dl > div")).map((line) => line.textContent)).toEqual(["Subtotal$40.50", "Discount-$4.05", "Tax$2.92", "Total$39.37"]);
    expect(receipt.textContent).toContain("Awaiting payment");
    expect(all<HTMLButtonElement>("button").map((button) => button.textContent?.trim())).toEqual(["Pay $39.37", "Change the order"]);
  });

  it("leaves out the quantity column when no item has one", () => {
    mount(WIDGET_SAMPLES.receipt);
    expect(all('ul[aria-label="Items"] > li').map((item) => item.textContent)).toEqual(["Bruges to Brussels, 2 adults€30.80", "Seat reservation€4.00"]);
    expect(find('[data-widget-receipt]')!.textContent).toContain("Paid");
  });

  it("sends the checkout's confirm like any other press", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
    mount(WIDGET_SAMPLES.checkout);
    await press(all<HTMLButtonElement>("button").find((button) => button.textContent?.trim() === "Pay $39.37")!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toMatchObject({ widgetAction: { ref: "confirm" } });
  });
});
