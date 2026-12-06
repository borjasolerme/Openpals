import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Electron 43, sandboxed preload: require() serves only these modules, and require("electron") only these members.
const SANDBOX_MODULES = new Set(["electron", "events", "timers", "url"]);
const SANDBOX_ELECTRON = new Set(["contextBridge", "crashReporter", "ipcRenderer", "nativeImage", "webFrame", "webUtils"]);

function sandboxedRequire(name) {
  if (!SANDBOX_MODULES.has(name)) throw new Error(`a sandboxed preload cannot require ${name}`);
  if (name !== "electron") return {};
  const members = {
    webUtils: { getPathForFile: () => "" },
    contextBridge: { exposeInMainWorld: (key, value) => { sandboxedRequire.exposed = { key, value }; } },
    ipcRenderer: { on() {}, removeListener() {}, send() {}, sendSync: () => undefined, invoke: () => Promise.resolve() },
  };
  return new Proxy(members, {
    get(target, key) {
      if (typeof key === "string" && !SANDBOX_ELECTRON.has(key)) throw new Error(`a sandboxed preload has no electron.${key}`);
      return target[key];
    },
  });
}

test("the main window's preload loads with only what a sandboxed preload gets", () => {
  sandboxedRequire.exposed = null;
  vm.runInNewContext(readFileSync(new URL("./preload.cjs", import.meta.url), "utf8"), {
    require: sandboxedRequire,
    process: { platform: "darwin", argv: ["--openpals-local-origin=http://127.0.0.1:8799"] },
    location: { origin: "http://127.0.0.1:8799" }, navigator: { userActivation: { isActive: false } },
    TextEncoder, localStorage: { getItem: () => null },
  });
  assert.equal(sandboxedRequire.exposed?.key, "ogb");
});

test("every window the desktop opens is sandboxed, isolated and without Node", () => {
  const dir = new URL("./", import.meta.url);
  let windows = 0;
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".mjs") && !name.includes(".node-test.") && !name.includes(".test."))) {
    const source = readFileSync(new URL(file, dir), "utf8");
    const opened = [...source.matchAll(/new (?:BrowserWindow|WebContentsView|BrowserView)\(/g)];
    for (const [i, match] of opened.entries()) {
      windows += 1;
      const start = source.indexOf("webPreferences:", match.index);
      assert.ok(start > match.index && start < (opened[i + 1]?.index ?? Infinity), `${file} at ${match.index}: a window without webPreferences`);
      const prefs = source.slice(start, source.indexOf("}", start));
      for (const setting of ["contextIsolation: true", "sandbox: true", "nodeIntegration: false"]) {
        assert.ok(prefs.includes(setting), `${file} at ${match.index}: webPreferences lack ${setting}`);
      }
    }
  }
  assert.ok(windows >= 4, `found only ${windows} windows`);
});
