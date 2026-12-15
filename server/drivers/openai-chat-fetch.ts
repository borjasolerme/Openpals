/** An error body's detail is truncated for display anyway; reading it whole would let a broken endpoint OOM the server. */
export const ERROR_BODY_LIMIT_BYTES = 64 * 1024;

/** A kept body, with the raw byte count the limit is measured on: `TextDecoder` drops a leading BOM, so the decoded
 * length can be smaller than what was read. */
type BoundedRead = { text: string; bytes: number };

async function readBounded(response: Response, limit: number, strict: boolean): Promise<BoundedRead> {
  if (!response.body) {
    const text = await (strict ? response.text() : response.text().catch(() => ""));
    return { text, bytes: Buffer.byteLength(text) };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value.subarray(0, Math.max(0, limit - bytes)));
      bytes += value.byteLength;
      if (bytes >= limit) break;
    }
  } catch (error) {
    // A cut-off error body still names the status; the detail is best-effort.
    if (strict) throw error;
  } finally {
    await reader.cancel().catch(() => {});
  }
  return { text: new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))), bytes };
}

export async function readBoundedText(response: Response, limit: number): Promise<string> {
  return (await readBounded(response, limit, false)).text;
}

/** A success body's JSON, read only up to a byte limit: a broken or hostile endpoint cannot OOM the server with one reply. */
export const JSON_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

/** A cut-off JSON body is an error, not data: the read error goes on to the retry policy, which a parse error would skip. */
export async function readBoundedJson(response: Response, limit: number): Promise<unknown> {
  const { text, bytes } = await readBounded(response, limit + 1, true);
  if (bytes > limit) throw new Error(`response too large (over ${limit} bytes)`);
  return JSON.parse(text) as unknown;
}
