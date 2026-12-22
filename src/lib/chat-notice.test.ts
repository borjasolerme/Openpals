import { describe, expect, it } from "vitest";
import { chatNoticeText } from "./chat-notice";

describe("chat notices", () => {
  it("says which reference no longer resolves, and what is shown instead", () => {
    expect(chatNoticeText({ kind: "thread-gone", botName: null })).toBe("That thread is no longer here.");
    expect(chatNoticeText({ kind: "thread-gone", botName: "Ada" })).toBe("That thread is no longer here. Showing Ada instead.");
    expect(chatNoticeText({ kind: "bot-gone", botName: null })).toBe("That bot is no longer here.");
  });

  it("says why a pressed Steer left pictures queued", () => {
    expect(chatNoticeText({ kind: "steer-images", botName: null }))
      .toBe("Pictures can't be steered into this bot's running turn. Your message will be sent as the next turn.");
  });

  it("passes on the server's own words", () => {
    expect(chatNoticeText({ kind: "note", botName: null, text: "Deleted. gone-vps could not be reached." })).toBe("Deleted. gone-vps could not be reached.");
  });
});
