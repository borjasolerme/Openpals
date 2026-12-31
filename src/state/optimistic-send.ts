// A send shows at once as an optimistic user message; the server's copy, which carries the same sendId, replaces it.
import { ApiError } from "./api";
import type { Action, Message } from "./store-types";

export const optimisticMessageId = (sendId: string): string => `optimistic-${sendId}`;

export function optimisticUserMessage(
  text: string,
  sendId: string,
  replyToId?: string,
  parentId?: string | null,
  channelMode?: "chat" | "goal",
): Message {
  return {
    id: optimisticMessageId(sendId),
    role: "user",
    kind: "text",
    text,
    at: Date.now(),
    parentId: parentId ?? null,
    replyToId,
    sendId,
    channelMode,
  };
}

/** Whether the server's copy of a send is in these messages. */
export function sendArrived(messages: readonly Message[] | undefined, sendId: string): boolean {
  return Boolean(messages?.some((message) => message.sendId === sendId && message.id !== optimisticMessageId(sendId)));
}

/** What the server's answer to a send changes here: its copy of the message, or the message waiting behind a turn. */
export function acceptedSendActions(
  body: { message?: Message; threadId?: unknown; queued?: unknown; queueId?: unknown; reason?: unknown } | null | undefined,
  sendId: string, text: string, opts: { reason?: boolean } = {},
): Action[] {
  if (!body || typeof body.threadId !== "string") return [];
  const { threadId, reason } = body;
  const actions: Action[] = body.message ? [{ type: "messageAdded", threadId, message: body.message }] : [];
  if (body.queued && typeof body.queueId === "string") {
    actions.push({ type: "optimisticMessageRemoved", threadId, sendId }, {
      type: "pendingQueued", threadId, queueId: body.queueId, text,
      ...(opts.reason && (reason === "capacity" || reason === "group-turn") ? { reason } : {}),
    });
  }
  return actions;
}

const LOST_SEND_RETRY_MS = [1_000, 3_000, 10_000, 30_000, 60_000, 120_000] as const;

/** Openpals never answered this send, however often it was asked: the message may go again under its own sendId. */
export class SendLostError extends Error {}

/** A proxy in front of a server that is down answers for it, without the server's own `error`. */
const answeredByServer = (error: ApiError): boolean => error.status < 502 || error.body?.error !== undefined;

const isLost = (error: unknown): boolean =>
  error instanceof ApiError ? !answeredByServer(error) : (error as { name?: unknown } | null)?.name !== "AbortError";

const sleeping = new Set<() => void>();

function untilNextTry(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const wake = () => {
      clearTimeout(timer);
      sleeping.delete(wake);
      resolve();
    };
    const timer = setTimeout(wake, ms);
    sleeping.add(wake);
  });
}

/** The server can be reached again: sends waiting for their next try go now. */
export function retryLostSends(): void {
  for (const wake of sleeping) wake();
}

interface Leaving {
  /** Lost once, or behind one that was: later sends wait for it. */
  held: boolean;
  end: Promise<SendLostError | null>;
}

const leavingByConversation = new Map<string, Leaving[]>();

/** A send whose answer was lost may still have reached the server. It is asked again with the same sendId, which the
 * server never delivers twice, until it answers, refuses, its copy arrives on the live stream, or about four minutes
 * pass, long enough to outlast a network switch or a locked phone. Messages written meanwhile in the same
 * conversation leave after it, in the order they were written. */
export async function sendReconciled<T>(
  post: () => Promise<T>,
  arrived: () => boolean,
  conversation: string,
  wait: (ms: number) => Promise<void> = untilNextTry,
): Promise<{ body: T } | { arrived: true }> {
  let end!: (lost: SendLostError | null) => void;
  const mine: Leaving = { held: false, end: new Promise((resolve) => { end = resolve; }) };
  const line = leavingByConversation.get(conversation) ?? [];
  leavingByConversation.set(conversation, line);
  const ahead = [...line];
  line.push(mine);
  let gaveUp: SendLostError | null = null;
  try {
    for (let attempt = 0; ; attempt++) {
      for (const earlier of ahead) {
        if (!earlier.held) continue;
        mine.held = true;
        gaveUp = await earlier.end;
        if (gaveUp) break;
      }
      if (mine.held && arrived()) {
        gaveUp = null;
        return { arrived: true };
      }
      if (gaveUp) throw gaveUp;
      try {
        return { body: await post() };
      } catch (error) {
        if (!isLost(error)) throw error;
        if (arrived()) return { arrived: true };
        mine.held = true;
        const delay = LOST_SEND_RETRY_MS[attempt];
        if (delay === undefined) throw gaveUp = new SendLostError(error instanceof Error ? error.message : String(error));
        await wait(delay);
      }
    }
  } finally {
    end(gaveUp);
    line.splice(line.indexOf(mine), 1);
    if (!line.length) leavingByConversation.delete(conversation);
  }
}
