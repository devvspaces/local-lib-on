import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TocItem } from "../types";

const same = (a?: string, b?: string) => !!a && !!b && a.trim() === b.trim();

/** Keys of the entries leading to the current one, so its branch opens on its own. */
function currentPath(items: TocItem[], current: string | undefined, path = "r"): string[] | null {
  if (!current) return null;
  for (let i = 0; i < items.length; i++) {
    const key = `${path}.${i}`;
    if (same(items[i].label, current)) return [key];
    const sub = items[i].children && currentPath(items[i].children!, current, key);
    if (sub) return [key, ...sub];
  }
  return null;
}

/**
 * Collapsible table of contents, shared by the desktop panel and the phone sheet. Top-level entries start open,
 * as does the branch holding the current chapter; a filter opens everything that matches.
 */
export function TocTree({ toc, current, onGo, query = "", touch = false, pageLabel, extras }: {
  toc: TocItem[]; current?: string; onGo: (t: TocItem) => void; query?: string;
  /** Larger rows and toggles for fingers. */
  touch?: boolean;
  pageLabel?: (p: number) => string;
  /** Extra controls at the end of a row (desktop: summarize). */
  extras?: (t: TocItem) => React.ReactNode;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const onPath = useMemo(() => new Set(currentPath(toc, current) ?? []), [toc, current]);
  const q = query.trim().toLowerCase();
  const match = (t: TocItem): boolean => !!t.label?.toLowerCase().includes(q) || !!t.children?.some(match);
  const render = (items: TocItem[], depth: number, path: string): React.ReactNode =>
    items.map((t, i) => [t, `${path}.${i}`] as const).filter(([t]) => !q || match(t)).map(([t, key]) => {
      const hasKids = !!t.children?.length;
      const isOpen = q ? true : open[key] ?? (depth < 1 || onPath.has(key));
      const active = same(t.label, current);
      return (
        <div key={key}>
          <div
            className={cn("group flex items-center", touch ? "pr-3 text-sm active:bg-secondary" : "rounded-md pr-2 text-[13px] hover:bg-secondary", active && (touch ? "font-semibold text-primary" : "bg-accent text-accent-foreground"))}
            style={{ paddingLeft: (touch ? 6 : 4) + depth * (touch ? 14 : 12) }}
          >
            <button
              onClick={() => setOpen({ ...open, [key]: !isOpen })}
              aria-label={isOpen ? `Collapse ${t.label}` : `Expand ${t.label}`}
              aria-expanded={hasKids ? isOpen : undefined}
              className={cn("shrink-0 text-muted-foreground cursor-pointer", touch ? "p-2.5" : "p-1", !hasKids && "invisible")}
            >
              <ChevronRight className={cn("transition-transform", touch ? "h-4 w-4" : "h-3 w-3", isOpen && "rotate-90")} />
            </button>
            <button onClick={() => onGo(t)} className={cn("flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer", touch ? "py-2.5" : "py-1")}>
              <span className="flex-1 truncate" title={t.label}>{t.label}</span>
              {t.page && <span className="text-[11px] tabular-nums text-muted-foreground">{pageLabel?.(t.page) ?? t.page}</span>}
            </button>
            {extras?.(t)}
          </div>
          {isOpen && hasKids && render(t.children!, depth + 1, key)}
        </div>
      );
    });
  return <>{render(toc, 0, "r")}</>;
}
