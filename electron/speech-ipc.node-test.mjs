import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { registerSpeechIpc } from "./speech-ipc.mjs";

const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "main.mjs"), "utf8");
const names = windows => windows.map(win => win?.name ?? null);

function harness({ appleSpeech = true } = {}) {
  const h = { handlers: new Map(), guards: new Map(), started: [], stopped: [], finished: [] };
  const owners = new Map();
  class FakeBrowserWindow {
    static fromWebContents(contents) { return owners.get(contents) ?? null; }
    constructor(name) {
      this.name = name;
      this.webContents = { sent: [], send: (...message) => { this.webContents.sent.push(message); } };
      owners.set(this.webContents, this);
    }
  }
  registerSpeechIpc({
    ipcMain: { handle: (channel, handler) => h.handlers.set(channel, handler) },
    localOnly: (channel, handler) => { h.guards.set(channel, "localOnly"); return handler; },
    BrowserWindow: FakeBrowserWindow, appleSpeech,
    speech: {
      start: (target, options) => { h.started.push([target, options]); },
      stop: owner => { h.stopped.push(owner); },
      finish: owner => { h.finished.push(owner); },
    },
  });
  h.handle = (channel, event, ...args) => h.handlers.get(channel)(event, ...args);
  h.page = name => new FakeBrowserWindow(name);
  return h;
}

test("main registers the microphone channels with its speech sinks", () => {
  assert.match(main, /registerSpeechIpc\(\{ ipcMain, localOnly, BrowserWindow, appleSpeech: nativeActions\.appleSpeech,\s*speech: \{ start: startSpeech, stop: stopSpeech, finish: finishSpeech \} \}\);/);
  assert.doesNotMatch(main, /ipcMain\.handle\("speech:/);
});

test("every microphone channel answers only this computer's page", () => {
  const { guards, handlers } = harness();
  assert.deepEqual(Object.fromEntries(guards), { "speech:start": "localOnly", "speech:stop": "localOnly", "speech:finish": "localOnly" });
  assert.deepEqual([...handlers.keys()], [...guards.keys()]);
});

test("a page's speech stop and finish name that page's own window, so they touch only the session it started", () => {
  const h = harness();
  const page = h.page("page"), other = h.page("other");
  h.handle("speech:start", { sender: page.webContents }, { endpointMs: 900 });
  h.handle("speech:start", { sender: {} });
  h.handle("speech:stop", { sender: other.webContents });
  h.handle("speech:finish", { sender: page.webContents });
  h.handle("speech:stop", { sender: page.webContents });
  h.handle("speech:stop", { sender: {} });
  assert.deepEqual(h.started.map(([win, options]) => [win.name, options]), [["page", { endpointMs: 900 }]]);
  assert.deepEqual(names(h.stopped), ["other", "page", null]);
  assert.deepEqual(names(h.finished), ["page"]);

  const elsewhere = harness({ appleSpeech: false });
  const win = elsewhere.page("page");
  elsewhere.handle("speech:start", { sender: win.webContents });
  elsewhere.handle("speech:stop", { sender: win.webContents });
  elsewhere.handle("speech:finish", { sender: win.webContents });
  assert.deepEqual(win.webContents.sent, [["speech:end", { code: 2, reason: "unsupported-platform" }]]);
  assert.deepEqual([elsewhere.started, elsewhere.stopped, elsewhere.finished], [[], [], []]);
});
