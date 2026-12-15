import type { ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { createProposalAnswers, type ProposalAnswersDeps } from "./proposal-answers.ts";

function routineCard(routine: Record<string, unknown>) {
  return { id: "m1", card: { requestId: "r1", options: ["allow", "deny"], routineRequest: { operation: { action: "create", routine } } } };
}

function answer(message: ReturnType<typeof routineCard>) {
  const patchMessage = vi.fn();
  const resolve = vi.fn(() => ({ claimed: true as const, state: "applied" as const, action: "create" as const, resultId: "routine-1" }));
  const answers = createProposalAnswers({
    store: { messagesFor: () => [message], patchMessage },
    routineRequests: { resolve },
  } as unknown as ProposalAnswersDeps);
  const sent: { status?: number; body?: unknown } = {};
  const res = {
    hasHeader: () => false,
    writeHead: (status: number) => { sent.status = status; },
    end: (body: Buffer) => { sent.body = JSON.parse(body.toString()); },
  } as unknown as ServerResponse;
  answers.resolveAndSendRoutine(res, { botId: "b1", threadId: "t1", requestId: "r1", behavior: "allow" });
  return { sent, resolve, patchMessage };
}

describe("answering a routine card", () => {
  it("applies a bot's script once the person confirms it", () => {
    const { sent, resolve, patchMessage } = answer(routineCard({ name: "Watch CI", script: { code: "return {};", args: null } }));
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ requestId: "r1", behavior: "allow" }));
    expect(patchMessage).not.toHaveBeenCalled();
    expect(sent).toEqual({ status: 200, body: { ok: true, outcome: "allowed-once", routineAction: "create", resultId: "routine-1" } });
  });

  it("expires a card without a script instead of applying it", () => {
    const { sent, resolve, patchMessage } = answer(routineCard({ name: "Daily news" }));
    expect(resolve).not.toHaveBeenCalled();
    expect(patchMessage).toHaveBeenCalledWith("t1", "m1", expect.objectContaining({ card: expect.objectContaining({ expired: true }) }));
    expect(sent.status).toBe(410);
  });
});
