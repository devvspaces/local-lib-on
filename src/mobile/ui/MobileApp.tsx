import { useEffect, useState } from "react";
import { Layers, Library, NotebookPen, Settings as SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { LibraryList } from "./LibraryList";
import { MobileReader, type OpenAt } from "./MobileReader";
import { NotebookScreen } from "./NotebookScreen";
import { ReviewScreen } from "./ReviewScreen";
import { SettingsScreen } from "./SettingsScreen";
import { startAutoSync, syncNow } from "../sync/run";
import { persist } from "../store/db";
import { mobileCards } from "../webCards";
import { useDataVersion } from "../store/db";

type Tab = "library" | "notebook" | "review" | "settings";

export function MobileApp() {
  const [tab, setTab] = useState<Tab>("library");
  const [reading, setReading] = useState<{ id: number; at?: OpenAt } | null>(null);
  const open = (id: number, at?: OpenAt) => setReading({ id, at });
  useDataVersion((s) => s.v);
  const due = (() => { const c = mobileCards.counts(); return c.due + c.new; })();

  // Sync on its own: after edits, when the app comes back, when the network returns, every 2 minutes.
  useEffect(() => startAutoSync(), []);

  if (reading !== null) return <MobileReader key={`${reading.id}:${reading.at?.page ?? reading.at?.section ?? ""}`} bookId={reading.id} at={reading.at} onClose={() => { setReading(null); void persist().then(() => syncNow()); }} />;

  const TABS: { id: Tab; label: string; icon: typeof Library; badge?: number }[] = [
    { id: "library", label: "Library", icon: Library },
    { id: "notebook", label: "Notebook", icon: NotebookPen },
    { id: "review", label: "Review", icon: Layers, badge: due },
    { id: "settings", label: "Settings", icon: SettingsIcon },
  ];

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <main className="min-h-0 flex-1">
        {tab === "library" && <LibraryList onOpen={open} onSettings={() => setTab("settings")} />}
        {tab === "notebook" && <NotebookScreen onOpenBook={open} />}
        {tab === "review" && <ReviewScreen />}
        {tab === "settings" && <SettingsScreen />}
      </main>
      <nav className="safe-bottom flex shrink-0 border-t bg-sidebar">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cn("relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]", tab === t.id ? "text-primary" : "text-muted-foreground")}>
            <t.icon className="h-5 w-5" />
            {t.label}
            {!!t.badge && <span className="absolute top-1 left-1/2 ml-2 rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-foreground">{t.badge}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
