// @vitest-environment happy-dom
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  appendDraftAttachments: vi.fn(),
  focusComposer: vi.fn(),
  viewer: { zoom: undefined as unknown, query: "", match: 0, offer: (_selection: import("./stage-context").StageSelection | null) => {} },
}));

vi.mock("@/lib/drafts", () => ({ appendDraftAttachments: fixture.appendDraftAttachments }));
vi.mock("../CitationUI", () => ({ focusComposer: fixture.focusComposer }));
vi.mock("../AttachmentPreview", () => ({ useLocalFileSave: () => ({ state: "idle", reason: "", retryable: false, save: async () => {} }) }));
vi.mock("../DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { windowChrome: "none" }, ready: true }),
  useCaptionChrome: () => ({ dragProps: {} }),
  windowFramed: () => true,
}));
vi.mock("../HtmlFilePreview", () => ({ HtmlFileContent: () => null, SaveIconButton: () => null }));
vi.mock("../TableFilePreview", () => ({ TableFileContent: () => null }));
vi.mock("../document-preview/DocumentFilePreview", async () => {
  const { useStage, useShownZoom, useStageMatches } = await import("./stage-context");
  return {
    DocumentFileContent: () => {
      const stage = useStage();
      useShownZoom(stage.zoom === "fit" ? 115 : Math.round(stage.zoom * 100));
      useStageMatches(stage.query.trim() ? 3 : 0);
      useEffect(() => { fixture.viewer.offer = stage.offerComment; }, [stage.offerComment]);
      Object.assign(fixture.viewer, { zoom: stage.zoom, query: stage.query, match: stage.match });
      return null;
    },
  };
});

import { FileStage, type StageConversation } from "./FileStage";
import { isCitationAttachment } from "@/lib/citations";
import { closeFileStage, openFileStage, useOpenStage } from "@/lib/file-stage";
import { setLocale } from "@/lib/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = { path: "/files/harbor-report.pdf", name: "harbor-report.pdf", message: { threadId: "thread-1", messageId: "message-1" } };
const beside: StageConversation = { ownerType: "bot", ownerId: "bot-1", draftId: "bot:bot-1:thread-1" };
let conversation: StageConversation | null = beside;
let host: HTMLDivElement, root: Root | null = null;

