// "Today" on the library: what the active study plans (made on the desktop) schedule for today.
import { CalendarCheck, CheckCircle2 } from "lucide-react";
import { behind, isoDay, todayItems, type PlanDay } from "@/lib/studyPlan";
import { useDataVersion } from "../store/db";
import { listPlans } from "../webPlans";

export const startPage = (d: PlanDay) => (d.unit === "p" && d.from ? { page: d.from } : d.unit === "s" && d.from ? { section: d.from } : {});

export function TodayCard({ onOpen }: { onOpen: (bookId: number, at?: { page?: number; section?: number }) => void }) {
  useDataVersion((s) => s.v);
  const today = isoDay(new Date());
  const plans = listPlans().filter((p) => p.active);
  const items = plans.flatMap((p) => todayItems(p.days, today).map((d) => ({ plan: p, d })));
  const late = plans.filter((p) => behind(p.days, today));
  if (!items.length && !late.length) return null;
  return (
    <section className="mx-3 mt-3 rounded-xl border bg-card p-3" aria-label="Today's reading">
      <div className="flex items-center gap-2">
        <CalendarCheck className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Today</h2>
        {!!late.length && <span className="ml-auto rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">Behind on {late.map((p) => p.title).join(", ")}</span>}
      </div>
      {items.length ? (
        <ul className="mt-2 space-y-1">
          {items.map(({ plan, d }, i) => (
            <li key={i}>
              <button disabled={!d.book_id} onClick={() => d.book_id && onOpen(d.book_id, startPage(d))} className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left active:bg-secondary">
                {d.done_at ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : <span className="h-4 w-4 shrink-0 rounded-full border-2" />}
                <span className="min-w-0 flex-1">
                  <span className={d.done_at ? "text-sm text-muted-foreground line-through" : "text-sm"}>{d.label}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{plan.title}{d.minutes ? ` · ${d.minutes} min` : ""}{d.focus ? ` · ${d.focus}` : ""}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-xs text-muted-foreground">Nothing scheduled today. Catch up on the days you missed when you can.</p>}
    </section>
  );
}
