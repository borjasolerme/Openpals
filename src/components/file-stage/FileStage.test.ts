// @vitest-environment happy-dom
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  appendDraftAttachments: vi.fn(),
  focusComposer: vi.fn(),
  viewer: { zoom: 0, query: "", match: 0, commenting: false, offer: (_target: import("./stage-context").StageTarget | null) => {} },
}));

vi.mock("@/lib/drafts", () => ({ appendDraftAttachments: fixture.appendDraftAttachments }));
vi.mock("../CitationUI", () => ({ focusComposer: fixture.focusComposer }));
vi.mock("../AttachmentPreview", () => ({ useLocalFileSave: () => ({ state: "idle", reason: "", retryable: false, save: async () => {} }) }));
vi.mock("../DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { windowChrome: "none", dictation: { available: false } }, ready: true }),
  useCaptionChrome: () => ({ dragProps: {} }),
  windowFramed: () => true,
}));
vi.mock("../HtmlFilePreview", () => ({ HtmlFileContent: () => null, SaveIconButton: () => null }));
vi.mock("../TableFilePreview", () => ({ TableFileContent: () => null }));
vi.mock("./ImageFile", () => ({ ImageFileContent: () => null }));
vi.mock("../document-preview/DocumentFilePreview", async () => {
  const { useStage, useStageMatches, useStageZoom } = await import("./stage-context");
  return {
    DocumentFileContent: () => {
      const stage = useStage();
      useStageZoom();
      useStageMatches(stage.query.trim() ? 3 : 0);
      useEffect(() => { fixture.viewer.offer = stage.offerComment; }, [stage.offerComment]);
      Object.assign(fixture.viewer, { zoom: stage.zoom, query: stage.query, match: stage.match, commenting: stage.commenting });
      return null;
    },
  };
});

import type { StageConversation } from "./conversation";
import { FileStage } from "./FileStage";
import { isCitationAttachment } from "@/lib/citations";
import { closeFileStage, openFileStage, useOpenStage, type StagedPicture } from "@/lib/file-stage";
import type { AppState } from "@/state/store-types";
import { setLocale } from "@/lib/i18n";
import { withStore } from "@/testing/with-store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = { path: "/files/harbor-report.pdf", name: "harbor-report.pdf", message: { threadId: "thread-1", messageId: "message-1" } };
const beside: StageConversation = { ownerType: "bot", ownerId: "bot-1", draftId: "bot:bot-1:thread-1" };
let conversation: StageConversation | null = beside;
let host: HTMLDivElement, root: Root | null = null;

function Window() {
  const staged = useOpenStage();
  return createElement("div", null,
    createElement("button", { type: "button", id: "opener", onClick: (event: { currentTarget: HTMLElement }) => openFileStage(file, event.currentTarget) }, "Preview"),
    staged && createElement(FileStage, { file: staged, pictures: staged.pictures, jump: staged.jump, opener: staged.opener, conversation }),
  );
}

beforeEach(async () => {
  setLocale("en");
  conversation = beside;
  fixture.appendDraftAttachments.mockClear();
  fixture.focusComposer.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(withStore({}, createElement(Window))));
});
afterEach(async () => {
  await act(async () => { closeFileStage(); root?.unmount(); });
  root = null;
  host.remove();
  vi.restoreAllMocks();
});

const opener = () => host.querySelector<HTMLButtonElement>("#opener")!;
const region = () => host.querySelector<HTMLElement>("[data-file-stage-region]");
const findField = () => document.querySelector<HTMLInputElement>('input[aria-label="Find in file"]')!;
const commentButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="Comment on the selection in chat"]');
const open = () => act(async () => { opener().focus(); opener().click(); });
const press = (target: Element, key: string, modifiers: KeyboardEventInit = {}) =>
  act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers })); });
const type = (value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(findField(), value);
  findField().dispatchEvent(new Event("input", { bubbles: true }));
});
async function select(text: string, place?: string) {
  const clear = vi.fn();
  await act(async () => fixture.viewer.offer({ text, place, rects: () => [new DOMRect(40, 100, 200, 20)], clear }));
  return clear;
}

