// openpals://thread/<thread-id>?bot=<bot-id>&message=<message-id> and openpals://bot/<bot-id>, and the same under openpals://. The page
// checks them strictly against its chats; opening one never sends, interrupts or creates anything.
import { URL_SCHEMES } from "./app-identity.mjs";

const CHAT_LINK_PREFIXES = URL_SCHEMES.flatMap((scheme) => [`${scheme}://thread/`, `${scheme}://bot/`]);
export const threadLink = ({ botId, threadId, messageId }) =>
  `openpals://thread/${encodeURIComponent(threadId)}?${new URLSearchParams({ bot: botId, ...(messageId ? { message: messageId } : {}) })}`;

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

/** Holds the newest link until the page it is for is up. Security: a link from outside the app has no `origin` and goes
 * only to this computer's page; an inbox row's goes only to the server whose inbox showed it. */
export function createChatLinkQueue({ send, initial = null }) {
  let pending = initial ? { link: initial, origin: null } : null;
  return {
    hold(link, origin = null) { pending = { link, origin }; },
    deliver(win) {
      if (pending && send(win, "chat:open", pending.link, pending.origin)) pending = null;
    },
  };
}
