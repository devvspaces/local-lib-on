// Dropbox from the browser: OAuth PKCE (no secret) + the three file calls sync needs. Mirrors src-tauri/src/cloud.rs.
// Use the SAME app key as the desktop so both see the same App folder (Dropbox/Apps/<app name>/).

export interface Tokens { access_token: string; refresh_token?: string; expires_at: number }
export interface TokenStore { load(): Promise<Tokens | null>; save(t: Tokens | null): Promise<void> }

const AUTH = "https://www.dropbox.com/oauth2/authorize";
const TOKEN = "https://api.dropboxapi.com/oauth2/token";
const SCOPE = "files.content.write files.content.read";
const PKCE_KEY = "local-lib-mobile-pkce";

const b64url = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

/** Where Dropbox sends the user back: the app's own URL, without query or hash. Register it in the Dropbox console. */
export const redirectUri = () => `${location.origin}${location.pathname}`;

export async function beginSignIn(clientId: string) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, clientId }));
  const q = new URLSearchParams({
    client_id: clientId, response_type: "code", code_challenge: challenge, code_challenge_method: "S256",
    redirect_uri: redirectUri(), token_access_type: "offline", scope: SCOPE, state,
  });
  location.assign(`${AUTH}?${q}`);
}

async function tokenRequest(form: Record<string, string>): Promise<Tokens & { refresh_token?: string }> {
  const r = await fetch(TOKEN, { method: "POST", body: new URLSearchParams(form) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Dropbox sign-in failed: ${j.error_description ?? j.error ?? r.status}`);
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (Number(j.expires_in ?? 14400) - 60) * 1000 };
}

/** If this page load is Dropbox's redirect back, finish the sign-in. Returns true when it handled one. */
export async function completeSignIn(store: TokenStore): Promise<boolean> {
  const q = new URLSearchParams(location.search);
  const code = q.get("code"), state = q.get("state"), err = q.get("error_description") ?? q.get("error");
  if (!code && !err) return false;
  history.replaceState(null, "", redirectUri() + location.hash);
  if (err) throw new Error(`Dropbox: ${err}`);
  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? "null") as { verifier: string; state: string; clientId: string } | null;
  sessionStorage.removeItem(PKCE_KEY);
  if (!saved || saved.state !== state) throw new Error("Dropbox sign-in expired. Try again.");
  const t = await tokenRequest({ grant_type: "authorization_code", code: code!, client_id: saved.clientId, redirect_uri: redirectUri(), code_verifier: saved.verifier });
  await store.save(t);
  return true;
}

export class Dropbox {
  constructor(private clientId: string, private store: TokenStore) {}

  private async token(): Promise<string> {
    const t = await this.store.load();
    if (!t) throw new Error("Not signed in to Dropbox.");
    if (Date.now() < t.expires_at) return t.access_token;
    if (!t.refresh_token) throw new Error("Dropbox session expired. Sign in again.");
    const fresh = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: this.clientId });
    await this.store.save({ ...fresh, refresh_token: fresh.refresh_token ?? t.refresh_token });
    return fresh.access_token;
  }

  private async call(url: string, init: RequestInit): Promise<Response> {
    const r = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${await this.token()}` } });
    if (r.status === 401) { const t = await this.store.load(); if (t) await this.store.save({ ...t, expires_at: 0 }); }
    return r;
  }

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

  /** Names (not paths) of entries directly inside `dir`. */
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
