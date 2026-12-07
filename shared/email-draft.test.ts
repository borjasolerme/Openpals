import { describe, expect, it } from "vitest";
import { addressList, emailAddressOf, emailDraftText, parseDraftEdits } from "./email-draft.ts";

describe("email drafts", () => {
  it("reads addresses bare or named", () => {
    expect(emailAddressOf("ada@example.com")).toBe("ada@example.com");
    expect(emailAddressOf("Ada Lovelace <ada@example.com>")).toBe("ada@example.com");
    expect(emailAddressOf("Ada Lovelace")).toBeNull();
    expect(addressList("a@x.io; b@y.io,\n c@z.io")).toEqual(["a@x.io", "b@y.io", "c@z.io"]);
  });

  it("checks the person's changes", () => {
    expect(parseDraftEdits({ to: ["ada@example.com"], cc: [], subject: "Hi\nthere", body: "Hello" }))
      .toEqual({ ok: true, value: { to: ["ada@example.com"], cc: [], subject: "Hi there", body: "Hello" } });
    expect(parseDraftEdits({ to: [], cc: [], subject: "", body: "" })).toEqual({ ok: false, error: "Add who the email goes to." });
    expect(parseDraftEdits({ to: ["ada"], cc: [], subject: "", body: "" })).toMatchObject({ ok: false });
    expect(parseDraftEdits({ to: ["ada@example.com"], subject: 1, body: "" })).toMatchObject({ ok: false });
  });

  it("says what the card is in one line", () => {
    expect(emailDraftText({ to: ["ada@example.com"], subject: " ", state: "open" })).toBe("Draft email to ada@example.com: (no subject)");
    expect(emailDraftText({ to: [], subject: "Hi", state: "discarded" })).toBe("Discarded draft to no recipient yet: Hi");
  });
});
