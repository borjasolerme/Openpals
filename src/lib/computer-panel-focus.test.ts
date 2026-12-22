// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  focusComputerPanelEntry,
  rememberComputerPanelOpen,
  takeComputerPanelTabFocus,
} from "./computer-panel-focus";

function panel(html: string): HTMLElement {
  const root = document.createElement("aside");
  root.dataset.computerPanel = "true";
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

const tabRow = (selected: string) =>
  `<div role="tablist">${["computer", "data"].map((view) => `<button role="tab" aria-selected="${String(view === selected)}" id="tab-${view}">${view}</button>`).join("")}</div>`;

const close = () => '<button data-panel-close id="close">Close</button>';

const focusedId = () => document.activeElement?.id || document.activeElement?.tagName;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("computer panel entry focus", () => {
  it("takes the one-shot focus for the bot that opened it, and only once", () => {
    rememberComputerPanelOpen({ botId: "scout", tabs: true });
    expect(takeComputerPanelTabFocus("scout")).toBe(true);
    expect(takeComputerPanelTabFocus("scout")).toBe(false);
    expect(takeComputerPanelTabFocus("other")).toBe(false);
  });

  it("does not take focus for a pointer open", () => {
    rememberComputerPanelOpen({ botId: "scout", tabs: false });
    expect(takeComputerPanelTabFocus("scout")).toBe(false);
  });

  it("takes focus for a later bot after a mouse open cleared the intent", () => {
    rememberComputerPanelOpen({ botId: "scout", tabs: true });
    rememberComputerPanelOpen({ botId: "scout", tabs: false });
    expect(takeComputerPanelTabFocus("scout")).toBe(false);
  });

  it("focuses the panel's own active tab", () => {
    const root = panel(tabRow("data") + close());
    focusComputerPanelEntry(root);
    expect(focusedId()).toBe("tab-data");
  });

  it("ignores a nested tab row, such as the browser's tab strip", () => {
    const root = panel(`<div role="tabpanel">${tabRow("computer")}</div>` + close());
    focusComputerPanelEntry(root);
    expect(focusedId()).toBe("close");
  });

  it("falls back to the close button when the panel has no tab row", () => {
    const root = panel(close());
    focusComputerPanelEntry(root);
    expect(focusedId()).toBe("close");
  });
});
