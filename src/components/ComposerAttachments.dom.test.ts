// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileAttachment, pasteAttachment, type Attachment } from "@/lib/composer-attachments";
import { composeMessage } from "@/lib/composer-attachments";
import { fileCitation, fileQuote } from "@/lib/file-quote";
import { openFileStage } from "@/lib/file-stage";
import { setLocale } from "@/lib/i18n";
import { ComposerAttachments } from "./ComposerAttachments";

vi.mock("@/lib/file-stage", async (original) => ({ ...await original<typeof import("@/lib/file-stage")>(), openFileStage: vi.fn(() => true) }));

const file = (id: string, name: string): Attachment => ({ ...fileAttachment(name, `/tmp/${id}`, 2048), id });

describe("the attachments row in the composer", () => {
  let host: HTMLDivElement;
  let root: Root;
  const onReorder = vi.fn();
  const onRemove = vi.fn();
  const onDisplayInChatBox = vi.fn();
  const render = (items: Attachment[]) => act(async () => root.render(createElement(ComposerAttachments, { items, onRemove, onReorder, onDisplayInChatBox, onChangeCitation: () => {} })));
  const cards = () => [...host.querySelectorAll("li")];
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    setLocale("en");
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("moves an item with Alt and an arrow, says where it went, and keeps focus on it", async () => {
    const items = [file("one", "a.pdf"), file("two", "b.pdf")];
    onReorder.mockImplementation((next: Attachment[]) => root.render(createElement(ComposerAttachments, { items: next, onRemove, onReorder, onDisplayInChatBox, onChangeCitation: () => {} })));
    await render(items);
    button("Remove a.pdf").focus();
    await act(async () => { button("Remove a.pdf").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true })); });
    expect(cards().map((card) => card.textContent)).toEqual([expect.stringContaining("b.pdf"), expect.stringContaining("a.pdf")]);
    expect(document.activeElement).toBe(button("Remove a.pdf"));
    expect(host.querySelector('[role="status"]')?.textContent).toBe("a.pdf moved to 2 of 2");
  });

  it("drags one past its neighbour after a few pixels, and leaves a still press alone", async () => {
    await render([file("one", "a.pdf"), file("two", "b.pdf")]);
    cards().forEach((card, index) => {
      card.getBoundingClientRect = () => ({ left: index * 228, width: 220 }) as DOMRect;
      card.setPointerCapture = () => {};
    });
    const pointer = (type: string, clientX: number) => act(async () => {
      cards()[0]!.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: "mouse", button: 0, clientX, bubbles: true }));
    });
    await pointer("pointerdown", 10);
    await pointer("pointermove", 14);
    await pointer("pointerup", 14);
    expect(onReorder).not.toHaveBeenCalled();
    await pointer("pointerdown", 10);
    await pointer("pointermove", 260);
    expect(cards()[1]!.style.transform).toBe("translateX(-228px)");
    await pointer("pointerup", 260);
    expect(onReorder.mock.calls[0]![0].map((item: Attachment) => item.id)).toEqual(["two", "one"]);
  });

  it("tells files with the same name apart, and opens pasted text back into the field", async () => {
    const pasted = pasteAttachment("First line\nsecond");
    await render([file("one", "a.pdf"), file("two", "a.pdf"), pasted]);
    await act(async () => button("Remove a.pdf (2)").click());
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("two");
    expect(cards()[2]!.textContent).toContain("Pasted text · 2 lines");
    await act(async () => button("Show in the message box").click());
    expect(onDisplayInChatBox).toHaveBeenCalledExactlyOnceWith(pasted);
  });
});

describe("the comments chip", () => {
  let host: HTMLDivElement;
  let root: Root;
  let items: Attachment[];
  const spot = { page: 2 };
  const comment = (id: string, note: string, text: string): Attachment => {
    const quoted = { path: "/files/report.pdf", name: "report.pdf", place: "page 2", spot };
    return { ...fileCitation({ ownerType: "bot", ownerId: "b", threadId: "t", messageId: "m" }, fileQuote({ ...quoted, text }), quoted), id, comment: note };
  };
  const draw = () => root.render(createElement(ComposerAttachments, { items, onRemove: () => {}, onReorder: (next: Attachment[]) => { items = next; draw(); }, onDisplayInChatBox: () => {}, onChangeCitation: () => {} }));
  const chip = () => host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
  const row = (text: string) => [...menu()!.querySelectorAll<HTMLElement>("button")].find((button) => button.textContent?.includes(text))!;
  const click = (element: HTMLElement) => act(async () => element.click());

  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    setLocale("en");
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    items = [comment("one", "Is this right?", "Net revenue"), file("pdf", "a.pdf"), comment("two", "Say it shorter", "Crane revenue")];
    await act(async () => draw());
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("gathers the comments in one chip that shows each note and its place", async () => {
    expect(host.querySelectorAll("li")).toHaveLength(2);
    expect(chip()!.textContent).toBe("2 comments");
    await click(chip()!);
    expect(row("Is this right?").textContent).toContain("report.pdf, page 2");
    expect(row("Say it shorter")).toBeDefined();
  });

  it("still sends every note with its place", () => {
    const sent = composeMessage("Look", items);
    for (const part of ["Is this right?", "Net revenue", "Say it shorter", "Crane revenue", "report.pdf, page 2"]) expect(JSON.stringify(sent)).toContain(part);
  });

  it("goes to the commented part", async () => {
    await click(chip()!);
    await click(row("Say it shorter"));
    expect(openFileStage).toHaveBeenCalledExactlyOnceWith({ path: "/files/report.pdf", name: "report.pdf", message: { threadId: "t", messageId: "m" } }, chip(), { jump: { text: "Crane revenue", spot } });
  });

  it("removes one and keeps the menu and its focus, then removes the rest and leaves the file", async () => {
    await click(chip()!);
    await click(menu()!.querySelector<HTMLElement>('[aria-label="Remove comment: Is this right?"]')!);
    expect(items.map(({ id }) => id)).toEqual(["pdf", "two"]);
    expect(document.activeElement).toBe(menu());
    expect(chip()!.textContent).toBe("1 comment");
    await click(row("Remove all"));
    expect(items.map(({ id }) => id)).toEqual(["pdf"]);
    expect(chip()).toBeNull();
  });

  it("closes on Escape alone, back on the chip", async () => {
    const outside = vi.fn();
    window.addEventListener("keydown", outside);
    await click(chip()!);
    await act(async () => { menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    window.removeEventListener("keydown", outside);
    expect(chip()!.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(chip());
    expect(outside).not.toHaveBeenCalled();
  });
});
