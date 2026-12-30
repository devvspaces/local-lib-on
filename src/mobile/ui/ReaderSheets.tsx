// Bottom sheets and the selection bar for the phone reader.
import { useEffect, useState } from "react";
import { BookSearch, Copy, Layers, MessageSquarePlus, Minus, Plus, Trash2, X } from "lucide-react";
import type { Annotation, Book, Bookmark, ReaderSettings } from "@/lib/api";
import { HIGHLIGHT_COLORS, type SelectionInfo, type TocItem } from "@/reader/types";
import { useTheme } from "@/components/ThemeProvider";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { mobileCards } from "../webCards";

export function Sheet({ title, onClose, children, tall }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; tall?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/30 animate-in fade-in-0" onClick={onClose}>
      <div className={cn("safe-bottom flex flex-col rounded-t-xl border-t bg-popover shadow-2xl animate-in slide-in-from-bottom-4", tall ? "h-[80%]" : "max-h-[80%]")} onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2.5">
          <div className="min-w-0 flex-1 text-sm font-semibold">{title}</div>
          <button onClick={onClose} aria-label="Close" className="-mr-2 p-2 text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="mobile-scroll min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

/** Shown above the home indicator while text is selected. pointerdown is cancelled so the selection survives the tap. */
export function SelectionBar({ sel, onAnnotate, onClose, onLookup }: {
  sel: SelectionInfo; onClose: () => void; onLookup?: () => void;
  onAnnotate: (kind: "highlight" | "underline", color: string, withNote?: boolean) => void;
}) {
  return (
    <div className="safe-bottom fixed inset-x-2 bottom-14 z-40 flex items-center gap-1 overflow-x-auto rounded-xl border bg-popover p-1.5 shadow-xl animate-in fade-in-0" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      {HIGHLIGHT_COLORS.slice(0, 5).map((c) => (
        <button key={c.id} aria-label={`Highlight · ${c.label}`} onClick={() => onAnnotate("highlight", c.value)} className="mx-0.5 h-7 w-7 shrink-0 rounded-full border border-black/10" style={{ background: c.value }} />
      ))}
      <div className="mx-1 h-6 w-px shrink-0 bg-border" />
      <button aria-label="Underline" onClick={() => onAnnotate("underline", "#2ea8e5")} className="shrink-0 rounded p-2 text-sm font-semibold underline">U</button>
      <button aria-label="Highlight with note" onClick={() => onAnnotate("highlight", "#ffd400", true)} className="shrink-0 rounded p-2"><MessageSquarePlus className="h-5 w-5" /></button>
      {onLookup && <button aria-label="Look up" onClick={onLookup} className="shrink-0 rounded p-2"><BookSearch className="h-5 w-5" /></button>}
      <button aria-label="Copy" onClick={async () => { await navigator.clipboard.writeText(sel.text).catch(() => {}); toast("Copied"); onClose(); }} className="shrink-0 rounded p-2"><Copy className="h-5 w-5" /></button>
      <button aria-label="Cancel" onClick={onClose} className="ml-auto shrink-0 rounded p-2 text-muted-foreground"><X className="h-5 w-5" /></button>
    </div>
  );
}

export function AnnotationSheet({ ann, book, onSave, onDelete, onClose }: { ann: Annotation; book: Book; onSave: (a: Annotation) => void; onDelete: () => void; onClose: () => void }) {
  const [comment, setComment] = useState(ann.comment ?? "");
  useEffect(() => setComment(ann.comment ?? ""), [ann.id]);
  const close = () => { if ((comment || null) !== ann.comment) onSave({ ...ann, comment: comment || null }); onClose(); };
  return (
    <Sheet title={<span className="capitalize">{ann.kind}{ann.page_label ? ` · p. ${ann.page_label}` : ""}</span>} onClose={close}>
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          {HIGHLIGHT_COLORS.map((c) => (
            <button key={c.id} aria-label={c.label} onClick={() => onSave({ ...ann, comment: comment || null, color: c.value })} className="h-7 w-7 rounded-full" style={{ background: c.value, boxShadow: ann.color === c.value ? "0 0 0 2px var(--background), 0 0 0 4px var(--ring)" : undefined }} />
          ))}
        </div>
        {ann.text && <p className="max-h-32 overflow-y-auto border-l-2 pl-3 font-serif text-[15px] leading-snug text-muted-foreground" style={{ borderColor: ann.color ?? undefined }}>{ann.text}</p>}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a note…" rows={4} className="w-full rounded-md border bg-background p-2 text-[16px] outline-none focus:ring-2 focus:ring-ring" />
        <div className="flex gap-2">
          <button onClick={() => { onSave({ ...ann, comment: comment || null }); const id = mobileCards.fromAnnotation({ ...ann, comment: comment || null }, book.title); toast(id ? "Card made" : "Nothing to make a card from", id ? "Review it in the Review tab." : undefined); }} className="flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-sm"><Layers className="h-4 w-4" /> Make card</button>
          <button onClick={onDelete} className="flex items-center justify-center gap-1.5 rounded-md border border-destructive/40 px-4 py-2 text-sm text-destructive"><Trash2 className="h-4 w-4" /> Delete</button>
        </div>
        <button onClick={close} className="w-full rounded-md bg-primary py-2 text-sm text-primary-foreground">Done</button>
      </div>
    </Sheet>
  );
}

export function ContentsSheet({ toc, current, onGo, onClose }: { toc: TocItem[]; current?: string; onGo: (t: { page?: number; cfi?: string; href?: string }) => void; onClose: () => void }) {
  const render = (items: TocItem[], depth: number): React.ReactNode => items.map((t, i) => (
    <div key={`${depth}-${i}-${t.label}`}>
      <button onClick={() => onGo({ page: t.page, href: t.href, cfi: t.cfi })} className={cn("block w-full truncate py-2.5 pr-4 text-left text-sm active:bg-secondary", current?.trim() === t.label.trim() && "font-semibold text-primary")} style={{ paddingLeft: 16 + depth * 14 }}>
        {t.label}
      </button>
      {t.children && render(t.children, depth + 1)}
    </div>
  ));
  return <Sheet title="Contents" onClose={onClose} tall>{toc.length ? render(toc, 0) : <p className="p-6 text-center text-sm text-muted-foreground">This book has no table of contents.</p>}</Sheet>;
}

export function MarksSheet({ annotations, bookmarks, onGo, onEdit, onGoBookmark, onDeleteBookmark, onClose }: {
  annotations: Annotation[]; bookmarks: Bookmark[]; onClose: () => void;
  onGo: (a: Annotation) => void; onEdit: (a: Annotation) => void; onGoBookmark: (b: Bookmark) => void; onDeleteBookmark: (b: Bookmark) => void;
}) {
  const [tab, setTab] = useState<"highlights" | "bookmarks">("highlights");
  const sorted = [...annotations].sort((a, b) => ("page" in a.anchor && "page" in b.anchor ? a.anchor.page - b.anchor.page : a.created_at.localeCompare(b.created_at)));
  return (
    <Sheet tall onClose={onClose} title={
      <div className="flex w-fit rounded-md border p-0.5 text-[13px] font-normal">
        {(["highlights", "bookmarks"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={cn("rounded px-3 py-0.5 capitalize", tab === t && "bg-accent text-accent-foreground")}>{t} {t === "highlights" ? annotations.length : bookmarks.length}</button>)}
      </div>
    }>
      {tab === "highlights" ? (
        sorted.length ? <ul className="divide-y">{sorted.map((a) => (
          <li key={a.id} className="flex items-start gap-2 px-4 py-3">
            <button onClick={() => onGo(a)} className="min-w-0 flex-1 text-left">
              <p className="line-clamp-3 border-l-2 pl-2 font-serif text-[14px] leading-snug" style={{ borderColor: a.color ?? "#ffd400" }}>{a.text || <span className="capitalize text-muted-foreground">{a.kind}</span>}</p>
              {a.comment && <p className="mt-1 line-clamp-2 pl-2.5 text-xs text-muted-foreground">{a.comment}</p>}
              {a.page_label && <p className="mt-1 pl-2.5 text-[11px] text-muted-foreground">p. {a.page_label}</p>}
            </button>
            <button onClick={() => onEdit(a)} className="rounded px-2 py-1 text-xs text-muted-foreground active:bg-secondary">Edit</button>
          </li>
        ))}</ul> : <p className="p-6 text-center text-sm text-muted-foreground">No highlights yet. Press and hold on text to highlight it.</p>
      ) : (
        bookmarks.length ? <ul className="divide-y">{bookmarks.map((b) => (
          <li key={b.id} className="flex items-center gap-2 px-4 py-3">
            <button onClick={() => onGoBookmark(b)} className="min-w-0 flex-1 truncate text-left text-sm">{b.label || "Bookmark"}</button>
            <button onClick={() => onDeleteBookmark(b)} aria-label="Delete bookmark" className="p-1.5 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}</ul> : <p className="p-6 text-center text-sm text-muted-foreground">No bookmarks yet. Tap the bookmark icon to add one.</p>
      )}
    </Sheet>
  );
}

export function AppearanceSheet({ isPdf, settings, onSettings, onClose }: { isPdf: boolean; settings: ReaderSettings; onSettings: (s: Partial<ReaderSettings>) => void; onClose: () => void }) {
  const { theme, setTheme } = useTheme();
  const font = settings.font ?? {};
  const size = font.size ?? 18;
  const Seg = <T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) => (
    <div className="flex rounded-md border p-0.5 text-sm">
      {options.map((o) => <button key={o.v} onClick={() => onChange(o.v)} className={cn("flex-1 rounded px-2 py-1.5", value === o.v && "bg-accent text-accent-foreground")}>{o.label}</button>)}
    </div>
  );
  return (
    <Sheet title="Display" onClose={onClose}>
      <div className="space-y-4 p-4">
        <Row label="Theme"><Seg value={theme} onChange={setTheme} options={[{ v: "light", label: "Light" }, { v: "dark", label: "Dark" }, { v: "system", label: "Auto" }]} /></Row>
        {isPdf ? (
          <>
            <Row label="Fit"><Seg value={String(settings.zoom ?? "fit-width")} onChange={(v) => onSettings({ zoom: v as ReaderSettings["zoom"] })} options={[{ v: "fit-width", label: "Width" }, { v: "fit-page", label: "Page" }]} /></Row>
            <Row label="Reflow text"><Seg value={settings.reflow ? "on" : "off"} onChange={(v) => onSettings({ reflow: v === "on" })} options={[{ v: "off", label: "Off" }, { v: "on", label: "On" }]} /></Row>
            <Row label="Page colour"><Seg value={settings.pdfTheme ?? "normal"} onChange={(v) => onSettings({ pdfTheme: v })} options={[{ v: "normal", label: "Normal" }, { v: "sepia", label: "Sepia" }, { v: "dark", label: "Dark" }]} /></Row>
          </>
        ) : (
          <>
            <Row label="Text size">
              <div className="flex items-center gap-3">
                <button aria-label="Smaller" onClick={() => onSettings({ font: { ...font, size: Math.max(12, size - 1) } })} className="rounded-md border p-2"><Minus className="h-4 w-4" /></button>
                <span className="w-8 text-center tabular-nums">{size}</span>
                <button aria-label="Larger" onClick={() => onSettings({ font: { ...font, size: Math.min(32, size + 1) } })} className="rounded-md border p-2"><Plus className="h-4 w-4" /></button>
              </div>
            </Row>
            <Row label="Layout"><Seg value={settings.flow ?? "paginated"} onChange={(v) => onSettings({ flow: v })} options={[{ v: "paginated", label: "Pages" }, { v: "scrolled", label: "Scroll" }]} /></Row>
            <Row label="Font"><Seg value={font.family ?? ""} onChange={(v) => onSettings({ font: { ...font, family: v || undefined } })} options={[{ v: "", label: "Book" }, { v: "Literata, serif", label: "Serif" }, { v: "'Source Sans 3', sans-serif", label: "Sans" }]} /></Row>
          </>
        )}
      </div>
    </Sheet>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4"><span className="text-sm text-muted-foreground">{label}</span><div className="min-w-0 flex-1 max-w-[16rem]">{children}</div></div>
);
