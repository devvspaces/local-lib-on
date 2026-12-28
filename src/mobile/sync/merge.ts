// TypeScript port of `cloudsync::merge` / `cloudsync::export` (src-tauri/src/cloudsync.rs).
// Keep the two in step: same table order, last-writer-wins on `updated_at`, tombstones, note conflict copies.
import { newer, now, parseJson, reviewKey, str, tombKey, type Data, type Row, type State, type SyncReport } from "./types";

type FileRef = { hash?: string; format?: string; name?: string; size?: number };

const tomb = (d: Data, tbl: string, key: string) => str(d.tombstones[tombKey(tbl, key)]?.deleted_at);

/** Union of two books' `files` JSON strings by hash (the phone has no files of its own to lose). */
function unionFiles(a: unknown, b: unknown): string {
  const out = new Map<string, FileRef>();
  for (const f of [...parseJson<FileRef[]>(a, []), ...parseJson<FileRef[]>(b, [])]) if (f?.hash && !out.has(f.hash)) out.set(f.hash, f);
  return JSON.stringify([...out.values()]);
}

/** Point every row of `from` at `to` (a book adopted another device's uid). */
function renameBook(d: Data, from: string, to: string) {
  const b = d.books[from];
  delete d.books[from];
  d.books[to] = { ...b, uid: to };
  for (const t of ["annotations", "bookmarks", "notes", "cards"] as const) for (const r of Object.values(d[t])) if (r.book_uid === from) r.book_uid = to;
  if (d.progress[from]) { d.progress[to] = { ...d.progress[from], book_uid: to }; delete d.progress[from]; }
}

/** Delete a book and what SQLite's ON DELETE CASCADE would take with it (their delete triggers write tombstones too). */
function deleteBook(d: Data, uid: string, at: string) {
  delete d.books[uid];
  delete d.progress[uid];
  for (const t of ["annotations", "bookmarks", "notes", "cards"] as const) {
    for (const [k, r] of Object.entries(d[t])) if (r.book_uid === uid) { delete d[t][k]; addTomb(d, t, k, at); }
  }
}

function addTomb(d: Data, tbl: string, key: string, at: string) {
  const k = tombKey(tbl, key);
  const prev = str(d.tombstones[k]?.deleted_at);
  d.tombstones[k] = { tbl, key, deleted_at: prev && prev > at ? prev : at };
}

