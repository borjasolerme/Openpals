import assert from "node:assert/strict";
import { test } from "node:test";
import { createInboxTray, inboxMenu } from "./inbox-tray.mjs";

const row = (over = {}) => ({ label: "Marta: Shall I book it?", botId: "marta", threadId: "t1", messageId: "m1", ...over });
const inbox = (rows, over = {}) => ({ sections: [{ title: "Waiting for you", rows }], empty: "Nothing waiting for you.", open: "Open Openpals", tooltip: "Openpals", ...over });

function harness() {
  const calls = { opened: [], app: 0, quit: 0 };
  const icon = { menu: null, tip: "", destroyed: false, menus: 0 };
  class Tray {
    on(name, handler) { icon[name] = handler; }
    setToolTip(tip) { icon.tip = tip; }
    setContextMenu(menu) { icon.menu = menu; icon.menus += 1; }
    isDestroyed() { return icon.destroyed; }
    destroy() { icon.destroyed = true; }
  }
  const tray = createInboxTray({
    Tray, Menu: { buildFromTemplate: (template) => template }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, iconPath: "icon.png",
    onOpenThread: (target, origin) => calls.opened.push([target, origin]), onOpenApp: () => { calls.app += 1; }, onQuit: () => { calls.quit += 1; },
  });
  const labels = () => icon.menu.map((item) => item.label ?? "—");
  return { tray, icon, calls, labels };
}

test("the tray menu lists the inbox and opens the chosen message on the server that showed it", () => {
  const { tray, icon, calls, labels } = harness();
  assert.deepEqual(labels(), ["Open Openpals", "Quit Openpals"], "before the page has answered");
  tray.show(inbox([row()]), "https://mini.example");
  assert.deepEqual(labels(), ["Waiting for you", "Marta: Shall I book it?", "—", "Open Openpals", "Quit Openpals"]);
  icon.menu[1].click();
  assert.deepEqual(calls.opened, [[{ botId: "marta", threadId: "t1", messageId: "m1" }, "https://mini.example"]]);
});

test("an empty inbox says so, and the same inbox does not redraw an open menu", () => {
  const { tray, icon, labels } = harness();
  tray.show(inbox([]));
  assert.deepEqual(labels(), ["Nothing waiting for you.", "—", "Open Openpals", "Quit Openpals"]);
  const drawn = icon.menus;
  tray.show(inbox([]));
  assert.equal(icon.menus, drawn);
});

test("what a page sends is checked: bad rows drop, long and '&' labels are made safe, and the list has an end", () => {
  assert.equal(inboxMenu(null), null);
  assert.equal(inboxMenu({ sections: "x", open: "Open" }), null);
  const { sections } = inboxMenu(inbox([row({ threadId: "" }), row({ label: 7 }), row({ label: `Q&A\n${"x".repeat(200)}`, messageId: 3 }), ...Array.from({ length: 40 }, () => row())]));
  assert.equal(sections[0].rows.length, 12);
  assert.match(sections[0].rows[0].label, /^Q&&A x+…$/);
  assert.deepEqual(sections[0].rows[0].target, { botId: "marta", threadId: "t1" });
});
