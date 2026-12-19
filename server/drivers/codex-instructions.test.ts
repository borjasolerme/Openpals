import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DATA_DIR } from "../config.ts";
import { CODEX_CHATGPT_INSTRUCTION_LIMIT, CODEX_INJECTED_CHAR_LIMIT, codexDeveloperInstructions, codexInstructionLimit, codexStableLayout, syncCodexInstructions } from "./codex-instructions.ts";
import { CodexRpcError } from "./codex-errors.ts";

const receiptPath = (key: string, nativeThreadId: string) =>
  join(DATA_DIR, "codex-instructions", `${createHash("sha256").update(JSON.stringify([key, nativeThreadId])).digest("hex")}.sha256`);

describe("Codex effective developer instructions", () => {
  it("preserves native rules after bot rules, including when bot rules are removed", () => {
    const config = { developer_instructions: "Native rules." };
    expect(codexDeveloperInstructions(config, "Bot rules.")).toBe("Bot rules.\n\nNative rules.");
    expect(codexDeveloperInstructions(config, "")).toBe("No Openpals bot-specific instructions remain.\n\nNative rules.");
    expect(codexDeveloperInstructions({}, "Bot rules.")).toBe("Bot rules.");
    expect(codexDeveloperInstructions({ developer_instructions: null }, "")).toBe("");
  });

  it.each([undefined, null, [], { developer_instructions: 42 }])("rejects unknown native configuration: %j", (config) => {
    expect(() => codexDeveloperInstructions(config, "Bot rules.")).toThrow("cannot safely update bot instructions");
  });
});