/** Merge another device's state into `d` (mutates). `since` = when we last merged that device. */
export function merge(d: Data, st: State, since: string | null, report: SyncReport) {
  // Collections first (books reference them).
  for (const col of st.collections ?? []) {
    const uid = str(col.uid);
    if (!uid) continue;
    if (newer(tomb(d, "collections", uid), col.updated_at)) continue;
    const local = d.collections[uid];
    if (!local || newer(col.updated_at, local.updated_at)) {
      d.collections[uid] = { uid, name: str(col.name) ?? "", sort: typeof col.sort === "number" ? col.sort : 0, parent_uid: local?.parent_uid ?? null, updated_at: col.updated_at ?? null };
      report.applied++;
    }
  }
  for (const col of st.collections ?? []) {
    const uid = str(col.uid), p = str(col.parent_uid);
    if (uid && p && d.collections[uid] && d.collections[p]) d.collections[uid].parent_uid = p;
  }

  // Books: match by uid, else adopt a local book that holds the same file content.
  for (const b of st.books ?? []) {
    const uid = str(b.uid);
    if (!uid) continue;
    if (newer(tomb(d, "books", uid), b.updated_at)) continue;
    let local = d.books[uid];
    let adopted = false;
    if (!local) {
      const hashes = new Set(parseJson<FileRef[]>(b.files, []).map((f) => f?.hash).filter(Boolean));
      const match = Object.values(d.books).find((x) => parseJson<FileRef[]>(x.files, []).some((f) => f?.hash && hashes.has(f.hash)));
      if (match) {
        renameBook(d, str(match.uid)!, uid);
        local = d.books[uid];
        adopted = local.metadata_source !== "manual";
      }
    }
    if (local && !adopted && !newer(b.updated_at, local.updated_at)) {
      // Older metadata, but it may still tell us about files we can download.
      local.files = unionFiles(local.files, b.files);
      continue;
    }
    const tags = parseJson<{ name?: string }[]>(b.tags, []).filter((t) => t?.name);
    const cols = parseJson<string[]>(b.collections, []).filter((c) => d.collections[c]);
    d.books[uid] = {
      ...(local ?? { added_at: b.added_at ?? now() }),
      ...b,
      uid,
      authors: str(b.authors) ?? "[]",
      item_type: str(b.item_type) ?? "book",
      status: str(b.status) ?? "unread",
      favorite: typeof b.favorite === "number" ? b.favorite : 0,
      files: unionFiles(local?.files, b.files),
      tags: JSON.stringify(tags),
      collections: JSON.stringify(cols),
      updated_at: b.updated_at ?? null,
    };
    report.applied++;
  }

  const hasBook = (u: unknown) => typeof u === "string" && !!d.books[u];

  // Annotations / bookmarks: plain LWW keyed by uuid.
  for (const a of st.annotations ?? []) {
    const id = str(a.id), bu = str(a.book_uid);
    if (!id || !bu) continue;
    if (newer(tomb(d, "annotations", id), a.updated_at)) continue;
    if (!hasBook(bu)) continue;
    const local = d.annotations[id];
    if (local && !newer(a.updated_at, local.updated_at)) continue;
    d.annotations[id] = { ...a, tags: str(a.tags) ?? "[]", created_at: local?.created_at ?? a.created_at };
    report.applied++;
  }
  for (const m of st.bookmarks ?? []) {
    const id = str(m.id), bu = str(m.book_uid);
    if (!id || !bu) continue;
    if (newer(tomb(d, "bookmarks", id), m.updated_at)) continue;
    if (!hasBook(bu)) continue;
    const local = d.bookmarks[id];
    if (local && !newer(m.updated_at, local.updated_at)) continue;
    d.bookmarks[id] = { ...m, created_at: local?.created_at ?? m.created_at };
    report.applied++;
  }

  // Notes: LWW, but keep both when edited on both sides since the last merge.
  for (const n of st.notes ?? []) {
    const id = str(n.id);
    if (!id) continue;
    if (newer(tomb(d, "notes", id), n.updated_at)) continue;
    const bu = str(n.book_uid);
    if (bu && !hasBook(bu)) continue;
    const local = d.notes[id];
    const body = str(n.body) ?? "";
    if (local) {
      if (local.body === body) continue;
      const lu = str(local.updated_at) ?? "";
      const upd = str(n.updated_at);
      const changedHere = since !== null && lu > since;
      const changedThere = since !== null && upd !== null && upd > since;
      if (changedHere && changedThere) {
        const copy = `${id}-conflict-${st.device_id.slice(0, 6)}`;
        d.notes[copy] = { id: copy, book_uid: bu, title: `${str(n.title) ?? ""} (conflict copy from ${st.device_name})`, body, created_at: n.created_at, updated_at: upd };
        report.conflicts++;
        continue;
      }
      if (!newer(upd, lu)) continue;
    }
    d.notes[id] = { id, book_uid: bu, title: str(n.title) ?? "", body, created_at: local?.created_at ?? n.created_at, updated_at: n.updated_at ?? null };
    report.applied++;
  }

  for (const p of st.progress ?? []) {
    const bu = str(p.book_uid);
    if (!bu || !hasBook(bu)) continue;
    const local = d.progress[bu];
    if (local && !newer(p.updated_at, local.updated_at)) continue;
    d.progress[bu] = { book_uid: bu, locator: p.locator ?? null, percent: typeof p.percent === "number" ? p.percent : 0, settings: p.settings ?? null, updated_at: p.updated_at ?? null };
    report.applied++;
  }

  for (const k of st.cards ?? []) {
    const id = str(k.id);
    if (!id) continue;
    if (newer(tomb(d, "cards", id), k.updated_at)) continue;
    const local = d.cards[id];
    if (local && !newer(k.updated_at, local.updated_at)) continue;
    const bu = str(k.book_uid);
    const ann = str(k.annotation_id);
    d.cards[id] = {
      ...k,
      book_uid: bu && hasBook(bu) ? bu : null,
      annotation_id: ann && d.annotations[ann] ? ann : null,
      back: str(k.back) ?? "",
      fsrs: str(k.fsrs) ?? "{}",
      is_new: typeof k.is_new === "number" ? k.is_new : 1,
      suspended: typeof k.suspended === "number" ? k.suspended : 0,
      kind: str(k.kind) ?? "basic",
      created_at: local?.created_at ?? k.created_at,
    };
    report.applied++;
  }

  // Study plans travel in their uid form (book_uid inside settings/days), which is what the phone stores.
  for (const p of st.plans ?? []) {
    const id = str(p.id);
    if (!id) continue;
    if (newer(tomb(d, "study_plans", id), p.updated_at)) continue;
    const local = d.plans[id];
    if (local && !newer(p.updated_at, local.updated_at)) continue;
    d.plans[id] = { ...p, active: typeof p.active === "number" ? p.active : 1, created_at: local?.created_at ?? p.created_at };
    report.applied++;
  }

  for (const r of st.reviews ?? []) {
    const card = str(r.card_id), at = str(r.reviewed_at);
    if (!card || !at) continue;
    const k = reviewKey(r);
    if (!d.reviews[k] && d.cards[card]) d.reviews[k] = { card_id: card, rating: typeof r.rating === "number" ? r.rating : 3, reviewed_at: at, seconds: typeof r.seconds === "number" ? r.seconds : null };
  }

  // Deletions: remove the local row if it wasn't changed after the deletion.
  const tableOf: Record<string, keyof Data> = { books: "books", annotations: "annotations", bookmarks: "bookmarks", notes: "notes", cards: "cards", study_plans: "plans", collections: "collections" };
  for (const t of st.tombstones ?? []) {
    const tbl = str(t.tbl), key = str(t.key), at = str(t.deleted_at);
    if (!tbl || !key || !at || !tableOf[tbl]) continue;
    const local = d[tableOf[tbl]][key];
    const lu = str(local?.updated_at);
    if (local && lu !== null && lu < at) {
      if (tbl === "books") deleteBook(d, key, at);
      else {
        delete d[tableOf[tbl]][key];
        if (tbl === "cards") for (const [rk, r] of Object.entries(d.reviews)) if (r.card_id === key) delete d.reviews[rk];
        if (tbl === "collections") for (const b of Object.values(d.books)) b.collections = JSON.stringify(parseJson<string[]>(b.collections, []).filter((c) => c !== key));
      }
      report.deleted++;
    }
    addTomb(d, tbl, key, at);
  }
}

