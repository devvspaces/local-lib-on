import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/lib/api";

// In-memory notes table standing in for the Tauri backend.
let notes: Note[] = [];
let clock = 0;
vi.mock("@/lib/api", () => ({
  api: {
    listNotes: async (bookId: number | null) => notes.filter((n) => (n.book_id ?? null) === bookId).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    upsertNote: async (n: Partial<Note>) => {
      const at = `2026-01-01T00:00:${String(++clock).padStart(2, "0")}Z`;
      const existing = notes.find((x) => x.id === n.id);
      const saved = { ...(existing ?? { id: `n${clock}`, created_at: at }), ...n, updated_at: at } as Note;
      notes = [...notes.filter((x) => x.id !== saved.id), saved];
      return saved;
    },
  },
}));
const { notebookBus } = await import("./notebookBus");

describe("notebookBus.send", () => {
  beforeEach(() => { notes = []; clock = 0; });

  it("saves to a new note for the book when no notebook is open (the 'Save to notebook does nothing' bug)", async () => {
    expect(await notebookBus.send({ markdown: "\n**Q:** why?\n\nbecause\n", bookId: 7, tabKey: "t1" }, "Notes — DDIA")).toBe("saved");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ book_id: 7, title: "Notes — DDIA", body: "**Q:** why?\n\nbecause\n" });
  });

  it("appends to the book's newest note", async () => {
    await notebookBus.send({ markdown: "first", bookId: 7 });
    await notebookBus.send({ markdown: "other book", bookId: 8 });
    await notebookBus.send({ markdown: "second", bookId: 7 });
    expect(notes.filter((n) => n.book_id === 7)).toHaveLength(1);
    expect(notes.find((n) => n.book_id === 7)!.body).toBe("first\n\nsecond");
  });

  it("hands it to the open editor of the same tab instead of writing behind its back", async () => {
    const t1 = vi.fn(), t2 = vi.fn();
    const off1 = notebookBus.on(t1, { bookId: 7, tabKey: "t1" });
    const off2 = notebookBus.on(t2, { bookId: 7, tabKey: "t2" });
    expect(await notebookBus.send({ markdown: "x", bookId: 7, tabKey: "t2" })).toBe("live");
    expect(t2).toHaveBeenCalledOnce();
    expect(t1).not.toHaveBeenCalled(); // two tabs never both insert
    expect(notes).toHaveLength(0);
    off1(); off2();
  });

  it("uses an editor of the same book in another tab rather than leaving it with a stale copy", async () => {
    const other = vi.fn();
    const off = notebookBus.on(other, { bookId: 7, tabKey: "t9" });
    expect(await notebookBus.send({ markdown: "x", bookId: 7, tabKey: "t1" })).toBe("live");
    expect(other).toHaveBeenCalledOnce();
    off();
    expect(await notebookBus.send({ markdown: "y", bookId: 7, tabKey: "t1" })).toBe("saved");
  });

  it("never delivers to an editor of a different book", async () => {
    const wrong = vi.fn();
    const off = notebookBus.on(wrong, { bookId: 8, tabKey: "t1" });
    expect(await notebookBus.send({ markdown: "x", bookId: 7, tabKey: "t1" })).toBe("saved");
    expect(wrong).not.toHaveBeenCalled();
    off();
  });
});
