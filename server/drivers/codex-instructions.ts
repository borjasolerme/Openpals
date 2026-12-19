// Codex owns history; this receipt only remembers which bot rules and which
// volatile context digest the native thread last carried.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../config.ts";
import { writeFileAtomic } from "../atomic.ts";
import { OFFICIAL_CODEX_PROVIDER } from "./codex-catalog.ts";
import { CodexRpcError } from "./codex-errors.ts";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const EMPTY_DIGEST = digest("");
const UNCONFIRMED_DIGEST = digest("\0unconfirmed");

interface CodexInstructionReceipt {
  instructions: string;
  volatile?: string;
  /** Characters of Openpals developer blocks this native thread's history carries. */
  injected?: number;
  /** Short digest per stable section of the block last carried, by section id. */
  sections?: Record<string, string>;
  /** Label and opening words of each section text above, by its digest, so an update can quote the earlier text. */
  openings?: Record<string, [string, string]>;
}

/** Id, length and label of each section of the stable prompt, in order. */
export type CodexStableLayout = ReadonlyArray<readonly [string, number, string?]>;

export interface SyncCodexInstructionsOptions {
  /** The stable prompt's sections, as `instructions` starts with them. */
  layout?: CodexStableLayout;
  /** Characters of developer content the thread may carry before a fresh session. */
  limit?: number;
  /** True when the turn can be replayed into a fresh session. */
  canReset?: boolean;
  log?: (record: CodexInstructionUpdate) => void;
}

export interface CodexInstructionUpdate {
  instructions: "inject" | "reset";
  /** Stable section ids whose text changed, appeared or disappeared; `order` when only their order moved; `unknown` when
   * the receipt or layout cannot tell. Codex's own configured rules count as `native-rules`. */
  changed: string[];
  length: number;
  injected: number;
  limit: number;
}

export type CodexSessionReset = false | "instruction-overflow" | "instruction-unsupported";

export interface SyncCodexInstructionsResult {
  deliverVolatile: boolean;
  hadVolatile: boolean;
  commitVolatile: (() => void) | null;
  resetSession: CodexSessionReset;
}

// Providers merge developer content into one system prompt with a hard character cap (GLM rejects above 100,000);
// 85,000 leaves room for Codex's own developer blocks.
export const CODEX_INJECTED_CHAR_LIMIT = 85_000;
// Measured upstream with Codex 0.177.4 on a signed-in ChatGPT account: 800,000 characters were accepted and read to the
// last line, as one start block and as ten accumulated updates, on every model the account offered.
export const CODEX_CHATGPT_INSTRUCTION_LIMIT = 800_000;

export function codexInstructionLimit(chatgptLogin: boolean, provider: string | null | undefined): number {
  return chatgptLogin && provider === OFFICIAL_CODEX_PROVIDER ? CODEX_CHATGPT_INSTRUCTION_LIMIT : CODEX_INJECTED_CHAR_LIMIT;
}

export function codexStableLayout(stable: string, layout: CodexStableLayout | undefined): CodexStableLayout | undefined {
  return layout && layout.reduce((total, [, length]) => total + length, 0) === stable.length ? layout : undefined;
}

const isFingerprint = (value: string) => /^[0-9a-f]{64}$/.test(value);
const isNonNegativeInt = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const sectionDigest = (value: string) => digest(value).slice(0, 16);
const EMPTY_SECTION = sectionDigest("");
const isSectionDigests = (value: unknown): value is Record<string, string> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) && Object.values(value as object).every((entry) => typeof entry === "string" && /^[0-9a-f]{16}$/.test(entry));
const isOpenings = (value: unknown): value is Record<string, [string, string]> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value as object).every((entry) => Array.isArray(entry) && entry.length === 2 && entry.every((part) => typeof part === "string"));

const NATIVE_RULES_SEPARATOR = "\n\n";
const NO_BOT_INSTRUCTIONS = "No Openpals bot-specific instructions remain.";
const OPENING_CHARS = 100;