const pick = (r: Row, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));

const BOOK_KEYS = ["uid", "title", "subtitle", "authors", "year", "language", "publisher", "isbn", "doi", "series", "series_index", "description", "edition", "place",
  "num_pages", "item_type", "short_title", "metadata_source", "rating", "status", "favorite", "added_at", "updated_at", "files", "tags", "collections"];

/** This device's full state, in the shape `cloudsync::export` writes. */
export function exportState(d: Data, deviceId: string, deviceName: string): State {
  return {
    device_id: deviceId,
    device_name: deviceName,
    exported_at: now(),
    books: Object.values(d.books).map((b) => pick(b, BOOK_KEYS)),
    collections: Object.values(d.collections).map((c) => pick(c, ["uid", "name", "sort", "parent_uid", "updated_at"])),
    annotations: Object.values(d.annotations).map((a) => pick(a, ["id", "book_uid", "kind", "color", "anchor", "page_label", "text", "comment", "tags", "style", "created_at", "updated_at"])),
    bookmarks: Object.values(d.bookmarks).map((m) => pick(m, ["id", "book_uid", "locator", "label", "created_at", "updated_at"])),
    notes: Object.values(d.notes).map((n) => pick(n, ["id", "book_uid", "title", "body", "created_at", "updated_at"])),
    progress: Object.values(d.progress).map((p) => pick(p, ["book_uid", "locator", "percent", "settings", "updated_at"])),
    cards: Object.values(d.cards).map((k) => pick(k, ["id", "book_uid", "annotation_id", "front", "back", "fsrs", "due", "is_new", "suspended", "kind", "media", "created_at", "updated_at"])),
    reviews: Object.values(d.reviews).map((r) => pick(r, ["card_id", "rating", "reviewed_at", "seconds"])),
    tombstones: Object.values(d.tombstones).map((t) => pick(t, ["tbl", "key", "deleted_at"])),
    plans: Object.values(d.plans).map((p) => pick(p, ["id", "title", "settings", "days", "active", "created_at", "updated_at"])),
  };
}

/** Record a local deletion (what the desktop's delete triggers do). */
export function recordDelete(d: Data, tbl: "annotations" | "bookmarks" | "notes" | "cards", key: string) {
  delete d[tbl][key];
  if (tbl === "cards") for (const [rk, r] of Object.entries(d.reviews)) if (r.card_id === key) delete d.reviews[rk];
  addTomb(d, tbl, key, now());
}
