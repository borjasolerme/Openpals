// @vitest-environment happy-dom
import { act, createElement, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ComposerFileDrop } from "./ComposerFileDrop";

const chat = createRef<HTMLDivElement>();
const dock = createRef<HTMLDivElement>();
const chatFiles = vi.fn();
const dockFiles = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const drop = (within: typeof chat, onFiles: typeof chatFiles) => createElement(ComposerFileDrop, { within, onFiles, onUnreadable: () => {}, onDraggingChange: () => {} });
  await act(async () => root.render(createElement("div", null,
    createElement("aside", { id: "sidebar" }),
    createElement("main", { id: "chat" },
      createElement("div", { ref: chat }), drop(chat, chatFiles),
      createElement("section", { id: "viewer", "data-drop-pane": "" }, createElement("div", { ref: dock }), drop(dock, dockFiles))))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const drag = async (type: string, on: string) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const dataTransfer = { types: ["Files"], files: [new File(["x"], "x.txt")], dropEffect: "copy" };
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  await act(async () => { host.querySelector(on)!.dispatchEvent(event); });
  return { event, dataTransfer };
};
const covered = () => [...host.querySelectorAll("[data-composer-drop]")].map((cover) => cover.parentElement!.id);

it("gives a drop to the composer of the innermost pane only, and covers that pane", async () => {
  await drag("dragenter", "#viewer");
  expect(covered()).toEqual(["viewer"]);
  await drag("drop", "#viewer");
  expect(covered()).toEqual([]);
  expect(dockFiles).toHaveBeenCalledOnce();
  expect(chatFiles).not.toHaveBeenCalled();
  await drag("dragenter", "#chat");
  expect(covered()).toEqual(["chat"]);
  await drag("drop", "#chat");
  expect(chatFiles).toHaveBeenCalledOnce();
});

it("refuses a drop outside every pane, without letting the browser open the file", async () => {
  await drag("dragenter", "#sidebar");
  expect(covered()).toEqual([]);
  const { event, dataTransfer } = await drag("dragover", "#sidebar");
  expect(event.defaultPrevented).toBe(true);
  expect(dataTransfer.dropEffect).toBe("none");
});
