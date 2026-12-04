// openpals://thread/<thread-id>?bot=<bot-id> and openpals://bot/<bot-id>, and the same under openmausbot://. The page
// checks them strictly against its chats; opening one never sends, interrupts or creates anything.
import { URL_SCHEMES } from "./app-identity.mjs";

const CHAT_LINK_PREFIXES = URL_SCHEMES.flatMap((scheme) => [`${scheme}://thread/`, `${scheme}://bot/`]);
const MAX_LINK_LENGTH = 1024;

export function chatLinkFrom(value) {
  const link = typeof value === "string" ? value.trim() : "";
  if (link.length > MAX_LINK_LENGTH) return null;
  const lower = link.toLowerCase();
  return CHAT_LINK_PREFIXES.some((prefix) => lower.startsWith(prefix)) ? link : null;
}

export function chatLinkFromCommandLine(argv) {
  for (const value of argv) {
    const link = chatLinkFrom(value);
    if (link) return link;
  }
  return null;
}
