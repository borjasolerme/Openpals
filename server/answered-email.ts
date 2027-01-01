import type { AnsweredEmail } from "../shared/email-draft.ts";
import { listIn, senderOf, sentAt } from "./connected-reads.ts";

export const READ_CONVERSATION = "GMAIL_FETCH_MESSAGE_BY_THREAD_ID";
const MAX_TEXT = 20_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function textOf(message: Record<string, unknown>): string {
  const preview = isRecord(message.preview) ? message.preview.body : undefined;
  const text = [message.messageText, preview, message.snippet].find((one): one is string => typeof one === "string" && one.trim() !== "");
  return (text ?? "").trim().slice(0, MAX_TEXT);
}

/** The newest email of a Gmail conversation that is not itself a draft, or null when there is none.
 * Composio does not promise the messages' order, so their dates decide. */
export function answeredEmail(data: unknown): AnsweredEmail | null {
  const emails = (listIn(data, ["messages"]) ?? []).filter(isRecord)
    .filter((message) => !(Array.isArray(message.labelIds) && message.labelIds.includes("DRAFT")));
  if (!emails.length) return null;
  const newest = emails.reduce((latest, message) => sentAt(message) > sentAt(latest) ? message : latest);
  const at = sentAt(newest);
  return { from: senderOf(newest), ...(at ? { at } : {}), text: textOf(newest) };
}
