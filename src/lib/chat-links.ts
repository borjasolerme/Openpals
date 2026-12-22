import { FORMER_URL_SCHEME } from "../../electron/former-names.mjs";
export interface ChatLinkAddress {
  /** A bot's or a room's id. */
  botId?: string;
  threadId?: string;
  messageId?: string;
}

const LINK_SCHEMES = ["openpals", FORMER_URL_SCHEME];
const ID_LIMIT = 256;

const plainId = (value: string): string | null => {
  // oxlint-disable-next-line no-control-regex -- an id never carries control characters
  if (!value || value.length > ID_LIMIT || /[\u0000-\u001f]/.test(value)) return null;
  return value;
};

function chatUrl(value: string, host: string): { url: URL; id: string } | null {
  const raw = value.trim();
  const lower = raw.toLowerCase();
  if (!LINK_SCHEMES.some((scheme) => lower.startsWith(`${scheme}://${host}/`))) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port || url.hash) return null;
  if (url.hostname.toLowerCase() !== host) return null;
  let id: string;
  try {
    id = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return null;
  }
  if (!id || id.includes("/") || url.pathname.slice(1) !== encodeURIComponent(id)) return null;
  const plain = plainId(id);
  return plain ? { url, id: plain } : null;
}

/** openpals://thread/<thread-id>?bot=<owner-id>&message=<message-id> and openpals://bot/<owner-id> (or openpals://, the scheme from
 * before the rename), the links Electron forwards. */
export function parseChatLink(value: string): ChatLinkAddress | null {
  const bot = chatUrl(value, "bot");
  if (bot) return [...bot.url.searchParams.keys()].length ? null : { botId: bot.id };
  const thread = chatUrl(value, "thread");
  if (!thread) return null;
  const keys = [...thread.url.searchParams.keys()];
  if (keys.some((key) => key !== "bot" && key !== "message") || new Set(keys).size !== keys.length) return null;
  const address: ChatLinkAddress = { threadId: thread.id };
  for (const [key, field] of [["bot", "botId"], ["message", "messageId"]] as const) {
    const value = thread.url.searchParams.get(key);
    if (value === null) continue;
    const id = plainId(value);
    if (!id) return null;
    address[field] = id;
  }
  return address;
}
