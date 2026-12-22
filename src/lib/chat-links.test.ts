import { describe, expect, it } from "vitest";
import { parseChatLink } from "./chat-links";

describe("parseChatLink", () => {
  const uuid = "8b1b1d62-9d3c-4a1e-9f2a-3c5d7e9b1a04";

  it("reads a thread link with or without its owner, and a bot link", () => {
    expect(parseChatLink(`openpals://thread/${uuid}?bot=scout`)).toEqual({ threadId: uuid, botId: "scout" });
    expect(parseChatLink(`  openpals://thread/${uuid}  `)).toEqual({ threadId: uuid });
    expect(parseChatLink("openpals://bot/scout")).toEqual({ botId: "scout" });
    expect(parseChatLink("Openpals://bot/scout%20two")).toEqual({ botId: "scout two" });
  });

  it("reads the same links under openpals://", () => {
    expect(parseChatLink(`openpals://thread/${uuid}?bot=scout`)).toEqual({ threadId: uuid, botId: "scout" });
    expect(parseChatLink("Openpals://bot/scout")).toEqual({ botId: "scout" });
    expect(parseChatLink("openpals://bots/scout")).toBeNull();
    expect(parseChatLink("openpalsx://bot/scout")).toBeNull();
  });

  it("reads the message a link names", () => {
    expect(parseChatLink(`openpals://thread/${uuid}?bot=scout&message=m1`)).toEqual({ threadId: uuid, botId: "scout", messageId: "m1" });
    expect(parseChatLink(`openpals://thread/${uuid}?message=m1`)).toEqual({ threadId: uuid, messageId: "m1" });
    expect(parseChatLink(`openpals://thread/${uuid}?bot=scout&message=`)).toBeNull();
    expect(parseChatLink(`openpals://thread/${uuid}?bot=scout&bot=leo`)).toBeNull();
  });

  it("rejects near-misses", () => {
    for (const miss of [
      `openpals://thread/${uuid}/extra?bot=scout`,
      `openpals://thread/${uuid}?bot=scout&x=1`,
      `openpals://thread/${uuid}?bot=`,
      `openpals://thread/${uuid}#top`,
      `pals://thread/${uuid}?bot=scout`,
      `https://thread/${uuid}`,
      "openpals://bot/scout/extra",
      "openpals://bot/scout?x=1",
      "openpals://bots/scout",
      "openpals://bot/",
      "openpals://bot/%E0%A4%A",
      `openpals://bot/${"x".repeat(257)}`,
      "not a link",
    ]) {
      expect(parseChatLink(miss), miss).toBeNull();
    }
  });
});
