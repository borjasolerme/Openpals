import { describe, expect, it } from "vitest";

import { TurnResources, type TurnOwner } from "../turn-resources.ts";
import { IdleHandover } from "./idle-handover.ts";

const A: TurnOwner = { threadId: "a", generation: "g-a" }, B: TurnOwner = { threadId: "b", generation: "g-b" };
const MAC = "computer:lent:mac";

function setup() {
  const resources = new TurnResources(), clock = { at: 0 };
  const idle = new IdleHandover({ resources, active: () => true, idleMs: 60_000, now: () => clock.at });
  const ask = (owner: TurnOwner) => { idle.releaseIfQuiet(MAC, owner); return resources.claim(MAC, owner); };
  return { resources, clock, idle, ask };
}

describe("a computer whose holder went quiet", () => {
  it("goes to a turn that asks for it, and the first holder hears so once when it comes back", async () => {
    const { clock, idle, ask } = setup();
    expect(ask(A)).toBe(true);
    await idle.during(MAC, A, async () => {});
    clock.at = 59_000;
    expect(ask(B), "still within a thinking pause").toBe(false);
    clock.at = 60_000;
    expect(ask(B)).toBe(true);
    await idle.during(MAC, B, async () => {});
    expect(ask(A)).toBe(false);
    clock.at = 120_000;
    expect(ask(A)).toBe(true);
    expect(idle.lostIt(A)).toBe(true);
    expect(idle.lostIt(A)).toBe(false);
  });

  it("stays with a holder whose call is still running, and counts its quiet time from the end of that call", async () => {
    const { clock, idle, ask } = setup();
    ask(A);
    let finish!: () => void;
    const call = idle.during(MAC, A, () => new Promise<void>((resolve) => { finish = resolve; }));
    ask(B);
    clock.at = 600_000;
    expect(ask(B)).toBe(false);
    finish();
    await call;
    clock.at = 659_000;
    expect(ask(B)).toBe(false);
    clock.at = 660_000;
    expect(ask(B)).toBe(true);
  });

  it("does not count a waiting turn's own calls as the holder's", async () => {
    const { clock, idle, ask } = setup();
    ask(A);
    await idle.during(MAC, A, async () => {});
    for (clock.at = 0; clock.at < 60_000; clock.at += 10_000) {
      await idle.during(MAC, B, async () => { expect(ask(B)).toBe(false); });
    }
    expect(ask(B)).toBe(true);
  });

  it("is kept while nobody else asks for it", async () => {
    const { resources, clock, idle, ask } = setup();
    ask(A);
    await idle.during(MAC, A, async () => {});
    clock.at = 3_600_000;
    expect(ask(A)).toBe(true);
    expect(resources.owns(MAC, A)).toBe(true);
    expect(idle.lostIt(A)).toBe(false);
  });
});
