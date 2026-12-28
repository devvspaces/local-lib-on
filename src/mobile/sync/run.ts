// One sync pass, mirroring `cloudsync::run`: pull the other devices' state, merge, fetch card images, push ours.
// Book files are fetched on demand (downloadBook), never uploaded from the phone.
import { create } from "zustand";
import { data, files, kv, media, persist, touch } from "../store/db";
import { Dropbox, type TokenStore, type Tokens } from "./dropbox";
import { isSealed, open, seal, unlock, type CryptoHeader, type Key } from "./crypto";
import { exportState, merge } from "./merge";
import { now, parseJson, type State, type SyncReport } from "./types";

export interface MobileConfig { clientId: string; deviceName: string }

export const tokenStore: TokenStore = {
  load: async () => (await kv.get<Tokens>("dropbox-tokens")) ?? null,
  save: async (t) => { if (t) await kv.set("dropbox-tokens", t); else await kv.del("dropbox-tokens"); },
};

export async function getConfig(): Promise<MobileConfig> {
  return { clientId: "", deviceName: defaultDeviceName(), ...((await kv.get<MobileConfig>("config")) ?? {}) };
}
export const setConfig = (c: MobileConfig) => kv.set("config", c);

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
  constructor(public box: Dropbox, private key: Key | null) {}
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
  if (!cfg.clientId) throw new Error("Add your Dropbox app key in Settings first.");
  const box = new Dropbox(cfg.clientId, tokenStore);
  const header = await box.get("sync/crypto.json");
  const key = await loadKey();
  if (header && !key) throw new NeedsPassphrase();
  if (!header && key) throw new Error("Encryption is off for this Dropbox folder, but a passphrase is saved here. Remove it in Settings.");
  return new Store(box, key);
}

/** Check a passphrase against the desktop's `sync/crypto.json` and keep the derived key. */
export async function setPassphrase(passphrase: string | null) {
  if (!passphrase) { await kv.del("crypto-key"); return; }
  const cfg = await getConfig();
  const raw = await new Dropbox(cfg.clientId, tokenStore).get("sync/crypto.json");
  if (!raw) throw new Error("Encryption isn't turned on for this Dropbox folder (no sync/crypto.json). Turn it on in the desktop app first.");
  const key = await unlock(JSON.parse(new TextDecoder().decode(raw)) as CryptoHeader, passphrase);
  await kv.set("crypto-key", key);
}

export const useSync = create<{ running: boolean; last: SyncReport | null; error: string | null; needsPassphrase: boolean }>(() => ({ running: false, last: null, error: null, needsPassphrase: false }));

let inflight: Promise<SyncReport | null> | null = null;

export function syncNow(): Promise<SyncReport | null> {
  return (inflight ??= runSync().finally(() => { inflight = null; }));
}

async function runSync(): Promise<SyncReport | null> {
  if (!(await tokenStore.load())) return null;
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
    useSync.setState({ running: false, last: report, needsPassphrase: false });
    return report;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSync.setState({ running: false, error: msg, needsPassphrase: e instanceof NeedsPassphrase });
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
  if (!bytes) throw new Error("This book's file isn't in Dropbox yet. Run Sync on the Mac with “Also sync book files” on.");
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

