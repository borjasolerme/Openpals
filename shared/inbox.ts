/** Why a conversation is in the inbox. `waiting`: its bot rests on the person's approval, sign-in or answer. */
export type InboxReason = "question" | "waiting" | "mention" | "failed" | "signed-out" | "connection" | "usage-limit" | "place" | "message";

/** One conversation in the person's inbox: what its bot last said or asked there, and the message that says it. */
export interface InboxItem {
  id: string;
  at: number;
  reason: InboxReason;
  /** It rests on the person; the rest is only new. */
  needsYou: boolean;
  botId: string;
  botName: string;
  threadId: string;
  /** The group chat it was said in; absent in the bot's own chat. */
  roomName?: string;
  /** Absent when no message in the conversation says it. */
  messageId?: string;
  /** Absent when the reason says it all. */
  text?: string;
}

/** `GET /api/inbox` and the answer to `POST /api/inbox/<id>/done`. */
export interface InboxState {
  items: InboxItem[];
}
