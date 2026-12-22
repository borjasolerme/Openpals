// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./AttachmentPreview", async (original) => ({
  ...await original<typeof import("./AttachmentPreview")>(),
  useLocalFileSave: () => ({ state: "idle", reason: "", retryable: false, save: async () => {} }),
}));
vi.mock("./DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { windowChrome: "none" }, ready: true }),
  useCaptionChrome: () => ({ dragProps: {} }),
  windowFramed: () => true,
}));

import type { StageConversation } from "./file-stage/conversation";
import { FileStage } from "./file-stage/FileStage";
import { clearFileEditDraft } from "@/lib/file-edit-drafts";
import { closeFileStage, dropFileStage, openFileStage, useOpenStage } from "@/lib/file-stage";
import { setLocale } from "@/lib/i18n";
import { withStore } from "@/testing/with-store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = { threadId: "thread-1", messageId: "message-1" };
const brief = { path: "/work/platform-brief.md", name: "platform-brief.md", message };
const other = { path: "/work/fees.md", name: "fees.md", message };
const beside: StageConversation = { ownerType: "bot", ownerId: "bot-1", draftId: "bot:bot-1:thread-1" };

interface Disk { text: string; version: string | null }
let disk: Record<string, Disk>;
let saves: Array<{ path: string; content: string; version: string | null }>;
let saveAnswer: (() => Response) | null;
let host: HTMLDivElement, root: Root | null = null;

function Window() {
  const staged = useOpenStage();
  return staged && createElement(FileStage, { key: staged.path, file: staged, opener: null, conversation: beside });
}

beforeEach(async () => {
  setLocale("en");
  localStorage.clear();
  clearFileEditDraft(brief);
  clearFileEditDraft(other);
  disk = {
    [brief.path]: { text: "# Platform brief\n\nOne codebase, one database.\n", version: "10-1" },
    [other.path]: { text: "# Fees\n", version: "7-1" },
  };
  saves = [];
  saveAnswer = null;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { path: string; content?: string; version?: string | null };
    if (init.method === "PUT") {
      saves.push({ path: body.path, content: body.content!, version: body.version ?? null });
      if (saveAnswer) return saveAnswer();
      disk[body.path] = { text: body.content!, version: `${body.content!.length}-2` };
      return Response.json({ version: disk[body.path]!.version, bytes: body.content!.length });
    }
    const file = disk[body.path]!;
    return new Response(file.text, { headers: file.version ? { "x-openpals-file-version": file.version } : {} });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(withStore({}, createElement(Window))));
});

afterEach(async () => {
  await act(async () => { dropFileStage(); root?.unmount(); });
  root = null;
  host.remove();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve(); });
const open = async (file: typeof brief) => { await act(async () => { openFileStage(file); }); await settle(); };
const region = () => host.querySelector<HTMLElement>("[data-file-stage-region]");
const button = (name: string) => [...host.querySelectorAll("button")].find((candidate) =>
  candidate.textContent?.trim() === name || candidate.getAttribute("aria-label") === name) ?? null;
