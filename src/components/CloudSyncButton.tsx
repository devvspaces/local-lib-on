// Top-bar sync button: shows when sync is set up, spins while a sync runs, says when the last one finished,
// and syncs now on click. Focusing the window asks the background loop to sync too.
import { CloudAlert, CloudCheck, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { syncApi, type SyncConfig, type SyncReport } from "@/lib/cloudsync";
import { toastError } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return "";
  if (s < 45) return "just now";
  if (s < 90) return "a minute ago";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function CloudSyncButton() {
  const [cfg, setCfg] = useState<SyncConfig | null>(null);
  const [status, setStatus] = useState<SyncReport | null>(null);
  const [running, setRunning] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => { syncApi.get().then(setCfg).catch(() => {}); setTick((n) => n + 1); };
    refresh();
    syncApi.status().then(setStatus).catch(() => {});
    const t = setInterval(refresh, 15000); // settings changes, and the "x min ago" label
    const onFocus = () => { refresh(); syncApi.kick().catch(() => {}); };
    window.addEventListener("focus", onFocus);
    const uns: Promise<() => void>[] = [
      listen("sync_started", () => setRunning(true)),
      listen<SyncReport>("sync_status", (e) => { setStatus(e.payload); setRunning(false); }),
    ];
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); uns.forEach((u) => u.then((f) => f())); };
  }, []);

  if (!cfg?.enabled || !cfg.target) return null;
  const failed = !running && !!status?.error;
  const label = running ? "Syncing…" : failed ? `Sync failed: ${status!.error}. Click to try again.` : status ? `Synced ${ago(status.at)}. Click to sync now.` : "Sync now";
  const Icon = running ? RefreshCw : failed ? CloudAlert : CloudCheck;
  return (
    <button
      onClick={() => { setRunning(true); syncApi.now().then(setStatus, (e) => toastError("Sync failed", e)).finally(() => setRunning(false)); }}
      title={label}
      aria-label={label}
      className={cn("mr-1 flex h-7 w-7 items-center justify-center rounded-md cursor-pointer hover:bg-secondary", failed ? "text-destructive" : "text-muted-foreground hover:text-foreground")}
    >
      <Icon className={cn("h-3.5 w-3.5", running && "animate-spin")} />
    </button>
  );
}
