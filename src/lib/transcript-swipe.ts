/** Pulling the transcript sideways: one way peeks at every row's time, the other answers the row under the pointer. */
export type SwipeKind = "peek" | "reply";

export const SWIPE_SETTLE_MS = 435;
/** A wheel gesture has no "up": it is over once nothing arrives for this long. */
export const WHEEL_IDLE_MS = 90;

const DECIDE_AFTER = 6;
const PEEK_MAX = 82;
const REPLY_AT = 56;
const REPLY_MAX = 76;
const REPLY_CUE_FROM = 6;

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));

/** What a movement is, or "scroll" when it is not ours; null while it is too short to tell. `toPeek` is how far it went
 * towards the times. */
export function swipeKind(toPeek: number, down: number): SwipeKind | "scroll" | null {
  const across = Math.abs(toPeek);
  if (Math.max(across, Math.abs(down)) < DECIDE_AFTER) return null;
  if (across <= Math.abs(down)) return "scroll";
  return toPeek > 0 ? "peek" : "reply";
}

/** How far the rows move for a pull of `distance`, and how far along its cue is. */
export function swipePull(kind: SwipeKind, distance: number): { offset: number; progress: number } {
  if (kind === "peek") {
    const offset = clamp(distance, PEEK_MAX);
    return { offset, progress: offset / PEEK_MAX };
  }
  const offset = distance <= REPLY_AT ? clamp(distance, REPLY_AT) : Math.min(REPLY_MAX, REPLY_AT + Math.sqrt(distance - REPLY_AT) * 2);
  return { offset, progress: clamp((distance - REPLY_CUE_FROM) / (REPLY_AT - REPLY_CUE_FROM), 1) };
}

export const swipeReplies = (distance: number): boolean => distance >= REPLY_AT;

const MOMENTUM_SAMPLES = 4;

/** Whether the last wheel steps shrink at the steady rate of a trackpad coasting after the fingers left it. */
export function coasting(steps: readonly number[]): boolean {
  const last = steps.slice(-MOMENTUM_SAMPLES - 1).map(Math.abs);
  return last.length > MOMENTUM_SAMPLES && last.slice(1).every((step, index) => {
    const ratio = step / last[index]!;
    return ratio >= 0.89 && ratio <= 0.95;
  });
}
