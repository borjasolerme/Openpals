/** Something a bot made in a conversation: a file it sent or linked, or an app. */
export interface LibraryItem {
  /** Names the thing itself, so a later version of a file keeps its star. */
  key: string;
  kind: "file" | "app";
  name: string;
  /** The file came without a name of its own; `name` is the stored one. */
  unnamed?: true;
  /** A file's address as its message wrote it; it opens only through that message. */
  path?: string;
  at: number;
  threadId: string;
  messageId: string;
  starred?: true;
}

/** GET /api/bots/:id/library and /api/groups/:id/library: everything made there, newest first. */
export interface LibraryState { items: LibraryItem[] }

/** PUT …/library/star */
export interface LibraryStarRequest { key: string; starred: boolean }
