// OneDrive (personal accounts) through Microsoft Graph, inside the app's own folder (OneDrive/Apps/<app name>/).
// Mirrors src-tauri/src/cloud.rs. The app registration needs this page's URL as a "Single-page application" redirect URI.
import { authedFetch, type TokenStore } from "./oauth";
import { encodePath, type Remote } from "./remote";

const ROOT = "https://graph.microsoft.com/v1.0/me/drive/special/approot:";
const SIMPLE_MAX = 4 * 1024 * 1024;
const CHUNK = 320 * 1024 * 32; // 10 MiB, a multiple of 320 KiB as Graph requires

export class OneDrive implements Remote {
  readonly name = "OneDrive";
  constructor(private clientId: string, private store: TokenStore) {}

  private call(url: string, init: RequestInit = {}) { return authedFetch("onedrive", this.clientId, this.store, url, init); }

  async put(rel: string, bytes: Uint8Array) {
    const path = encodePath(rel);
    if (bytes.length <= SIMPLE_MAX) {
      const r = await this.call(`${ROOT}/${path}:/content`, { method: "PUT", body: bytes as BodyInit });
      if (!r.ok) throw new Error(`OneDrive upload ${rel}: ${r.status} ${await r.text().catch(() => "")}`);
      return;
    }
    const s = await this.call(`${ROOT}/${path}:/createUploadSession`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }) });
    if (!s.ok) throw new Error(`OneDrive upload ${rel}: ${s.status}`);
    const { uploadUrl } = await s.json();
    // The upload URL is pre-authorised: no bearer token.
    for (let start = 0; start < bytes.length; start += CHUNK) {
      const part = bytes.subarray(start, Math.min(start + CHUNK, bytes.length));
      const r = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${start}-${start + part.length - 1}/${bytes.length}` }, body: part as BodyInit });
      if (!r.ok) throw new Error(`OneDrive upload ${rel}: ${r.status}`);
    }
  }

  async get(rel: string): Promise<Uint8Array | null> {
    const r = await this.call(`${ROOT}/${encodePath(rel)}:/content`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`OneDrive download ${rel}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async list(dir: string): Promise<string[]> {
    let url: string | undefined = `${ROOT}/${encodePath(dir)}:/children?$select=name&$top=999`;
    const out: string[] = [];
    while (url) {
      const r = await this.call(url);
      if (r.status === 404) return out;
      if (!r.ok) throw new Error(`OneDrive list ${dir}: ${r.status}`);
      const j: { value: { name: string }[]; "@odata.nextLink"?: string } = await r.json();
      out.push(...j.value.map((e) => e.name));
      url = j["@odata.nextLink"];
    }
    return out.filter((n) => !n.startsWith("."));
  }
}
