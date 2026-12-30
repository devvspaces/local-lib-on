// Sync format v2: a state-based CRDT. Rust twin: src-tauri/src/crdt.rs — keep the two identical; the
// fixtures in __fixtures__/crdt-*.json are checked by both test suites.
//
// Every device keeps a *mirror* of the synced library: per table, per row key, every field's value and the
// hybrid-logical-clock time it was last written. Merging two mirrors takes, field by field, the value with the
// larger clock. That merge is commutative, associative and idempotent, so devices that have seen the same
// writes hold the same library, whatever order they synced in and however long they were apart.
//
//  • Writes are not stamped as they happen. At sync time the live library is compared with the mirror and every
//    field that differs gets a fresh clock ("stamping"), so no write path can forget to mark a change.
//  • A delete is the field `_del` = 1 with its own clock. A row is visible unless `_del` is newer than all of
//    its other fields: an edit made after a delete (on a device that hadn't seen it) brings the row back.
//    Deleted rows keep their data in the mirror so merging stays order-independent.
//  • Tags, collection membership and files are one field per element (`tag:<name>`, `col:<uid>`,
//    `file:<hash>`), so adding and removing different ones on two devices merges both ways. Files are add-only.
//  • A note body edited on two devices without either seeing the other's edit keeps both: the loser becomes a
//    "conflict copy" note, with an id derived from its clock so every device creates the same one.
//  • Two uids holding the same file content are one book: the smaller uid wins on every device.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export interface MRow { d: Record<string, Json>; c: Record<string, string>; /** note body: clocks of the versions it replaced */ h?: string[] }
export const MTABLES = ["books", "collections", "annotations", "bookmarks", "notes", "progress", "cards", "plans", "reviews", "chats"] as const;
export type MTable = (typeof MTABLES)[number];
export type Mirror = Record<MTable, Record<string, MRow>>;
export const emptyMirror = (): Mirror => ({ books: {}, collections: {}, annotations: {}, bookmarks: {}, notes: {}, progress: {}, cards: {}, plans: {}, reviews: {}, chats: {} });
/** A v1-shaped row: what the app's tables hold (JSON columns as strings). */
export type Row = Record<string, unknown>;
export type Live = Partial<Record<MTable, Record<string, Row>>>;

// ── Hybrid logical clock ─────────────────────────────────────────────
// "<ms, 13 digits>-<counter, 4 digits>-<device id>": compares as a plain string, ties broken by device.
export const ZERO = "0000000000000-0000-";
const pad = (n: number, w: number) => String(Math.max(0, Math.floor(n))).padStart(w, "0");
export const clockAt = (ms: number, n: number, dev: string) => `${pad(ms, 13)}-${pad(n, 4)}-${dev}`;
export const clockMs = (c: string) => Number(c.slice(0, 13)) || 0;
export const clockIso = (c: string) => new Date(clockMs(c)).toISOString();
/** A v1 row's ISO time as a clock (old devices and the first v2 sync). */
export function fromIso(iso: unknown, dev: string): string {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? clockAt(ms, 0, dev) : ZERO;
}

export class Hlc {
  constructor(public dev: string, public ms = 0, public n = 0) {}
  static parse(dev: string, last?: string | null) { const h = new Hlc(dev); if (last) h.observe(last); return h; }
  /** A clock later than every one this device has made or seen. */
  tick(now = Date.now()): string {
    if (now > this.ms) { this.ms = now; this.n = 0; } else if (++this.n > 9999) { this.ms++; this.n = 0; }
    return clockAt(this.ms, this.n, this.dev);
  }
  observe(c: string) {
    const ms = clockMs(c), n = Number(c.slice(14, 18)) || 0;
    if (ms > this.ms || (ms === this.ms && n > this.n)) { this.ms = ms; this.n = n; }
  }
  get last() { return clockAt(this.ms, this.n, this.dev); }
}

