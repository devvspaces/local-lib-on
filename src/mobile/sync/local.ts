// The local step of a phone sync, kept pure so tests can run it without IndexedDB or a network:
// stamp this phone's edits into its mirror, merge the other devices' mirrors, write the result into `data`.
// Same steps as the desktop's `cloudsync::sync_local`.
import { Hlc, emptyMirror, fromV1, mergeMirror, observeAll, project, remoteMirror, stamp, toV1, type Live, type Mirror, type StateV2 } from "./crdt";
import { now, str, type Data } from "./types";

export interface LocalResult {
  /** "table|key" of rows whose content changed here. */
  changed: Set<string>;
  conflicts: number;
  applied: number;
  deleted: number;
  /** Books whose rows changed (an open reader reloads). */
  bookUids: Set<string>;
  /** Rows this phone's edits stamped. */
  stamped: number;
  /** The mirror changed (save it, publish it under a new clock). */
  modified: boolean;
}

export function syncLocal(d: Data, m: Mirror, hlc: Hlc, me: string, remotes: StateV2[], migrating: boolean): LocalResult {
  const live = d as unknown as Live;
  const mirrors = remotes.map(remoteMirror);
  for (const rm of mirrors) observeAll(rm, hlc);
  const stamped = stamp(m, live, hlc, me, { migrating });
  if (migrating && Object.keys(d.tombstones).length) {
    // Deletions this phone recorded under v1 still apply.
    mergeMirror(m, fromV1({ device_id: me, device_name: "", exported_at: "", books: [], collections: [], annotations: [], bookmarks: [], notes: [], progress: [], cards: [], reviews: [], tombstones: Object.values(d.tombstones) }));
  }
  const res: LocalResult = { changed: new Set(), conflicts: 0, applied: 0, deleted: 0, bookUids: new Set(), stamped, modified: stamped > 0 || migrating };
  let renamed = false;
  for (const rm of mirrors) {
    const r = mergeMirror(m, rm);
    res.conflicts += r.conflicts;
    if (r.modified) res.modified = true;
    r.changed.forEach((k) => res.changed.add(k));
    if (Object.keys(r.renamed).length) renamed = true;
  }
  for (const k of res.changed) {
    const i = k.indexOf("|"), t = k.slice(0, i) as keyof Data, key = k.slice(i + 1);
    const had = !!d[t]?.[key];
    const row = (m as Record<string, Record<string, { d: Record<string, unknown> }>>)[t]?.[key];
    const book = t === "books" || t === "progress" || t === "chats" ? key : str(row?.d.book_uid);
    if (book) res.bookUids.add(book);
    project(m, live, new Set([k]));
    if (d[t]?.[key]) res.applied++; else if (had) res.deleted++;
  }
  if (renamed) project(m, live);
  if (migrating) d.tombstones = {};
  // Publish under a clock that moved, so other devices notice (merged rows can carry older clocks than ours).
  if (res.modified) hlc.tick();
  return res;
}

/** The state file the phone publishes: its mirror, plus the v1 lists older apps read. */
export const publishState = (me: string, name: string, m: Mirror, clock: string): StateV2 =>
  ({ device_id: me, device_name: name, exported_at: now(), format: 2, clock, crdt: m, ...toV1(m) });

export { emptyMirror, Hlc };

/** Delete a row the user removed. The next sync's stamp notices it's gone and records the delete. */
export function recordDelete(d: Data, tbl: "annotations" | "bookmarks" | "notes" | "cards", key: string) {
  delete d[tbl][key];
  if (tbl === "cards") for (const [rk, r] of Object.entries(d.reviews)) if (r.card_id === key) delete d.reviews[rk];
}