function opening(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (trimmed.length <= OPENING_CHARS) return trimmed;
  const cut = trimmed.slice(0, OPENING_CHARS);
  const space = cut.lastIndexOf(" ");
  return space > OPENING_CHARS / 2 ? cut.slice(0, space) : cut;
}

function* layoutTexts(instructions: string, layout: CodexStableLayout): Generator<[id: string, text: string, label: string | undefined]> {
  let offset = 0;
  for (const [id, length, label] of layout) {
    yield [id, instructions.slice(offset, offset + length), label];
    offset += length;
  }
}

function sectionDigests(instructions: string, layout: CodexStableLayout | undefined): Record<string, string> | undefined {
  if (!layout || layout.length === 0 || !layout.every(([, length]) => isNonNegativeInt(length))) return undefined;
  const sections: Record<string, string> = {};
  for (const [id, text] of layoutTexts(instructions, layout)) sections[id] = sectionDigest(text);
  const end = layout.reduce((total, [, length]) => total + length, 0);
  const nativeRules = instructions.slice(end);
  if (end > instructions.length || (nativeRules !== "" && !nativeRules.startsWith(NATIVE_RULES_SEPARATOR))) return undefined;
  if (nativeRules !== "") sections["native-rules"] = sectionDigest(nativeRules);
  return sections;
}

function sectionOpenings(
  instructions: string,
  layout: CodexStableLayout | undefined,
  previous: CodexInstructionReceipt | null,
  sections: Record<string, string> | undefined,
): Record<string, [string, string]> | undefined {
  if (!layout || !sections) return undefined;
  const all: Record<string, [string, string]> = { ...previous?.openings };
  for (const [id, text, label] of layoutTexts(instructions, layout)) {
    if (text.trim() !== "") all[sectionDigest(text)] = [label ?? id, opening(text)];
  }
  const wanted = new Set(Object.values(sections));
  const kept = Object.fromEntries(Object.entries(all).filter(([key]) => wanted.has(key)));
  return Object.keys(kept).length > 0 ? kept : undefined;
}

function changedSections(before: Record<string, string> | undefined, after: Record<string, string> | undefined): string[] {
  if (!before || !after) return ["unknown"];
  const ids = [...new Set([...Object.keys(after), ...Object.keys(before)])];
  const changed = ids.filter((id) => before[id] !== after[id]);
  if (changed.length > 0) return changed;
  return Object.keys(before).join("\n") !== Object.keys(after).join("\n") ? ["order"] : ["unknown"];
}

const SECTIONS_PREFIX = "The following updates the developer instruction block supplied by Openpals. Only the sections named below changed: "
  + "each one replaces or withdraws the earlier text it quotes, and every other part of the latest block, its native configured rules included, still applies. "
  + "Other Codex instructions and permissions still apply.";

/** Undefined when only the whole block can say what changed: native rules changed, sections moved, an earlier text
 * cannot be quoted, or nothing unchanged would be left out. */
