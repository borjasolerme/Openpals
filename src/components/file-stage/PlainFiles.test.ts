// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { windowChrome: "none" }, ready: true }),
  useCaptionChrome: () => ({ dragProps: {} }),
  windowFramed: () => true,
}));

import type { StageConversation } from "./conversation";
import { FileStage } from "./FileStage";
import { dropFileStage, openFileStage, useOpenStage } from "@/lib/file-stage";
import { setLocale } from "@/lib/i18n";
import { withStore } from "@/testing/with-store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = { threadId: "thread-1", messageId: "message-1" };
const beside: StageConversation = { ownerType: "bot", ownerId: "bot-1", draftId: "bot:bot-1:thread-1" };
let files: Record<string, { body: BodyInit; type: string }>;
let host: HTMLDivElement, root: Root;

function Window() {
  const staged = useOpenStage();
  return staged && createElement(FileStage, { key: staged.path, file: staged, opener: null, conversation: beside });
}

beforeEach(async () => {
  setLocale("en");
  files = {};
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const file = files[(JSON.parse(String(init.body)) as { path: string }).path]!;
    return new Response(file.body, { headers: { "content-type": file.type } });
  }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:picture");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(withStore({}, createElement(Window))));
});

afterEach(async () => {
  await act(async () => { dropFileStage(); root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = async (path: string) => {
  await act(async () => { openFileStage({ path, name: path.split("/").at(-1)!, message }); });
  await act(async () => { for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0)); });
};
const find = async (query: string) => {
  await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="Find in file"]')!.click(); });
  await act(async () => {
  const field = host.querySelector<HTMLInputElement>('input[aria-label="Find in file"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, query);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("plain files in the file stage", () => {
  it("shows a picture with the download, comment and close buttons above it", async () => {
    files["/store/photo.png"] = { body: new Uint8Array([137, 80, 78, 71]), type: "image/png" };
    await open("/store/photo.png");
    const picture = host.querySelector<HTMLImageElement>("[data-file-stage-region] img");
    expect(picture?.getAttribute("src")).toBe("blob:picture");
    expect(picture?.alt).toBe("photo.png");
    expect(host.querySelector('button[aria-label="Comment"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Mark up"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Save a copy of photo.png"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Close file"]')).not.toBeNull();
  });

  it("refuses to draw a picture the server did not send as one", async () => {
    files["/store/photo.png"] = { body: "<html>", type: "text/html" };
    await open("/store/photo.png");
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("could not be read");
  });

  it("shows plain text as it is, and finds in it", async () => {
    files["/store/run.log"] = { body: "started\n<b>not bold</b>\nstarted again\n", type: "text/plain" };
    await open("/store/run.log");
    const text = host.querySelector("[data-file-stage-region] pre");
    expect(text?.textContent).toBe("started\n<b>not bold</b>\nstarted again\n");
    expect(text?.querySelector("b")).toBeNull();
    await find("started");
    expect(host.querySelector('[role="search"] [role="status"]')?.textContent).toBe("1/2");
  });
});
