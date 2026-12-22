import { prepared } from "./message-db.ts";

/** What people starred in one bot's or group's library. */
export function libraryStars(ownerId: string): Set<string> {
  return new Set((prepared("SELECT key FROM library_stars WHERE owner_id = ?").all(ownerId) as Array<{ key: string }>).map((row) => row.key));
}

export function setLibraryStar(ownerId: string, key: string, starred: boolean, now = Date.now()): void {
  if (starred) prepared("INSERT OR IGNORE INTO library_stars(owner_id, key, at) VALUES (?, ?, ?)").run(ownerId, key, now);
  else prepared("DELETE FROM library_stars WHERE owner_id = ? AND key = ?").run(ownerId, key);
}

export function forgetLibraryStars(ownerId: string): void {
  prepared("DELETE FROM library_stars WHERE owner_id = ?").run(ownerId);
}
