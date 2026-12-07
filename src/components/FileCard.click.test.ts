// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FileCard } from "./FileCard";
import { dropFileStage, useOpenStage } from "@/lib/file-stage";
import { setLocale } from "@/lib/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = { threadId: "thread-1", messageId: "message-1" };
let host: HTMLDivElement, root: Root;
let staged: ReturnType<typeof useOpenStage> = null;
const downloads: string[] = [];

function Cards({ names }: { names: string[] }) {
  staged = useOpenStage();
  return createElement("div", null, ...names.map((name) => createElement(FileCard, { key: name, file: { path: `/store/${name}`, name, private: true }, message })));
}

beforeEach(async () => {
  setLocale("en");
  downloads.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    downloads.push((JSON.parse(String(init.body)) as { path: string }).path);
    return new Response("bytes", { headers: { "content-disposition": 'attachment; filename="file"' } });
  }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:file");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(Cards, { names: ["brief.md", "photo.png", "backup.zip"] })));
});

afterEach(async () => {
  await act(async () => { dropFileStage(); root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const press = (label: string) => act(async () => { button(label).click(); for (let turn = 0; turn < 5; turn += 1) await Promise.resolve(); });

describe("clicking a file card", () => {
  it("opens a file the viewer can show beside the chat without downloading it", async () => {
    await press("Preview document: brief.md");
    expect(staged).toMatchObject({ path: "/store/brief.md", name: "brief.md", message });
    expect(staged?.opener).toBe(button("Preview document: brief.md"));
    await press("Preview picture: photo.png");
    expect(staged?.path).toBe("/store/photo.png");
    expect(downloads).toEqual([]);
  });

  it("downloads from the download button, and from the card of a file the viewer can't show", async () => {
    await press("Save a copy of brief.md");
    await press("Save a copy of backup.zip");
    expect(downloads).toEqual(["/store/brief.md", "/store/backup.zip"]);
    expect(staged).toBeNull();
  });

  it("is reached by keyboard as buttons with their own names", () => {
    const names = [...host.querySelectorAll("button")].map((each) => each.getAttribute("aria-label"));
    expect(names).toEqual(["Preview document: brief.md", "Save a copy of brief.md", "Preview picture: photo.png", "Save a copy of photo.png", "Save a copy of backup.zip"]);
    expect([...host.querySelectorAll("button")].every((each) => each.type === "button" && each.tabIndex === 0)).toBe(true);
  });
});
