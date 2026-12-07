// Runs inside spawned MCP proxies as well as the server: it imports nothing heavy.

import { COMPOSIO_MULTI_EXECUTE_TOOL as MULTI_EXECUTE } from "../shared/composio-tool.ts";

export { MULTI_EXECUTE };
export const CREATE_DRAFT = "GMAIL_CREATE_EMAIL_DRAFT";
export const UPDATE_DRAFT = "GMAIL_UPDATE_DRAFT";

/** Composio tools whose answer Openpals shows as a card in the conversation. */
const CARD_SLUGS: ReadonlySet<string> = new Set([CREATE_DRAFT, UPDATE_DRAFT]);

export interface ComposioCall {
  slug: string;
  args: Record<string, unknown>;
  account?: string;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

/** The Composio tools one MCP tool call runs: the tool itself, or each tool a multi-execute call names. */
export function composioCallsIn(name: unknown, rawArgs: unknown): ComposioCall[] {
  const args = record(rawArgs);
  if (typeof name !== "string" || !args) return [];
  if (name !== MULTI_EXECUTE) return [{ slug: name, args }];
  return (Array.isArray(args.tools) ? args.tools : [args]).flatMap((raw) => {
    const item = record(raw);
    const slug = item && [item.tool_slug, item.slug].find((value) => typeof value === "string");
    const account = typeof item?.account === "string" && item.account.trim() ? item.account.trim() : undefined;
    return typeof slug === "string" ? [{ slug, args: record(item!.arguments) ?? {}, ...(account ? { account } : {}) }] : [];
  });
}

/** The server lists a tool whose calls can become cards. */
export function servesCardTools(names: Iterable<string>): boolean {
  for (const name of names) if (name === MULTI_EXECUTE || CARD_SLUGS.has(name)) return true;
  return false;
}

export function cardCallsIn(name: unknown, args: unknown): ComposioCall[] {
  return composioCallsIn(name, args).filter((call) => CARD_SLUGS.has(call.slug));
}
