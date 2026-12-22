// Security: a message's video or sound comes only through the server's exact-message file authorization.
import { requestMessageFile, type MessageAttachmentContext } from "@/components/AttachmentPreview";
import { PREVIEW_MAX_BYTES, type TranscriptFileAttachment } from "@/lib/composer-attachments";
import { t } from "@/lib/i18n";

type MessageMediaFile = Pick<TranscriptFileAttachment, "path">;

const MEDIA_STALL_MS = 15_000;
const MEDIA_STALL_RETRIES = 2;

/**
 * A proxy or tailnet hiccup can leave a response open with no bytes moving, which would spin "Loading" forever.
 * Abort an attempt after a quiet stretch and start a fresh request; the caller's signal still cancels everything.
 */
async function withStallRetry<T>(
  signal: AbortSignal,
  unavailable: string,
  load: (signal: AbortSignal, progress: () => void) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const controller = new AbortController();
    let stalled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const progress = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { stalled = true; controller.abort(); }, MEDIA_STALL_MS);
    };
    const forward = () => controller.abort();
    signal.addEventListener("abort", forward, { once: true });
    progress();
    try {
      return await load(controller.signal, progress);
    } catch (reason) {
      if (!stalled || signal.aborted) throw reason;
      if (attempt >= MEDIA_STALL_RETRIES) throw new Error(unavailable);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", forward);
    }
  }
}

const VIDEO_MIMES = ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"];

/**
 * Security: the server's MIME is required as well as the filename, so arbitrary bytes never become UI.
 * A string is the server's link for this one file, which the player streams with byte ranges; a server without
 * links answers the same request with the bytes, read whole into a Blob as before.
 */
export function loadMessageVideo(
  file: MessageMediaFile,
  message: MessageAttachmentContext,
  signal: AbortSignal,
): Promise<Blob | string> {
  return withStallRetry(signal, t("attach.videoUnavailable"), (attempt, progress) => readMessageVideo(file, message, attempt, progress));
}

/** The streaming link alone, for a poster: null, with nothing downloaded, from a server that has no links. */
export async function loadMessageVideoLink(file: MessageMediaFile, message: MessageAttachmentContext, signal: AbortSignal): Promise<string | null> {
  const response = await requestMessageFile(file.path, message, signal, { mediaLink: true });
  if (sendsMediaLink(response)) return messageVideoLink(await response.json().catch(() => null), message);
  await response.body?.cancel();
  return null;
}

const sendsMediaLink = (response: Response) => response.headers.get("x-openpals-media") === "1";

async function readMessageVideo(
  file: MessageMediaFile,
  message: MessageAttachmentContext,
  signal: AbortSignal,
  progress: () => void,
): Promise<Blob | string> {
  const response = await requestMessageFile(file.path, message, signal, { mediaLink: true });
  progress();
  if (sendsMediaLink(response)) return messageVideoLink(await response.json().catch(() => null), message);
  const mime = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (!mime || !VIDEO_MIMES.includes(mime)) {
    await response.body?.cancel();
    throw new Error(t("attach.videoUnavailable"));
  }
  const declared = Number(response.headers.get("content-length"));
  if (declared > PREVIEW_MAX_BYTES) {
    await response.body?.cancel();
    throw previewTooLarge(declared);
  }
  // Keep this bounded even if a reverse proxy omits Content-Length.
  const reader = response.body?.getReader();
  if (!reader) throw new Error(t("attach.videoUnavailable"));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      // Bytes read so far are not the file size, so this says only the preview limit; still no Retry.
      if (size > PREVIEW_MAX_BYTES) throw Object.assign(new Error(t("attach.fileTooLarge")), { code: "file_too_large" });
      chunks.push(new Uint8Array(value));
      progress();
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return new Blob(chunks, { type: mime });
}

/** Security: only this message's own file route, never a URL the response could point anywhere else. */
function messageVideoLink(body: unknown, message: MessageAttachmentContext): string {
  const { url, mime } = (body ?? {}) as { url?: unknown; mime?: unknown };
  const route = `/api/threads/${encodeURIComponent(message.threadId)}/messages/${encodeURIComponent(message.messageId)}/file?media=`;
  if (typeof url !== "string" || !url.startsWith(route) || !/^[\w-]+$/.test(url.slice(route.length))
    || typeof mime !== "string" || !VIDEO_MIMES.includes(mime)) {
    throw new Error(t("attach.videoUnavailable"));
  }
  return url;
}

function megabytes(bytes: number): string {
  return `${Math.ceil(bytes / (1024 * 102.4)) / 10} MB`;
}

/** Only the inline player reads the whole file into memory; the download below still saves it. */
function previewTooLarge(bytes: number): Error {
  const message = t("attach.previewTooLarge", { size: megabytes(bytes), limit: megabytes(PREVIEW_MAX_BYTES) });
  return Object.assign(new Error(message), { code: "file_too_large" });
}

const AUDIO_MIMES = ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav", "audio/wave", "audio/ogg", "audio/opus", "audio/flac", "audio/x-flac"];

export function loadMessageAudio(
  file: MessageMediaFile,
  message: MessageAttachmentContext,
  signal: AbortSignal,
): Promise<Blob> {
  return withStallRetry(signal, t("attach.audioUnavailable"), (attempt, progress) => readMessageAudio(file, message, attempt, progress));
}

async function readMessageAudio(
  file: MessageMediaFile,
  message: MessageAttachmentContext,
  signal: AbortSignal,
  progress: () => void,
): Promise<Blob> {
  const response = await requestMessageFile(file.path, message, signal);
  progress();
  const mime = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (!mime || !AUDIO_MIMES.includes(mime)) {
    await response.body?.cancel();
    throw new Error(t("attach.audioUnavailable"));
  }
  const declared = Number(response.headers.get("content-length"));
  if (declared > PREVIEW_MAX_BYTES) {
    await response.body?.cancel();
    throw new Error(t("attach.fileTooLarge"));
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error(t("attach.audioUnavailable"));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > PREVIEW_MAX_BYTES) throw new Error(t("attach.fileTooLarge"));
      chunks.push(new Uint8Array(value));
      progress();
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return new Blob(chunks, { type: mime });
}
