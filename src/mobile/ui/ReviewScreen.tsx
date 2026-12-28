import { useCallback, useEffect, useState } from "react";
import { clozeBack, clozeFront, isCloze, visibleMasks, type OcclusionMedia, type StoredCard } from "@/lib/cards";
import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { mobileCards, Rating, type Grade } from "../webCards";
import { mediaUrl } from "../sync/run";

const BUTTONS: { g: Grade; label: string; cls: string }[] = [
  { g: Rating.Again, label: "Again", cls: "border-destructive/40 text-destructive" },
  { g: Rating.Hard, label: "Hard", cls: "" },
  { g: Rating.Good, label: "Good", cls: "border-primary/50 bg-accent text-accent-foreground" },
  { g: Rating.Easy, label: "Easy", cls: "" },
];

export function ReviewScreen() {
  const [queue, setQueue] = useState<StoredCard[]>(() => mobileCards.due());
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(0);
  const [started, setStarted] = useState(Date.now());
  const counts = mobileCards.counts();

  const card = queue[0];
  const rate = useCallback((g: Grade) => {
    if (!card) return;
    const next = mobileCards.review(card, g, Math.round((Date.now() - started) / 1000));
    setDone((d) => d + 1);
    // "Again" within the session: requeue at the end if it's due again within 10 minutes.
    const again = new Date(next.due).getTime() - Date.now() < 10 * 60 * 1000;
    setQueue((q) => { const rest = q.slice(1); return again ? [...rest, { ...card, fsrs: next, is_new: false }] : rest; });
    setRevealed(false);
    setStarted(Date.now());
  }, [card, started]);

  const front = card ? (isCloze(card.front) ? clozeFront(card.front) : card.front) : "";
  const back = card ? (isCloze(card.front) ? `${clozeBack(card.front)}${card.back ? `\n\n${card.back}` : ""}` : card.back) : "";
  const intervals = card ? mobileCards.preview(card) : null;

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 border-b bg-sidebar px-4 pb-2">
        <div className="flex items-baseline gap-2 pt-3">
          <h1 className="text-lg font-semibold">Review</h1>
          <span className="text-xs text-muted-foreground">{queue.length} left · {done} done · {counts.total} cards</span>
        </div>
      </header>
      {!card ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
          <p className="font-medium">{counts.total ? "All caught up" : "No cards yet"}</p>
          <p className="text-sm text-muted-foreground">{counts.total ? "Come back later for the next reviews." : "Open a highlight in the reader and tap Make card, or make cards on your Mac."}</p>
          <button onClick={() => setQueue(mobileCards.due())} className="mt-2 rounded-md border px-3 py-1.5 text-sm">Refresh</button>
        </div>
      ) : (
        <>
          <div className="mobile-scroll min-h-0 flex-1 p-4" onClick={() => setRevealed(true)}>
            <div className="mx-auto max-w-xl rounded-xl border bg-card p-5 shadow-sm">
              {card.book_title && <p className="mb-3 text-[11px] uppercase tracking-wide text-muted-foreground">{card.book_title}{card.page_label ? ` · p. ${card.page_label}` : ""}</p>}
              {card.kind === "occlusion" && card.media ? <Occlusion media={card.media} revealed={revealed} /> : null}
              <div className="prose prose-sm max-w-none font-serif text-[17px] leading-relaxed dark:prose-invert" dangerouslySetInnerHTML={{ __html: renderMarkdown(front) }} />
              {revealed && back && <><hr className="my-4" /><div className="prose prose-sm max-w-none font-serif text-[16px] leading-relaxed dark:prose-invert" dangerouslySetInnerHTML={{ __html: renderMarkdown(back) }} /></>}
            </div>
            {!revealed && <p className="mt-4 text-center text-xs text-muted-foreground">Tap the card to show the answer</p>}
          </div>
          <div className="safe-bottom shrink-0 border-t bg-sidebar p-2">
            {revealed ? (
              <div className="grid grid-cols-4 gap-2">
                {BUTTONS.map((b) => (
                  <button key={b.g} onClick={() => rate(b.g)} className={cn("flex flex-col items-center rounded-lg border py-2 text-sm", b.cls)}>
                    {b.label}<span className="text-[11px] text-muted-foreground">{intervals?.[b.g]}</span>
                  </button>
                ))}
              </div>
            ) : (
              <button onClick={() => setRevealed(true)} className="w-full rounded-lg bg-primary py-3 text-sm text-primary-foreground">Show answer</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Occlusion({ media, revealed }: { media: OcclusionMedia; revealed: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let u: string | null = null; mediaUrl(media.image).then((x) => { u = x; setSrc(x); }); return () => { if (u) URL.revokeObjectURL(u); }; }, [media.image]);
  if (!src) return <div className="mb-3 flex h-40 items-center justify-center rounded bg-secondary text-xs text-muted-foreground">Image not synced yet</div>;
  return (
    <div className="relative mb-3">
      <img src={src} alt="" className="w-full rounded" />
      {visibleMasks(media, revealed).map(({ r, i, target, hidden }) => (
        <div key={i} className={cn("absolute rounded-sm", hidden ? (target ? "bg-primary" : "bg-amber-300") : "ring-2 ring-primary")}
          style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` }} />
      ))}
    </div>
  );
}
