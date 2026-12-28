// Flashcards on the phone: the same FSRS scheduler as src/lib/cards.ts, over the synced rows.
// Queue rules mirror src-tauri/src/cards.rs (due reviews first, then new cards up to the daily limit).
import { createEmptyCard, fsrs, Rating, type Card as FsrsCard, type Grade } from "ts-fsrs";
import { NEW_PER_DAY, cardFromAnnotation, type OcclusionMedia, type StoredCard } from "@/lib/cards";
import type { Annotation } from "@/lib/api";
import { data, touch } from "./store/db";
import { idOf, uidOf } from "./webApi";
import { recordDelete } from "./sync/merge";
import { now, parseJson, reviewKey, str, type Row } from "./sync/types";

const scheduler = fsrs({ enable_fuzz: true, request_retention: 0.9 });
const revive = (c: FsrsCard): FsrsCard => ({ ...createEmptyCard(new Date()), ...c, due: new Date(c.due ?? Date.now()), last_review: c.last_review ? new Date(c.last_review) : undefined });

function toCard(r: Row): StoredCard {
  const bu = str(r.book_uid);
  const ann = str(r.annotation_id);
  return {
    id: str(r.id)!,
    book_id: bu && data.books[bu] ? idOf(bu) : null,
    annotation_id: ann,
    front: str(r.front) ?? "",
    back: str(r.back) ?? "",
    fsrs: parseJson<FsrsCard>(r.fsrs, createEmptyCard(new Date())),
    due: str(r.due) ?? now(),
    is_new: r.is_new === 1,
    suspended: r.suspended === 1,
    book_title: bu ? str(data.books[bu]?.title) : null,
    page_label: ann ? str(data.annotations[ann]?.page_label) : null,
    kind: (str(r.kind) ?? "basic") as StoredCard["kind"],
    media: parseJson<OcclusionMedia | null>(r.media, null),
  };
}

const sameLocalDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** Cards first reviewed today (they count against the new-card limit). */
function newToday() {
  const first = new Map<string, string>();
  for (const r of Object.values(data.reviews)) {
    const c = str(r.card_id)!, at = str(r.reviewed_at)!;
    if (!first.has(c) || at < first.get(c)!) first.set(c, at);
  }
  return [...first.values()].filter(sameLocalDay).length;
}

export const mobileCards = {
  due(limit = 200): StoredCard[] {
    const t = now();
    const all = Object.values(data.cards).filter((c) => c.suspended !== 1);
    const due = all.filter((c) => c.is_new !== 1 && (str(c.due) ?? "") <= t).sort((a, b) => (str(a.due) ?? "").localeCompare(str(b.due) ?? "")).slice(0, limit);
    const room = Math.max(0, Math.min(NEW_PER_DAY() - newToday(), limit - due.length));
    const fresh = all.filter((c) => c.is_new === 1).sort((a, b) => (str(a.created_at) ?? "").localeCompare(str(b.created_at) ?? "")).slice(0, room);
    return [...due, ...fresh].map(toCard);
  },
  counts() {
    const t = now();
    const all = Object.values(data.cards);
    const live = all.filter((c) => c.suspended !== 1);
    return {
      due: live.filter((c) => c.is_new !== 1 && (str(c.due) ?? "") <= t).length,
      new: Math.min(live.filter((c) => c.is_new === 1).length, Math.max(0, NEW_PER_DAY() - newToday())),
      total: all.length,
      reviewed_today: Object.values(data.reviews).filter((r) => sameLocalDay(str(r.reviewed_at)!)).length,
    };
  },
  review(card: StoredCard, grade: Grade, seconds?: number) {
    const { card: next } = scheduler.next(revive(card.fsrs), new Date(), grade);
    const row = data.cards[card.id];
    if (!row) return next;
    const ts = now();
    Object.assign(row, { fsrs: JSON.stringify(next), due: new Date(next.due).toISOString(), is_new: 0, updated_at: ts });
    const r = { card_id: card.id, rating: grade, reviewed_at: ts, seconds: seconds ?? null };
    data.reviews[reviewKey(r)] = r;
    touch("cards", "reviews");
    return next;
  },
  preview(card: StoredCard) {
    const p = scheduler.repeat(revive(card.fsrs), new Date());
    const fmt = (d: Date) => {
      const m = Math.max(1, Math.round((d.getTime() - Date.now()) / 60000));
      return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : m < 43200 ? `${Math.round(m / 1440)}d` : m < 525600 ? `${Math.round(m / 43200)}mo` : `${(m / 525600).toFixed(1)}y`;
    };
    return { [Rating.Again]: fmt(p[Rating.Again].card.due), [Rating.Hard]: fmt(p[Rating.Hard].card.due), [Rating.Good]: fmt(p[Rating.Good].card.due), [Rating.Easy]: fmt(p[Rating.Easy].card.due) } as Record<Grade, string>;
  },
  /** Make a card from a highlight (same rules as the desktop's "Make card"). */
  fromAnnotation(a: Annotation, bookTitle?: string) {
    const c = cardFromAnnotation(a, bookTitle);
    if (!c) return null;
    const id = crypto.randomUUID();
    const f = createEmptyCard(new Date());
    const ts = now();
    data.cards[id] = { id, book_uid: uidOf(a.book_id), annotation_id: a.id, front: c.front, back: c.back, fsrs: JSON.stringify(f), due: new Date(f.due).toISOString(), is_new: 1, suspended: 0, kind: "basic", media: null, created_at: ts, updated_at: ts };
    touch("cards");
    return id;
  },
  remove(id: string) { recordDelete(data, "cards", id); touch("cards", "reviews", "tombstones"); },
};
export { Rating };
export type { Grade };
