// WebDAV (Nextcloud, ownCloud, Synology, …) from the browser. Mirrors `Target::Webdav` in src-tauri/src/storage.rs.
// A web page may only talk to a server that allows it (CORS), and only over HTTPS: see the guide's WebDAV section.
import { encodePath, type Remote } from "./remote";

export interface WebdavConfig { url: string; username: string; password: string }

const basic = (user: string, pass: string) => {
  const b = new TextEncoder().encode(`${user}:${pass}`);
  let s = ""; for (const x of b) s += String.fromCharCode(x);
  return `Basic ${btoa(s)}`;
};

/** Entry names from a PROPFIND (Depth: 1) response, leaving out the folder itself. */
export function parsePropfind(xml: string, dir: string): string[] {
  const self = dir.replace(/^\/+|\/+$/g, "");
  const out: string[] = [];
  for (const m of xml.matchAll(/<(?:[\w-]+:)?href>([^<]+)<\/(?:[\w-]+:)?href>/gi)) {
    let href = m[1].trim().replace(/&amp;/g, "&");
    try { href = decodeURIComponent(href); } catch { /* keep as is */ }
    const path = href.replace(/\/+$/, "");
    if (!path || path.endsWith(`/${self}`) || path === self) continue;
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (name && !name.startsWith(".")) out.push(name);
  }
  return out;
}

export class WebDav implements Remote {
  readonly name = "WebDAV";
  constructor(private cfg: WebdavConfig) {}

  private async req(method: string, rel: string, init: RequestInit = {}): Promise<Response> {
    const base = this.cfg.url.trim().replace(/\/+$/, "");
    if (!/^https:\/\//i.test(base)) {
      throw new Error(/^http:\/\//i.test(base) ? "The WebDAV address must start with https:// (browsers block plain http from this page)." : "Enter the WebDAV server address in Settings.");
    }
    try {
      return await fetch(`${base}/${encodePath(rel)}`, { ...init, method, headers: { ...(init.headers as Record<string, string>), Authorization: basic(this.cfg.username, this.cfg.password) } });
    } catch (e) {
      // fetch only throws on network failure; online, that almost always means the server refused the browser (CORS).
      if (e instanceof TypeError && navigator.onLine !== false) {
        throw new Error("Couldn't reach the WebDAV server from this page. The server has to allow requests from this app (CORS). See “Use WebDAV on the phone” in the guide.");
      }
      throw e;
    }
  }

  /** Check the address and login: the folder itself must exist (Local Lib creates what's inside it). */
  async check() {
    const r = await this.req("PROPFIND", "", { headers: { Depth: "0" } });
    if (r.status === 401 || r.status === 403) throw new Error("WebDAV rejected the username or password.");
    if (r.status === 404) throw new Error("That folder doesn't exist on the server. Create it first, or check the address.");
    if (!r.ok) throw new Error(`WebDAV: the server answered ${r.status}. Check the address.`);
  }

  async put(rel: string, bytes: Uint8Array) {
    // Create each parent folder; 405 means it already exists.
    const parts = rel.split("/");
    for (let i = 1; i < parts.length; i++) await this.req("MKCOL", parts.slice(0, i).join("/"));
    const r = await this.req("PUT", rel, { body: bytes as BodyInit });
    if (!r.ok) throw new Error(`WebDAV upload ${rel}: ${r.status}`);
  }

  async get(rel: string): Promise<Uint8Array | null> {
    const r = await this.req("GET", rel);
    if (r.status === 404) return null;
    if (r.status === 401) throw new Error("WebDAV rejected the username or password.");
    if (!r.ok) throw new Error(`WebDAV download ${rel}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async list(dir: string): Promise<string[]> {
    const r = await this.req("PROPFIND", `${dir}/`, { headers: { Depth: "1" } });
    if (r.status === 404) return [];
    if (r.status === 401) throw new Error("WebDAV rejected the username or password.");
    if (!r.ok) throw new Error(`WebDAV list ${dir}: ${r.status}`);
    return parsePropfind(await r.text(), dir);
  }
}
