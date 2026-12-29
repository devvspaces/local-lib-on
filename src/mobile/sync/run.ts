// One sync pass, mirroring `cloudsync::run`: pull the other devices' state, merge, fetch card images, push ours.
// Book files are fetched on demand (downloadBook), never uploaded from the phone.
import { create } from "zustand";
import { data, files, kv, media, persist, touch } from "../store/db";
import { Dropbox } from "./dropbox";
import { OneDrive } from "./onedrive";
import { WebDav, type WebdavConfig } from "./webdav";
import { SignInExpired, type OAuthProvider, type TokenStore, type Tokens } from "./oauth";
import { PROVIDER_NAMES, type ProviderKind, type Remote } from "./remote";
import { isSealed, open, seal, unlock, type CryptoHeader, type Key } from "./crypto";
import { exportState, merge } from "./merge";
import { now, parseJson, type State, type SyncReport } from "./types";

export interface MobileConfig {
  provider: ProviderKind;
  /** Dropbox app key (the name predates the other providers). */
  clientId: string;
  onedriveClientId: string;
  webdav: WebdavConfig;
  deviceName: string;
}

const tokenStores = {} as Record<OAuthProvider, TokenStore>;
export function tokenStoreFor(p: OAuthProvider): TokenStore {
  return (tokenStores[p] ??= {
    load: async () => (await kv.get<Tokens>(`${p}-tokens`)) ?? null,
    save: async (t) => { if (t) await kv.set(`${p}-tokens`, t); else await kv.del(`${p}-tokens`); },
  });
}

export async function getConfig(): Promise<MobileConfig> {
  const saved = (await kv.get<Partial<MobileConfig>>("config")) ?? {};
  return {
    provider: "dropbox", clientId: "", onedriveClientId: "", deviceName: defaultDeviceName(),
    ...saved,
    webdav: { url: "", username: "", password: "", ...saved.webdav },
  };
}
export const setConfig = (c: MobileConfig) => kv.set("config", c);

/** The provider's display name, for messages. */
export const providerName = (c: MobileConfig) => PROVIDER_NAMES[c.provider];

/** Whether the chosen provider has what it needs to sync. */
export async function isConnected(c?: MobileConfig): Promise<boolean> {
  const cfg = c ?? (await getConfig());
  if (cfg.provider === "webdav") return !!(cfg.webdav.url && cfg.webdav.username && (await kv.get<boolean>("webdav-connected")));
  return !!(await tokenStoreFor(cfg.provider).load());
}

/** Sign out of the current provider (WebDAV: forget that it was connected; the details stay for next time). */
export async function disconnect(c: MobileConfig) {
  if (c.provider === "webdav") await kv.del("webdav-connected");
  else await tokenStoreFor(c.provider).save(null);
  useSync.setState({ error: null, needsPassphrase: false });
}

/**
 * Switch to another provider. The other location has its own devices and encryption salt, so forget the
 * per-device cursors (merging again is safe) and the derived key.
 */
export async function switchProvider(c: MobileConfig, provider: ProviderKind): Promise<MobileConfig> {
  if (c.provider === provider) return c;
  await disconnect(c);
  await kv.del("cursors");
  await kv.del("crypto-key");
  await kv.del("last-sync");
  const next = { ...c, provider };
  await setConfig(next);
  useSync.setState({ last: null, error: null, needsPassphrase: false });
  return next;
}

function remoteFor(cfg: MobileConfig): Remote {
  switch (cfg.provider) {
    case "dropbox":
      if (!cfg.clientId) throw new Error("Add your Dropbox app key in Settings first.");
      return new Dropbox(cfg.clientId, tokenStoreFor("dropbox"));
    case "onedrive":
      if (!cfg.onedriveClientId) throw new Error("Add your OneDrive client ID in Settings first.");
      return new OneDrive(cfg.onedriveClientId, tokenStoreFor("onedrive"));
    case "webdav":
      return new WebDav(cfg.webdav);
  }
}

/** Check the WebDAV details, then remember that they work. */
export async function connectWebdav(cfg: MobileConfig) {
  await new WebDav(cfg.webdav).check();
  await kv.set("webdav-connected", true);
}

function defaultDeviceName() {
  const ua = navigator.userAgent;
  return /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android phone" : "Phone";
}

export async function deviceId(): Promise<string> {
  let id = await kv.get<string>("device_id");
  if (!id) { id = crypto.getRandomValues(new Uint8Array(6)).reduce((s, b) => s + b.toString(16).padStart(2, "0"), ""); await kv.set("device_id", id); }
  return id;
}

/** The derived encryption key, kept on this device after the passphrase is entered once. */
const loadKey = async () => { const k = await kv.get<Uint8Array>("crypto-key"); return k ? new Uint8Array(k) : null; };

export class NeedsPassphrase extends Error { constructor() { super("This sync location is encrypted. Enter its passphrase in Settings."); } }

/** Sealing wrapper, like `storage::Store`. `sync/crypto.json` is always plaintext. */
class Store {
  constructor(public box: Remote, private key: Key | null) {}
  async get(rel: string) {
    const b = await this.box.get(rel);
    if (!b || rel === "sync/crypto.json") return b;
    if (this.key) return open(this.key, b);
    if (isSealed(b)) throw new NeedsPassphrase();
    return b;
  }
  put(rel: string, bytes: Uint8Array) { return this.box.put(rel, this.key ? seal(this.key, bytes) : bytes); }
  list(dir: string) { return this.box.list(dir); }
}

