import { expect, it } from "vitest";
import { answeredEmail } from "./answered-email.ts";

const at = "2026-12-02T09:00:00Z";

it("picks the newest email that is not a draft, whatever order they come in", () => {
  const messages = [
    { sender: "Ada <ada@example.com>", messageText: "Second", messageTimestamp: at, labelIds: ["INBOX"] },
    { sender: "me@example.com", messageText: "My reply", messageTimestamp: "2026-12-03T09:00:00Z", labelIds: ["DRAFT"] },
    { sender: "Ada <ada@example.com>", messageText: "First", messageTimestamp: "2026-12-01T09:00:00Z", labelIds: ["INBOX"] },
  ];
  expect(answeredEmail({ messages })).toEqual({ from: "Ada <ada@example.com>", at: Date.parse(at), text: "Second" });
});

it("reads Gmail's own shape, and falls back on the preview", () => {
  const raw = { internalDate: String(Date.parse(at)), payload: { headers: [{ name: "From", value: "Bo <bo@example.com>" }] }, snippet: "Hi there" };
  expect(answeredEmail({ response_data: { messages: [raw] } })).toEqual({ from: "Bo <bo@example.com>", at: Date.parse(at), text: "Hi there" });
});

it("has nothing to show for a conversation with only the draft, or an answer it cannot read", () => {
  expect(answeredEmail({ messages: [{ labelIds: ["DRAFT"], messageText: "x" }] })).toBeNull();
  expect(answeredEmail({ nope: 1 })).toBeNull();
});
