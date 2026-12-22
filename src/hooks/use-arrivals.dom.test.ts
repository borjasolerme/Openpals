// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Message } from "@/state/store-types";
import { useArrivals } from "./use-arrivals";

let root: Root;
let arrived: string[] = [];
const said = (id: string, sendId?: string): Message => ({ id, role: sendId ? "user" : "bot", kind: "text", at: 1, text: id, sendId });
function Probe({ conversation, messages }: { conversation: string; messages: Message[] }) {
  arrived = [...useArrivals(conversation, messages)];
  return null;
}
const draw = (conversation: string, messages: Message[]) => act(async () => root.render(createElement(Probe, { conversation, messages })));

beforeEach(() => { root = createRoot(document.createElement("div")); });
afterEach(async () => { await act(async () => root.unmount()); });

it("knows the messages that arrive at the end from the history around them", async () => {
  await draw("t1", [said("b1")]);
  expect(arrived).toEqual([]);
  await draw("t1", [said("b0"), said("b1")]);
  expect(arrived).toEqual([]);
  await draw("t1", [said("b0"), said("b1"), said("b2")]);
  expect(arrived).toEqual(["b2"]);
});

it("plays a sent message in once, not again when the server's copy takes its place", async () => {
  await draw("t1", []);
  await draw("t1", [said("optimistic-s1", "s1")]);
  expect(arrived).toEqual(["s1"]);
  await draw("t1", [said("m1", "s1")]);
  expect(arrived).toEqual(["s1"]);
});

it("does not play in history loading into an empty view, a long catch-up, or another conversation", async () => {
  await draw("t1", []);
  await draw("t1", [said("b1"), said("b2")]);
  expect(arrived).toEqual([]);
  await draw("t1", ["b1", "b2", "b3", "b4", "b5", "b6", "b7"].map((id) => said(id)));
  expect(arrived).toEqual([]);
  await draw("t2", [said("c1")]);
  expect(arrived).toEqual([]);
});