describe("Codex instruction receipts", () => {
  it("does not repeat unchanged rules, but persists edits and removal", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", "old", "", false, request);
    await syncCodexInstructions(key, "native", "old", "", true, request);
    expect(request).not.toHaveBeenCalled();
    await syncCodexInstructions(key, "native", "new", "", true, request);
    await syncCodexInstructions(key, "native", "new", "", true, request);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][1].items[0]).toMatchObject({ role: "developer" });
    expect(request.mock.calls[0][1].items[0].content[0].text).toContain("new");
    await syncCodexInstructions(key, "native", "", "", true, request);
    await syncCodexInstructions(key, "native", "", "", true, request);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1].items[0].content[0].text).toContain("No Openpals bot-specific instructions remain.");
  });

  it("adopts an existing native session once without replaying user history", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "pre-fix", "current rules", "", true, request);
    await syncCodexInstructions(key, "pre-fix", "current rules", "", true, request);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe("thread/inject_items");
    expect(request.mock.calls[0][1].threadId).toBe("pre-fix");
    expect(request.mock.calls[0][1].items).toHaveLength(1);
  });

  it("does not acknowledge an update that Codex rejected", async () => {
    const key = randomUUID();
    const rejected = vi.fn().mockRejectedValue(new Error("method not found"));
    await expect(syncCodexInstructions(key, "native", "rules", "", true, rejected)).rejects.toThrow("method not found");
    const accepted = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", "rules", "", true, accepted);
    await syncCodexInstructions(key, "native", "rules", "", true, accepted);
    expect(accepted).toHaveBeenCalledTimes(1);
  });

  it("asks for a Codex update when an older app-server rejects inject_items as an unknown variant", async () => {
    const key = randomUUID();
    const rejected = vi.fn().mockRejectedValue(new Error("Invalid request: unknown variant `thread/inject_items`, expected one of `initialize`, `thread/start`, `thread/resume`"));
    await expect(syncCodexInstructions(key, "native", "rules", "", true, rejected)).rejects.toThrow("This Codex version cannot update bot instructions in a resumed session. Update Codex and retry");
  });

  it("keeps native sessions independent even for one Openpals task", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "first", "rules", "", false, request);
    await syncCodexInstructions(key, "second", "rules", "", true, request);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("delivers a changed volatile half without touching developer rules", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    const first = await syncCodexInstructions(key, "native", "rules", "memory v1", false, request);
    first.commitVolatile?.();
    expect(first).toMatchObject({ deliverVolatile: true, hadVolatile: false });
    const unchanged = await syncCodexInstructions(key, "native", "rules", "memory v1", true, request);
    expect(unchanged).toMatchObject({ deliverVolatile: false, hadVolatile: true });
    const changed = await syncCodexInstructions(key, "native", "rules", "memory v2", true, request);
    changed.commitVolatile?.();
    expect(changed).toMatchObject({ deliverVolatile: true, hadVolatile: true });
    expect(request).not.toHaveBeenCalled();
    const cleared = await syncCodexInstructions(key, "native", "rules", "", true, request);
    cleared.commitVolatile?.();
    expect(cleared).toMatchObject({ deliverVolatile: true, hadVolatile: true });
  });

  it("treats a legacy bare-fingerprint receipt as unknown volatile context", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", "rules", "", false, request);
    const path = receiptPath(key, "native");
    const fingerprint = JSON.parse(readFileSync(path, "utf8")).instructions;
    writeFileSync(path, fingerprint, { mode: 0o600 });
    const legacy = await syncCodexInstructions(key, "native", "rules", "memory v1", true, request);
    expect(legacy).toMatchObject({ deliverVolatile: true, hadVolatile: false });
    expect(request).not.toHaveBeenCalled();
  });

  it("delivers mention context on every tagged turn even when the volatile half is unchanged", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    const first = await syncCodexInstructions(key, "native", "rules", "Tagged: @Testy", false, request);
    first.commitVolatile?.();
    const untagged = await syncCodexInstructions(key, "native", "rules", "Tagged: @Testy", true, request);
    expect(untagged.deliverVolatile).toBe(false);
    const tagged = await syncCodexInstructions(key, "native", "rules", "Tagged: @Testy", true, request, true);
    expect(tagged.deliverVolatile).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps the volatile digest pending until the provider accepts the turn", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    const first = await syncCodexInstructions(key, "native", "rules", "memory v1", true, request);
    expect(first.deliverVolatile).toBe(true);
    const path = receiptPath(key, "native");
    const pending = JSON.parse(readFileSync(path, "utf8"));
    expect(pending).toEqual({ instructions: expect.any(String), injected: expect.any(Number) });
    const retry = await syncCodexInstructions(key, "native", "rules", "memory v1", true, request);
    expect(retry.deliverVolatile).toBe(true);
    expect(first.commitVolatile).toBeTypeOf("function");
    first.commitVolatile?.();
    const committed = JSON.parse(readFileSync(path, "utf8"));
    expect(committed).toEqual({ instructions: pending.instructions, volatile: expect.any(String), injected: pending.injected });
    const after = await syncCodexInstructions(key, "native", "rules", "memory v1", true, request);
    expect(after.deliverVolatile).toBe(false);
    expect(after.commitVolatile).toBeNull();
  });

  it("counts each thread's developer blocks and fuses edits near the provider cap instead of growing the history unbounded", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    const rules = "x".repeat(40_000);
    await syncCodexInstructions(key, "native", rules, "", false, request);
    const path = receiptPath(key, "native");
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({ injected: rules.length });
    let resets = 0;
    for (let edit = 1; edit <= 10; edit++) {
      const result = await syncCodexInstructions(key, "native", `${rules}${"!".repeat(edit)}`, "", true, request);
      resets += result.resetSession ? 1 : 0;
    }
    expect(request).toHaveBeenCalledTimes(1);
    expect(resets).toBe(9);
    const injected = request.mock.calls[0][1].items[0].content[0].text as string;
    const receipt = JSON.parse(readFileSync(path, "utf8"));
    expect(receipt).toEqual({
      instructions: createHash("sha256").update(`${rules}!`).digest("hex"),
      injected: rules.length + injected.length,
    });
    const tripped = await syncCodexInstructions(key, "native", `${rules}??`, "", true, request);
    expect(tripped).toEqual({ deliverVolatile: false, hadVolatile: false, commitVolatile: null, resetSession: "instruction-overflow" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("keeps a thread past the provider cap while its block is unchanged, and asks for a fresh session at the next edit", async () => {
    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", "rules", "", false, request);
    const path = receiptPath(key, "native");
    const receipt = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(path, JSON.stringify({ ...receipt, injected: CODEX_INJECTED_CHAR_LIMIT + 1 }), { mode: 0o600 });
    const unchanged = await syncCodexInstructions(key, "native", "rules", "", true, request);
    expect(unchanged.resetSession).toBe(false);
    const edited = await syncCodexInstructions(key, "native", "rules v2", "", true, request);
    expect(edited).toEqual({ deliverVolatile: false, hadVolatile: false, commitVolatile: null, resetSession: "instruction-overflow" });
    expect(request).not.toHaveBeenCalled();
    expect(JSON.parse(readFileSync(path, "utf8")).injected).toBe(CODEX_INJECTED_CHAR_LIMIT + 1);
  });

  it("counts the launch block of a resumed thread whose receipt is missing or predates the count", async () => {
    const rules = "x".repeat(50_000);
    const missing = await syncCodexInstructions(randomUUID(), "native", `${rules}!`, "", true, vi.fn().mockResolvedValue({}));
    expect(missing.resetSession).toBe("instruction-overflow");

    const key = randomUUID();
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", rules, "", false, request);
    const path = receiptPath(key, "native");
    writeFileSync(path, JSON.parse(readFileSync(path, "utf8")).instructions, { mode: 0o600 });
    const legacy = await syncCodexInstructions(key, "native", `${rules}!`, "", true, request);
    expect(legacy.resetSession).toBe("instruction-overflow");
    expect(request).not.toHaveBeenCalled();
  });

  it("counts an update whose delivery is unknown before sending it, and forgets one Codex refused", async () => {
    const key = randomUUID();
    const log = vi.fn();
    await syncCodexInstructions(key, "native", "rules", "", false, vi.fn());
    const lost = vi.fn().mockRejectedValue(new Error("codex thread/inject_items timed out after 30000ms"));
    await expect(syncCodexInstructions(key, "native", "rules v2", "", true, lost)).rejects.toThrow("timed out");
    const sent = (lost.mock.calls[0][1].items[0].content[0].text as string).length;
    const refused = vi.fn().mockRejectedValue(new CodexRpcError({ code: -32600, message: "thread not loaded" }));
    await expect(syncCodexInstructions(key, "native", "rules v3", "", true, refused)).rejects.toThrow("thread not loaded");
    await syncCodexInstructions(key, "native", "rules v4", "", true, vi.fn().mockResolvedValue({}), false, { log });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ instructions: "inject", injected: "rules".length + sent }));
  });

  it("moves a replayable thread to a fresh session when an older app-server rejects inject_items", async () => {
    const key = randomUUID();
    const rejected = vi.fn().mockRejectedValue(new Error("method not found"));
    const result = await syncCodexInstructions(key, "native", "rules", "", true, rejected, false, { canReset: true });
    expect(result.resetSession).toBe("instruction-unsupported");
    expect(rejected).toHaveBeenCalledTimes(1);
    const accepted = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(key, "native", "rules", "", true, accepted);
    expect(accepted).toHaveBeenCalledTimes(1);
  });

  it("allows the larger measured budget on the signed-in ChatGPT path and keeps the provider cap elsewhere", async () => {
    expect(codexInstructionLimit(true, "openai")).toBe(CODEX_CHATGPT_INSTRUCTION_LIMIT);
    expect(codexInstructionLimit(false, "openai")).toBe(CODEX_INJECTED_CHAR_LIMIT);
    expect(codexInstructionLimit(true, "openai_chatgpt_plan")).toBe(CODEX_INJECTED_CHAR_LIMIT);
    expect(codexInstructionLimit(true, "glm")).toBe(CODEX_INJECTED_CHAR_LIMIT);
    expect(codexInstructionLimit(true, null)).toBe(CODEX_INJECTED_CHAR_LIMIT);

    const request = vi.fn().mockResolvedValue({});
    const log = vi.fn();
    const limit = CODEX_CHATGPT_INSTRUCTION_LIMIT;
    const persona = "x".repeat(60_000);
    const small = randomUUID();
    await syncCodexInstructions(small, "native", persona, "", false, request, false, { limit });
    const kept = await syncCodexInstructions(small, "native", `${persona}!`, "", true, request, false, { limit, log });
    expect(kept.resetSession).toBe(false);
    expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ instructions: "inject", limit }));

    const key = randomUUID();
    const rules = "x".repeat(120_000);
    await syncCodexInstructions(key, "native", rules, "", false, request, false, { limit });
    const path = receiptPath(key, "native");
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), injected: limit }), { mode: 0o600 });
    const reset = await syncCodexInstructions(key, "native", `${rules}!!`, "", true, request, false, { limit, log });
    expect(reset.resetSession).toBe("instruction-overflow");
    expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ instructions: "reset", limit }));
  });

  type Layout = Array<[string, number]>;
  const block = (parts: Array<[string, string]>) => ({
    text: parts.map(([, text]) => text).join(""),
    layout: parts.map(([id, text]): [string, number] => [id, text.length]),
  });
  const sync = (key: string, resumed: boolean, next: { text: string; layout?: Layout }, log: (record: unknown) => void) =>
    syncCodexInstructions(key, "native", next.text, "", resumed, vi.fn().mockResolvedValue({}), false, { layout: next.layout, log });

  it("names the stable sections whose text changed, appeared or disappeared, with the budget it was checked against", async () => {
    const key = randomUUID();
    const log = vi.fn();
    const first = block([["persona", "You are Kiwi."], ["soul", " Be brief."], ["skills", " Skills: a."]]);
    await sync(key, false, first, log);
    expect(log).not.toHaveBeenCalled();

    const edited = block([["persona", "You are Kiwi."], ["soul", " Be brief."], ["skills", " Skills: a, b."]]);
    await sync(key, true, edited, log);
    expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ instructions: "inject", changed: ["skills"], injected: first.text.length, limit: CODEX_INJECTED_CHAR_LIMIT }));

    await sync(key, true, block([["persona", "You are Fig."], ["soul", " Be brief."], ["skills", " Skills: a, b, c."]]), log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ changed: ["persona", "skills"] });
    await sync(key, true, block([["persona", "You are Fig."], ["soul", " Be brief."], ["setup", " Setup."], ["skills", " Skills: a, b, c."]]), log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ changed: ["setup"] });
    await sync(key, true, block([["persona", "You are Fig."], ["setup", " Setup."], ["skills", " Skills: a, b, c."]]), log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ changed: ["soul"] });
    await sync(key, true, block([["persona", "You are Fig."], ["skills", " Skills: a, b, c."], ["setup", " Setup."]]), log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ changed: ["order"] });
    expect(log).toHaveBeenCalledTimes(5);
  });

  it("names codex's native rules, and says unknown when it cannot tell", async () => {
    const key = randomUUID();
    const log = vi.fn();
    const bot = block([["persona", "You are Kiwi."]]);
    await sync(key, false, bot, log);
    await sync(key, true, { text: codexDeveloperInstructions({ developer_instructions: "Native rules." }, bot.text), layout: bot.layout }, log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ instructions: "inject", changed: ["native-rules"] });
    await sync(key, true, { text: "You are Fig.", layout: [["persona", 40]] }, log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ instructions: "inject", changed: ["unknown"] });
    await sync(key, true, { text: "You are Ash." }, log);
    expect(log.mock.lastCall?.[0]).toMatchObject({ instructions: "inject", changed: ["unknown"] });
  });

  it("keeps a turn's layout only when it covers that turn's stable text exactly", () => {
    const layout: Layout = [["persona", 4], ["soul", 3]];
    expect(codexStableLayout("Kiwi Be", layout)).toBe(layout);
    expect(codexStableLayout("Kiwi Be brief.", layout)).toBeUndefined();
    expect(codexStableLayout("Kiwi", layout)).toBeUndefined();
    expect(codexStableLayout("Kiwi Be", undefined)).toBeUndefined();
  });

  it("records an inject only after codex accepted the block, and names no sections after a send of unknown outcome", async () => {
    const key = randomUUID();
    const log = vi.fn();
    const first = block([["soul", "Be brief."]]);
    const next = block([["soul", "Be thorough."]]);
    await sync(key, false, first, log);
    const rejected = syncCodexInstructions(key, "native", next.text, "", true, vi.fn().mockRejectedValue(new Error("injection rejected")), false, { layout: next.layout, log });
    await expect(rejected).rejects.toThrow("injection rejected");
    expect(log).not.toHaveBeenCalled();
    await sync(key, true, next, log);
    expect(log).toHaveBeenCalledOnce();
    expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ instructions: "inject", changed: ["unknown"] }));
  });

  it("logs the reset that replaces an injection near the cap", async () => {
    const key = randomUUID();
    const log = vi.fn();
    const rules = "x".repeat(40_000);
    await sync(key, false, block([["soul", rules]]), log);
    await sync(key, true, block([["soul", `${rules}!`]]), log);
    const result = await sync(key, true, block([["soul", `${rules}!!`]]), log);
    expect(result.resetSession).toBe("instruction-overflow");
    expect(log.mock.lastCall?.[0]).toMatchObject({ instructions: "reset", changed: ["soul"] });
    expect(log.mock.lastCall?.[0].injected + log.mock.lastCall?.[0].length).toBeGreaterThan(CODEX_INJECTED_CHAR_LIMIT);
  });
});

