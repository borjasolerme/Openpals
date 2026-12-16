import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atClock, createNudges, quietAt, readNudgeReply, tomorrowMorning, type NudgesDeps } from "./nudges.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const MORNING = new Date(2026, 11, 15, 9, 0, 0).getTime();

const nudge = (text: string, time = "09:30") => ({ text, action: "Escribirle", prompt: "Escribe a Marc por mí", time, evidence: "Dijo: le escribo a Marc esta semana" });

function setup(replies: string[], overrides: Partial<NudgesDeps> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "openpals-nudges-"));
  dirs.push(dir);
  const clock = { now: MORNING };
  const deliver = vi.fn();
  const generateText = vi.fn(async () => replies.shift() ?? '{"nudges":[]}');
  const nudges = createNudges({
    file: join(dir, "nudges.json"),
    now: () => clock.now,
    enabled: () => true,
    bots: () => [{ id: "b1", name: "Mia", threadId: "t1" }, { id: "b2", name: "Leo", threadId: "t2" }],
    memory: () => "- Marc: inversor, quiere novedades",
    conversation: () => ["2026-12-14T10:00 Person: le escribo a Marc esta semana"],
    engine: () => ({ via: "engine", generateText }),
    busy: () => false,
    deliver,
    changed: () => {},
    timeZone: () => "UTC",
    ...overrides,
  });
  return { clock, nudges, deliver, generateText };
}

describe("clock helpers", () => {
  it("knows quiet hours, clock times and tomorrow morning", () => {
    expect(quietAt(new Date(2026, 11, 15, 7, 59).getTime())).toBe(true);
    expect(quietAt(MORNING)).toBe(false);
    expect(quietAt(new Date(2026, 11, 15, 21, 0).getTime())).toBe(true);
    expect(new Date(atClock(MORNING, "14:05")).getHours()).toBe(14);
    expect(new Date(tomorrowMorning(MORNING)).getDate()).toBe(16);
  });

  it("reads only well-formed replies", () => {
    expect(readNudgeReply(JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.")] }))).toHaveLength(1);
    expect(readNudgeReply(JSON.stringify({ nudges: [{ ...nudge("Dijiste que escribirías a Marc."), time: "25:00" }] }))).toEqual([]);
    expect(readNudgeReply("nothing")).toEqual([]);
  });
});

describe("planning and delivery", () => {
  it("plans once a day and delivers each reminder at its time", async () => {
    const { nudges, clock, deliver, generateText } = setup([JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.")] })]);
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(2);
    expect(deliver).not.toHaveBeenCalled();
    clock.now = atClock(MORNING, "09:31");
    await nudges.tick();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0]![0]).toMatchObject({ botId: "b1", threadId: "t1", action: "Escribirle", prompt: "Escribe a Marc por mí" });
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(2);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(nudges.state().nudges).toHaveLength(1);
  });

  it("delivers at most three a day", async () => {
    const many = JSON.stringify({ nudges: [nudge("Primero de hoy para ti.", "09:00"), nudge("Segundo de hoy para ti.", "09:00")] });
    const { nudges, deliver } = setup([many, JSON.stringify({ nudges: [nudge("Tercero de hoy para ti.", "09:00"), nudge("Cuarto de hoy para ti.", "09:00")] })]);
    await nudges.tick();
    expect(deliver).toHaveBeenCalledTimes(3);
  });

  it("asks a bot that was busy at the morning plan once it is free, and asks each bot once a day", async () => {
    const busy = new Set(["b2"]);
    const { nudges, generateText } = setup([], { busy: (botId) => busy.has(botId) });
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(1);
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(1);
    busy.clear();
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(2);
    await nudges.tick();
    expect(generateText).toHaveBeenCalledTimes(2);
  });

  it("asked by hand, shows what it finds at once, even later in the day's plan or while muted", async () => {
    const { nudges, deliver } = setup([JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.", "17:00")] })]);
    nudges.mute();
    await nudges.planNow();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(nudges.state().nudges).toHaveLength(1);
  });

  it("shows a script's reminder at once with no AI, once a day, without using the bots' own few, and silently at night", async () => {
    const { nudges, deliver, generateText, clock } = setup([]);
    const bot = { id: "b1", name: "Mia", threadId: "t1" };
    expect(nudges.fromScript(bot, { text: "La factura de netcup vence mañana" })).toBe(true);
    expect(nudges.fromScript(bot, { text: "la factura de netcup vence mañana " })).toBe(false);
    expect(generateText).not.toHaveBeenCalled();
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(nudges.state().nudges).toEqual([expect.objectContaining({ botId: "b1", threadId: "t1", text: "La factura de netcup vence mañana" })]);
    expect(nudges.state().nudges[0]).not.toHaveProperty("prompt");
    for (const text of ["Uno de hoy para ti.", "Dos de hoy para ti.", "Tres de hoy para ti."]) nudges.fromScript(bot, { text });
    expect(nudges.state().nudges).toHaveLength(4);
    clock.now = new Date(2026, 11, 15, 22, 0).getTime();
    nudges.fromScript(bot, { text: "Sesión de Legalcap parada" });
    expect(deliver).toHaveBeenCalledTimes(4);
    expect(nudges.state().nudges).toHaveLength(5);
  });

  it("stays quiet at night, while muted and for a bot switched off", async () => {
    const reply = () => JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.", "09:00")] });
    const night = setup([reply()]);
    night.clock.now = new Date(2026, 11, 15, 22, 0).getTime();
    await night.nudges.tick();
    expect(night.generateText).not.toHaveBeenCalled();

    const muted = setup([reply()]);
    muted.nudges.mute();
    await muted.nudges.tick();
    expect(muted.deliver).not.toHaveBeenCalled();
    expect(muted.nudges.state().mutedUntil).toBe(tomorrowMorning(MORNING));

    const off = setup([reply(), reply()]);
    off.nudges.setBot("b1", false);
    off.nudges.setBot("b2", false);
    await off.nudges.tick();
    expect(off.generateText).not.toHaveBeenCalled();
  });

  it("removes a reminder marked done and forgets the day's list tomorrow", async () => {
    const { nudges, clock } = setup([JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.", "09:00")] })]);
    await nudges.tick();
    const [first] = nudges.state().nudges;
    expect(nudges.done(first!.id)).toBe(true);
    expect(nudges.state().nudges).toEqual([]);
    clock.now = tomorrowMorning(MORNING) + 60_000;
    expect(nudges.state().nudges).toEqual([]);
  });

  it("never repeats a reminder it already gave", async () => {
    const same = JSON.stringify({ nudges: [nudge("Dijiste que escribirías a Marc.", "09:00")] });
    const { nudges, clock, deliver } = setup([same, '{"nudges":[]}', same, '{"nudges":[]}']);
    await nudges.tick();
    clock.now = tomorrowMorning(MORNING) + 3_600_000;
    await nudges.tick();
    expect(deliver).toHaveBeenCalledTimes(1);
  });
});
