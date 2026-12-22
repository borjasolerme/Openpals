// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { InboxItem } from "../../shared/inbox";

const inbox = vi.hoisted(() => ({ items: null as InboxItem[] | null }));
vi.mock("@/lib/inbox", async (original) => ({ ...await original<typeof import("@/lib/inbox")>(), useInbox: () => ({ items: inbox.items, error: "" }) }));
vi.mock("@/state/store-select", () => ({ useStoreSelector: () => [] }));
const { InboxTray } = await import("./InboxTray");

const item = (over: Partial<InboxItem>): InboxItem => ({ id: "i", at: 1, reason: "question", needsYou: true, botId: "marta", botName: "Marta", threadId: "t1", messageId: "m1", text: "**Shall I** book it?", ...over });

it("sends the tray what waits, then what is new, and nothing before the inbox is known", async () => {
  const show = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(InboxTray, { show })));
  expect(show).not.toHaveBeenCalled();
  inbox.items = [item({}), item({ id: "n", needsYou: false, botName: "Leo", roomName: "Web team", threadId: "room", text: "Published" })];
  await act(async () => root.render(createElement(InboxTray, { show })));
  expect(show).toHaveBeenLastCalledWith({
    sections: [
      { title: "Waiting for you", rows: [{ label: "Marta: Shall I book it?", botId: "marta", threadId: "t1", messageId: "m1" }] },
      { title: "New", rows: [{ label: "Leo · Web team: Published", botId: "marta", threadId: "room", messageId: "m1" }] },
    ],
    tooltip: "Openpals: Inbox, 1 waiting for you", empty: "Nothing waiting for you.", open: "Open Openpals",
  });
  await act(async () => root.unmount());
});
