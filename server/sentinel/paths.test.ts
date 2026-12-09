import { describe, expect, it } from "vitest";

import { defaultSentinelOut, isInside } from "./paths.ts";

describe("sentinel paths", () => {
  it("keeps Sentinel's files in the platform's state folder, outside the data dir", () => {
    expect(defaultSentinelOut("/Users/openpals/.openpals", "darwin", "/Users/openpals", {})).toBe("/Users/openpals/Library/Application Support/openpals-sentinel");
    expect(defaultSentinelOut("/home/openpals/.openpals", "linux", "/home/openpals", {})).toBe("/home/openpals/.local/state/openpals-sentinel");
    expect(defaultSentinelOut("/home/openpals/.openpals", "linux", "/home/openpals", { XDG_STATE_HOME: "/var/state/openpals" })).toBe("/var/state/openpals/openpals-sentinel");
    // a relative XDG_STATE_HOME is invalid by the spec and ignored
    expect(defaultSentinelOut("/home/openpals/.openpals", "linux", "/home/openpals", { XDG_STATE_HOME: "state" })).toBe("/home/openpals/.local/state/openpals-sentinel");
    expect(defaultSentinelOut("C:\\Users\\pal\\.openpals", "win32", "C:\\Users\\pal", { LOCALAPPDATA: "D:\\Local" })).toBe("D:\\Local\\openpals-sentinel");
  });

  it("gives any other data dir its own subfolder, the same one every time", () => {
    const other = defaultSentinelOut("/srv/openpals-data", "linux", "/home/openpals", {});
    expect(other).toMatch(/^\/home\/openpals\/\.local\/state\/openpals-sentinel\/data-[0-9a-f]{12}$/);
    expect(defaultSentinelOut("/srv/openpals-data", "linux", "/home/openpals", {})).toBe(other);
    expect(defaultSentinelOut("/srv/openpals-data-2", "linux", "/home/openpals", {})).not.toBe(other);
  });

  it("knows when a folder is inside another", () => {
    expect(isInside("/d/openpals/sentinel", "/d/openpals", "linux")).toBe(true);
    expect(isInside("/d/openpals", "/d/openpals", "linux")).toBe(true);
    expect(isInside("/d/openpals-sentinel", "/d/openpals", "linux")).toBe(false);
    expect(isInside("/d", "/d/openpals", "linux")).toBe(false);
    expect(isInside("C:\\d\\openpals\\x", "C:\\d\\openpals", "win32")).toBe(true);
    // A name that merely begins with two dots is a child; only ".." itself, or a step through it, leaves the folder.
    expect(isInside("/d/openpals/..notes", "/d/openpals", "linux")).toBe(true);
    expect(isInside("C:\\d\\openpals\\..notes", "C:\\d\\openpals", "win32")).toBe(true);
    expect(isInside("/d/openpals/..", "/d/openpals", "linux")).toBe(false);
    expect(isInside("/d/openpals/../openpals-other/x", "/d/openpals", "linux")).toBe(false);
    expect(isInside("C:\\d\\openpals\\..\\x", "C:\\d\\openpals", "win32")).toBe(false);
  });
});