describe("opening and closing a file", () => {
  it("takes focus when it opens over the chat and names itself by the file", async () => {
    await open();
    expect(region()).not.toBeNull();
    expect(document.activeElement).toBe(region()!.querySelector('[aria-label="Close file"]'));
    expect(document.getElementById(region()!.getAttribute("aria-labelledby")!)?.textContent).toBe("harbor-report.pdf");
    expect(region()!.querySelector('[role="toolbar"]')?.getAttribute("aria-label")).toBe("File tools");
  });

  it("closes on Escape and gives focus back to the button that opened it", async () => {
    await open();
    await press(region()!, "Escape");
    expect(region()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("closes from its close button", async () => {
    await open();
    await act(async () => region()!.querySelector<HTMLButtonElement>('button[aria-label="Close file"]')!.click());
    expect(region()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("closes on Escape when nothing has focus, but leaves a key pressed elsewhere alone", async () => {
    await open();
    const composer = host.appendChild(document.createElement("textarea"));
    composer.focus();
    await press(composer, "Escape");
    expect(region()).not.toBeNull();
    composer.blur();
    await press(document.body, "Escape");
    expect(region()).toBeNull();
  });

  it("covers the window as a modal dialog when there is no conversation under it", async () => {
    conversation = null;
    await open();
    const dialog = document.querySelector("dialog");
    expect(dialog?.open).toBe(true);
    expect(region()).toBeNull();
    await select("Net revenue grew 12 percent", "page 1");
    expect(commentButton()).toBeNull();
    await press(dialog!, "Escape");
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});

describe("the toolbar's keys", () => {
  it("zooms with plus and minus from the file fitted to the width and fits again with zero", async () => {
    await open();
    expect(fixture.viewer.zoom).toBe(1);
    await press(region()!, "+");
    expect(fixture.viewer.zoom).toBeGreaterThan(1);
    await press(region()!, "0");
    expect(fixture.viewer.zoom).toBe(1);
    await press(region()!, "-");
    expect(fixture.viewer.zoom).toBeLessThan(1);
  });

  it("puts Cmd+F or Ctrl+F in the find field, where plus and minus are just text", async () => {
    await open();
    await press(region()!, "f", { metaKey: true });
    expect(document.activeElement).toBe(findField());
    await press(findField(), "+");
    expect(fixture.viewer.zoom).toBe(1);
  });

  it("steps through matches with Enter and Shift+Enter, wrapping, and shows the count", async () => {
    await open();
    await press(region()!, "f", { metaKey: true });
    await type("revenue");
    expect(fixture.viewer.query).toBe("revenue");
    expect(region()!.querySelector('[role="status"]')?.textContent).toBe("1/3");
    await press(findField(), "Enter");
    expect(fixture.viewer.match).toBe(1);
    await press(findField(), "Enter", { shiftKey: true });
    await press(findField(), "Enter", { shiftKey: true });
    expect(fixture.viewer.match).toBe(2);
    expect(region()!.querySelector('[role="status"]')?.textContent).toBe("3/3");
  });

  it("closes the find bar on the first Escape and the file on the second", async () => {
    await open();
    expect(findField()).toBeNull();
    await press(region()!, "f", { metaKey: true });
    await type("revenue");
    await press(findField(), "Escape");
    expect(findField()).toBeNull();
    expect(fixture.viewer.query).toBe("");
    expect(document.activeElement).toBe(region());
    await press(region()!, "Escape");
    expect(region()).toBeNull();
  });
});

describe("quoting a selection", () => {
  it("offers to quote a selection and puts the quote, with file and page, in the conversation's composer", async () => {
    await open();
    expect(commentButton()).toBeNull();
    const clear = await select("Net revenue grew 12 percent against the second quarter.", "page 1");
    expect(commentButton()?.textContent).toBe("Quote in chat");
    await act(async () => commentButton()!.click());
    expect(fixture.appendDraftAttachments).toHaveBeenCalledOnce();
    const [draftId, [citation]] = fixture.appendDraftAttachments.mock.calls[0]!;
    expect(draftId).toBe("bot:bot-1:thread-1");
    expect(isCitationAttachment(citation)).toBe(true);
    expect(citation.source).toMatchObject({ ownerType: "bot", ownerId: "bot-1", threadId: "thread-1", messageId: "message-1" });
    expect(JSON.stringify(citation)).toContain("harbor-report.pdf, page 1:\\nNet revenue grew 12 percent against the second quarter.");
    expect(clear).toHaveBeenCalledOnce();
    expect(fixture.focusComposer).toHaveBeenCalledOnce();
    expect(commentButton()).toBeNull();
    expect(region(), "the file stays open over the chat").not.toBeNull();
  });

  it("quotes from the keyboard with Cmd+L or Ctrl+L", async () => {
    await open();
    await select("Crane revenue was flat", "page 1");
    const mac = /mac/i.test(navigator.platform);
    await press(region()!, "l", mac ? { metaKey: true } : { ctrlKey: true });
    expect(fixture.appendDraftAttachments).toHaveBeenCalledOnce();
  });

  it("drops the offer when the selection goes away", async () => {
    await open();
    await select("Tonnage by terminal", "page 2");
    await act(async () => fixture.viewer.offer(null));
    expect(commentButton()).toBeNull();
  });
});

describe("comment mode", () => {
  const toggle = () => document.querySelector<HTMLButtonElement>('button[aria-label="Comment"], button[aria-label="Done commenting"]');
  const box = () => document.querySelector<HTMLTextAreaElement>("[data-comment-box] textarea");
  const write = (text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box(), text);
    box()!.dispatchEvent(new Event("input", { bubbles: true }));
  });

  it("turns on from its button and from the keyboard, and Escape turns it off before it closes the file", async () => {
    await open();
    await act(async () => toggle()!.click());
    expect(fixture.viewer.commenting).toBe(true);
    await press(region()!, "Escape");
    expect(fixture.viewer.commenting).toBe(false);
    expect(region()).not.toBeNull();
    await press(region()!, "c", { metaKey: true, shiftKey: true });
    expect(fixture.viewer.commenting).toBe(true);
  });

  it("asks for a comment on what was picked, and puts both in the conversation's composer", async () => {
    await open();
    await act(async () => toggle()!.click());
    await select("Crane revenue was flat", "page 1");
    expect(commentButton(), "the box takes the place of Quote in chat").toBeNull();
    await write("Is this right?");
    await press(box()!, "Enter");
    expect(fixture.appendDraftAttachments).toHaveBeenCalledOnce();
    const [draftId, [citation]] = fixture.appendDraftAttachments.mock.calls[0]!;
    expect(draftId).toBe("bot:bot-1:thread-1");
    expect(isCitationAttachment(citation)).toBe(true);
    expect(JSON.stringify(citation)).toContain("Is this right?");
    expect(JSON.stringify(citation)).toContain("harbor-report.pdf, page 1");
    expect(box()).toBeNull();
    expect(fixture.viewer.commenting, "ready for the next comment").toBe(true);
  });

  it("is not there without a conversation to comment in", async () => {
    conversation = null;
    await open();
    expect(toggle()).toBeNull();
  });
});

describe("the pictures of one message", () => {
  const pictures: StagedPicture[] = ["a", "b", "c"].map((name) => ({ path: `/files/${name}.png`, name: `${name}.png`, src: `/small/${name}.png` }));
  const show = (at: number, set = pictures) => act(async () => { openFileStage({ ...pictures[at]!, message: file.message }, opener(), { pictures: set }); });
  const strip = () => host.querySelector("[data-stage-filmstrip]");
  const caption = () => strip()?.querySelector("p")?.textContent;

  it("moves with the arrows, around the ends, and says which one is shown", async () => {
    await show(1);
    expect(caption()).toBe("b.png · 2 / 3");
    await press(region()!, "ArrowRight");
    await press(region()!, "ArrowRight");
    expect(caption()).toBe("a.png · 1 / 3");
    await press(region()!, "ArrowLeft");
    expect(caption()).toBe("c.png · 3 / 3");
  });

  it("goes to a picture from its thumbnail, and gives focus back to the opener at the end", async () => {
    await show(0);
    await act(async () => strip()!.querySelectorAll("button")[2]!.click());
    expect(caption()).toBe("c.png · 3 / 3");
    expect(strip()!.querySelector('[aria-current="true"]')?.getAttribute("title")).toBe("c.png");
    await press(region()!, "Escape");
    expect(document.activeElement).toBe(opener());
  });

  it("shows no strip for a picture alone", async () => {
    await show(0, pictures.slice(0, 1));
    expect(region()).not.toBeNull();
    expect(strip()).toBeNull();
  });
});

describe("the conversation's state over an open file", () => {
  const said = (id: string, role: "user" | "assistant", text: string) => ({ id, role, text, at: 1 });
  const bot = (messages: unknown[], busy = false) => ({ id: "bot-1", name: "Vera", color: "blue", threadId: "thread-1", busy, messages, threads: [], queue: [] });
  const render = (value: unknown) => act(async () => root!.render(withStore({ bots: [value] } as unknown as Partial<AppState>, createElement(Window))));
  const row = () => host.querySelector("[data-stage-status]");

  it("shows only a reply that came after the file opened", async () => {
    const before = [said("1", "assistant", "An older reply")];
    await render(bot(before));
    await open();
    expect(row()).toBeNull();
    await render(bot([...before, said("2", "user", "And the total?")]));
    expect(row()).toBeNull();
    await render(bot([...before, said("2", "user", "And the total?"), said("3", "assistant", "The total is 420")]));
    expect(row()?.textContent).toContain("The total is 420");
  });

  it("shows that the bot is working", async () => {
    await render(bot([said("1", "user", "Go")], true));
    await open();
    expect(row()).not.toBeNull();
  });
});
