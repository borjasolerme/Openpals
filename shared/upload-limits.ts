/** One file kept in the attachment store: sent in a message by a person, or attached by a bot. It streams to disk on
 * the way in and back out on download, so this is a transport limit, not a memory one: Cloudflare's 100 MB request
 * ceiling, which a tunnel or a Cloud on your own server sits behind. The same number holds on every surface. */
export const FILE_MAX_BYTES = 100 * 1024 * 1024;
/** Anything read whole into memory: an inline image or a video or audio preview in the browser, a voice note served
 * from memory. Larger files still save and download; they just do not play inline. */
export const PREVIEW_MAX_BYTES = 25 * 1024 * 1024;
/** A Markdown file a bot reply links, opened for editing in the file viewer and saved back whole. */
export const MARKDOWN_EDIT_MAX_BYTES = 2 * 1024 * 1024;
/** Sent with a linked file only to someone who may save it back: the version their save is checked against. */
export const FILE_VERSION_HEADER = "x-openpals-file-version";
export const BROWSER_UPLOAD_MAX_BYTES = 100 * 1024 * 1024;
const MEGABYTE = 1024 * 1024;
/** A limit in the same whole megabytes the person reads elsewhere ("100 MB"). */
export const limitMegabytes = (bytes: number): number => Math.round(bytes / MEGABYTE);
