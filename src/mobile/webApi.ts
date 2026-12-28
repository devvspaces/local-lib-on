// Mobile web build: replaces @/lib/api (aliased in vite.mobile.config.ts). Same `api` shape the readers use,
// backed by the synced rows in IndexedDB instead of Tauri commands. Book ids are local numbers mapped to uids.
import { primaryFile as primaryFileReal } from "../lib/api";
import type { Annotation, Book, BookFile, BookFormat, Bookmark, LibraryFilter, Note, Progress } from "../lib/api";
import { data, touch } from "./store/db";
import { recordDelete } from "./sync/merge";
import { now, parseJson, str, type Row } from "./sync/types";
export type * from "../lib/api";
export { fileUrl } from "./fileUrls";

// ── Stable local ids ─────────────────────────────────────
const ID_KEY = "local-lib-mobile-ids";
const ids: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(ID_KEY) ?? "{}"); } catch { return {}; } })();
let nextId = Math.max(0, ...Object.values(ids)) + 1;
const byId = new Map(Object.entries(ids).map(([u, i]) => [i, u]));

export function idOf(uid: string): number {
  let id = ids[uid];
  if (!id) { id = ids[uid] = nextId++; byId.set(id, uid); try { localStorage.setItem(ID_KEY, JSON.stringify(ids)); } catch { /* ignore */ } }
  return id;
}
export function uidOf(id: number): string {
  const u = byId.get(id);
  if (!u) throw new Error(`Unknown book ${id}`);
  return u;
}

const uuid = () => crypto.randomUUID();
const num = (v: unknown) => (typeof v === "number" ? v : null);

// ── Row ⇄ app types ─────────────────────────────────────
export function toBook(r: Row): Book {
  const uid = str(r.uid)!;
  const fileRefs = parseJson<{ hash?: string; format?: string; name?: string; size?: number }[]>(r.files, []);
  const files: BookFile[] = fileRefs.filter((f) => f.hash && f.format).map((f, i) => ({ id: i + 1, path: f.hash!, format: f.format as BookFormat, size: f.size ?? 0, missing: false }));
  return {
    id: idOf(uid),
    title: str(r.title) ?? "Untitled",
    subtitle: str(r.subtitle),
    authors: parseJson<string[]>(r.authors, []),
    year: num(r.year),
    language: str(r.language),
    publisher: str(r.publisher),
    isbn: str(r.isbn),
    doi: str(r.doi),
    series: str(r.series),
    series_index: num(r.series_index),
    description: str(r.description),
    edition: str(r.edition),
    place: str(r.place),
    num_pages: num(r.num_pages),
    item_type: (str(r.item_type) ?? "book") as Book["item_type"],
    short_title: str(r.short_title),
    metadata_source: str(r.metadata_source),
    cover_path: null,
    rating: num(r.rating),
    status: (str(r.status) ?? "unread") as Book["status"],
    favorite: r.favorite === 1,
    added_at: str(r.added_at) ?? "",
    last_opened_at: str(lastOpened()[uid]) ?? null,
    percent: num(data.progress[uid]?.percent) ?? 0,
    files,
    tags: parseJson<{ name: string; color: string | null }[]>(r.tags, []).map((t, i) => ({ id: i + 1, name: t.name, color: t.color ?? null })),
    collection_ids: [],
    identifiers: [],
    enriched: true,
  };
}

function toAnnotation(r: Row): Annotation {
  return {
    id: str(r.id)!,
    book_id: idOf(str(r.book_uid)!),
    kind: str(r.kind) as Annotation["kind"],
    color: str(r.color),
    anchor: parseJson(r.anchor, { cfi: "" }),
    page_label: str(r.page_label),
    text: str(r.text),
    comment: str(r.comment),
    tags: parseJson<string[]>(r.tags, []),
    style: parseJson(r.style, null),
    created_at: str(r.created_at) ?? "",
    updated_at: str(r.updated_at) ?? "",
  };
}

const toBookmark = (r: Row): Bookmark => ({ id: str(r.id)!, book_id: idOf(str(r.book_uid)!), locator: parseJson(r.locator, { page: 1 }), label: str(r.label), created_at: str(r.created_at) ?? "" });
const toNote = (r: Row): Note => ({ id: str(r.id)!, book_id: r.book_uid ? idOf(str(r.book_uid)!) : null, title: str(r.title) ?? "", body: str(r.body) ?? "", created_at: str(r.created_at) ?? "", updated_at: str(r.updated_at) ?? "" });
const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));

// "Last opened" is local to this phone (the desktop doesn't sync it either).
const LO_KEY = "local-lib-mobile-opened";
const lastOpened = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(LO_KEY) ?? "{}"); } catch { return {}; } };

// ── The api ──────────────────────────────────────────────
const sortBooks = (books: Book[], f: LibraryFilter) => {
  const key = f.sort ?? "opened";
  const cmp: Record<string, (a: Book, b: Book) => number> = {
    title: (a, b) => a.title.localeCompare(b.title),
    author: (a, b) => (a.authors[0] ?? "").localeCompare(b.authors[0] ?? ""),
    year: (a, b) => (a.year ?? 0) - (b.year ?? 0),
    added: (a, b) => a.added_at.localeCompare(b.added_at),
    progress: (a, b) => a.percent - b.percent,
    opened: (a, b) => (a.last_opened_at ?? "").localeCompare(b.last_opened_at ?? "") || a.added_at.localeCompare(b.added_at),
  };
  books.sort(cmp[key] ?? cmp.opened);
  if (f.desc ?? (key === "opened" || key === "added" || key === "progress")) books.reverse();
  return books;
};

