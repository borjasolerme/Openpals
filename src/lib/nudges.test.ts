import { describe, expect, it } from "vitest";

import { waitingRows } from "./nudges";

const bot = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, color: "silver" as const, threadId: `${id}-main`, ...extra });

describe("what waits on the person in For today", () => {
  it("lists questions, sign-ins and chats resting on the person once per conversation, newest item first", () => {
    const rows = waitingRows([
      { kind: "question", id: "q1", at: 10, botId: "chief", threadId: "t-1", text: "Which account?" },
      { kind: "signed-out", id: "s1", at: 20, instanceId: "claude", botIds: ["dev"], threadId: "t-2" },
      { kind: "question", id: "q0", at: 5, botId: "chief", threadId: "t-1", text: "older" },
    ], [
      bot("chief", { activity: "waiting-on-you", tasks: [{ threadId: "t-1", title: "Stripe", createdAt: 0, activity: "waiting-on-you" }] }),
      bot("sales", { tasks: [{ threadId: "t-3", title: "Verify Filmia in Stripe", createdAt: 0, activity: "waiting-on-you" }, { threadId: "t-4", title: "Old", createdAt: 0, activity: "waiting-on-you", archivedAt: 1 }] }),
    ] as never);
    expect(rows).toEqual([
      { botId: "dev", threadId: "t-2", at: 20, kind: "signed-out" },
      { botId: "chief", threadId: "t-1", at: 10, text: "Which account?", kind: "reply" },
      { botId: "chief", threadId: "chief-main", at: 0, kind: "reply" },
      { botId: "sales", threadId: "t-3", at: 0, text: "Verify Filmia in Stripe", kind: "reply" },
    ]);
  });
});
