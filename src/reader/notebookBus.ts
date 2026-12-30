// Pushes content into a notebook. An open notebook editor gets it live; when none is open for the book,
// the text is appended to the book's newest note in the database, so nothing is ever dropped.
import { api } from "@/lib/api";

export type NotebookInsert = { type: "insert"; markdown: string; bookId?: number | null; tabKey?: string };
type Sub = { f: (e: NotebookInsert) => void; bookId?: number | null; tabKey?: string };
const subs = new Set<Sub>();

/** Delivers to one open editor: the one in the same tab, else any editor of the same book. Returns how many received it. */
function emit(e: NotebookInsert): number {
  const list = [...subs];
  const target =
    (e.tabKey && list.find((s) => s.tabKey === e.tabKey && (e.bookId == null || s.bookId === e.bookId))) ||
    list.find((s) => (s.bookId ?? null) === (e.bookId ?? null)) ||
    (e.bookId == null && e.tabKey == null ? list[0] : undefined);
  if (!target) return 0;
  target.f(e);
  return 1;
}

/** Appends `markdown` to the newest note of the book (creating one if needed). */
export async function appendToNotebook(bookId: number | null | undefined, markdown: string, title = "Notes") {
  const notes = await api.listNotes(bookId ?? null);
  const own = bookId == null ? notes.filter((n) => n.book_id == null) : notes.filter((n) => n.book_id === bookId);
  const note = own[0];
  if (note) {
    const sep = note.body && !note.body.endsWith("\n") ? "\n\n" : note.body ? "\n" : "";
    return api.upsertNote({ ...note, body: note.body + sep + markdown.replace(/^\n+/, "") });
  }
  return api.upsertNote({ book_id: bookId ?? null, title, body: markdown.replace(/^\n+/, "") });
}

export const notebookBus = {
  emit,
  /** Live delivery if an editor is open, otherwise saved straight to the database. Resolves once saved or delivered. */
  async send(e: Omit<NotebookInsert, "type">, title?: string): Promise<"live" | "saved"> {
    if (emit({ type: "insert", ...e })) return "live";
    await appendToNotebook(e.bookId, e.markdown, title);
    return "saved";
  },
  on: (f: (e: NotebookInsert) => void, where: { bookId?: number | null; tabKey?: string } = {}) => {
    const s: Sub = { f, ...where };
    subs.add(s);
    return () => { subs.delete(s); };
  },
};
