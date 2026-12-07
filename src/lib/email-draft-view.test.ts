import { describe, expect, it } from "vitest";
import { bodyText, draftAudience, recipientName, typedAddresses } from "./email-draft-view";

describe("email draft view", () => {
  it("names the recipient", () => {
    expect(recipientName("Ada Lovelace <ada@example.com>")).toBe("Ada Lovelace");
    expect(recipientName("\"Bo\" <bo@example.com>")).toBe("Bo");
    expect(recipientName("ada@example.com")).toBe("ada@example.com");
    expect(draftAudience({ to: ["Ada <a@x.io>", "b@x.io", "c@x.io"] })).toEqual({ name: "Ada", others: 2 });
    expect(draftAudience({ to: [] })).toBeNull();
  });

  it("reads a formatted body as text", () => {
    expect(bodyText({ body: "<p>Hi &amp; bye</p><p>Ada<br>x</p><style>p{}</style>", html: true })).toBe("Hi & bye\nAda\nx");
    expect(bodyText({ body: "<b>kept</b>" })).toBe("<b>kept</b>");
  });

  it("splits typed recipients", () => {
    expect(typedAddresses(" a@x.io, b@x.io ;; ")).toEqual(["a@x.io", "b@x.io"]);
  });
});
