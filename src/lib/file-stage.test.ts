// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { closeFileStage, dropFileStage, guardFileStage, moveStagePicture, openFileStage, stageKeyAction, stageKind, pinchZoom, useOpenStage, ZOOM_MAX, ZOOM_MIN, zoomStep } from "./file-stage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = { threadId: "t", messageId: "m" };
const key = (name: string, modifiers: Partial<Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">> = {}) =>
  ({ key: name, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, ...modifiers });

describe("stageKind", () => {
  it.each([
    ["report.pdf", "pdf"], ["notes.docx", "docx"], ["book.xlsx", "sheet"], ["data.csv", "table"], ["data.tsv", "table"], ["page.html", "html"], ["page.HTM", "html"],
    ["brief.md", "markdown"], ["data.json", "json"], ["clip.mp4", "video"], ["song.mp3", "audio"], ["NOTES.MARKDOWN", "markdown"],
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
    for (const name of ["photo.heic", "deck.pptx", "bundle.zip", "README"]) expect(stageKind({ name, path: `/files/${name}` })).toBeNull();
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
    expect(zoomStep(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
    expect(zoomStep(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
    expect(zoomStep(9, 1)).toBe(ZOOM_MAX);
  });
});

describe("stageKeyAction", () => {
  it("zooms with plus and minus, with or without Shift, and fits with zero", () => {
    expect(["+", "=", "-", "_", "0"].map((name) => stageKeyAction(key(name)))).toEqual(["zoomIn", "zoomIn", "zoomOut", "zoomOut", "fit"]);
  });

  it("finds with Cmd+F or Ctrl+F, comments with Shift added to Cmd+C and closes with Escape", () => {
    expect(stageKeyAction(key("f", { metaKey: true }))).toBe("find");
    expect(stageKeyAction(key("F", { ctrlKey: true }))).toBe("find");
    expect(stageKeyAction(key("Escape"))).toBe("close");
    expect(stageKeyAction(key("C", { metaKey: true, shiftKey: true }))).toBe("comment");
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

  it("covers a dialog it was opened from too", () => {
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
    expect(pinchZoom(ZOOM_MIN, 50)).toBe(ZOOM_MIN);
    expect(pinchZoom(ZOOM_MAX, -50)).toBe(ZOOM_MAX);
  });
});

describe("moving between the pictures of a message", () => {
  const picture = (name: string) => ({ path: `/files/${name}`, name, src: `/small/${name}` });
  const pictures = [picture("a.png"), picture("b.png"), picture("a.png"), picture("raw.heic")];
  let stage: ReturnType<typeof useOpenStage> = null;
  function Probe() { stage = useOpenStage(); return null; }
  const root = createRoot(document.createElement("div"));
  afterEach(async () => { await act(async () => { dropFileStage(); root.render(null); }); });

  it("keeps each picture the stage can draw once, and goes around the ends", async () => {
    await act(async () => { root.render(createElement(Probe)); openFileStage({ ...picture("a.png"), message }, null, { pictures }); });
    expect(stage!.pictures.map(({ name }) => name)).toEqual(["a.png", "b.png"]);
    await act(async () => moveStagePicture(-1));
    expect(stage!.name).toBe("b.png");
    await act(async () => moveStagePicture(1));
    expect(stage!.name).toBe("a.png");
  });

  it("jumps to another file without losing who gets focus back", async () => {
    const opener = document.createElement("button"), chip = document.createElement("button");
    const jump = { text: "Net revenue", spot: { page: 2 } };
    await act(async () => { root.render(createElement(Probe)); openFileStage({ ...picture("a.png"), message }, opener, { pictures }); });
    await act(async () => { openFileStage({ path: "/files/r.pdf", name: "r.pdf", message }, chip, { jump }); });
    expect(stage).toMatchObject({ name: "r.pdf", jump });
    expect(stage!.opener).toBe(opener);
  });

  it("asks a viewer with unsaved changes before it moves", async () => {
    await act(async () => { root.render(createElement(Probe)); openFileStage({ ...picture("a.png"), message }, null, { pictures }); });
    let leave = () => {};
    const release = guardFileStage((go) => { leave = go; });
    await act(async () => moveStagePicture(1));
    expect(stage!.name).toBe("a.png");
    await act(async () => leave());
    expect(stage!.name).toBe("b.png");
    release();
  });
});