function Window() {
  const staged = useOpenStage();
  return createElement("div", null,
    createElement("button", { type: "button", id: "opener", onClick: (event: { currentTarget: HTMLElement }) => openFileStage(file, event.currentTarget) }, "Preview"),
    staged && createElement(FileStage, { file: staged, opener: staged.opener, conversation }),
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
  await act(async () => root!.render(createElement(Window)));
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
  await act(async () => fixture.viewer.offer({ text, place, anchor: { left: 40, top: 100, bottom: 120 }, clear }));
  return clear;
}

describe("opening and closing a file", () => {
  it("takes focus when it opens beside the chat and names itself by the file", async () => {
    await open();
    expect(region()).not.toBeNull();
    expect(document.activeElement).toBe(region());
    expect(document.getElementById(region()!.getAttribute("aria-labelledby")!)?.textContent).toBe("harbor-report.pdf");
    expect(region()!.querySelector('[role="toolbar"]')?.getAttribute("aria-label")).toBe("File tools");
  });

  it("closes on Escape and gives focus back to the button that opened it", async () => {
    await open();
    await press(region()!, "Escape");
    expect(region()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("closes from its close button and from Back to chat", async () => {
    await open();
    await act(async () => region()!.querySelector<HTMLButtonElement>('button[aria-label="Close file"]')!.click());
    expect(region()).toBeNull();
    expect(document.activeElement).toBe(opener());
    await open();
    await act(async () => region()!.querySelector<HTMLButtonElement>(".file-stage-back")!.click());
    expect(region()).toBeNull();
  });

  it("closes on Escape when nothing has focus, but leaves a key pressed in the chat alone", async () => {
    await open();
    const composer = host.appendChild(document.createElement("textarea"));
    composer.focus();
    await press(composer, "Escape");
    expect(region()).not.toBeNull();
    composer.blur();
    await press(document.body, "Escape");
    expect(region()).toBeNull();
  });

  it("covers the window as a modal dialog when there is no conversation to sit beside", async () => {
    conversation = null;
    await open();
    const dialog = document.querySelector("dialog");
    expect(dialog?.open).toBe(true);
    expect(region()).toBeNull();
    expect(dialog!.querySelector(".file-stage-back")).toBeNull();
    await select("Net revenue grew 12 percent", "page 1");
    expect(commentButton()).toBeNull();
    await press(dialog!, "Escape");
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});

describe("the toolbar's keys", () => {
  it("zooms with plus and minus from the fitted size and fits again with zero", async () => {
    await open();
    expect(fixture.viewer.zoom).toBe("fit");
    await press(region()!, "+");
    expect(fixture.viewer.zoom).toBe(1.25);
    await press(region()!, "-");
    expect(fixture.viewer.zoom).toBe(1);
    await press(region()!, "0");
    expect(fixture.viewer.zoom).toBe("fit");
  });

  it("puts Cmd+F or Ctrl+F in the find field, where plus and minus are just text", async () => {
    await open();
    await press(region()!, "f", { metaKey: true });
    expect(document.activeElement).toBe(findField());
    await press(findField(), "+");
    expect(fixture.viewer.zoom).toBe("fit");
  });

  it("steps through matches with Enter and Shift+Enter, wrapping, and shows the count", async () => {
    await open();
    await type("revenue");
    expect(fixture.viewer.query).toBe("revenue");
    expect(region()!.querySelector('[role="status"]')?.textContent).toBe("1 of 3");
    await press(findField(), "Enter");
    expect(fixture.viewer.match).toBe(1);
    await press(findField(), "Enter", { shiftKey: true });
    await press(findField(), "Enter", { shiftKey: true });
    expect(fixture.viewer.match).toBe(2);
    expect(region()!.querySelector('[role="status"]')?.textContent).toBe("3 of 3");
  });

  it("clears the find field on the first Escape and closes on the second", async () => {
    await open();
    await type("revenue");
    findField().focus();
    await press(findField(), "Escape");
    expect(findField().value).toBe("");
    expect(region()).not.toBeNull();
    await press(findField(), "Escape");
    expect(region()).toBeNull();
  });
});

describe("commenting on a selection", () => {
  it("offers Comment for a selection and puts the quote, with file and page, in the conversation's composer", async () => {
    await open();
    expect(commentButton()).toBeNull();
    const clear = await select("Net revenue grew 12 percent against the second quarter.", "page 1");
    expect(commentButton()?.textContent).toBe("Comment");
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
    expect(region(), "the file stays open beside the chat").not.toBeNull();
  });

  it("comments from the keyboard with Cmd+L or Ctrl+L", async () => {
    await open();
    await select("Crane revenue was flat", "page 1");
    const mac = /mac/i.test(navigator.platform);
    await press(region()!, "l", mac ? { metaKey: true } : { ctrlKey: true });
    expect(fixture.appendDraftAttachments).toHaveBeenCalledOnce();
  });

  it("goes back to the chat after a comment when the window is too narrow for both", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
    await open();
    await select("Tonnage by terminal", "page 2");
    await act(async () => commentButton()!.click());
    expect(fixture.appendDraftAttachments).toHaveBeenCalledOnce();
    expect(region()).toBeNull();
    expect(document.activeElement, "focus goes to the composer, not back to the preview button").not.toBe(opener());
    expect(fixture.focusComposer).toHaveBeenCalledOnce();
  });

  it("drops the offer when the selection goes away", async () => {
    await open();
    await select("Tonnage by terminal", "page 2");
    await act(async () => fixture.viewer.offer(null));
    expect(commentButton()).toBeNull();
  });
});
