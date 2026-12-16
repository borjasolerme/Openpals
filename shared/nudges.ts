/** A reminder a bot gives on its own, drawn from its memory and recent conversations, or one its automation's script leaves. */
export interface Nudge {
  id: string;
  botId: string;
  threadId: string;
  /** One sentence, in the person's language. */
  text: string;
  /** The button's words, such as "Escribirle"; absent, the button opens the conversation. */
  action?: string;
  /** What the button sends the bot, as the person's message; absent, nothing is sent. */
  prompt?: string;
  /** When it reached the person. */
  deliveredAt: number;
}

/** `GET /api/nudges` and the `nudges` live frame: today's reminders that reached the person and are not done. */
export interface NudgesState {
  nudges: Nudge[];
  enabled: boolean;
  /** No reminder reaches the person before this time. */
  mutedUntil: number | null;
  /** Bots that give no reminders. */
  offBots: string[];
}

export type NudgeAction =
  | { action: "done" }
  | { action: "mute" }
  | { action: "bot"; botId: string; on: boolean };
