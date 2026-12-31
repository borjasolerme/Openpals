import { afterEach, expect, it } from "vitest";

import { runControlOpenpals } from "../scripts/control-openpals.ts";
import { launchRestartableServer } from "./testing/restartable-server.ts";

afterEach(() => { delete process.env.FAKE_CLAUDE_MODE; });

it.each([
  { mode: "not-logged-in", kind: "sign_in", retryable: false },
  { mode: "oauth-expired-result", kind: "sign_in", retryable: false },
  { mode: "usage-limit", kind: "usage_limit", retryable: false },
  { mode: "error-result", kind: "unknown", retryable: true },
])("a turn that fails with $mode is stored as $kind", async ({ mode, kind, retryable }) => {
  process.env.FAKE_CLAUDE_MODE = mode;
  const server = await launchRestartableServer();
  try {
    const cli = (...args: string[]) => runControlOpenpals([...args, "--url", server.url]) as Promise<any>;
    const { bot } = await cli("new-bot", "--name", "Scout");
    await cli("send", "--bot", bot.id, "--task", bot.activeTaskId, "--text", "hello");
    const failed = async () => {
      const { messages } = await (await fetch(`${server.url}/api/threads/${bot.activeTaskId}/messages?limit=50`)).json() as { messages: { tool?: { name: string } }[] };
      return messages.findLast((message) => message.tool?.name.startsWith("error:"))?.tool;
    };
    await expect.poll(failed, { timeout: 30_000 }).toMatchObject({ ok: false, kind, retryable });
  } finally {
    await server.close();
  }
}, 90_000);