function sectionsUpdate(
  instructions: string,
  layout: CodexStableLayout | undefined,
  before: Record<string, string> | undefined,
  after: Record<string, string> | undefined,
  openings: Record<string, [string, string]> | undefined,
): string | undefined {
  if (!layout || !before || !after || before["native-rules"] !== after["native-rules"]) return undefined;
  const kept = (from: Record<string, string>, other: Record<string, string>) => Object.keys(from).filter((id) => id in other).join("\n");
  if (kept(before, after) !== kept(after, before)) return undefined;
  const parts: string[] = [];
  let skipped = false;
  for (const [id, text, label] of layoutTexts(instructions, layout)) {
    if (before[id] === after[id]) { skipped ||= text.trim() !== ""; continue; }
    const hadText = before[id] !== undefined && before[id] !== EMPTY_SECTION;
    const earlier = hadText ? openings?.[before[id]!] : undefined;
    if (hadText && !earlier) return undefined;
    const name = `"${label ?? earlier?.[0] ?? id}"`;
    if (text.trim() !== "") parts.push(earlier
      ? `## ${name} section: the earlier text that began "${earlier[1]}" is replaced and now reads:\n${text.trim()}`
      : `## ${name} section, new:\n${text.trim()}`);
    else if (earlier) parts.push(`## ${name} section is withdrawn: the earlier text that began "${earlier[1]}" no longer applies. Disregard it.`);
  }
  for (const id of Object.keys(before)) {
    if (id in after || id === "native-rules" || before[id] === EMPTY_SECTION) continue;
    const earlier = openings?.[before[id]!];
    if (!earlier) return undefined;
    parts.push(`## "${earlier[0]}" section is withdrawn: the earlier text that began "${earlier[1]}" no longer applies. Disregard it.`);
  }
  return skipped && parts.length > 0 ? `${SECTIONS_PREFIX}\n\n${parts.join("\n\n")}` : undefined;
}

function parseReceipt(raw: string | undefined): CodexInstructionReceipt | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (isFingerprint(trimmed)) return { instructions: trimmed };
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (typeof record.instructions === "string" && isFingerprint(record.instructions)) {
        return {
          instructions: record.instructions,
          ...(typeof record.volatile === "string" && isFingerprint(record.volatile) ? { volatile: record.volatile } : {}),
          ...(isNonNegativeInt(record.injected) ? { injected: record.injected } : {}),
          ...(isSectionDigests(record.sections) ? { sections: record.sections } : {}),
          ...(isOpenings(record.openings) ? { openings: record.openings } : {}),
        };
      }
    }
  } catch {}
  return null;
}

