/** The notification wire shape: what the harness decides is worth
 * interrupting someone for, emitted as the `notify` live frame. */
export type NotifyKind =
  | "approval"
  | "question"
  | "done"
  | "routine-failed"
  | "routine-deferred"
  | "turn-failed"
  /** A run failed, stalled or could not start: the person is the one who
   * has to look. */
  | "incident"
  /** A bot asked the person to sign in to a website themselves
   * (request_sign_in): it waits on their hands, at the place it works. */
  | "sign-in"
  /** A bot asked the person for a password or key on a secure card (request_credential): its work rests on them until
   * they save it or say no. */
  | "secret"
  /** A delegated room request settled and the coordinator auto-resumed with
   * the results; both are internal, so without this the parent conversation
   * sits silent until the resume's first token. */
  | "delegation-settled"
  /** A bot's settled room reply tagged the person (`@you` or their profile name). Rooms only. */
  | "mention"
  /** The workspace crossed its monthly spend warning or reached its cap.
   * Sent to admins only, at most once per month for each. */
  | "spend"
  /** A wait a bot set up (wait_until) fired: what it was waiting for happened. */
  | "wait"
  /** Something Openpals changed on its own that the person hears about
   * once: a tool turned off for the bots it doesn't start for. */
  | "notice"
  /** The weekly review left automation ideas waiting for a yes or a no. */
  | "ideas"
  /** A reminder an automation's script left in the bot's chat. */
  | "nudge";

export interface Notification {
  kind: NotifyKind;
  botId: string;
  botName: string;
  threadId: string;
  title: string;
  body: string;
  /** The bot's stored profile image, when it has one; clients show it as
   * the OS notification's icon so every banner carries its bot's face. */
  avatarUrl?: string;
  /** The room this came out of, when the bot was speaking in one. Routing
   * already works off `threadId` alone; this is what lets a client say which
   * room, and stack a room's banners together instead of under the bot. */
  groupId?: string;
}

/** A `Notification` as the feed stores it: the live `notify` frame and `GET /api/notifications` carry the same entry. */
export interface NotificationLogEntry extends Notification {
  id: string;
  at: number;
  read: boolean;
  /** The message it quotes, when the conversation holds it. */
  messageId?: string;
}
