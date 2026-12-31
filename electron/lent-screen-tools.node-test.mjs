import assert from "node:assert/strict";
import test from "node:test";
import { lentScreenArguments } from "./lent-screen-tools.mjs";

const window = { pid: 501, window_id: 77 };

test("a tool that only looks leaves out what a lent screen does not list, and never passes it on", () => {
  assert.deepEqual(lentScreenArguments("get_window_state", { ...window, include_accessibility_tree: "false", since: "x", tree_format: "text" }), { arguments: window });
  assert.deepEqual(lentScreenArguments("list_windows", { app: "Safari", on_screen_only: true }), { arguments: { on_screen_only: true } });
  assert.match(lentScreenArguments("get_window_state", { ...window, capture_mode: "file" }).error, /use one of ax, vision$/);
});

test("a tool that acts still refuses anything a lent screen does not list", () => {
  assert.match(lentScreenArguments("click", { ...window, x: 1, y: 1, path: "/etc" }).error, /path is not allowed on a lent screen/);
  assert.match(lentScreenArguments("launch_app", { name: "Safari", args: ["--x"] }).error, /args is not allowed/);
  assert.match(lentScreenArguments("launch_app", { name: "Finder", urls: ["file:///etc"] }).error, /only web addresses \(http or https\)/);
});