function readReceipt(path: string): CodexInstructionReceipt | null {
  try {
    return parseReceipt(readFileSync(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}

/** Preserve native configured rules when overriding Codex's developer slot. */
export function codexDeveloperInstructions(config: unknown, botInstructions: string): string {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Codex returned no effective configuration; cannot safely update bot instructions.");
  }
  const configured = (config as Record<string, unknown>).developer_instructions;
  if (configured != null && typeof configured !== "string") {
    throw new Error("Codex returned invalid developer instructions; cannot safely update bot instructions.");
  }
  // Native rules go last, keeping their precedence over the bot's.
  return configured
    ? `${botInstructions || NO_BOT_INSTRUCTIONS}${NATIVE_RULES_SEPARATOR}${configured}`
    : botInstructions;
}

const injectUnsupported = (error: unknown): error is Error =>
  error instanceof Error && /method not found|unknown method|unknown variant `thread\/inject_items`/i.test(error.message);

export async function syncCodexInstructions(
  key: string,
  nativeThreadId: string,
  instructions: string,
  volatile: string,
  resumed: boolean,
  request: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  mentionTurn = false,
  options: SyncCodexInstructionsOptions = {},
): Promise<SyncCodexInstructionsResult> {
  const directory = join(DATA_DIR, "codex-instructions");
  const path = join(directory, `${digest(JSON.stringify([key, nativeThreadId]))}.sha256`);
  const limit = options.limit ?? CODEX_INJECTED_CHAR_LIMIT;
  const fingerprint = digest(instructions);
  const volatileFingerprint = digest(volatile);
  const previous = readReceipt(path);
  // Without a count, the thread still carries the block it was launched with; assume one as long as this one.
  const injected = previous?.injected ?? (resumed ? instructions.length : 0);
  const sections = sectionDigests(instructions, options.layout);
  const hadVolatile = typeof previous?.volatile === "string" && previous.volatile !== EMPTY_DIGEST;
  const instructionsChanged = resumed && previous?.instructions !== fingerprint;
  const sectionsOnly = instructionsChanged ? sectionsUpdate(instructions, options.layout, previous?.sections, sections, previous?.openings) : undefined;
  const fullBlock = "The following replaces the previous developer instruction block supplied by Openpals, including its native configured rules and bot-specific instructions. Other Codex instructions and permissions still apply.\n\n"
    + (instructions || NO_BOT_INSTRUCTIONS);
  const replacement = sectionsOnly !== undefined && sectionsOnly.length < fullBlock.length ? sectionsOnly : fullBlock;
  const logUpdate = (kind: CodexInstructionUpdate["instructions"]) => options.log?.({
    instructions: kind,
    changed: changedSections(previous?.sections, sections),
    length: replacement.length,
    injected,
    limit,
  });
  const reset = (why: Exclude<CodexSessionReset, false>): SyncCodexInstructionsResult => {
    logUpdate("reset");
    return { deliverVolatile: false, hadVolatile, commitVolatile: null, resetSession: why };
  };
  // Superseded blocks stay in the thread until Codex compacts, so only a fresh session clears them. A block alone over
  // the cap still resets: the fresh session carries only the size the provider already took.
  if (instructionsChanged && injected + replacement.length > limit) return reset("instruction-overflow");
  if (instructionsChanged) {
    // Codex 0.153.4 keeps the old initial developer message until compaction, so an update is appended only on change.
    // Its length is counted before sending, and the rules the thread carries are unknown until Codex accepts: after a
    // crash or lost reply the next turn sends the whole current block. Only a refusal restores the receipt.
    mkdirSync(directory, { recursive: true });
    const { sections: _carried, ...rest } = previous ?? {};
    writeFileAtomic(path, JSON.stringify({ ...rest, instructions: UNCONFIRMED_DIGEST, injected: injected + replacement.length }), { mode: 0o600 });
    try {
      await request("thread/inject_items", {
        threadId: nativeThreadId,
        items: [{
          type: "message",
          role: "developer",
          content: [{ type: "input_text", text: replacement }],
        }],
      });
    } catch (error) {
      if (error instanceof CodexRpcError || injectUnsupported(error)) {
        if (previous) writeFileAtomic(path, JSON.stringify(previous), { mode: 0o600 });
        else rmSync(path, { force: true });
      }
      if (injectUnsupported(error)) {
        if (options.canReset) return reset("instruction-unsupported");
        throw new Error(`This Codex version cannot update bot instructions in a resumed session. Update Codex and retry: ${error.message}`, { cause: error });
      }
      throw error;
    }
    logUpdate("inject");
  }
  const deliverVolatile = !resumed || previous?.volatile !== volatileFingerprint || mentionTurn;
  const openings = sectionOpenings(instructions, options.layout, previous, sections);
  // A fresh thread carries its block through thread/start instead of inject_items, so it counts toward the same total.
  const acknowledged: CodexInstructionReceipt = {
    instructions: fingerprint,
    injected: !resumed ? instructions.length : instructionsChanged ? injected + replacement.length : injected,
    ...(sections ? { sections } : {}),
    ...(openings ? { openings } : {}),
  };
  const receiptGrew = (sections !== undefined && previous?.sections === undefined) || (openings !== undefined && previous?.openings === undefined);
  if (!resumed || instructionsChanged || receiptGrew) {
    // The volatile digest stays pending until the provider accepts the turn, so a rejected one redelivers.
    mkdirSync(directory, { recursive: true });
    const keptVolatile = resumed && !instructionsChanged && previous?.volatile !== undefined ? { volatile: previous.volatile } : {};
    writeFileAtomic(path, JSON.stringify({ ...acknowledged, ...keptVolatile }), { mode: 0o600 });
  }
  const commitVolatile = resumed && !instructionsChanged && previous?.volatile === volatileFingerprint
    ? null
    : () => {
        mkdirSync(directory, { recursive: true });
        writeFileAtomic(path, JSON.stringify({ ...acknowledged, volatile: volatileFingerprint }), { mode: 0o600 });
      };
  return { deliverVolatile, hadVolatile, commitVolatile, resetSession: false };
}
