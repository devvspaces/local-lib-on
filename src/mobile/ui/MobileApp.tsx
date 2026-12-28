import { useEffect, useState } from "react";
import { Layers, Library, Settings as SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { LibraryList } from "./LibraryList";
import { MobileReader } from "./MobileReader";
import { ReviewScreen } from "./ReviewScreen";
import { SettingsScreen } from "./SettingsScreen";
import { syncNow } from "../sync/run";
import { persist } from "../store/db";
import { mobileCards } from "../webCards";
import { useDataVersion } from "../store/db";

type Tab = "library" | "review" | "settings";

export function MobileApp() {
  const [tab, setTab] = useState<Tab>("library");
  const [reading, setReading] = useState<number | null>(null);
  useDataVersion((s) => s.v);
  const due = (() => { const c = mobileCards.counts(); return c.due + c.new; })();

  // Push changes when the app is switched away; pull when it comes back.
  useEffect(() => {
    let last = Date.now();
    const vis = () => {
      if (document.hidden) { void persist().then(() => syncNow()); }
      else if (Date.now() - last > 60_000) { last = Date.now(); void syncNow(); }
    };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", vis);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", vis); };
  }, []);

  if (reading !== null) return <MobileReader bookId={reading} onClose={() => { setReading(null); void persist().then(() => syncNow()); }} />;

  const TABS: { id: Tab; label: string; icon: typeof Library; badge?: number }[] = [
    { id: "library", label: "Library", icon: Library },
    { id: "review", label: "Review", icon: Layers, badge: due },
    { id: "settings", label: "Settings", icon: SettingsIcon },
  ];

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <main className="min-h-0 flex-1">
        {tab === "library" && <LibraryList onOpen={setReading} onSettings={() => setTab("settings")} />}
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
