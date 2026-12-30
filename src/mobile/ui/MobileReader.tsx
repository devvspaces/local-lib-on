// Phone reader: the desktop's pdf.js / foliate engines in a touch shell (top bar, bottom sheets).
import { useCallback, useEffect, useRef, useState } from "react";
import { Bookmark as BookmarkIcon, BookmarkCheck, ChevronLeft, ChevronRight, Highlighter, List, NotebookPen, Type } from "lucide-react";
import { api, primaryFile, type Annotation, type Book, type Bookmark, type Progress, type ReaderSettings } from "@/lib/api";
import { PdfReader } from "@/reader/pdf/PdfReader";
import { FoliateReader, type FoliateHandle } from "@/reader/foliate/FoliateReader";
import { useReaderSession } from "@/reader/useReaderSession";
import type { EngineHandle, LocationInfo, SelectionInfo, TocItem, ToolMode } from "@/reader/types";
import { toast, toastAction } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { registerFile } from "../fileUrls";
import { media } from "../store/db";
import { downloadBook, useSyncApplied } from "../sync/run";
import { uidOf } from "../webApi";
import { AnnotationSheet, AppearanceSheet, ContentsSheet, MarksSheet, SelectionBar, Sheet } from "./ReaderSheets";
import { BookSheet } from "./BookSheet";
import { LookupPane } from "@/reader/panes/LookupPane";

type SheetKind = "contents" | "marks" | "appearance" | "book" | null;
export type OpenAt = { page?: number; section?: number };
const target = (at: OpenAt) => (at.page ? { page: at.page } : { loc: `s${at.section}` });
const SELECT: ToolMode = { type: "select" };

/** Display settings stay on the phone (the desktop's zoom / facing pages don't fit a phone screen). */
const SETTINGS_KEY = (uid: string) => `local-lib-mobile-view:${uid}`;
const loadView = (uid: string, pdf: boolean): ReaderSettings => {
  const base: ReaderSettings = pdf ? { zoom: "fit-width", viewMode: "continuous" } : { flow: "paginated", font: { size: 18 } };
  try { return { ...base, ...JSON.parse(localStorage.getItem(SETTINGS_KEY(uid)) ?? "{}") }; } catch { return base; }
};

