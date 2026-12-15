// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { closeFileStage, dropFileStage, guardFileStage, openFileStage, STAGE_BESIDE_CHAT, stageKeyAction, stageKind, pinchZoom, useOpenStage, zoomStep, ZOOM_STEPS } from "./file-stage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = { threadId: "t", messageId: "m" };
const key = (name: string, modifiers: Partial<Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey">> = {}) =>
  ({ key: name, metaKey: false, ctrlKey: false, altKey: false, ...modifiers });

describe("stageKind", () => {
  it.each([
    ["report.pdf", "pdf"], ["notes.docx", "docx"], ["book.xlsx", "sheet"], ["data.csv", "table"], ["data.tsv", "table"], ["page.html", "html"], ["page.HTM", "html"],
    ["brief.md", "markdown"], ["NOTES.MARKDOWN", "markdown"],
  ])("opens %s as %s", (name, kind) => {
    expect(stageKind({ name, path: `/files/${name}` })).toBe(kind);
  });

  it("goes by the path when the shown name has no extension", () => {
    expect(stageKind({ name: "Quarterly report", path: "/files/q3.pdf" })).toBe("pdf");
  });

  it("shows pictures a browser draws and plain text, and nothing for other files", () => {
    expect(stageKind({ name: "photo.webp", path: "/files/photo.webp" })).toBe("image");
    expect(stageKind({ name: "notes.txt", path: "/files/notes.txt" })).toBe("text");
    expect(stageKind({ name: "run.log", path: "/files/run.log" })).toBe("text");
    for (const name of ["photo.heic", "deck.pptx", "bundle.zip", "song.mp3", "README"]) expect(stageKind({ name, path: `/files/${name}` })).toBeNull();
  });
});

describe("the width at which the stage sits beside the chat", () => {
  it("is the same in the stylesheet as in the code that sends a comment back to the chat", () => {
    const styles = readFileSync("src/styles.css", "utf8");
    const width = Number(/min-width: (\d+)px/.exec(STAGE_BESIDE_CHAT)![1]);
    expect(styles).toContain(`@media ${STAGE_BESIDE_CHAT} {\n  [data-file-stage] > main`);
    expect(styles).toContain(`@media (max-width: ${width - 0.02}px) {\n  .file-stage {`);
  });
});

describe("zoomStep", () => {
  it("moves to the next step up or down from a fitted size between steps", () => {
    expect(zoomStep(1.15, 1)).toBe(1.25);
    expect(zoomStep(1.15, -1)).toBe(1);
  });

  it("moves one step from a step", () => {
    expect(zoomStep(1, 1)).toBe(1.25);
    expect(zoomStep(1, -1)).toBe(0.75);
  });

  it("stops at the smallest and largest steps", () => {
    expect(zoomStep(ZOOM_STEPS[0]!, -1)).toBe(ZOOM_STEPS[0]);
    expect(zoomStep(ZOOM_STEPS.at(-1)!, 1)).toBe(ZOOM_STEPS.at(-1));
    expect(zoomStep(9, 1)).toBe(ZOOM_STEPS.at(-1));
  });
});

describe("stageKeyAction", () => {
  it("zooms with plus and minus, with or without Shift, and fits with zero", () => {
    expect(["+", "=", "-", "_", "0"].map((name) => stageKeyAction(key(name)))).toEqual(["zoomIn", "zoomIn", "zoomOut", "zoomOut", "fit"]);
  });

  it("finds with Cmd+F or Ctrl+F and closes with Escape", () => {
    expect(stageKeyAction(key("f", { metaKey: true }))).toBe("find");
    expect(stageKeyAction(key("F", { ctrlKey: true }))).toBe("find");
    expect(stageKeyAction(key("Escape"))).toBe("close");
  });

  it("leaves the browser's own zoom shortcuts and other keys alone", () => {
    expect(stageKeyAction(key("+", { metaKey: true }))).toBeNull();
    expect(stageKeyAction(key("0", { ctrlKey: true }))).toBeNull();
    expect(stageKeyAction(key("-", { altKey: true }))).toBeNull();
    expect(stageKeyAction(key("f"))).toBeNull();
  });
});

describe("the open file", () => {
  let seen: ReturnType<typeof useOpenStage> = null;
  function Watcher() {
    seen = useOpenStage();
    return null;
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  afterEach(() => act(() => closeFileStage()));

  it("is what openFileStage was last given, with the control that asked, until it is closed", async () => {
    await act(async () => root.render(createElement(Watcher)));
    expect(seen).toBeNull();
    const opener = document.createElement("button");
    document.body.append(opener);
    let opened = false;
    act(() => { opened = openFileStage({ path: "/files/q3.pdf", name: "q3.pdf", message }, opener); });
    expect(opened).toBe(true);
    expect(seen).toMatchObject({ path: "/files/q3.pdf", name: "q3.pdf", message, opener, overDialog: false });
    act(() => { openFileStage({ path: "/files/fees.csv", name: "fees.csv", message }); });
    expect(seen).toMatchObject({ name: "fees.csv", opener: null });
    act(() => closeFileStage());
    expect(seen).toBeNull();
    opener.remove();
  });

  it("covers a dialog it was opened from instead of sitting beside the chat", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const opener = dialog.appendChild(document.createElement("button"));
    document.body.append(dialog);
    act(() => { openFileStage({ path: "/files/q3.pdf", name: "q3.pdf", message }, opener); });
    expect(seen?.overDialog).toBe(true);
    dialog.remove();
  });

  it("asks a guarding viewer before it closes or opens another file, and goes on only when that viewer lets it", async () => {
    await act(async () => root.render(createElement(Watcher)));
    const brief = { path: "/files/brief.md", name: "brief.md", message };
    act(() => { openFileStage(brief); });
    const asked: Array<() => void> = [];
    const release = guardFileStage((leave) => asked.push(leave));

    act(() => closeFileStage());
    act(() => { openFileStage({ path: "/files/q3.pdf", name: "q3.pdf", message }); });
    expect(seen?.name).toBe("brief.md");
    expect(asked).toHaveLength(2);

    act(() => { openFileStage(brief); });
    expect(asked).toHaveLength(2);
    act(() => asked[1]!());
    expect(seen?.name).toBe("q3.pdf");

    act(() => dropFileStage());
    expect(seen).toBeNull();
    expect(asked).toHaveLength(2);
    release();
  });

  it("stops asking a guard once it is released, and a stale release leaves a newer guard in place", async () => {
    await act(async () => root.render(createElement(Watcher)));
    act(() => { openFileStage({ path: "/files/brief.md", name: "brief.md", message }); });
    const first = guardFileStage(() => {});
    const second = guardFileStage(() => {});
    first();
    act(() => closeFileStage());
    expect(seen?.name).toBe("brief.md");
    second();
    act(() => closeFileStage());
    expect(seen).toBeNull();
  });

  it("refuses a file the stage cannot show", () => {
    let opened = true;
    act(() => { opened = openFileStage({ path: "/files/bundle.zip", name: "bundle.zip", message }); });
    expect(opened).toBe(false);
    expect(seen).toBeNull();
  });
});

describe("pinchZoom", () => {
  it("grows on a pinch out and shrinks on a pinch in", () => {
    expect(pinchZoom(1, -100)).toBe(2);
    expect(pinchZoom(1, 100)).toBe(0.5);
    expect(pinchZoom(1, -10)).toBeGreaterThan(1);
  });

  it("stays between the smallest and largest steps", () => {
    expect(pinchZoom(ZOOM_STEPS[0]!, 50)).toBe(ZOOM_STEPS[0]);
    expect(pinchZoom(ZOOM_STEPS.at(-1)!, -50)).toBe(ZOOM_STEPS.at(-1));
  });
});