async function openStore(): Promise<Store> {
  const cfg = await getConfig();
  const box = remoteFor(cfg);
  const header = await box.get("sync/crypto.json");
  const key = await loadKey();
  if (header && !key) throw new NeedsPassphrase();
  if (!header && key) throw new Error(`Encryption is off for this ${box.name} folder, but a passphrase is saved here. Remove it in Settings.`);
  return new Store(box, key);
}

/** Check a passphrase against the desktop's `sync/crypto.json` and keep the derived key. */
export async function setPassphrase(passphrase: string | null) {
  if (!passphrase) { await kv.del("crypto-key"); return; }
  const cfg = await getConfig();
  const raw = await remoteFor(cfg).get("sync/crypto.json");
  if (!raw) throw new Error(`Encryption isn't turned on for this ${providerName(cfg)} folder (no sync/crypto.json). Turn it on in the desktop app first.`);
  const key = await unlock(JSON.parse(new TextDecoder().decode(raw)) as CryptoHeader, passphrase);
  await kv.set("crypto-key", key);
}

export const useSync = create<{ running: boolean; last: SyncReport | null; error: string | null; needsPassphrase: boolean; needsSignIn: boolean }>(() => ({ running: false, last: null, error: null, needsPassphrase: false, needsSignIn: false }));

let inflight: Promise<SyncReport | null> | null = null;

export function syncNow(): Promise<SyncReport | null> {
  return (inflight ??= runSync().finally(() => { inflight = null; }));
}

async function runSync(): Promise<SyncReport | null> {
  if (!(await isConnected())) return null;
  useSync.setState({ running: true, error: null });
  const report: SyncReport = { pulled_devices: 0, applied: 0, deleted: 0, conflicts: 0, files_down: 0, at: now() };
  try {
    const store = await openStore();
    const me = await deviceId();
    const cursors = (await kv.get<Record<string, string>>("cursors")) ?? {};

    // Pull first so our push already contains merged state.
    for (const dev of await store.list("sync/devices")) {
      if (dev === me) continue;
      const bytes = await store.get(`sync/devices/${dev}/state.json`);
      if (!bytes) continue;
      let st: State;
      try { st = JSON.parse(new TextDecoder().decode(bytes)); } catch { continue; }
      const since = cursors[dev] ?? null;
      if (since && st.exported_at <= since) continue;
      merge(data, st, since, report);
      cursors[dev] = st.exported_at;
      report.pulled_devices++;
    }
    touch();
    await persist();
    await kv.set("cursors", cursors);

    // Card images (image occlusion): small, content-addressed under sync/media/.
    const want = new Set(Object.values(data.cards).map((c) => parseJson<{ image?: string } | null>(c.media, null)?.image).filter((n): n is string => !!n && /^[0-9a-f]{64}\.png$/.test(n)));
    const have = new Set(await media.keys());
    for (const name of want) {
      if (have.has(name)) continue;
      const b = await store.get(`sync/media/${name}`);
      if (b) await media.put(name, new Blob([b as BlobPart], { type: "image/png" }));
    }

    const cfg = await getConfig();
    const st = exportState(data, me, cfg.deviceName);
    await store.put(`sync/devices/${me}/state.json`, new TextEncoder().encode(JSON.stringify(st)));
    await kv.set("last-sync", report);
    useSync.setState({ running: false, last: report, needsPassphrase: false, needsSignIn: false });
    return report;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSync.setState({ running: false, error: msg, needsPassphrase: e instanceof NeedsPassphrase, needsSignIn: e instanceof SignInExpired });
    report.error = msg;
    return report;
  }
}

/** File of a book this phone can open, best format first. */
export function bookFile(uid: string): { hash: string; format: string; name: string; size: number } | null {
  const order = ["epub", "pdf", "fb2", "mobi", "azw3", "cbz", "txt", "md", "docx", "odt"];
  const fs = parseJson<{ hash?: string; format?: string; name?: string; size?: number }[]>(data.books[uid]?.files, [])
    .filter((f) => f.hash && f.format && order.includes(f.format));
  fs.sort((a, b) => order.indexOf(a.format!) - order.indexOf(b.format!));
  const f = fs[0];
  return f ? { hash: f.hash!, format: f.format!, name: f.name ?? `book.${f.format}`, size: f.size ?? 0 } : null;
}

/** Download a book's file from sync/files/ (decrypting it) unless it's already on the phone. */
export async function downloadBook(uid: string, onProgress?: (msg: string) => void): Promise<Blob> {
  const f = bookFile(uid);
  if (!f) throw new Error("No readable file for this book was synced. On the Mac, turn on Settings → Sync & backup → Also sync book files.");
  const cached = await files.get(f.hash);
  if (cached) return cached;
  onProgress?.(`Downloading ${f.size ? `${(f.size / 1048576).toFixed(1)} MB` : "book"}…`);
  const store = await openStore();
  const bytes = await store.get(`sync/files/${f.hash}.${f.format}`);
  if (!bytes) throw new Error(`This book's file isn't in ${store.box.name} yet. Run Sync on the Mac with “Also sync book files” on.`);
  const blob = new Blob([bytes as BlobPart]);
  await files.put(f.hash, blob);
  return blob;
}

export async function removeDownload(uid: string) {
  const f = bookFile(uid);
  if (f) await files.del(f.hash);
}

/** Card image as a blob URL (null until synced). */
export async function mediaUrl(name: string) {
  const b = await media.get(name);
  return b ? URL.createObjectURL(b) : null;
}

