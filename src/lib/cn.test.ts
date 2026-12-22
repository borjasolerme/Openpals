import { expect, it } from "vitest";
import { cn } from "./cn";

it("keeps a text colour beside the message size, and lets a later size win", () => {
  expect(cn("text-message", "text-ink")).toBe("text-message text-ink");
  expect(cn("text-message", "text-lg")).toBe("text-lg");
});
