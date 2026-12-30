// Notebook tab: every note (by book, newest first), editable; and the research chats synced from the desktop.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, MessagesSquare, Plus, Search } from "lucide-react";
import { api, type Note } from "@/lib/api";
import { cn } from "@/lib/utils";
import { data, useDataVersion } from "../store/db";
import { allChats, type Chat } from "../research";
import { idOf } from "../webApi";
import { str } from "../sync/types";
import { NoteEditor, snippet } from "./NoteEditor";
import { ResearchView } from "./ResearchView";

type Open = { note: Note | null; bookId: number | null } | null;
const bookTitle = (id: number | null) => (id === null ? undefined : (Object.values(data.books).find((b) => idOf(str(b.uid)!) === id)?.title as string | undefined));

export function NotebookScreen({ onOpenBook }: { onOpenBook: (id: number, at?: { page?: number; section?: number }) => void }) {
  const v = useDataVersion((s) => s.v);
  const [side, setSide] = useState<"notes" | "research">("notes");
  const [q, setQ] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const [chat, setChat] = useState<Chat | null>(null);
  useEffect(() => { api.listNotes(null, true).then(setNotes); }, [v, open]);
  const chats = useMemo(() => allChats(), [v]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hits = notes.filter((n) => !t || `${n.title}\n${n.body}`.toLowerCase().includes(t));
    const by = new Map<string, { title: string; bookId: number | null; notes: Note[] }>();
    for (const n of hits) {
      const k = n.book_id === null ? "" : String(n.book_id);
      if (!by.has(k)) by.set(k, { title: n.book_id === null ? "General" : bookTitle(n.book_id) ?? "Book", bookId: n.book_id, notes: [] });
      by.get(k)!.notes.push(n);
    }
    return [...by.values()].sort((a, b) => b.notes[0].updated_at.localeCompare(a.notes[0].updated_at));
  }, [notes, q]);

  if (chat) return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 border-b bg-sidebar">
        <div className="flex h-12 items-center gap-1 px-1">
          <button onClick={() => setChat(null)} aria-label="Back to research" className="rounded-md p-2.5"><ChevronLeft className="h-5 w-5" /></button>
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{(data.books[chat.bookUid]?.title as string) ?? "Research"}</p>
        </div>
      </header>
      <div className="mobile-scroll min-h-0 flex-1"><ResearchView chat={chat} onCite={(at) => onOpenBook(at.bookId, at)} /></div>
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 border-b bg-sidebar px-4 pb-2">
        <div className="flex items-center gap-2 pt-3">
          <h1 className="text-lg font-semibold">Notebook</h1>
          <div className="ml-2 flex rounded-md border p-0.5 text-[13px]">
            {(["notes", "research"] as const).map((s) => <button key={s} onClick={() => setSide(s)} className={cn("rounded px-3 py-0.5 capitalize", side === s && "bg-accent text-accent-foreground")}>{s}</button>)}
          </div>
          {side === "notes" && <button onClick={() => setOpen({ note: null, bookId: null })} aria-label="New note" className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-sm text-primary active:bg-secondary"><Plus className="h-4 w-4" />New</button>}
        </div>
        {side === "notes" && (
          <div className="mt-2 flex items-center gap-2 rounded-md border bg-background px-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className="h-9 flex-1 bg-transparent text-[16px] outline-none" />
          </div>
        )}
      </header>
      <div className="mobile-scroll min-h-0 flex-1">
        {side === "notes" ? (
          groups.length ? groups.map((g) => (
            <section key={g.title + g.bookId}>
              <h2 className="sticky top-0 z-10 border-b bg-background/95 px-4 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur">{g.title}</h2>
              <ul className="divide-y">{g.notes.map((n) => (
                <li key={n.id}>
                  <button onClick={() => setOpen({ note: n, bookId: n.book_id })} className="w-full px-4 py-3 text-left active:bg-secondary">
                    <p className="truncate text-[15px] font-medium">{n.title || "Untitled"}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{snippet(n.body)}</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">{n.updated_at ? new Date(n.updated_at).toLocaleDateString() : ""}</p>
                  </button>
                </li>
              ))}</ul>
            </section>
          )) : <p className="p-8 text-center text-sm text-muted-foreground">{q ? "No matches." : "No notes yet. Tap New, or take notes from a book's menu while reading."}</p>
        ) : chats.length ? (
          <ul className="divide-y">{chats.map((c) => (
            <li key={c.bookUid}>
              <button onClick={() => setChat(c)} className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-secondary">
                <MessagesSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{(data.books[c.bookUid]?.title as string) ?? "Book"}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{c.turns[c.turns.length - 1]?.user}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{c.turns.length} {c.turns.length === 1 ? "question" : "questions"}</p>
                </div>
              </button>
            </li>
          ))}</ul>
        ) : <p className="p-8 text-center text-sm text-muted-foreground">No research yet. Chats with the assistant on your computer show up here after a sync.</p>}
      </div>
      {open && <NoteEditor note={open.note} bookId={open.bookId} bookTitle={bookTitle(open.bookId)} onClose={() => setOpen(null)} />}
    </div>
  );
}
