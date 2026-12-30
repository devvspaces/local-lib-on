// Full-screen note editor on the phone: title, Markdown body, Edit / Preview. Saves as you type (synced like any note).
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Eye, Pencil, Trash2 } from "lucide-react";
import { api, type Note } from "@/lib/api";
import { renderMarkdown } from "@/lib/markdown";
import { askConfirm } from "@/components/ui/prompt";
import { cn } from "@/lib/utils";

/** A note's body as one line of plain text, for lists. */
export const snippet = (md: string) => md
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")      // [text](url) → text
  .replace(/^\s*(?:#{1,6}|[-+*]|\d+\.|>)\s+/gm, "") // headings, list markers, quotes
  .replace(/[*_`~]+/g, "")
  .replace(/\s+/g, " ").trim().slice(0, 140);

export function NoteEditor({ note, bookId, bookTitle, onClose }: { note: Note | null; bookId: number | null; bookTitle?: string; onClose: () => void }) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [preview, setPreview] = useState(!!note?.body);
  const id = useRef<string | null>(note?.id ?? null);
  const saved = useRef({ title: note?.title ?? "", body: note?.body ?? "" });

  const save = async () => {
    if (title === saved.current.title && body === saved.current.body) return;
    if (!id.current && !title.trim() && !body.trim()) return; // an untouched new note isn't created
    const n = await api.upsertNote({ id: id.current ?? undefined, book_id: note?.book_id ?? bookId, title, body });
    id.current = n.id;
    saved.current = { title, body };
  };
  useEffect(() => { const t = setTimeout(() => void save(), 800); return () => clearTimeout(t); }, [title, body]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = async () => { await save(); onClose(); };
  const remove = async () => {
    if (!(await askConfirm({ title: "Delete this note?", description: "It's deleted on your other devices too.", okLabel: "Delete", destructive: true }))) return;
    if (id.current) await api.deleteNote(id.current);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-in fade-in-0">
      <div className="safe-top shrink-0 border-b bg-sidebar">
        <div className="flex h-12 items-center gap-1 px-1">
          <button onClick={close} aria-label="Done" className="flex items-center gap-0.5 rounded-md p-2 text-sm text-primary"><ChevronLeft className="h-5 w-5" />Done</button>
          <p className="min-w-0 flex-1 truncate text-center text-xs text-muted-foreground">{bookTitle ?? "General note"}</p>
          <button onClick={() => setPreview((p) => !p)} aria-label={preview ? "Edit" : "Preview"} className="rounded-md p-2.5 text-muted-foreground">{preview ? <Pencil className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
          {(id.current || note) && <button onClick={remove} aria-label="Delete note" className="rounded-md p-2.5 text-muted-foreground"><Trash2 className="h-5 w-5" /></button>}
        </div>
      </div>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="shrink-0 border-b bg-transparent px-4 py-3 text-lg font-semibold outline-none" />
      {preview ? (
        <div className={cn("mobile-scroll md-preview min-h-0 flex-1 px-4 py-3", !body && "text-muted-foreground")} onClick={() => !body && setPreview(false)}
          dangerouslySetInnerHTML={{ __html: body ? renderMarkdown(body) : "<p>Empty note. Tap ✎ to write.</p>" }} />
      ) : (
        <textarea autoFocus={!note} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write in Markdown: **bold**, - lists, # headings…"
          className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 font-mono text-[15px] leading-relaxed outline-none" />
      )}
    </div>
  );
}
