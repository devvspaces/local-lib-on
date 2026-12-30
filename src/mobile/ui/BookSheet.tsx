// The reader's "Notes" sheet for the open book: its notes (editable), the research chat about it, and its schedule.
import { useEffect, useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { api, type Note } from "@/lib/api";
import { isoDay } from "@/lib/studyPlan";
import { cn } from "@/lib/utils";
import { useDataVersion } from "../store/db";
import { chatFor } from "../research";
import { plansForBook } from "../webPlans";
import { uidOf } from "../webApi";
import { NoteEditor, snippet } from "./NoteEditor";
import { ResearchView } from "./ResearchView";
import { Sheet } from "./ReaderSheets";

type Tab = "notes" | "research" | "schedule";

export function BookSheet({ bookId, bookTitle, onGo, onClose }: { bookId: number; bookTitle: string; onGo: (at: { page?: number; section?: number }) => void; onClose: () => void }) {
  const v = useDataVersion((s) => s.v);
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState<{ note: Note | null } | null>(null);
  const chat = chatFor(uidOf(bookId));
  const plans = plansForBook(bookId);
  const [tab, setTab] = useState<Tab>("notes");
  useEffect(() => { api.listNotes(bookId).then(setNotes); }, [bookId, v, open]);
  const today = isoDay(new Date());
  const tabs: Tab[] = ["notes", ...(chat ? ["research" as const] : []), ...(plans.length ? ["schedule" as const] : [])];

  return (
    <>
      <Sheet tall onClose={onClose} title={
        <div className="flex w-fit rounded-md border p-0.5 text-[13px] font-normal">
          {tabs.map((t) => <button key={t} onClick={() => setTab(t)} className={cn("rounded px-3 py-0.5 capitalize", tab === t && "bg-accent text-accent-foreground")}>{t}{t === "notes" ? ` ${notes.length}` : ""}</button>)}
        </div>
      }>
        {tab === "notes" && (
          <div>
            <button onClick={() => setOpen({ note: null })} className="flex w-full items-center gap-2 border-b px-4 py-3 text-sm text-primary active:bg-secondary"><Plus className="h-4 w-4" />New note for this book</button>
            {notes.length ? <ul className="divide-y">{notes.map((n) => (
              <li key={n.id}><button onClick={() => setOpen({ note: n })} className="w-full px-4 py-3 text-left active:bg-secondary">
                <p className="truncate text-[15px] font-medium">{n.title || "Untitled"}</p>
                {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{snippet(n.body)}</p>}
              </button></li>
            ))}</ul> : <p className="p-6 text-center text-sm text-muted-foreground">No notes for this book yet.</p>}
          </div>
        )}
        {tab === "research" && chat && <ResearchView chat={chat} onCite={(at) => { if (at.bookId === bookId) { onGo(at); onClose(); } }} />}
        {tab === "schedule" && plans.map(({ plan, days }) => (
          <section key={plan.id} className="px-4 py-3">
            <h3 className="text-sm font-semibold">{plan.title}</h3>
            <p className="text-xs text-muted-foreground">{days.filter((d) => d.done_at).length} of {days.length} sessions done</p>
            <ul className="mt-2 divide-y">{days.map((d, i) => {
              const late = !d.done_at && d.date < today;
              return (
                <li key={i} className={cn("flex items-center gap-3 py-2", d.date === today && "font-medium")}>
                  {d.done_at ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : <span className={cn("h-4 w-4 shrink-0 rounded-full border-2", late && "border-destructive")} />}
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">{d.date === today ? "Today" : new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <button onClick={() => { if (d.from) { onGo(d.unit === "s" ? { section: d.from } : { page: d.from }); onClose(); } }} className="min-w-0 flex-1 truncate text-left text-sm">{d.label}</button>
                  {d.minutes ? <span className="text-[11px] text-muted-foreground">{d.minutes} min</span> : null}
                </li>
              );
            })}</ul>
          </section>
        ))}
      </Sheet>
      {open && <NoteEditor note={open.note} bookId={bookId} bookTitle={bookTitle} onClose={() => setOpen(null)} />}
    </>
  );
}
