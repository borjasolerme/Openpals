/** What bots look at: the pointer anywhere in the window, or the field being typed in, and straight ahead once it rests. */

type Point = { x: number; y: number };
type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** Which way a bot looks, right and down positive; never longer than one. */
export type Look = Point;

export interface Looker {
  element: Element;
  /** Draws the eyes looking this way. */
  look(at: Look): void;
  /** The pointer has just come over the bot. */
  greet(): void;
}

const AHEAD: Look = { x: 0, y: 0 };
const FULL_LOOK_PX = 240;
const STRONGEST_LOOK = 0.75;
const TYPING_LOOK = 0.5;
const POINTER_RESTS_MS = 2500;
const TYPING_RESTS_MS = 1200;
const GREET_AGAIN_MS = 1500;
const KEPT_PER_FRAME = 0.86;
const FRAME_MS = 1000 / 60;
const SETTLED = 0.004;

export function lookTowards(box: Box, point: Point): Look {
  const dx = point.x - (box.left + box.width / 2);
  const dy = point.y - (box.top + box.height / 2);
  const distance = Math.hypot(dx, dy);
  if (distance <= 4) return AHEAD;
  const near = Math.min(1, distance / FULL_LOOK_PX);
  const strength = STRONGEST_LOOK * near * (2 - near);
  return { x: (dx / distance) * strength, y: (dy / distance) * strength };
}

export function lookAtTyping(box: Box, field: Box): Look {
  const { x } = lookTowards(box, { x: field.left + field.width * 0.3, y: field.top + field.height / 2 });
  return { x: (x < 0 ? -1 : 1) * Math.max(Math.abs(x), TYPING_LOOK), y: 0.2 };
}

/** One step of the glide from where the eyes are to where they are going. */
export function easeLook(from: Look, to: Look, elapsedMs: number): Look {
  const share = 1 - KEPT_PER_FRAME ** (elapsedMs / FRAME_MS);
  const step = (a: number, b: number) => (Math.abs(b - a) < SETTLED ? b : a + (b - a) * share);
  return { x: step(from.x, to.x), y: step(from.y, to.y) };
}

const within = (box: Box, { x, y }: Point) =>
  x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;

const TYPED_IN = "textarea, input, [contenteditable]";

export interface GazeTracker {
  add(looker: Looker): () => void;
}

export function createGazeTracker(view: Window): GazeTracker {
  const eyes = new Map<Looker, { at: Look; over: boolean; greetedAt: number }>();
  let pointer: (Point & { movedAt: number }) | null = null;
  let typing: { field: Element; typedAt: number } | null = null;
  let frame: number | null = null;
  let rest: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  const now = () => view.performance.now();

  const schedule = () => {
    if (frame !== null || eyes.size === 0) return;
    last = now();
    frame = view.requestAnimationFrame(draw);
  };

  const wakeWhenItRests = () => {
    if (rest !== null) clearTimeout(rest);
    const ends = [pointer && pointer.movedAt + POINTER_RESTS_MS, typing && typing.typedAt + TYPING_RESTS_MS]
      .filter((end) => end !== null && end > now()) as number[];
    rest = ends.length === 0 ? null : setTimeout(() => { rest = null; schedule(); wakeWhenItRests(); }, Math.min(...ends) - now() + 1);
  };

  const draw = () => {
    frame = null;
    const at = now();
    const elapsed = Math.max(1, Math.min(at - last, 100));
    last = at;
    const field = typing && at - typing.typedAt < TYPING_RESTS_MS ? typing.field.getBoundingClientRect() : null;
    const seen = pointer && at - pointer.movedAt < POINTER_RESTS_MS ? pointer : null;
    const boxes = [...eyes].map(([looker, eye]) => ({ looker, eye, box: looker.element.getBoundingClientRect() }));
    let moving = false;
    for (const { looker, eye, box } of boxes) {
      const shown = box.width > 0 && box.top < view.innerHeight && box.top + box.height > 0 && box.left < view.innerWidth && box.left + box.width > 0;
      const to = !shown ? AHEAD : field ? lookAtTyping(box, field) : seen ? lookTowards(box, seen) : AHEAD;
      const next = shown ? easeLook(eye.at, to, elapsed) : to;
      if (next.x !== eye.at.x || next.y !== eye.at.y) {
        eye.at = next;
        looker.look(next);
      }
      if (next.x !== to.x || next.y !== to.y) moving = true;
      const over = shown && pointer !== null && within(box, pointer);
      if (over && !eye.over && at - eye.greetedAt > GREET_AGAIN_MS) {
        eye.greetedAt = at;
        looker.greet();
      }
      eye.over = over;
    }
    if (moving) {
      frame = view.requestAnimationFrame(draw);
    }
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    pointer = { x: event.clientX, y: event.clientY, movedAt: now() };
    schedule();
    wakeWhenItRests();
  };
  const onGone = () => {
    pointer = null;
    schedule();
  };
  const onInput = (event: Event) => {
    const field = event.target instanceof Element ? event.target.closest(TYPED_IN) : null;
    if (!field) return;
    typing = { field, typedAt: now() };
    schedule();
    wakeWhenItRests();
  };

  const listen = () => {
    view.addEventListener("pointermove", onMove, { passive: true });
    view.addEventListener("blur", onGone);
    view.addEventListener("input", onInput, true);
    view.document.documentElement.addEventListener("pointerleave", onGone);
  };
  const stop = () => {
    view.removeEventListener("pointermove", onMove);
    view.removeEventListener("blur", onGone);
    view.removeEventListener("input", onInput, true);
    view.document.documentElement.removeEventListener("pointerleave", onGone);
    if (frame !== null) view.cancelAnimationFrame(frame);
    if (rest !== null) clearTimeout(rest);
    frame = null;
    rest = null;
    pointer = null;
    typing = null;
  };

  return {
    add(looker) {
      if (eyes.size === 0) listen();
      eyes.set(looker, { at: AHEAD, over: false, greetedAt: -Infinity });
      return () => {
        if (eyes.delete(looker) && eyes.size === 0) stop();
      };
    },
  };
}

let shared: GazeTracker | undefined;

export function mascotGaze(): GazeTracker {
  shared ??= createGazeTracker(window);
  return shared;
}
