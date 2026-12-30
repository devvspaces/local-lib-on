import { useEffect, useState } from "react";
import { CloudDownload, CheckCircle2, RefreshCw, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, type Book } from "@/lib/api";
import { files, useDataVersion } from "../store/db";
import { bookFile, getConfig, isConnected, providerName, syncNow, useSync } from "../sync/run";
import { Cover } from "./Cover";
import { InstallBanner } from "./InstallBanner";
import { TodayCard } from "./TodayCard";
import { uidOf } from "../webApi";

type Filter = "all" | "reading" | "unread" | "finished";

export function LibraryList({ onOpen, onSettings }: { onOpen: (id: number, at?: { page?: number; section?: number }) => void; onSettings: () => void }) {
  const v = useDataVersion((s) => s.v);
  const sync = useSync();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [books, setBooks] = useState<Book[]>([]);
  const [offline, setOffline] = useState<Set<string>>(new Set());
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [cloud, setCloud] = useState("the cloud");

  useEffect(() => { getConfig().then(async (c) => { setCloud(providerName(c)); setSignedIn(await isConnected(c)); }); }, [v, sync.running]);
  useEffect(() => { api.listBooks({ text: q, status: filter === "all" ? undefined : filter }).then(setBooks); }, [q, filter, v]);
  useEffect(() => { files.keys().then((k) => setOffline(new Set(k))); }, [v]);


  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 border-b bg-sidebar px-4 pb-2">
        <div className="flex items-center gap-2 pt-3">
          <h1 className="text-lg font-semibold">Library</h1>
          <span className="text-xs text-muted-foreground">{books.length}</span>
          <button onClick={() => syncNow()} disabled={sync.running} className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground active:bg-secondary" aria-label="Sync now">
            <RefreshCw className={cn("h-4 w-4", sync.running && "animate-spin")} /> {sync.running ? "Syncing" : "Sync"}
          </button>
        </div>
        <div className="mt-2 flex items-center gap-2 rounded-md border bg-background px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, author, series" className="h-9 flex-1 bg-transparent text-[16px] outline-none" />
        </div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto">
          {(["all", "reading", "unread", "finished"] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1 text-xs capitalize", filter === f ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground")}>{f}</button>
          ))}
        </div>
      </header>

      {sync.error && (
        <div className="shrink-0 border-b bg-destructive/10 px-4 py-2 text-xs text-destructive">
          {sync.error} {(sync.needsPassphrase || sync.needsSignIn) && <button onClick={onSettings} className="underline">Open Settings</button>}
        </div>
      )}

      <div className="mobile-scroll min-h-0 flex-1">
        <InstallBanner />
        {!q && filter === "all" && <TodayCard onOpen={onOpen} />}
        {signedIn === false ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="font-medium">Connect your library</p>
            <p className="text-sm text-muted-foreground">Connect to the same Dropbox, OneDrive or WebDAV folder your computer syncs to, and your books, highlights and progress appear here.</p>
            <button onClick={onSettings} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Set up sync</button>
          </div>
        ) : books.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{sync.running ? "Syncing…" : q || filter !== "all" ? "No matches." : "No books yet. Run Sync on your Mac, then here."}</p>
        ) : (
          <ul className="divide-y">
            {books.map((b) => {
              const f = bookFile(uidFromBook(b));
              const isOffline = !!f && offline.has(f.hash);
              return (
                <li key={b.id}>
                  <button onClick={() => onOpen(b.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-secondary">
                    <Cover book={b} className="h-16 w-11 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[15px] font-medium leading-snug">{b.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{b.authors.join(", ") || "Unknown author"}{b.year ? ` · ${b.year}` : ""}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary" style={{ width: `${Math.round(b.percent * 100)}%` }} /></div>
                        <span className="w-9 text-right text-[11px] tabular-nums text-muted-foreground">{Math.round(b.percent * 100)}%</span>
                      </div>
                    </div>
                    {!f ? <span className="text-[10px] text-muted-foreground">no file</span>
                      : isOffline ? <CheckCircle2 className="h-4 w-4 text-primary" aria-label="On this phone" />
                      : <CloudDownload className="h-4 w-4 text-muted-foreground" aria-label={`In ${cloud}`} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

const uidFromBook = (b: Book) => uidOf(b.id);
