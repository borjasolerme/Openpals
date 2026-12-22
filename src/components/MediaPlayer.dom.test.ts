// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/store", () => ({ api: vi.fn(), ApiError: class ApiError extends Error {}, useStore: () => ({ state: {}, dispatch: vi.fn() }) }));
import { AudioPlayer, VideoPlayer } from "./MediaPlayer";
import { playTime } from "@/lib/play-time";

let root: Root;
let host: HTMLDivElement;
let frames: FrameRequestCallback[];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { value: false, configurable: true });
    this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { value: true, configurable: true });
    this.dispatchEvent(new Event("pause"));
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (label: string, from: ParentNode = host) => from.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const loaded = (audio: HTMLAudioElement, duration: number) => act(() => {
  Object.defineProperty(audio, "duration", { value: duration });
  audio.dispatchEvent(new Event("loadedmetadata"));
});
const at = (audio: HTMLAudioElement, seconds: number) => Object.defineProperty(audio, "currentTime", { value: seconds, configurable: true, writable: true });

describe("times", () => {
  it("reads as minutes and seconds, with hours only when there are some", () => {
    expect([0, 4.9, 65, 3600, 3725, Number.NaN].map(playTime)).toEqual(["0:00", "0:04", "1:05", "1:00:00", "1:02:05", "0:00"]);
    expect(playTime(null)).toBe("--:--");
  });
});

describe("the audio player", () => {
  it("moves the scrubber and the clock on each frame", () => {
    act(() => root.render(createElement(AudioPlayer, { src: "blob:a", name: "song.mp3" })));
    const audio = host.querySelector("audio")!;
    loaded(audio, 120);
    act(() => button("Play song.mp3").click());
    expect(button("Pause")).not.toBeNull();
    at(audio, 30);
    frames.splice(0).forEach((frame) => frame(0));
    const scrubber = host.querySelector<HTMLInputElement>("input")!;
    expect(scrubber.value).toBe("30");
    expect(scrubber.style.getPropertyValue("--played")).toBe("25%");
    expect(scrubber.getAttribute("aria-valuetext")).toBe("0:30 / 2:00");
    expect(host.textContent).toContain("0:30");
  });

  it("goes through the speeds and keeps the chosen one", () => {
    act(() => root.render(createElement(AudioPlayer, { src: "blob:a", name: "a" })));
    const audio = host.querySelector("audio")!;
    act(() => button("Playback speed: 1×").click());
    expect(audio.playbackRate).toBe(1.5);
    act(() => button("Playback speed: 1.5×").click());
    expect(audio.playbackRate).toBe(2);
    act(() => button("Playback speed: 2×").click());
    expect(audio.playbackRate).toBe(1);
  });

  it("fetches a sound on the first press and then plays it", () => {
    const onLoad = vi.fn();
    act(() => root.render(createElement(AudioPlayer, { src: null, name: "a", onLoad })));
    expect(host.querySelector("audio")).toBeNull();
    act(() => button("Play a").click());
    expect(onLoad).toHaveBeenCalledOnce();
    act(() => root.render(createElement(AudioPlayer, { src: "blob:a", name: "a", onLoad })));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
  });

  it("pauses the one that was playing", () => {
    act(() => root.render(createElement("div", null, createElement(AudioPlayer, { src: "blob:a", name: "a" }), createElement(AudioPlayer, { src: "blob:b", name: "b" }))));
    act(() => button("Play a").click());
    act(() => button("Play b").click());
    expect(button("Play a")).not.toBeNull();
    expect(button("Play b")).toBeNull();
    expect(host.querySelectorAll('button[aria-label="Pause"]')).toHaveLength(1);
  });

  it("moves five seconds with the arrow keys", () => {
    act(() => root.render(createElement(AudioPlayer, { src: "blob:a", name: "a", knownDuration: 60 })));
    const audio = host.querySelector("audio")!;
    at(audio, 10);
    act(() => { host.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    expect(audio.currentTime).toBe(15);
  });
});

describe("in the file viewer", () => {
  it("offers finer audio speeds", () => {
    act(() => root.render(createElement(AudioPlayer, { src: "blob:a", name: "a", viewer: true })));
    const audio = host.querySelector("audio")!;
    loaded(audio, 60);
    const speed = () => [...host.querySelectorAll("button")].find((each) => each.textContent?.endsWith("×"))!;
    const seen = [1, 2, 3, 4].map(() => { act(() => speed().click()); return audio.playbackRate; });
    expect(seen).toEqual([1.25, 1.5, 2, 1]);
  });

  it("counts down what is left of a video", () => {
    act(() => root.render(createElement(VideoPlayer, { src: "blob:v", name: "v" } as Parameters<typeof VideoPlayer>[0])));
    const video = host.querySelector("video")!;
    loaded(video as unknown as HTMLAudioElement, 100);
    expect(host.textContent).toContain("1:40");
    act(() => { at(video as unknown as HTMLAudioElement, 30); video.dispatchEvent(new Event("timeupdate")); video.dispatchEvent(new Event("seeked")); frames.splice(0).forEach((frame) => frame(0)); });
    expect(host.textContent).toContain("1:10");
  });
});
