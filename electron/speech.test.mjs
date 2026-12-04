import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ launches: [], onLaunch: null }));
vi.mock("electron", () => ({ app: { isPackaged: true, getPath: () => tmpdir() } }));
vi.mock("node:child_process", async (importOriginal) => ({
  ...await importOriginal(),
  spawn: (_file, args) => {
    const proc = new EventEmitter();
    const arg = flag => args[args.indexOf(flag) + 1];
    fixture.launches.push({ proc, args, output: arg("-o"), stop: arg("--stop-file"), finish: arg("--finish-file") });
    fixture.onLaunch();
    return proc;
  },
}));

Object.defineProperty(process, "resourcesPath", { configurable: true, value: "/synthetic-speech-resources" });
const { startSpeech, stopSpeech, finishSpeech } = await import("./speech.mjs");

const platform = process.platform;
const PAGE_GONE = ["did-navigate", "render-process-gone"];
const start = (target, options) => new Promise(resolve => {
  fixture.onLaunch = resolve;
  startSpeech(target, options);
});
const launch = async () => {
  const events = [];
  let destroyed = false;
  const contents = Object.assign(new EventEmitter(), { send: (channel, body) => events.push({ channel, body }) });
  const win = Object.assign(new EventEmitter(), { isDestroyed: () => destroyed });
  // Electron: a destroyed BrowserWindow throws "Object has been destroyed" when its webContents is read.
  Object.defineProperty(win, "webContents", { get: () => { if (destroyed) throw new TypeError("Object has been destroyed"); return contents; } });
  const close = () => { destroyed = true; win.emit("closed"); };
  await start(win);
  return { ...fixture.launches.at(-1), events, win, contents, close };
};
const pageListeners = session => PAGE_GONE.map(event => session.contents.listenerCount(event));
const emit = (session, line) => appendFileSync(session.output, `${JSON.stringify(line)}\n`);
/** Whether `session` is the one running: an unowned finish request reaches only that session's helper. */
const running = session => {
  rmSync(session.finish, { force: true });
  finishSpeech();
  const reached = existsSync(session.finish);
  rmSync(session.finish, { force: true });
  return reached;
};

beforeEach(() => {
  Object.defineProperty(process, "platform", { value: "darwin" });
});
afterEach(() => {
  stopSpeech();
  for (const session of fixture.launches) session.proc.emit("close", 0);
  fixture.launches.length = 0;
  Object.defineProperty(process, "platform", { value: platform });
});

describe.skipIf(platform === "win32")("native speech file transport", () => {
  it("assembles utterances before delivering them and keeps partials partial for calls", async () => {
    const session = await launch();
    emit(session, { text: "最初の文章。", partial: true, utteranceFinal: true, speechStart: 0 });
    emit(session, { text: "次の文章。", partial: true });
    emit(session, { text: "", partial: false });
    session.proc.emit("close", 0);
    expect(session.events).toEqual([
      { channel: "speech:transcript", body: expect.objectContaining({ text: "最初の文章。", partial: true }) },
      { channel: "speech:transcript", body: { text: "最初の文章。 次の文章。", partial: true } },
      { channel: "speech:transcript", body: { text: "最初の文章。 次の文章。", partial: false } },
      { channel: "speech:end", body: { code: 0, reason: "completed" } },
    ]);
    expect(existsSync(session.output)).toBe(false);
  });

  it("rejects results and close events from a stopped session", async () => {
    const session = await launch();
    stopSpeech();
    expect(existsSync(session.stop)).toBe(true);
    emit(session, { text: "停止後の認識結果", partial: false });
    session.proc.emit("close", 0);
    expect(session.events).toEqual([]);
  });

  it("isolates a replacement session even if the older helper flushes late", async () => {
    const first = await launch();
    const second = await launch();
    emit(first, { text: "古い認識結果", partial: false });
    first.proc.emit("close", 0);
    emit(second, { text: "新しい認識結果", partial: false });
    second.proc.emit("close", 0);
    expect(first.events).toEqual([]);
    expect(second.events[0].body.text).toBe("新しい認識結果");
  });

  it("keeps push-to-talk finish separate from cancellation", async () => {
    const session = await launch();
    finishSpeech();
    expect(existsSync(session.finish)).toBe(true);
    expect(existsSync(session.stop)).toBe(false);
    emit(session, { text: "確定結果", partial: false });
    session.proc.emit("close", 0);
    expect(session.events[0].body.text).toBe("確定結果");
  });

  it("a window's stop and finish reach the session that window started", async () => {
    const session = await launch();
    finishSpeech(session.win);
    expect(existsSync(session.finish)).toBe(true);
    stopSpeech(session.win);
    expect(existsSync(session.stop)).toBe(true);
    expect(running(session)).toBe(false);
  });
  it("another window's or no window's stop and finish leave a window's session alone", async () => {
    const session = await launch();
    const other = { isDestroyed: () => false, webContents: { send: () => {} } };
    stopSpeech(other); finishSpeech(other); stopSpeech(null); finishSpeech(null);
    expect(existsSync(session.stop)).toBe(false);
    expect(existsSync(session.finish)).toBe(false);
    expect(running(session)).toBe(true);
  });
  it("a window that closes stops the session it started, and an ended session lets go of its window", async () => {
    const session = await launch();
    expect(session.win.listenerCount("closed")).toBe(1);
    expect(pageListeners(session)).toEqual([1, 1]);
    session.close();
    expect(existsSync(session.stop)).toBe(true);
    expect(running(session)).toBe(false);
    expect(() => session.proc.emit("close", 0)).not.toThrow();
    expect(session.events).toEqual([]);
    expect(session.win.listenerCount("closed")).toBe(0);
    expect(pageListeners(session)).toEqual([0, 0]);
  });
  it("a window's page that reloads or navigates away stops the session it started; a route change inside the page does not", async () => {
    const session = await launch();
    session.contents.emit("did-navigate-in-page", {}, "http://127.0.0.1:8799/#/settings");
    expect(existsSync(session.stop)).toBe(false);
    expect(running(session)).toBe(true);
    session.contents.emit("did-navigate", {}, "http://127.0.0.1:8799/");
    expect(existsSync(session.stop)).toBe(true);
    expect(running(session)).toBe(false);
    session.proc.emit("close", 0);
    expect(session.events).toEqual([]);
    expect(session.win.listenerCount("closed")).toBe(0);
    expect(pageListeners(session)).toEqual([0, 0]);
  });
  it("a window's page whose renderer goes away stops the session it started", async () => {
    const session = await launch();
    session.contents.emit("render-process-gone", {}, { reason: "crashed" });
    expect(existsSync(session.stop)).toBe(true);
    expect(running(session)).toBe(false);
    session.proc.emit("close", 0);
    expect(session.win.listenerCount("closed")).toBe(0);
    expect(pageListeners(session)).toEqual([0, 0]);
  });
  it("a window's session that ends on its own lets go of the window and its page", async () => {
    const session = await launch();
    emit(session, { text: "done", partial: false });
    session.proc.emit("close", 0);
    expect(session.events.at(-1)).toEqual({ channel: "speech:end", body: { code: 0, reason: "completed" } });
    expect(session.win.listenerCount("closed")).toBe(0);
    expect(pageListeners(session)).toEqual([0, 0]);
  });
  it("a window or page that goes away after its session was replaced leaves the new session alone", async () => {
    const first = await launch();
    const second = await launch();
    first.proc.emit("close", 0);
    for (const event of PAGE_GONE) first.contents.emit(event, {});
    first.close();
    expect(existsSync(second.stop)).toBe(false);
    expect(running(second)).toBe(true);
  });
});
