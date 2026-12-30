// Study plans on the phone: read from the synced rows (made on the desktop), with book uids mapped to the phone's
// local book ids so the desktop's plan helpers (src/lib/studyPlan.ts) work unchanged. Read-only.
import type { PlanDay, StudyPlan } from "@/lib/studyPlan";
import { data } from "./store/db";
import { idOf } from "./webApi";
import { parseJson, str } from "./sync/types";

/** `book_uid` → `book_id` (local) everywhere inside plan JSON. */
function toLocal<T>(v: T): T {
  if (Array.isArray(v)) return v.map(toLocal) as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === "book_uid" && typeof x === "string") out.book_id = data.books[x] ? idOf(x) : undefined;
      else out[k] = toLocal(x);
    }
    return out as T;
  }
  return v;
}

export function listPlans(): StudyPlan[] {
  return Object.values(data.plans).map((r) => ({
    id: str(r.id)!,
    title: str(r.title) ?? "Study plan",
    settings: toLocal(parseJson(r.settings, { books: [], weekdays: 127, reviewEvery: 0, startDate: "" })),
    days: toLocal(parseJson<PlanDay[]>(r.days, [])),
    active: r.active !== 0,
    updated_at: str(r.updated_at) ?? undefined,
  })).filter((p) => p.id);
}

/** The active plans that schedule this book, with just its days. */
export function plansForBook(bookId: number): { plan: StudyPlan; days: PlanDay[] }[] {
  return listPlans().filter((p) => p.active).map((plan) => ({ plan, days: plan.days.filter((d) => d.book_id === bookId) })).filter((x) => x.days.length);
}