export function MobileReader({ bookId, at, onClose }: { bookId: number; at?: OpenAt; onClose: () => void }) {
  const [book, setBook] = useState<Book | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [settings, setSettings] = useState<ReaderSettings>({});
  const [toc, setToc] = useState<TocItem[]>([]);
  const [loc, setLoc] = useState<LocationInfo | null>(null);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [editing, setEditing] = useState<Annotation | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [chrome, setChrome] = useState(true);
  const [status, setStatus] = useState<string | null>("Opening…");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [lookup, setLookup] = useState<string | null>(null);
  const engine = useRef<EngineHandle | null>(null);
  const session = useReaderSession(bookId, true);
  const uid = uidOf(bookId);

  // ── Load the book, fetching its file from the sync location the first time ──
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [b, p, a, bm] = await Promise.all([api.getBook(bookId), api.getProgress(bookId), api.listAnnotations(bookId), api.listBookmarks(bookId)]);
        if (!alive) return;
        const file = primaryFile(b);
        const blob = await downloadBook(uid, (m) => alive && setStatus(m));
        if (!alive || !file) return;
        registerFile(file.path, blob);
        setBook(b); setProgress(p); setAnnotations(a); setBookmarks(bm);
        setSettings(loadView(uid, file.format === "pdf"));
        setStatus(null);
        void api.markOpened(b.id);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { alive = false; };
  }, [bookId, uid]);

  // A sync brought edits to this book from another device: show them without reopening. Its reading position is
  // offered, never forced.
  const applied = useSyncApplied((s) => s.n);
  const locRef = useRef(loc);
  locRef.current = loc;
  useEffect(() => {
    if (!applied || !useSyncApplied.getState().bookUids.has(uid)) return;
    let alive = true;
    Promise.all([api.listAnnotations(bookId), api.listBookmarks(bookId), api.getProgress(bookId)]).then(([a, bm, p]) => {
      if (!alive) return;
      setAnnotations(a); setBookmarks(bm);
      const here = locRef.current;
      if (here && p.locator && Math.abs(p.percent - here.percent) > 0.01) {
        const where = "page" in p.locator && p.locator.page ? `page ${p.locator.page}` : `${Math.round(p.percent * 100)}%`;
        toastAction("Continue where you left off?", `Another device is at ${where}.`, { label: "Go there", onClick: () => engine.current?.goTo({ locator: p.locator! }) });
      }
    });
    return () => { alive = false; };
  }, [applied, bookId, uid]);

  const file = book ? primaryFile(book) : undefined;
  const isPdf = file?.format === "pdf";

  const onSettings = useCallback((s: Partial<ReaderSettings>) => {
    setSettings((cur) => {
      const next = { ...cur, ...s };
      try { localStorage.setItem(SETTINGS_KEY(uid), JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [uid]);

  const onLocation = useCallback((l: LocationInfo) => { setLoc(l); session.onLocation(l); }, [session]);
  const onReady = useCallback(() => {
    setReady(true);
    // Opened from Today, a schedule or a research citation: go to that page once the book is laid out.
    if (at && (at.page || at.section)) setTimeout(() => engine.current?.goTo(target(at)), 50);
    // Save the EPUB cover for the library list (covers aren't part of sync).
    const f = engine.current as FoliateHandle | null;
    if (!isPdf && f?.cover) f.cover().then((b) => b && media.put(`cover:${uid}`, b)).catch(() => {});
  }, [isPdf, uid, at]);
  const onError = useCallback((e: unknown) => setError(String(e)), []);

  const createAnnotation = useCallback(async (a: Pick<Annotation, "kind" | "anchor"> & Partial<Annotation>) => {
    const saved = await api.upsertAnnotation({ ...a, book_id: bookId });
    setAnnotations((list) => [...list, saved]);
    return saved;
  }, [bookId]);
  const saveAnnotation = async (a: Annotation) => {
    const saved = await api.upsertAnnotation(a);
    setAnnotations((list) => list.map((x) => (x.id === saved.id ? saved : x)));
    setEditing(saved);
  };
  const deleteAnnotation = async (a: Annotation) => {
    await api.deleteAnnotation(a.id);
    setAnnotations((list) => list.filter((x) => x.id !== a.id));
    setEditing(null);
  };
  const onAnnotationClick = useCallback((a: Annotation) => { setSelection(null); setEditing(a); }, []);

  const clearSelection = () => {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    document.querySelectorAll("iframe").forEach((f) => f.contentWindow?.getSelection()?.removeAllRanges());
  };

  const currentBookmark = loc ? bookmarks.find((b) => JSON.stringify(b.locator) === JSON.stringify(loc.locator) || ("page" in b.locator && "page" in loc.locator && b.locator.page === loc.locator.page)) : undefined;
  const toggleBookmark = async () => {
    if (!loc) return;
    if (currentBookmark) {
      await api.deleteBookmark(currentBookmark.id);
      setBookmarks((b) => b.filter((x) => x.id !== currentBookmark.id));
    } else {
      const label = loc.sectionLabel ?? `Page ${loc.page ?? ""}`;
      const id = await api.upsertBookmark({ book_id: bookId, locator: loc.locator, label });
      setBookmarks((b) => [...b, { id, book_id: bookId, locator: loc.locator, label, created_at: new Date().toISOString() }]);
      toast("Bookmarked", label);
    }
  };

  const goTo = (t: { page?: number; cfi?: string; href?: string }) => { engine.current?.goTo(t); setSheet(null); };

  if (error) return (
    <div className="safe-top flex h-full flex-col">
      <TopBar title={book?.title ?? ""} onBack={onClose} />
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <p className="font-medium">Couldn't open this book</p>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full flex-col bg-background">
      <div className={cn("safe-top absolute inset-x-0 top-0 z-30 border-b bg-sidebar/95 backdrop-blur transition-transform", !chrome && "-translate-y-full")}>
        <TopBar title={book?.title ?? ""} onBack={onClose}>
          <IconBtn label="Contents" onClick={() => setSheet("contents")}><List /></IconBtn>
          <IconBtn label="Notes, research and schedule" onClick={() => setSheet("book")}><NotebookPen /></IconBtn>
          <IconBtn label="Highlights and bookmarks" onClick={() => setSheet("marks")}><Highlighter /></IconBtn>
          <IconBtn label="Display" onClick={() => setSheet("appearance")}><Type /></IconBtn>
          <IconBtn label={currentBookmark ? "Remove bookmark" : "Bookmark"} onClick={toggleBookmark}>{currentBookmark ? <BookmarkCheck className="text-primary" /> : <BookmarkIcon />}</IconBtn>
        </TopBar>
      </div>

      <div className="relative isolate min-h-0 flex-1 pt-[calc(env(safe-area-inset-top)+3rem)]" onClick={(e) => {
        // A tap in the middle third toggles the bars (taps on the edges belong to the engine / page turns).
        const x = e.clientX / window.innerWidth;
        if (x > 0.3 && x < 0.7 && !selection && !window.getSelection()?.toString()) setChrome((c) => !c);
      }}>
        {status && <div className="absolute inset-0 z-10 flex items-center justify-center text-sm text-muted-foreground">{status}</div>}
        {book && progress && file && (isPdf ? (
          <PdfReader
            ref={engine as never}
            bookId={book.id} path={file.path} format={file.format} initial={progress.locator} settings={settings} onSettings={onSettings}
            annotations={annotations} tool={SELECT} onLocation={onLocation} onToc={setToc} onSelection={setSelection}
            onCreateAnnotation={createAnnotation} onAnnotationClick={onAnnotationClick} onReady={onReady} onError={onError}
            selectedAnnotation={editing?.id ?? null}
          />
        ) : (
          <div className="h-full overflow-hidden px-5"><div className="h-full overflow-hidden">
          <FoliateReader
            ref={engine as never}
            bookId={book.id} path={file.path} format={file.format} initial={progress.locator} settings={settings} onSettings={onSettings}
            annotations={annotations} tool={SELECT} onLocation={onLocation} onToc={setToc} onSelection={setSelection}
            onCreateAnnotation={createAnnotation} onAnnotationClick={onAnnotationClick} onReady={onReady} onError={onError}
          />
          </div></div>
        ))}
      </div>

      <div className={cn("safe-bottom z-30 flex shrink-0 items-center gap-2 border-t bg-sidebar/95 px-2 py-1.5 text-xs text-muted-foreground transition-opacity", !chrome && ready && "pointer-events-none opacity-0")}>
        <IconBtn label="Previous" onClick={() => engine.current?.prev()}><ChevronLeft /></IconBtn>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate">{loc?.label ?? ""}</p>
          <div className="mx-auto mt-1 h-1 w-full max-w-xs overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{ width: `${Math.round((loc?.percent ?? 0) * 100)}%` }} /></div>
        </div>
        <IconBtn label="Next" onClick={() => engine.current?.next()}><ChevronRight /></IconBtn>
      </div>

      {selection && book && (
        <SelectionBar
          sel={selection}
          onClose={clearSelection}
          onLookup={() => { setLookup(selection.text.trim().slice(0, 120)); clearSelection(); }}
          onAnnotate={async (kind, color, withNote) => {
            const saved = await createAnnotation({ kind, color, text: selection.text, anchor: selection.anchor, page_label: selection.pageLabel ?? null });
            clearSelection();
            if (withNote) setEditing(saved);
          }}
        />
      )}
      {editing && book && <AnnotationSheet ann={editing} book={book} onSave={saveAnnotation} onDelete={() => deleteAnnotation(editing)} onClose={() => setEditing(null)} />}
      {sheet === "contents" && <ContentsSheet toc={toc} current={loc?.sectionLabel} onGo={goTo} onClose={() => setSheet(null)} />}
      {sheet === "marks" && (
        <MarksSheet
          annotations={annotations} bookmarks={bookmarks} onClose={() => setSheet(null)}
          onGo={(a) => goTo("page" in a.anchor ? { page: a.anchor.page } : { cfi: a.anchor.cfi })}
          onEdit={(a) => { setSheet(null); setEditing(a); }}
          onGoBookmark={(b) => goTo("page" in b.locator ? { page: b.locator.page } : { cfi: b.locator.cfi })}
          onDeleteBookmark={async (b) => { await api.deleteBookmark(b.id); setBookmarks((x) => x.filter((y) => y.id !== b.id)); }}
        />
      )}
      {sheet === "book" && book && <BookSheet bookId={book.id} bookTitle={book.title} onGo={(a) => engine.current?.goTo(target(a))} onClose={() => setSheet(null)} />}
      {lookup !== null && <Sheet tall title="Look up" onClose={() => setLookup(null)}><div className="h-full"><LookupPane initial={lookup} web /></div></Sheet>}
      {sheet === "appearance" && <AppearanceSheet isPdf={!!isPdf} settings={settings} onSettings={onSettings} onClose={() => setSheet(null)} />}
    </div>
  );
}

function TopBar({ title, onBack, children }: { title: string; onBack: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex h-12 items-center gap-1 px-1">
      <IconBtn label="Back to library" onClick={onBack}><ChevronLeft /></IconBtn>
      <p className="min-w-0 flex-1 truncate text-sm font-medium">{title}</p>
      {children}
    </div>
  );
}

export function IconBtn({ label, onClick, onLongPress, children }: { label: string; onClick: () => void; onLongPress?: () => void; children: React.ReactNode }) {
  const timer = useRef<number | undefined>(undefined);
  const long = useRef(false);
  return (
    <button
      aria-label={label} title={label}
      onPointerDown={() => { long.current = false; if (onLongPress) timer.current = window.setTimeout(() => { long.current = true; onLongPress(); }, 500); }}
      onPointerUp={() => window.clearTimeout(timer.current)}
      onPointerLeave={() => window.clearTimeout(timer.current)}
      onClick={(e) => { e.stopPropagation(); if (!long.current) onClick(); }}
      className="flex h-10 w-10 items-center justify-center rounded-md text-foreground/80 active:bg-secondary [&_svg]:h-5 [&_svg]:w-5"
    >{children}</button>
  );
}
