/** A yes to a bot's "use this computer" card, kept while macOS's permissions are given: allowing Screen Recording can
 * close and reopen the app, and the card then carries on without asking again. */
const KEY = "openpals.computer-request.yes";
const KEPT_MS = 15 * 60_000;

export function agreedTo(messageId: string, now = Date.now()): boolean {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { id?: unknown; at?: unknown } | null;
    return kept?.id === messageId && typeof kept.at === "number" && now - kept.at < KEPT_MS;
  } catch {
    return false;
  }
}

export function rememberYes(messageId: string, yes: boolean, now = Date.now()): void {
  try {
    if (yes) localStorage.setItem(KEY, JSON.stringify({ id: messageId, at: now }));
    else if (agreedTo(messageId, now)) localStorage.removeItem(KEY);
  } catch {}
}
