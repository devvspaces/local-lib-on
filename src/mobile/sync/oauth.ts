// OAuth 2 PKCE sign-in from the browser, with no client secret, for the providers that allow it (Dropbox, OneDrive).
// Mirrors src-tauri/src/cloud.rs. Use the SAME app key / client ID as the desktop, so both see the same app folder.

export type OAuthProvider = "dropbox" | "onedrive";

export interface Tokens { access_token: string; refresh_token?: string; expires_at: number }
export interface TokenStore { load(): Promise<Tokens | null>; save(t: Tokens | null): Promise<void> }

interface ProviderInfo { name: string; auth: string; token: string; scope: string; extra?: Record<string, string> }

export const PROVIDERS: Record<OAuthProvider, ProviderInfo> = {
  dropbox: {
    name: "Dropbox",
    auth: "https://www.dropbox.com/oauth2/authorize",
    token: "https://api.dropboxapi.com/oauth2/token",
    scope: "files.content.write files.content.read",
    extra: { token_access_type: "offline" },
  },
  onedrive: {
    name: "OneDrive",
    auth: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
    scope: "Files.ReadWrite.AppFolder offline_access",
  },
};

const PKCE_KEY = "local-lib-mobile-pkce";

const b64url = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

/** Where the provider sends the user back: the app's own URL, without query or hash. Register it in the provider's console. */
export const redirectUri = () => `${location.origin}${location.pathname}`;

export async function beginSignIn(provider: OAuthProvider, clientId: string) {
  const p = PROVIDERS[provider];
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ provider, verifier, state, clientId }));
  const q = new URLSearchParams({
    client_id: clientId, response_type: "code", code_challenge: challenge, code_challenge_method: "S256",
    redirect_uri: redirectUri(), scope: p.scope, state, ...p.extra,
  });
  location.assign(`${p.auth}?${q}`);
}

async function tokenRequest(provider: OAuthProvider, form: Record<string, string>): Promise<Tokens> {
  const p = PROVIDERS[provider];
  const r = await fetch(p.token, { method: "POST", body: new URLSearchParams(form) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p.name} sign-in failed: ${j.error_description ?? j.error ?? r.status}`);
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (Number(j.expires_in ?? 3600) - 60) * 1000 };
}

/**
 * If this page load is a provider's redirect back, finish the sign-in and return which provider it was.
 * `storeFor` gives the token store for that provider.
 */
export async function completeSignIn(storeFor: (p: OAuthProvider) => TokenStore): Promise<OAuthProvider | null> {
  const q = new URLSearchParams(location.search);
  const code = q.get("code"), state = q.get("state"), err = q.get("error_description") ?? q.get("error");
  if (!code && !err) return null;
  history.replaceState(null, "", redirectUri() + location.hash);
  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? "null") as { provider?: OAuthProvider; verifier: string; state: string; clientId: string } | null;
  sessionStorage.removeItem(PKCE_KEY);
  const provider = saved?.provider ?? "dropbox";
  if (err) throw new Error(`${PROVIDERS[provider].name}: ${err}`);
  if (!saved || saved.state !== state) throw new Error("Sign-in expired. Try again.");
  const t = await tokenRequest(provider, { grant_type: "authorization_code", code: code!, client_id: saved.clientId, redirect_uri: redirectUri(), code_verifier: saved.verifier });
  await storeFor(provider).save(t);
  return provider;
}

export class SignInExpired extends Error {}

/** A valid access token, refreshing it when needed. */
export async function accessToken(provider: OAuthProvider, clientId: string, store: TokenStore): Promise<string> {
  const name = PROVIDERS[provider].name;
  const t = await store.load();
  if (!t) throw new SignInExpired(`Not signed in to ${name}.`);
  if (Date.now() < t.expires_at) return t.access_token;
  if (!t.refresh_token) throw new SignInExpired(`${name} session expired. Sign in again in Settings.`);
  let fresh: Tokens;
  try { fresh = await tokenRequest(provider, { grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: clientId, ...(provider === "onedrive" ? { scope: PROVIDERS.onedrive.scope } : {}) }); }
  catch (e) {
    // Network trouble: keep the tokens and try again later. A rejected refresh token: ask for a new sign-in.
    if (e instanceof TypeError) throw e;
    await store.save(null);
    throw new SignInExpired(`${name} session expired. Sign in again in Settings.`);
  }
  await store.save({ ...fresh, refresh_token: fresh.refresh_token ?? t.refresh_token });
  return fresh.access_token;
}

/** fetch with a bearer token; a 401 marks the token stale so the next call refreshes it. */
export async function authedFetch(provider: OAuthProvider, clientId: string, store: TokenStore, url: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken(provider, clientId, store);
  const r = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  if (r.status === 401) { const t = await store.load(); if (t) await store.save({ ...t, expires_at: 0 }); }
  return r;
}