export const api = {
  async listBooks(filter: LibraryFilter = {}) {
    const q = filter.text?.toLowerCase().trim();
    let books = Object.values(data.books).map(toBook);
    if (q) books = books.filter((b) => `${b.title} ${b.subtitle ?? ""} ${b.authors.join(" ")} ${b.series ?? ""}`.toLowerCase().includes(q));
    if (filter.status) books = books.filter((b) => b.status === filter.status);
    if (filter.favorite) books = books.filter((b) => b.favorite);
    return sortBooks(books, filter);
  },
  async getBook(id: number) {
    const r = data.books[uidOf(id)];
    if (!r) throw new Error("This book was removed.");
    return toBook(r);
  },
  async markOpened(id: number) {
    const lo = lastOpened();
    lo[uidOf(id)] = now();
    try { localStorage.setItem(LO_KEY, JSON.stringify(lo)); } catch { /* ignore */ }
    const b = data.books[uidOf(id)];
    if (b && b.status === "unread") { b.status = "reading"; b.updated_at = now(); touch("books"); }
  },

  async getProgress(bookId: number): Promise<Progress> {
    const p = data.progress[uidOf(bookId)];
    return { book_id: bookId, locator: parseJson(p?.locator, null), percent: num(p?.percent) ?? 0, settings: parseJson(p?.settings, null), updated_at: str(p?.updated_at) };
  },
  async saveProgress(p: Progress) {
    const uid = uidOf(p.book_id);
    const prev = data.progress[uid];
    data.progress[uid] = {
      book_uid: uid,
      locator: p.locator ? json(p.locator) : prev?.locator ?? null,
      percent: p.percent,
      settings: p.settings ? json(p.settings) : prev?.settings ?? null,
      updated_at: now(),
    };
    const b = data.books[uid];
    if (b && p.percent >= 0.995 && b.status !== "finished") { b.status = "finished"; b.updated_at = now(); }
    touch("progress", "books");
  },
  async logSession() { /* reading stats stay on the desktop */ },

  async listAnnotations(bookId?: number) {
    const uid = bookId === undefined ? null : uidOf(bookId);
    return Object.values(data.annotations).filter((a) => !uid || a.book_uid === uid).map(toAnnotation);
  },
  async upsertAnnotation(a: Partial<Annotation> & Pick<Annotation, "book_id" | "kind" | "anchor">) {
    const id = a.id || uuid();
    const prev = data.annotations[id];
    const ts = now();
    data.annotations[id] = {
      id, book_uid: uidOf(a.book_id), kind: a.kind, color: a.color ?? null, anchor: json(a.anchor), page_label: a.page_label ?? null,
      text: a.text ?? null, comment: a.comment ?? null, tags: JSON.stringify(a.tags ?? []), style: json(a.style ?? null),
      created_at: str(prev?.created_at) ?? ts, updated_at: ts,
    };
    touch("annotations");
    return toAnnotation(data.annotations[id]);
  },
  async deleteAnnotation(id: string) { recordDelete(data, "annotations", id); touch("annotations", "tombstones"); },

  async listBookmarks(bookId: number) {
    const uid = uidOf(bookId);
    return Object.values(data.bookmarks).filter((m) => m.book_uid === uid).map(toBookmark).sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async upsertBookmark(b: Partial<Bookmark> & Pick<Bookmark, "book_id" | "locator">) {
    const id = b.id || uuid();
    const prev = data.bookmarks[id];
    const ts = now();
    data.bookmarks[id] = { id, book_uid: uidOf(b.book_id), locator: json(b.locator), label: b.label ?? null, created_at: str(prev?.created_at) ?? ts, updated_at: ts };
    touch("bookmarks");
    return id;
  },
  async deleteBookmark(id: string) { recordDelete(data, "bookmarks", id); touch("bookmarks", "tombstones"); },

  async listNotes(bookId: number | null, all = false) {
    const uid = bookId === null ? null : uidOf(bookId);
    return Object.values(data.notes).filter((n) => all || (n.book_uid ?? null) === uid).map(toNote).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },
  async upsertNote(n: Partial<Note>) {
    const id = n.id || uuid();
    const prev = data.notes[id];
    const ts = now();
    data.notes[id] = { id, book_uid: n.book_id ? uidOf(n.book_id) : null, title: n.title ?? "", body: n.body ?? "", created_at: str(prev?.created_at) ?? ts, updated_at: ts };
    touch("notes");
    return toNote(data.notes[id]);
  },
  async deleteNote(id: string) { recordDelete(data, "notes", id); touch("notes", "tombstones"); },
};

export const coverUrl = (_b: Pick<Book, "cover_path" | "added_at">) => null;
export const primaryFile = primaryFileReal;
