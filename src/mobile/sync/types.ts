// The phone's tables and the row shape shared with the desktop app (src-tauri/src/cloudsync.rs).
// Rows keep exactly the shape `cloudsync::export` writes: JSON-valued columns (authors, files, tags,
// anchor, locator, fsrs…) are JSON *strings*, booleans are 0/1 integers, times are ISO-8601 UTC with ms.

export type Row = Record<string, unknown> & { updated_at?: string | null };

export interface State {
  device_id: string;
  device_name: string;
  exported_at: string;
  books: Row[];
  collections: Row[];
  annotations: Row[];
  bookmarks: Row[];
  notes: Row[];
  progress: Row[];
  cards: Row[];
  reviews: Row[];
  tombstones: Row[];
  plans?: Row[];
}

/** The phone's whole synced library. Tables are keyed by their global key. */
export interface Data {
  books: Record<string, Row>;        // uid
  collections: Record<string, Row>;  // uid
  annotations: Record<string, Row>;  // id
  bookmarks: Record<string, Row>;    // id
  notes: Record<string, Row>;        // id
  progress: Record<string, Row>;     // book_uid
  cards: Record<string, Row>;        // id
  plans: Record<string, Row>;        // id
  reviews: Record<string, Row>;      // card_id + "|" + reviewed_at
  chats: Record<string, Row>;        // book_uid: research chats from the desktop
  /** v1 deletions, kept only until the first v2 sync folds them into the mirror. */
  tombstones: Record<string, Row>;   // tbl + "|" + key
}

export const TABLES = ["books", "collections", "annotations", "bookmarks", "notes", "progress", "cards", "plans", "reviews", "chats", "tombstones"] as const;
export type Table = (typeof TABLES)[number];

export const emptyData = (): Data => ({ books: {}, collections: {}, annotations: {}, bookmarks: {}, notes: {}, progress: {}, cards: {}, plans: {}, reviews: {}, chats: {}, tombstones: {} });

export interface SyncReport {
  pulled_devices: number;
  applied: number;
  deleted: number;
  conflicts: number;
  files_down: number;
  at: string;
  error?: string | null;
}

/** Same format SQLite's strftime('%Y-%m-%dT%H:%M:%fZ') and chrono's millis RFC 3339 produce. */
export const now = () => new Date().toISOString();

export const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** `newer(remote, local)` from cloudsync.rs: plain string comparison of ISO timestamps. */
export const newer = (remote: unknown, local: unknown) => {
  const r = str(remote), l = str(local);
  if (r !== null && l !== null) return r > l;
  return r !== null && l === null;
};

export const reviewKey = (r: Row) => `${str(r.card_id)}|${str(r.reviewed_at)}`;
export const tombKey = (tbl: string, key: string) => `${tbl}|${key}`;

export function parseJson<T>(v: unknown, fallback: T): T {
  if (typeof v !== "string") return fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}
