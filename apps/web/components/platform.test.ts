import { describe, expect, it } from "vitest";
import { downloadsIn, platformOf } from "./platform";

const visitor = (userAgent: string, maxTouchPoints = 0) => platformOf({ userAgent, maxTouchPoints });
const asset = (name: string) => ({ name, browser_download_url: `https://example.com/${name}` });

describe("platformOf", () => {
  it("recognises the three desktops", () => {
    expect(visitor("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBe("mac");
    expect(visitor("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36", 10)).toBe("windows");
    expect(visitor("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBe("linux");
  });

  it("offers no desktop file to devices that cannot run it", () => {
    expect(visitor("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36", 5)).toBeNull();
    expect(visitor("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", 5)).toBeNull();
    expect(visitor("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15", 5)).toBeNull();
    expect(visitor("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBeNull();
    expect(visitor("Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36")).toBeNull();
  });
});

describe("downloadsIn", () => {
  it("picks each platform's file and leaves out a platform the release does not ship", () => {
    const downloads = downloadsIn(["Openpals-0.1.140-amd64.deb", "Openpals-0.1.140-x86_64.AppImage", "Openpals-mac-arm64.zip"].map(asset));
    expect(downloads).toEqual({
      mac: "https://example.com/Openpals-mac-arm64.zip",
      linux: "https://example.com/Openpals-0.1.140-x86_64.AppImage",
    });
  });

  it("finds the Windows installer under both names electron-builder.yml describes", () => {
    expect(downloadsIn([asset("Openpals-0.2.0-setup.exe")]).windows).toBe("https://example.com/Openpals-0.2.0-setup.exe");
    expect(downloadsIn([asset("Openpals-setup.exe")]).windows).toBe("https://example.com/Openpals-setup.exe");
  });
});