describe("Codex section updates", () => {
  const hint = " Full access is on: carry on without asking.";
  const memory = (facts: string) => ` Team memory: ${facts}`;
  const layoutOf = (parts: Array<[string, string, string]>): Array<[string, number, string]> => parts.map(([id, label, text]) => [id, text.length, label]);
  const turn = (parts: Array<[string, string, string]>) => ({ text: parts.map(([, , text]) => text).join(""), layout: layoutOf(parts) });
  const persona = "You are Kiwi. ".repeat(2_500);
  const bot = (access: string, facts: string): Array<[string, string, string]> => [
    ["persona", "Identity", persona], ["just-do-it", "Full access", access], ["team-memory", "Team memory", memory(facts)],
  ];
  const run = async (key: string, resumed: boolean, parts: Array<[string, string, string]>, request = vi.fn().mockResolvedValue({})) => {
    const next = turn(parts);
    const log = vi.fn();
    const result = await syncCodexInstructions(key, "native", next.text, "", resumed, request, false, { layout: next.layout, log });
    return { result, request, log, sent: request.mock.calls.at(-1)?.[1].items[0].content[0].text as string | undefined };
  };

  it("sends only a changed team memory, so a bot with a long block keeps its session through many notes", async () => {
    const key = randomUUID();
    await run(key, false, bot(hint, "note 0."));
    expect(persona.length).toBeGreaterThan(CODEX_INJECTED_CHAR_LIMIT / 3);
    for (let note = 1; note <= 10; note++) {
      const { result, sent, log } = await run(key, true, bot(hint, `note ${note}.`));
      expect(result.resetSession).toBe(false);
      expect(sent).toContain(`## "Team memory" section: the earlier text that began "Team memory: note ${note - 1}." is replaced and now reads:\nTeam memory: note ${note}.`);
      expect(sent).not.toContain("You are Kiwi.");
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ instructions: "inject", changed: ["team-memory"], length: sent!.length }));
    }
  });

  it("withdraws a Full access section by quoting the earlier text and adds it back by its own text", async () => {
    const key = randomUUID();
    await run(key, false, bot(hint, "a."));
    const off = await run(key, true, bot("", "a."));
    expect(off.result.resetSession).toBe(false);
    expect(off.sent).toContain('## "Full access" section is withdrawn: the earlier text that began "Full access is on: carry on without asking." no longer applies. Disregard it.');
    const on = await run(key, true, bot(hint, "a."));
    expect(on.result.resetSession).toBe(false);
    expect(on.sent).toContain('## "Full access" section, new:\nFull access is on: carry on without asking.');
    const same = await run(key, true, bot(hint, "a."));
    expect(same.request).not.toHaveBeenCalled();
  });

  it("sends the whole current block after an update whose delivery is unknown, so a Full access line it may have added is replaced", async () => {
    const small = (access: string): Array<[string, string, string]> => [["persona", "Identity", "You are Kiwi. ".repeat(200)], ["just-do-it", "Full access", access], ["team-memory", "Team memory", memory("a.")]];
    const lost = () => vi.fn().mockRejectedValue(new Error("codex thread/inject_items timed out after 30000ms"));
    const key = randomUUID();
    await run(key, false, small(""));
    await expect(run(key, true, small(hint), lost())).rejects.toThrow("timed out");
    const back = await run(key, true, small(""));
    expect(back.result.resetSession).toBe(false);
    expect(back.sent).toMatch(/^The following replaces the previous developer instruction block/);
    expect(back.sent).not.toContain(hint.trim());
    const settled = await run(key, true, small(""));
    expect(settled.request).not.toHaveBeenCalled();
  });

  it("quotes a section that left the prompt by the label and opening it had, and quotes only the opening of a long one", async () => {
    const key = randomUUID();
    const long = ` Full access is on: ${"keep going without stopping to ask. ".repeat(10)}`;
    await run(key, false, bot(long, "a."));
    const dropped: Array<[string, string, string]> = [["persona", "Identity", persona], ["team-memory", "Team memory", memory("a.")]];
    const { sent, result } = await run(key, true, dropped);
    expect(result.resetSession).toBe(false);
    expect(sent).toMatch(/^## "Full access" section is withdrawn: the earlier text that began "Full access is on: keep going[^"]{1,90}" no longer applies\. Disregard it\.$/m);
    expect(sent).not.toContain(long.trim());
  });

  it("sends the whole block when the receipt cannot quote the earlier text of a changed section", async () => {
    const key = randomUUID();
    const small = (access: string, facts: string): Array<[string, string, string]> => [["persona", "Identity", "You are Kiwi. ".repeat(200)], ["just-do-it", "Full access", access], ["team-memory", "Team memory", memory(facts)]];
    await run(key, false, small(hint, "a."));
    const path = receiptPath(key, "native");
    const { openings: _dropped, ...older } = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(path, JSON.stringify(older), { mode: 0o600 });
    const { sent } = await run(key, true, small("", "a."));
    expect(sent).toMatch(/^The following replaces the previous developer instruction block/);
    const next = await run(key, true, small("", "b."));
    expect(next.sent).toMatch(/^The following updates the developer instruction block/);
  });

  it("still fuses many updates at the cap once their own total crosses it", async () => {
    const key = randomUUID();
    await run(key, false, bot(hint, "rev 0."));
    let resets = 0;
    for (let rev = 1; rev <= 400; rev++) {
      const { result } = await run(key, true, bot(rev % 2 ? "" : hint, `rev ${rev}. ${"s".repeat(500)}`));
      if (result.resetSession) { resets++; break; }
    }
    expect(resets).toBe(1);
  });

  it("sends the whole block when sections moved, the native rules changed, or nothing unchanged would be left out", async () => {
    const key = randomUUID();
    await run(key, false, bot(hint, "a."));
    const moved: Array<[string, string, string]> = [["team-memory", "Team memory", memory("b.")], ["persona", "Identity", persona], ["just-do-it", "Full access", hint]];
    const reordered = await run(key, true, moved);
    expect(reordered.sent).toMatch(/^The following replaces the previous developer instruction block/);

    const native = randomUUID();
    const plain = turn(bot(hint, "a."));
    await syncCodexInstructions(native, "native", plain.text, "", false, vi.fn(), false, { layout: plain.layout });
    const request = vi.fn().mockResolvedValue({});
    await syncCodexInstructions(native, "native", codexDeveloperInstructions({ developer_instructions: "Native rules." }, turn(bot(hint, "b.")).text), "", true, request, false, { layout: plain.layout });
    expect(request.mock.calls[0][1].items[0].content[0].text).toContain("The following replaces the previous developer instruction block");

    const lone = randomUUID();
    await run(lone, false, [["soul", "Rules", "Be brief."]]);
    expect((await run(lone, true, [["soul", "Rules", "Be thorough."]])).sent).toContain("The following replaces the previous developer instruction block");
  });
});