// ── Values ───────────────────────────────────────────────────────────
/** Canonical text of a value: sorted keys, integral numbers without ".0" — so equal values compare equal. */
export function canon(v: unknown): string {
  if (v === undefined || v === null) return "null";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "null";
  if (typeof v === "boolean" || typeof v === "string") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (typeof v === "object") return `{${Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return "null";
}
const same = (a: unknown, b: unknown) => canon(a) === canon(b);
const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || v === "[]";
const strOr = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
function parse<T>(v: unknown, fallback: T): T { if (typeof v !== "string") return fallback; try { return JSON.parse(v) as T; } catch { return fallback; } }

// ── Table shapes: v1 row ⇄ fields ───────────────────────────────────
const BOOK_FIELDS = ["title", "subtitle", "authors", "year", "language", "publisher", "isbn", "doi", "series", "series_index", "description", "edition", "place",
  "num_pages", "item_type", "short_title", "metadata_source", "rating", "status", "favorite", "added_at", "cover"];
/** Book fields whose empty value must never beat a real one when old data is first converted. */
const BOOK_METADATA = new Set(["title", "subtitle", "authors", "year", "language", "publisher", "isbn", "doi", "series", "series_index", "description", "edition", "place", "num_pages", "short_title", "cover"]);
const PLAIN: Record<MTable, string[]> = {
  books: BOOK_FIELDS,
  collections: ["name", "sort", "parent_uid"],
  annotations: ["book_uid", "kind", "color", "anchor", "page_label", "text", "comment", "tags", "style", "created_at"],
  bookmarks: ["book_uid", "locator", "label", "created_at"],
  notes: ["book_uid", "title", "body", "created_at"],
  progress: ["settings"],
  cards: ["book_uid", "annotation_id", "front", "back", "kind", "media", "suspended", "created_at"],
  plans: ["title", "settings", "days", "active", "created_at"],
  reviews: ["card_id", "rating", "reviewed_at", "seconds"],
  chats: ["turns", "mode", "scope"],
};
const KEY: Record<MTable, string> = { books: "uid", collections: "uid", annotations: "id", bookmarks: "id", notes: "id", progress: "book_uid", cards: "id", plans: "id", reviews: "", chats: "book_uid" };
export const keyOf = (t: MTable, r: Row): string | null => (t === "reviews" ? (strOr(r.card_id) && strOr(r.reviewed_at) ? `${r.card_id}|${r.reviewed_at}` : null) : strOr(r[KEY[t]]));

type FileRef = { hash?: string; format?: string; name?: string; size?: number };

/** A row's synced fields. Absent and null mean the same thing. */
export function flatten(t: MTable, r: Row): Record<string, Json> {
  const f: Record<string, Json> = {};
  for (const k of PLAIN[t]) { const v = r[k]; if (v !== undefined && v !== null) f[k] = v as Json; }
  if (t === "books") {
    for (const x of parse<FileRef[]>(r.files, [])) if (x?.hash) f[`file:${x.hash}`] = { format: x.format ?? null, name: x.name ?? null, size: x.size ?? null };
    for (const x of parse<{ name?: string; color?: string | null }[]>(r.tags, [])) if (x?.name) f[`tag:${x.name}`] = x.color ?? "";
    for (const u of parse<string[]>(r.collections, [])) if (typeof u === "string") f[`col:${u}`] = 1;
  } else if (t === "progress") {
    f.pos = { locator: (r.locator ?? null) as Json, percent: num(r.percent) ?? 0 };
  } else if (t === "cards") {
    f.sched = { fsrs: (r.fsrs ?? "{}") as Json, due: (r.due ?? null) as Json, is_new: num(r.is_new) ?? 1 };
  }
  return f;
}

/** Fields back to a v1 row (without `updated_at`). */
export function assemble(t: MTable, key: string, f: Record<string, Json>): Row {
  const r: Row = {};
  if (t === "reviews") { const i = key.lastIndexOf("|"); r.card_id = key.slice(0, i); r.reviewed_at = key.slice(i + 1); } else r[KEY[t]] = key;
  for (const k of PLAIN[t]) r[k] = f[k] ?? null;
  if (t === "books") {
    const files: FileRef[] = [], tags: { name: string; color: string | null }[] = [], cols: string[] = [];
    for (const [k, v] of Object.entries(f).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (v === null) continue;
      if (k.startsWith("file:")) { const o = v as Record<string, Json>; files.push({ hash: k.slice(5), format: (o.format as string) ?? undefined, name: (o.name as string) ?? undefined, size: (o.size as number) ?? undefined }); }
      else if (k.startsWith("tag:")) tags.push({ name: k.slice(4), color: v === "" ? null : (v as string) });
      else if (k.startsWith("col:")) cols.push(k.slice(4));
    }
    r.files = JSON.stringify(files); r.tags = JSON.stringify(tags); r.collections = JSON.stringify(cols);
    r.authors = r.authors ?? "[]"; r.item_type = r.item_type ?? "book"; r.status = r.status ?? "unread"; r.favorite = r.favorite ?? 0;
  } else if (t === "progress") {
    const p = (f.pos ?? {}) as Record<string, Json>;
    r.locator = p.locator ?? null; r.percent = num(p.percent) ?? 0;
  } else if (t === "cards") {
    const s = (f.sched ?? {}) as Record<string, Json>;
    r.fsrs = s.fsrs ?? "{}"; r.due = s.due ?? null; r.is_new = num(s.is_new) ?? 1;
    r.back = r.back ?? ""; r.kind = r.kind ?? "basic"; r.suspended = r.suspended ?? 0;
  } else if (t === "annotations") r.tags = r.tags ?? "[]";
  else if (t === "plans") r.active = r.active ?? 1;
  else if (t === "notes") { r.title = r.title ?? ""; r.body = r.body ?? ""; }
  return r;
}

// ── Rows ─────────────────────────────────────────────────────────────
export function visible(r: MRow): boolean {
  if (r.d._del !== 1) return true;
  const del = r.c._del ?? ZERO;
  return Object.entries(r.c).some(([k, c]) => k !== "_del" && c > del);
}
export function maxClock(r: MRow): string {
  let m = ZERO;
  for (const c of Object.values(r.c)) if (c > m) m = c;
  return m;
}
const HISTORY = 20;

// ── Stamping: live library → mirror ─────────────────────────────────
export interface StampOptions {
  /** First v2 sync: date the existing data by its `updated_at` instead of now, and let empty metadata lose. */
  migrating?: boolean;
  /** Keys whose absence from the live library is not a delete (rows the device couldn't store). */
  keep?: (t: MTable, key: string) => boolean;
}

/** Give every changed field a clock. Returns the number of rows that changed. */
export function stamp(m: Mirror, live: Live, hlc: Hlc, dev: string, opts: StampOptions = {}): number {
  let changed = 0;
  let now: string | null = null;
  const tick = () => (now ??= hlc.tick());
  for (const t of MTABLES) {
    const rows = live[t];
    if (!rows) continue;
    const mt = m[t];
    for (const [key, row] of Object.entries(rows)) {
      const f = flatten(t, row);
      const prev = mt[key];
      const r: MRow = prev ?? { d: {}, c: {} };
      const fresh = !prev;
      // A book this device never identified (no metadata_source: title from the filename or the file itself)
      // yields its metadata to any identified or hand-edited copy elsewhere; so does an empty value.
      const weak = fresh && t === "books" && !row.metadata_source;
      const when = (field: string, v: Json) => {
        if (fresh && t === "books" && BOOK_METADATA.has(field) && (weak || isEmpty(v))) return ZERO;
        if (!opts.migrating || !fresh) return tick();
        return fromIso(row.updated_at ?? row.reviewed_at ?? row.created_at, dev);
      };
      let rowChanged = false;
      const fields = new Set([...Object.keys(f), ...Object.keys(r.d)]);
      fields.delete("_del");
      for (const k of fields) {
        const nv = f[k] ?? null;
        if (nv === null && (k.startsWith("file:") || (t === "books" && k === "cover"))) continue; // add-only: a file or cover this device lacks is not deleted everywhere
        const ov = r.d[k] ?? null;
        if (same(nv, ov) && (r.c[k] !== undefined || nv === null)) continue;
        if (t === "notes" && k === "body" && r.c.body) r.h = [...(r.h ?? []), r.c.body].slice(-HISTORY);
        if (nv === null) delete r.d[k]; else r.d[k] = nv;
        r.c[k] = when(k, nv);
        rowChanged = true;
      }
      if (!visible(r)) { r.d._del = 0; r.c._del = tick(); rowChanged = true; } // re-created here
      if (rowChanged) { mt[key] = r; changed++; }
    }
    for (const [key, r] of Object.entries(mt)) {
      if (rows[key] || !visible(r) || opts.keep?.(t, key)) continue;
      r.d._del = 1; r.c._del = tick(); changed++;
    }
  }
  return changed;
}

// ── Merge: mirror ∪ mirror ───────────────────────────────────────────
export interface MergeResult {
  /** "table|key" of rows whose visible content changed locally. */
  changed: Set<string>;
  conflicts: number;
  /** Local book uids renamed to the canonical uid of the same file. */
  renamed: Record<string, string>;
  /** Whether the local mirror changed at all (including deleted rows and note history), i.e. needs saving and pushing. */
  modified: boolean;
}

let mods = 0; // writes made by the merge in progress

const conflictId = (id: string, clock: string) => `${id}~${clock.replace(/[^0-9a-z]/gi, "")}`;

/** Merge field `k` of `src` into `dst`. Returns true if `dst` changed. */
function mergeField(dst: MRow, src: MRow, k: string): boolean {
  const sc = src.c[k];
  if (sc === undefined) return false;
  const dc = dst.c[k];
  const sv = src.d[k] ?? null, dv = dst.d[k] ?? null;
  // Equal clocks (e.g. two never-identified copies at ZERO): a value beats an empty one, then the larger text.
  const take = dc === undefined || sc > dc || (sc === dc && (isEmpty(dv) !== isEmpty(sv) ? isEmpty(dv) : canon(sv) > canon(dv)));
  if (!take) return false;
  if (sv === null) delete dst.d[k]; else dst.d[k] = sv;
  dst.c[k] = sc;
  mods++;
  return true;
}

function mergeRow(t: MTable, key: string, dst: MRow, src: MRow, out: Mirror, res: MergeResult | null): boolean {
  // Concurrent note bodies: keep the losing version as its own note.
  if (t === "notes" && dst.c.body && src.c.body && dst.c.body !== src.c.body && !same(dst.d.body, src.d.body)) {
    const [win, lose] = src.c.body > dst.c.body ? [src, dst] : [dst, src];
    const lc = lose.c.body;
    if (!(win.h ?? []).includes(lc)) {
      const id = conflictId(key, lc);
      const title = `${strOr(lose.d.title ?? win.d.title) ?? ""} (conflict copy)`;
      const copy: MRow = { d: { book_uid: win.d.book_uid ?? null, title, body: lose.d.body ?? "", created_at: win.d.created_at ?? null }, c: { book_uid: lc, title: lc, body: lc, created_at: lc } };
      if (copy.d.book_uid === null) { delete copy.d.book_uid; delete copy.c.book_uid; }
      if (copy.d.created_at === null) { delete copy.d.created_at; delete copy.c.created_at; }
      const existing = out.notes[id];
      if (!existing) { out.notes[id] = copy; mods++; if (res) { res.changed.add(`notes|${id}`); res.conflicts++; } }
      else if (mergeRow("notes", id, existing, copy, out, null) && res) res.changed.add(`notes|${id}`);
    }
  }
  const before = visible(dst) ? canon(dst.d) : null;
  let any = false;
  for (const k of Object.keys(src.c)) if (mergeField(dst, src, k)) any = true;
  if (t === "notes" && (src.h || dst.h)) {
    // Versions known to precede the body that won: the union of both sides' (order-independent).
    const keep = [...new Set([...(dst.h ?? []), ...(src.h ?? [])])].filter((c) => !dst.c.body || c < dst.c.body).sort().slice(-HISTORY);
    if (canon(keep) !== canon(dst.h ?? [])) { if (keep.length) dst.h = keep; else delete dst.h; mods++; }
  }
  const after = visible(dst) ? canon(dst.d) : null;
  return any && before !== after;
}

/** Union-find over books that share a file: each group's canonical uid is its smallest. */
function aliases(...ms: Mirror[]): Record<string, string> {
  const parent: Record<string, string> = {};
  const find = (u: string): string => { while (parent[u] && parent[u] !== u) u = parent[u]; return u; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra === rb) return; if (ra < rb) parent[rb] = ra; else parent[ra] = rb; };
  const byHash: Record<string, string> = {};
  for (const m of ms) for (const [uid, r] of Object.entries(m.books)) {
    if (!visible(r)) continue; // a deleted duplicate must not take the live book down with it
    parent[uid] ??= uid;
    for (const [k, v] of Object.entries(r.d)) {
      if (!k.startsWith("file:") || v === null) continue;
      const h = k.slice(5);
      if (byHash[h]) union(byHash[h], uid); else byHash[h] = uid;
    }
  }
  const out: Record<string, string> = {};
  for (const u of Object.keys(parent)) { const c = find(u); if (c !== u) out[u] = c; }
  return out;
}

function renameRefs(v: Json, map: Record<string, string>): Json {
  if (Array.isArray(v)) return v.map((x) => renameRefs(x, map));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "book_uid" && typeof x === "string" && map[x] ? map[x] : renameRefs(x, map)]));
  return v;
}

/** Rewrite uids to their canonical form in place. Returns the renamed keys of `m.books`. */
function canonicalize(m: Mirror, map: Record<string, string>): Record<string, string> {
  const renamed: Record<string, string> = {};
  if (!Object.keys(map).length) return renamed;
  const fix = (r: MRow) => {
    if (typeof r.d.book_uid === "string" && map[r.d.book_uid]) r.d.book_uid = map[r.d.book_uid];
    for (const k of ["settings", "days"]) {
      const s = r.d[k];
      if (typeof s === "string" && s.includes("book_uid")) { const j = parse<Json>(s, null); if (j !== null) r.d[k] = JSON.stringify(renameRefs(j, map)); }
    }
  };
  for (const t of MTABLES) {
    for (const r of Object.values(m[t])) fix(r);
    if (t !== "books" && t !== "progress" && t !== "chats") continue;
    for (const [key, r] of Object.entries(m[t])) {
      const to = map[key];
      if (!to) continue;
      delete m[t][key];
      mods++;
      if (m[t][to]) mergeRow(t, to, m[t][to], r, m, null); else m[t][to] = r;
      if (t === "books") renamed[key] = to;
    }
  }
  return renamed;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Merge `remote` into `local` (mutated). `remote` is not changed. */
export function mergeMirror(local: Mirror, remoteIn: Mirror): MergeResult {
  const remote = clone(remoteIn);
  for (const t of MTABLES) { local[t] ??= {}; remote[t] ??= {}; }
  const res: MergeResult = { changed: new Set(), conflicts: 0, renamed: {}, modified: false };
  const map = aliases(local, remote);
  mods = 0;
  res.renamed = canonicalize(local, map);
  for (const [from, to] of Object.entries(res.renamed)) { res.changed.add(`books|${from}`); res.changed.add(`books|${to}`); }
  const localMods = mods;
  canonicalize(remote, map);
  mods = localMods;
  for (const t of MTABLES) {
    for (const [key, src] of Object.entries(remote[t])) {
      const dst = local[t][key];
      if (!dst) { local[t][key] = clone(src); mods++; if (visible(src)) res.changed.add(`${t}|${key}`); continue; }
      if (mergeRow(t, key, dst, src, local, res)) res.changed.add(`${t}|${key}`);
    }
  }
  res.modified = mods > 0;
  return res;
}

/** Every clock in a mirror (to move this device's clock past them). */
export function observeAll(m: Mirror, hlc: Hlc) {
  for (const t of MTABLES) for (const r of Object.values(m[t] ?? {})) for (const c of Object.values(r.c)) hlc.observe(c);
}

// ── Wire format ──────────────────────────────────────────────────────
export interface StateV2 {
  device_id: string;
  device_name: string;
  exported_at: string;
  /** 2 = carries `crdt`. Version 1 files (older apps) only have the row lists. */
  format?: number;
  clock?: string;
  crdt?: Mirror;
  // v1 lists, still written so apps that predate v2 keep syncing.
  books: Row[]; collections: Row[]; annotations: Row[]; bookmarks: Row[]; notes: Row[]; progress: Row[];
  cards: Row[]; reviews: Row[]; tombstones: Row[]; plans?: Row[];
}

const V1_TABLE: Partial<Record<MTable, string>> = { books: "books", collections: "collections", annotations: "annotations", bookmarks: "bookmarks", notes: "notes", cards: "cards", plans: "study_plans" };

/** The v1 lists for older apps: visible rows with `updated_at`, deletes as tombstones. */
export function toV1(m: Mirror): Omit<StateV2, "device_id" | "device_name" | "exported_at"> {
  const out = { books: [] as Row[], collections: [] as Row[], annotations: [] as Row[], bookmarks: [] as Row[], notes: [] as Row[], progress: [] as Row[], cards: [] as Row[], reviews: [] as Row[], tombstones: [] as Row[], plans: [] as Row[] };
  for (const t of MTABLES) {
    if (t === "chats") continue;
    for (const [key, r] of Object.entries(m[t] ?? {})) {
      if (visible(r)) out[t].push({ ...assemble(t, key, r.d), updated_at: clockIso(maxClock(r)) });
      else if (V1_TABLE[t]) out.tombstones.push({ tbl: V1_TABLE[t], key, deleted_at: clockIso(r.c._del ?? ZERO) });
    }
  }
  return out;
}

/** A v1 file (older app) as a mirror: every field dated by its row's `updated_at`. */
export function fromV1(st: StateV2): Mirror {
  const m = emptyMirror();
  const dev = st.device_id;
  const lists: [MTable, Row[] | undefined][] = [["books", st.books], ["collections", st.collections], ["annotations", st.annotations], ["bookmarks", st.bookmarks],
    ["notes", st.notes], ["progress", st.progress], ["cards", st.cards], ["reviews", st.reviews], ["plans", st.plans]];
  for (const [t, rows] of lists) {
    for (const row of rows ?? []) {
      const key = keyOf(t, row);
      if (!key) continue;
      const c = fromIso(row.updated_at ?? row.reviewed_at, dev);
      const f = flatten(t, row);
      const r: MRow = { d: f, c: {} };
      for (const [k, v] of Object.entries(f)) r.c[k] = t === "books" && BOOK_METADATA.has(k) && isEmpty(v) ? ZERO : c;
      m[t][key] = r;
    }
  }
  const tableOf = Object.fromEntries(Object.entries(V1_TABLE).map(([k, v]) => [v, k])) as Record<string, MTable>;
  for (const tb of st.tombstones ?? []) {
    const t = tableOf[strOr(tb.tbl) ?? ""], key = strOr(tb.key);
    if (!t || !key) continue;
    const c = fromIso(tb.deleted_at, dev);
    const r = (m[t][key] ??= { d: {}, c: {} });
    if (!r.c._del || c > r.c._del) { r.d._del = 1; r.c._del = c; }
  }
  return m;
}

/** The mirror another device published: its v2 section, or its v1 lists converted. */
export function remoteMirror(st: StateV2): Mirror {
  if (st.format && st.format >= 2 && st.crdt) { const m = emptyMirror(); for (const t of MTABLES) m[t] = st.crdt[t] ?? {}; return m; }
  return fromV1(st);
}

/**
 * Write the mirror's visible rows into the live tables (the phone's projection; the desktop writes SQLite).
 * `only`: "table|key" entries to update, or everything when omitted.
 */
export function project(m: Mirror, live: Live, only?: Set<string>) {
  for (const t of MTABLES) {
    const rows = (live[t] ??= {});
    const keys = only ? [...only].filter((x) => x.startsWith(`${t}|`)).map((x) => x.slice(t.length + 1)) : [...new Set([...Object.keys(m[t]), ...Object.keys(rows)])];
    for (const key of keys) {
      const r = m[t][key];
      if (r && visible(r)) rows[key] = { ...assemble(t, key, r.d), updated_at: clockIso(maxClock(r)) };
      else if (r || !only) delete rows[key];
    }
  }
}
