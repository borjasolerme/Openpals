import { beforeEach, describe, expect, it } from "vitest";
import { currentToasts, dismissToast, toast, toastError } from "./toast";

beforeEach(() => { for (const { id } of currentToasts()) dismissToast(id); });

describe("toasts", () => {
  it("leave a confirmation for 5 s, and what needs reading or offers a way back for 12", () => {
    toast({ text: "Saved" });
    toast({ text: "Archived", action: { label: "Undo", onClick: () => undefined } });
    toastError(new Error("Offline"));
    expect(currentToasts().map(({ text, duration }) => [text, duration])).toEqual([["Saved", 5_000], ["Archived", 12_000], ["Offline", 12_000]]);
  });

  it("show three at most, the newest last, and never the same words twice", () => {
    for (const text of ["One", "Two", "Three", "Four", "Three"]) toast({ text });
    expect(currentToasts().map(({ text }) => text)).toEqual(["Two", "Four", "Three"]);
  });
});
