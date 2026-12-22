export interface TextStart { text: string; cut: boolean }

export const TEXT_START_MAX_CHARS = 1_500_000;

/** A UTF-8 download as text, stopping once `max` characters have arrived. */
export async function readTextStart(response: Response, signal: AbortSignal, max = TEXT_START_MAX_CHARS): Promise<TextStart> {
  const reader = response.body?.getReader();
  if (!reader) return { text: "", cut: false };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      signal.throwIfAborted();
      text += decoder.decode(part.value, { stream: true });
      if (text.length > max) return { text: text.slice(0, text.lastIndexOf("\n", max) + 1 || max), cut: true };
    }
    return { text: text + decoder.decode(), cut: false };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
