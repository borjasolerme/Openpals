import { availableMemory, boxMemory, type BoxMemory } from "../box-memory.ts";

export interface SessionIdlePolicy {
  idleMs: number;
  minimumMs: number;
}

const DEFAULT_IDLE_MS = 10 * 60_000;
/** One warm engine and its MCP servers take 250 to 450 MB: on a box this small an idle one is soon given back, and the
 * next turn resumes its session by id. */
const SMALL_BOX_BYTES = 1.5 * 1024 ** 3;
export const SMALL_BOX_IDLE_MS = 150_000;
const MINIMUM_IDLE_MS = 10_000;
/** setTimeout treats anything above 2^31-1 ms as 1 ms. */
const MAX_TIMER_MS = 2_147_483_647;

function usableMilliseconds(raw: string | undefined): number | null {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 && value <= MAX_TIMER_MS ? value : null;
}

/** Per-harness names (OPENPALS_CLAUDE_SESSION_IDLE_*, OPENPALS_ACP_SESSION_IDLE_*) win over OPENPALS_SESSION_IDLE_MS /
 *  OPENPALS_SESSION_IDLE_MIN_MS, which win over the box's default; the floor is the greater of ten seconds and any configured
 *  minimum. */
export function sessionIdlePolicy(
  driverPrefix: string,
  env: Record<string, string | undefined> = process.env,
  boxBytes: number = boxMemory().bytes,
): SessionIdlePolicy {
  const minimumMs = Math.max(
    MINIMUM_IDLE_MS,
    usableMilliseconds(
      env[`OPENPALS_${driverPrefix}_SESSION_IDLE_MIN_MS`] ?? env.OPENPALS_SESSION_IDLE_MIN_MS,
    ) ?? 0,
  );
  const configured =
    usableMilliseconds(
      env[`OPENPALS_${driverPrefix}_SESSION_IDLE_MS`] ?? env.OPENPALS_SESSION_IDLE_MS,
    ) ?? (boxBytes <= SMALL_BOX_BYTES ? SMALL_BOX_IDLE_MS : DEFAULT_IDLE_MS);
  return { idleMs: Math.max(minimumMs, configured), minimumMs };
}

/** On a small box with less than half of it free, a second idle engine would leave no room for a turn's own engine. */
export function idleEnginesAllowed(box: Pick<BoxMemory, "bytes">, availableBytes: number): number {
  return box.bytes <= SMALL_BOX_BYTES && availableBytes < box.bytes / 2 ? 1 : Infinity;
}

export interface WarmEngine {
  /** Still idle and free to close: no turn running, no hold keeping it up. */
  idle: () => boolean;
  close: () => void;
}

/** Idle engines of every driver, the longest idle first. */
const warmEngines = new Map<string, WarmEngine>();

/** An engine went idle: when the box allows fewer idle engines than are up, the ones idle longest close now. */
export function keepWarm(key: string, engine: WarmEngine, box: Pick<BoxMemory, "bytes"> = boxMemory(),
  available: () => number = availableMemory): void {
  if (box.bytes > SMALL_BOX_BYTES) return;
  warmEngines.delete(key);
  warmEngines.set(key, engine);
  for (const [other, warm] of warmEngines) if (other !== key && !warm.idle()) warmEngines.delete(other);
  const extra = warmEngines.size - idleEnginesAllowed(box, available());
  if (extra <= 0) return;
  for (const [other, warm] of [...warmEngines].slice(0, extra)) {
    warmEngines.delete(other);
    warm.close();
  }
}

/** Closes an idle engine after `ms`, or sooner on a small box once another engine goes idle after it. */
export function armIdleClose(key: string, ms: number, engine: WarmEngine): ReturnType<typeof setTimeout> {
  // No longer idle (a turn took it again): its driver arms it again when it next goes idle.
  const timer = setTimeout(() => { if (engine.idle()) engine.close(); }, ms);
  timer.unref?.();
  keepWarm(key, engine);
  return timer;
}

export function stopIdleClose(key: string, timer: ReturnType<typeof setTimeout> | null): void {
  if (timer) clearTimeout(timer);
  warmEngines.delete(key);
}

export function warmEngineKeys(): string[] {
  return [...warmEngines.keys()];
}

