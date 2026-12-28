// The phone's library lives in memory (`data`) and is persisted per table to IndexedDB.
// Book files and card images are stored as blobs, keyed by content hash / file name.
import { openDB, type IDBPDatabase } from "idb";
import { create } from "zustand";
import { emptyData, TABLES, type Data, type Table } from "../sync/types";

let dbp: Promise<IDBPDatabase> | null = null;
const idb = () => (dbp ??= openDB("local-lib-mobile", 1, {
  upgrade(db) {
    db.createObjectStore("tables");
    db.createObjectStore("kv");
    db.createObjectStore("files");
    db.createObjectStore("media");
  },
}));

export let data: Data = emptyData();

/** Bumped after every change so React views re-read `data`. */
export const useDataVersion = create<{ v: number }>(() => ({ v: 0 }));

export async function loadData() {
  const db = await idb();
  const d = emptyData();
  for (const t of TABLES) Object.assign(d[t], (await db.get("tables", t)) ?? {});
  data = d;
  useDataVersion.setState((s) => ({ v: s.v + 1 }));
}

const dirty = new Set<Table>();
let timer: number | undefined;

/** Mark tables changed: re-render now, write to IndexedDB shortly after. */
export function touch(...tables: Table[]) {
  for (const t of tables.length ? tables : TABLES) dirty.add(t);
  useDataVersion.setState((s) => ({ v: s.v + 1 }));
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void persist(), 300);
}

export async function persist() {
  window.clearTimeout(timer);
  if (!dirty.size) return;
  const db = await idb();
  const tx = db.transaction("tables", "readwrite");
  for (const t of [...dirty]) tx.store.put(data[t], t);
  dirty.clear();
  await tx.done;
}

export const kv = {
  get: async <T>(k: string) => (await (await idb()).get("kv", k)) as T | undefined,
  set: async (k: string, v: unknown) => { await (await idb()).put("kv", v, k); },
  del: async (k: string) => { await (await idb()).delete("kv", k); },
};

export const files = {
  get: async (hash: string) => (await (await idb()).get("files", hash)) as Blob | undefined,
  put: async (hash: string, blob: Blob) => { await (await idb()).put("files", blob, hash); },
  del: async (hash: string) => { await (await idb()).delete("files", hash); },
  keys: async () => (await (await idb()).getAllKeys("files")) as string[],
};

export const media = {
  get: async (name: string) => (await (await idb()).get("media", name)) as Blob | undefined,
  put: async (name: string, blob: Blob) => { await (await idb()).put("media", blob, name); },
  keys: async () => (await (await idb()).getAllKeys("media")) as string[],
};

/** Wipe everything (sign out / reset). */
export async function resetAll() {
  const db = await idb();
  for (const s of ["tables", "kv", "files", "media"] as const) await db.clear(s);
  data = emptyData();
  useDataVersion.setState((s) => ({ v: s.v + 1 }));
}