const click = async (name: string) => { await act(async () => { button(name)!.click(); }); await settle(); };
const rendered = () => host.querySelector(".chat-md")?.textContent ?? "";
const editor = () => host.querySelector<HTMLTextAreaElement>("textarea");
const type = (value: string) => act(async () => {
  const field = editor()!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
const notice = () => host.querySelector('[role="alert"], [role="status"]')?.textContent ?? "";

describe("a Markdown file in the file stage", () => {
  it("opens formatted over the chat, with Find, download and close above it", async () => {
    await open(brief);
    expect(rendered()).toContain("Platform brief");
    expect(rendered()).toContain("One codebase, one database.");
    expect(button("Find in file")).not.toBeNull();
    expect(button("Close file")).not.toBeNull();
    expect(button("Edit")).not.toBeNull();
    expect(editor()).toBeNull();
  });

  it("offers no Edit when the server did not say the person may save this file", async () => {
    disk[brief.path]!.version = null;
    await open(brief);
    expect(rendered()).toContain("Platform brief");
    expect(button("Edit")).toBeNull();
  });

  it("saves an edit with the version it was opened at, and shows the saved text formatted", async () => {
    await open(brief);
    await click("Edit");
    expect(editor()!.value).toBe(disk[brief.path]!.text);
    await type("# Platform brief\n\nTwo databases now.\n");
    expect(notice()).toContain("Unsaved changes");
    await click("Save");
    expect(saves).toEqual([{ path: brief.path, content: "# Platform brief\n\nTwo databases now.\n", version: "10-1" }]);
    expect(notice()).toContain("Saved");
    await click("View");
    expect(region()?.textContent).toContain("Two databases now.");
    expect(localStorage.length).toBe(0);
  });

  it("saves with Cmd+S or Ctrl+S from the editor", async () => {
    await open(brief);
    await click("Edit");
    await type("# Shortcut\n");
    await act(async () => {
      editor()!.dispatchEvent(new KeyboardEvent("keydown", { key: "s", metaKey: true, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
    expect(saves.map((save) => save.content)).toEqual(["# Shortcut\n"]);
  });

  it("asks before replacing a file that changed since it opened, and replaces it only when told to", async () => {
    await open(brief);
    await click("Edit");
    await type("# Mine\n");
    saveAnswer = () => Response.json({ error: "the file changed since it was opened", code: "file_changed" }, { status: 409 });
    await click("Save");
    expect(notice()).toContain("changed since you opened it");
    saveAnswer = null;
    await click("Save anyway");
    expect(saves.map((save) => save.version)).toEqual(["10-1", null]);
    expect(disk[brief.path]!.text).toBe("# Mine\n");
  });

  it("asks before replacing the bot's own file when it changed after the bot sent this copy", async () => {
    await open(brief);
    await click("Edit");
    await type("# Mine\n");
    saveAnswer = () => Response.json({ error: "the bot's own file changed since it sent this copy", code: "source_changed" }, { status: 409 });
    await click("Save");
    expect(notice()).toContain("The bot changed its own copy of platform-brief.md after sending it");
    expect(button("Discard mine and reload")).not.toBeNull();
    saveAnswer = null;
    await click("Save anyway");
    expect(saves.map((save) => save.version)).toEqual(["10-1", null]);
  });

  it("says the bot's own file was left as it was when only the chat's copy could be saved, until the next edit", async () => {
    await open(brief);
    await click("Edit");
    await type("# Mine\n");
    saveAnswer = () => Response.json({ version: "7-2", bytes: 7, sourceUnchanged: "it is outside the bot's folders" });
    await click("Save");
    expect(notice()).toBe("Saved in the chat. The bot's own file wasn't changed: it is outside the bot's folders.");
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 2100)); });
    expect(notice()).toContain("The bot's own file wasn't changed");
    await type("# Mine, again\n");
    expect(notice()).toContain("Unsaved changes");
  });

  it("says why a save failed and keeps the edit", async () => {
    await open(brief);
    await click("Edit");
    await type("# Mine\n");
    saveAnswer = () => Response.json({ error: "this file is read-only", code: "read_only" }, { status: 403 });
    await click("Save");
    expect(notice()).toContain("Could not save: this file is read-only");
    expect(editor()!.value).toBe("# Mine\n");
  });

  it("asks before closing with unsaved changes: Keep editing stays, Discard closes and forgets the edit", async () => {
    await open(brief);
    await click("Edit");
    await type("# Half done\n");
    await click("Close file");
    expect(region()).not.toBeNull();
    expect(notice()).toContain("Save your changes to platform-brief.md before closing it?");
    await click("Keep editing");
    expect(region()).not.toBeNull();
    expect(editor()!.value).toBe("# Half done\n");
    await act(async () => closeFileStage());
    await click("Discard changes");
    expect(region()).toBeNull();
    await open(brief);
    expect(editor()).toBeNull();
    expect(rendered()).toContain("One codebase, one database.");
  });

  it("asks before another file opens in its place, and Save goes on to that file", async () => {
    await open(brief);
    await click("Edit");
    await type("# Saved on the way out\n");
    await open(other);
    expect(region()?.querySelector("h2")?.textContent).toBe("platform-brief.md");
    await click("Save");
    expect(disk[brief.path]!.text).toBe("# Saved on the way out\n");
    expect(region()?.querySelector("h2")?.textContent).toBe("fees.md");
  });

  it("keeps an edit when the window moves on without asking, and brings it back when the file opens again", async () => {
    await open(brief);
    await click("Edit");
    await type("# Not lost\n");
    await act(async () => dropFileStage());
    expect(region()).toBeNull();
    await open(brief);
    expect(editor()!.value).toBe("# Not lost\n");
    expect(notice()).toContain("Your unsaved changes are back");
    await click("Save");
    expect(saves).toEqual([{ path: brief.path, content: "# Not lost\n", version: "10-1" }]);
    expect(localStorage.length).toBe(0);
  });
});
