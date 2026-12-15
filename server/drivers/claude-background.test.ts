import { describe, expect, it } from "vitest";

import { BACKGROUND_SYSTEM_PROMPT, backgroundCallArgs } from "./claude-background.ts";

describe("backgroundCallArgs", () => {
  it("sends a one-line system prompt instead of Claude Code's agent prompt", () => {
    const args = backgroundCallArgs({ model: "claude-haiku-5-5", outputFormat: "text", supports: () => true, isolated: true });
    expect(args[args.indexOf("--system-prompt") + 1]).toBe(BACKGROUND_SYSTEM_PROMPT);
    expect(Buffer.byteLength(BACKGROUND_SYSTEM_PROMPT)).toBeLessThan(200);
    expect(args[args.indexOf("--tools") + 1]).toBe("");
  });
});
