import type { TurnOwner, TurnResources } from "../turn-resources.ts";

/** Longer than a model usually thinks between two calls to the same screen. */
export const IDLE_HANDOVER_MS = 60_000;

export const LENT_COMPUTER_PREFIX = "computer:lent:";

export const COMPUTER_HANDED_OVER =
  "Another conversation used this computer while this turn was not using it, so this call was NOT performed and the screen may have changed. "
  + "Take a fresh look at the window you need, then continue.";

export interface IdleHandoverDeps {
  resources: Pick<TurnResources, "blocker" | "owns" | "releaseOne">;
  active(owner: TurnOwner): boolean;
  idleMs?: number;
  now?: () => number;
}

/** Takes a resource from a turn that holds it but has stopped using it, once another turn asks for it. */
export class IdleHandover {
  private readonly deps: IdleHandoverDeps;
  private readonly lastUse = new Map<string, { generation: string; at: number }>();
  private readonly inUse = new Map<string, number>();
  private readonly handedOver = new Map<string, TurnOwner>();
  constructor(deps: IdleHandoverDeps) { this.deps = deps; }

  private now(): number { return (this.deps.now ?? Date.now)(); }

  used(resource: string, owner: TurnOwner): void {
    if (this.deps.resources.owns(resource, owner)) this.lastUse.set(resource, { generation: owner.generation, at: this.now() });
  }

  /** The turn keeps the resource while `work` runs, however long; its quiet time starts when the work ends. */
  async during<T>(resource: string, owner: TurnOwner, work: () => Promise<T>): Promise<T> {
    const key = `${resource}\n${owner.generation}`;
    this.inUse.set(key, (this.inUse.get(key) ?? 0) + 1);
    try { return await work(); } finally {
      const left = this.inUse.get(key)! - 1;
      if (left) this.inUse.set(key, left);
      else this.inUse.delete(key);
      this.used(resource, owner);
    }
  }

  releaseIfQuiet(resource: string, waiter: TurnOwner, working = false): void {
    const holder = this.deps.resources.blocker(resource, waiter);
    if (!holder) return;
    const seen = this.lastUse.get(resource);
    if (seen?.generation !== holder.generation) {
      this.lastUse.set(resource, { generation: holder.generation, at: this.now() });
      return;
    }
    if (working || this.inUse.has(`${resource}\n${holder.generation}`) || this.now() - seen.at < (this.deps.idleMs ?? IDLE_HANDOVER_MS)) return;
    this.deps.resources.releaseOne(resource, holder);
    for (const [generation, owner] of this.handedOver) if (!this.deps.active(owner)) this.handedOver.delete(generation);
    this.handedOver.set(holder.generation, holder);
  }

  /** True once after this turn lost the resource: its next call must look again before it acts. */
  lostIt(owner: TurnOwner): boolean {
    return this.handedOver.delete(owner.generation);
  }
}
