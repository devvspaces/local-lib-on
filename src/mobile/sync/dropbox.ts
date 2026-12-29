// Dropbox from the browser: the three file calls sync needs. Mirrors src-tauri/src/cloud.rs.
import { authedFetch, type TokenStore } from "./oauth";
import type { Remote } from "./remote";

export class Dropbox implements Remote {
  readonly name = "Dropbox";
  constructor(private clientId: string, private store: TokenStore) {}

  private call(url: string, init: RequestInit) { return authedFetch("dropbox", this.clientId, this.store, url, init); }

  async put(rel: string, bytes: Uint8Array) {
    const arg = JSON.stringify({ path: `/${rel}`, mode: "overwrite", mute: true });
    const r = await this.call("https://content.dropboxapi.com/2/files/upload", { method: "POST", headers: { "Dropbox-API-Arg": arg, "Content-Type": "application/octet-stream" }, body: bytes as BodyInit });
    if (!r.ok) throw new Error(`Dropbox upload ${rel}: ${r.status} ${await r.text().catch(() => "")}`);
  }

  async get(rel: string): Promise<Uint8Array | null> {
    const r = await this.call("https://content.dropboxapi.com/2/files/download", { method: "POST", headers: { "Dropbox-API-Arg": JSON.stringify({ path: `/${rel}` }) } });
    // Dropbox signals a missing file with 409 path/not_found.
    if (r.status === 404 || r.status === 409) return null;
    if (!r.ok) throw new Error(`Dropbox download ${rel}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async list(dir: string): Promise<string[]> {
    let r = await this.call("https://api.dropboxapi.com/2/files/list_folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: `/${dir}` }) });
    if (r.status === 409) return [];
    if (!r.ok) throw new Error(`Dropbox list ${dir}: ${r.status}`);
    let j = await r.json();
    const out: string[] = j.entries.map((e: { name: string }) => e.name);
    while (j.has_more) {
      r = await this.call("https://api.dropboxapi.com/2/files/list_folder/continue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cursor: j.cursor }) });
      if (!r.ok) throw new Error(`Dropbox list ${dir}: ${r.status}`);
      j = await r.json();
      out.push(...j.entries.map((e: { name: string }) => e.name));
    }
    return out.filter((n) => !n.startsWith("."));
  }
}
