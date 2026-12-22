// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { appVersion } from "@/lib/app-links";
import { setLocale } from "@/lib/i18n";
import { AboutDialog, aboutVersionLines } from "./AboutDialog";

function about(page: { ogb?: object; location: { host: string } }): string[] {
  vi.stubGlobal("ogb", page.ogb);
  vi.stubGlobal("location", page.location);
  const root = createRoot(document.createElement("div"));
  flushSync(() => root.render(createElement(AboutDialog, { open: true, onClose: () => {} })));
  const lines = [...document.querySelectorAll('[role="dialog"] p')].map((line) => line.textContent!);
  flushSync(() => root.unmount());
  return lines;
}

afterEach(() => {
  vi.unstubAllGlobals();
  setLocale("en");
});

describe("About", () => {
  it("in the app on this computer, shows the app's own version on one line", () => {
    const lines = about({ ogb: { platform: "darwin", app: { version: "0.1.127", ownPage: true } }, location: { host: "127.0.0.1:8799" } });
    expect(lines).toContain("Version 0.1.127 · macOS");
    expect(lines.join()).not.toContain("Connected to");
  });

  it("in the app on another server, shows the app's own version and names that server with the version it runs", () => {
    const lines = about({ ogb: { platform: "darwin", app: { version: "0.1.127", ownPage: false } }, location: { host: "bots.example.test" } });
    expect(lines).toContain("Version 0.1.127 · macOS");
    expect(lines).toContain(`Connected to bots.example.test · version ${appVersion()}`);
  });

  it("in a browser, keeps the page's version on one line", () => {
    const lines = about({ location: { host: "bots.example.test" } });
    expect(lines).toContain(`Version ${appVersion()}`);
    expect(lines.join()).not.toContain("Connected to");
  });

  it("in an app too old to say which version it is, keeps the page's version as before", () => {
    const lines = about({ ogb: { platform: "darwin" }, location: { host: "bots.example.test" } });
    expect(lines).toContain(`Version ${appVersion()} · macOS`);
    expect(lines.join()).not.toContain("Connected to");
  });

  it("names the server as it was saved, in the person's language", () => {
    const app = { version: "0.1.127", ownPage: false };
    expect(aboutVersionLines({ app, bundle: "0.1.116", platform: "macOS", server: "Office Mac" })).toEqual([
      "Version 0.1.127 · macOS",
      "Connected to Office Mac · version 0.1.116",
    ]);
    setLocale("de");
    expect(aboutVersionLines({ app, bundle: "0.1.116", platform: "macOS", server: "Office Mac" })).toEqual([
      "Version 0.1.127 · macOS",
      "Verbunden mit Office Mac · Version 0.1.116",
    ]);
  });
});
