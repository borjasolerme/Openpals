import { describe, expect, it } from "vitest";
import { readTextStart } from "./read-text-start";

const signal = new AbortController().signal;

describe("readTextStart", () => {
  it("reads a whole file within the limit", async () => {
    expect(await readTextStart(new Response("uno\ndos\n"), signal, 100)).toEqual({ text: "uno\ndos\n", cut: false });
  });

  it("stops at the last whole line within the limit", async () => {
    expect(await readTextStart(new Response("uno\ndos\ntres"), signal, 9)).toEqual({ text: "uno\ndos\n", cut: true });
    expect(await readTextStart(new Response("x".repeat(20)), signal, 9)).toEqual({ text: "x".repeat(9), cut: true });
  });

  it("refuses bytes that are not text", async () => {
    await expect(readTextStart(new Response(new Uint8Array([0xff, 0xfe])), signal)).rejects.toThrow(TypeError);
  });
});
