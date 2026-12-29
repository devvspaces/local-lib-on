import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { askConfirm } from "@/components/ui/prompt";
import { cn } from "@/lib/utils";
import { beginSignIn, redirectUri } from "../sync/oauth";
import { PROVIDER_NAMES, type ProviderKind } from "../sync/remote";
import { connectWebdav, disconnect, getConfig, isConnected, providerName, setConfig, setPassphrase, switchProvider, syncNow, useSync, type MobileConfig } from "../sync/run";
import { files, kv, resetAll, useDataVersion } from "../store/db";
import { guide } from "@/lib/links";

// Opens in the browser, so the installed app keeps its place.
const GuideLink = ({ page, children }: { page: string; children: React.ReactNode }) => (
  <a href={guide(page)} target="_blank" rel="noopener" className="text-primary underline-offset-2 hover:underline">{children}</a>
);

export function SettingsScreen() {
  const v = useDataVersion((s) => s.v);
  const sync = useSync();
  const [cfg, setCfg] = useState<MobileConfig | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [usage, setUsage] = useState<string>("");
  const [offlineCount, setOfflineCount] = useState(0);

  useEffect(() => {
    getConfig().then((c) => setCfg((old) => old ?? c)); // load once; later changes come from this screen
    isConnected().then(setSignedIn);
    kv.get("crypto-key").then((k) => setHasKey(!!k));
    files.keys().then((k) => setOfflineCount(k.length));
    navigator.storage?.estimate?.().then((e) => setUsage(e.usage ? `${(e.usage / 1048576).toFixed(0)} MB used` : ""));
  }, [v, sync.running]);

  if (!cfg) return null;
  const save = async (c: MobileConfig) => { setCfg(c); await setConfig(c); };
  const name = providerName(cfg);
  const input = "mt-1 h-10 w-full rounded-md border bg-background px-2 text-[16px]";
  const noAuto = { autoCapitalize: "off", autoCorrect: "off", spellCheck: false } as const;
  const RedirectUri = () => <code className="block select-all break-all rounded bg-secondary px-2 py-1.5 text-xs">{redirectUri()}</code>;

  const choose = async (p: ProviderKind) => {
    if (p === cfg.provider) return;
    if (signedIn && !(await askConfirm({ title: `Switch to ${PROVIDER_NAMES[p]}?`, description: `This disconnects ${name} on this phone. Your library stays here and merges with what's in ${PROVIDER_NAMES[p]}.`, okLabel: "Switch" }))) return;
    setCfg(await switchProvider(cfg, p));
    setSignedIn(await isConnected());
    setHasKey(false);
  };

  const connectDav = async () => {
    setBusy("Connecting…");
    try { await connectWebdav(cfg); setSignedIn(true); toast("Connected to WebDAV", "Syncing your library…", "success"); void syncNow(); }
    catch (e) { toast("Couldn't connect", e instanceof Error ? e.message : String(e), "error"); }
    finally { setBusy(null); }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 border-b bg-sidebar px-4 pb-2"><h1 className="pt-3 text-lg font-semibold">Settings</h1></header>
      <div className="mobile-scroll min-h-0 flex-1 space-y-6 p-4">
        <Section title="Sync">
          <div className="flex rounded-md border p-0.5" role="tablist">
            {(Object.keys(PROVIDER_NAMES) as ProviderKind[]).map((p) => (
              <button key={p} role="tab" aria-selected={cfg.provider === p} onClick={() => choose(p)} className={cn("flex-1 rounded py-1.5 text-sm", cfg.provider === p ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{PROVIDER_NAMES[p]}</button>
            ))}
          </div>

          {cfg.provider === "dropbox" && <>
            <p className="text-xs text-muted-foreground">Use the same Dropbox app key as Local Lib on your computer (Settings → Sync & backup → Dropbox). In the Dropbox app console, add this redirect URI under OAuth 2. <GuideLink page="sync/dropbox">How to set this up</GuideLink></p>
            <RedirectUri />
            <label className="block text-sm">App key
              <input value={cfg.clientId} onChange={(e) => save({ ...cfg, clientId: e.target.value.trim() })} {...noAuto} disabled={signedIn} className={input} />
            </label>
          </>}

          {cfg.provider === "onedrive" && <>
            <p className="text-xs text-muted-foreground">Use the same client ID as Local Lib on your computer. In the Azure portal, open your app's Authentication page and add this address as a <b>Single-page application</b> redirect URI. Microsoft asks you to sign in again about once a day. <GuideLink page="sync/onedrive#phone">How to set this up</GuideLink></p>
            <RedirectUri />
            <label className="block text-sm">Client ID
              <input value={cfg.onedriveClientId} onChange={(e) => save({ ...cfg, onedriveClientId: e.target.value.trim() })} {...noAuto} disabled={signedIn} className={input} />
            </label>
          </>}

          {cfg.provider === "webdav" && <>
            <p className="text-xs text-muted-foreground">Use the same folder as Local Lib on your computer. The server must allow requests from this app (CORS) and use https. <GuideLink page="sync/folder-and-webdav#phone">How to set this up</GuideLink></p>
            <label className="block text-sm">Server URL
              <input value={cfg.webdav.url} onChange={(e) => save({ ...cfg, webdav: { ...cfg.webdav, url: e.target.value.trim() } })} {...noAuto} type="url" inputMode="url" placeholder="https://cloud.example.com/remote.php/dav/files/me/LocalLib" disabled={signedIn} className={input} />
            </label>
            <label className="block text-sm">Username
              <input value={cfg.webdav.username} onChange={(e) => save({ ...cfg, webdav: { ...cfg.webdav, username: e.target.value } })} {...noAuto} autoComplete="username" disabled={signedIn} className={input} />
            </label>
            <label className="block text-sm">Password
              <input value={cfg.webdav.password} onChange={(e) => save({ ...cfg, webdav: { ...cfg.webdav, password: e.target.value } })} type="password" autoComplete="current-password" disabled={signedIn} className={input} />
            </label>
            <p className="text-xs text-muted-foreground">Use an app password if your server has them. It's stored on this phone only.</p>
          </>}

          {signedIn ? (
            <div className="flex gap-2">
              <button onClick={() => syncNow()} disabled={sync.running} className="flex-1 rounded-md bg-primary py-2 text-sm text-primary-foreground disabled:opacity-60">{sync.running ? "Syncing…" : "Sync now"}</button>
              <button onClick={async () => { await disconnect(cfg); setSignedIn(false); toast(cfg.provider === "webdav" ? "Disconnected from WebDAV" : `Signed out of ${name}`); }} className="rounded-md border px-3 py-2 text-sm">{cfg.provider === "webdav" ? "Disconnect" : "Sign out"}</button>
            </div>
          ) : cfg.provider === "webdav" ? (
            <button disabled={!cfg.webdav.url || !cfg.webdav.username || !!busy} onClick={connectDav} className="w-full rounded-md bg-primary py-2 text-sm text-primary-foreground disabled:opacity-50">{busy ?? "Connect"}</button>
          ) : (
            <button disabled={cfg.provider === "dropbox" ? !cfg.clientId : !cfg.onedriveClientId} onClick={() => beginSignIn(cfg.provider as "dropbox" | "onedrive", cfg.provider === "dropbox" ? cfg.clientId : cfg.onedriveClientId)} className="w-full rounded-md bg-primary py-2 text-sm text-primary-foreground disabled:opacity-50">Sign in with {cfg.provider === "dropbox" ? "Dropbox" : "Microsoft"}</button>
          )}
          {sync.last && !sync.error && <p className="text-xs text-muted-foreground">Last sync {new Date(sync.last.at).toLocaleString()} · {sync.last.pulled_devices} device(s), {sync.last.applied} change(s){sync.last.conflicts ? `, ${sync.last.conflicts} conflict copy` : ""}</p>}
          {sync.error && <p className="text-xs text-destructive">{sync.error}</p>}
        </Section>

        <Section title="End-to-end encryption">
          <p className="text-xs text-muted-foreground">If encryption is on in the desktop app, enter the same passphrase. Only the derived key is kept on this phone. <GuideLink page="sync/encryption">About encryption</GuideLink></p>
          {hasKey ? (
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm">Passphrase saved</span>
              <button onClick={async () => { await setPassphrase(null); setHasKey(false); }} className="rounded-md border px-3 py-1.5 text-sm">Remove</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Passphrase" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2 text-[16px]" />
              <button disabled={!pass || !signedIn || !!busy} onClick={async () => {
                setBusy("Checking passphrase…");
                try { await setPassphrase(pass); setPass(""); setHasKey(true); toast("Passphrase accepted", undefined, "success"); void syncNow(); }
                catch (e) { toast("Couldn't unlock", e instanceof Error ? e.message : String(e), "error"); }
                finally { setBusy(null); }
              }} className="rounded-md border px-3 text-sm disabled:opacity-50">{busy ? "Checking…" : "Unlock"}</button>
            </div>
          )}
        </Section>

        <Section title="This device">
          <label className="block text-sm">Name shown on other devices
            <input value={cfg.deviceName} onChange={(e) => save({ ...cfg, deviceName: e.target.value })} className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-[16px]" />
          </label>
          <p className="text-xs text-muted-foreground">{offlineCount} book file(s) on this phone{usage ? ` · ${usage}` : ""}</p>
          <div className="flex gap-2">
            <button onClick={async () => { for (const k of await files.keys()) await files.del(k); setOfflineCount(0); toast("Downloaded books removed", "They download again when you open them."); }} className="flex-1 rounded-md border py-2 text-sm">Remove downloads</button>
            <button onClick={async () => { if (!(await askConfirm({ title: "Reset this phone?", description: "Removes the library, downloaded books and sync sign-in from this phone. Nothing in your cloud storage is deleted.", okLabel: "Reset", destructive: true }))) return; await resetAll(); localStorage.clear(); location.reload(); }} className="flex-1 rounded-md border border-destructive/40 py-2 text-sm text-destructive">Reset phone</button>
          </div>
        </Section>

        <Section title="Help">
          <p className="text-xs text-muted-foreground">Setup steps, features and fixes for common problems are in the <GuideLink page="">user guide</GuideLink>. <GuideLink page="phone/using">Using the phone app</GuideLink> · <GuideLink page="help/troubleshooting">Troubleshooting</GuideLink></p>
        </Section>

        <Section title="Install">
          <p className="text-xs text-muted-foreground">On iPhone: open this page in Safari, tap Share → Add to Home Screen. The Home Screen app keeps your library and works offline; a plain Safari tab may have its storage cleared after 7 days without use.</p>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>{children}</section>;
}
