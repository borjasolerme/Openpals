// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import { adoptFormerStorage } from "./adopt-former-storage";

describe("what the page saved before the rename", () => {
  beforeEach(() => localStorage.clear());

  it("moves to the keys the page reads now, and the former keys are gone", () => {
    localStorage.setItem("omb-drafts", "{\"t1\":\"hello\"}");
    localStorage.setItem("openmausbot.sidebarDensity", "compact");
    localStorage.setItem("theme", "dark");
    adoptFormerStorage(localStorage);
    expect(localStorage.getItem("openpals-drafts")).toBe("{\"t1\":\"hello\"}");
    expect(localStorage.getItem("openpals.sidebarDensity")).toBe("compact");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(Object.keys(localStorage).sort()).toEqual(["openpals-drafts", "openpals.sidebarDensity", "theme"]);
  });

  it("keeps what is already saved under the current key", () => {
    localStorage.setItem("omb-skin", "old");
    localStorage.setItem("openpals-skin", "new");
    adoptFormerStorage(localStorage);
    expect(localStorage.getItem("openpals-skin")).toBe("new");
    expect(localStorage.getItem("omb-skin")).toBeNull();
  });
});
