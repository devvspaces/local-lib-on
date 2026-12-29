// The phone's storage providers against a fake fetch: request shapes match src-tauri/src/cloud.rs and storage.rs.
import { afterEach, describe, expect, it, vi } from "vitest";
import { OneDrive } from "./onedrive";
import { WebDav, parsePropfind } from "./webdav";
import { accessToken, SignInExpired, type TokenStore, type Tokens } from "./oauth";

type Call = { url: string; method: string; headers: Record<string, string>; body?: unknown };

function fakeFetch(handler: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body };
    calls.push(c);
    return handler(c);
  }));
  return calls;
}

const memStore = (t: Tokens | null): TokenStore & { t: Tokens | null } => {
  const s = { t, load: async () => s.t, save: async (x: Tokens | null) => { s.t = x; } };
  return s;
};
const valid = () => memStore({ access_token: "AT", refresh_token: "RT", expires_at: Date.now() + 3600_000 });

afterEach(() => { vi.unstubAllGlobals(); });

describe("OneDrive", () => {
  it("reads files from the app folder with the bearer token and encoded paths", async () => {
    const calls = fakeFetch(() => new Response(new Uint8Array([1, 2, 3])));
    const got = await new OneDrive("cid", valid()).get("sync/devices/a b/state.json");
    expect(got).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls[0].url).toBe("https://graph.microsoft.com/v1.0/me/drive/special/approot:/sync/devices/a%20b/state.json:/content");
    expect(calls[0].headers.Authorization).toBe("Bearer AT");
  });

  it("treats 404 as missing", async () => {
    fakeFetch(() => new Response("", { status: 404 }));
    const od = new OneDrive("cid", valid());
    expect(await od.get("sync/crypto.json")).toBeNull();
    expect(await od.list("sync/devices")).toEqual([]);
  });

  it("follows @odata.nextLink when listing", async () => {
    const calls = fakeFetch((c) => Response.json(c.url.includes("page2")
      ? { value: [{ name: "c" }] }
      : { value: [{ name: "a" }, { name: ".hidden" }], "@odata.nextLink": "https://graph.microsoft.com/page2" }));
    expect(await new OneDrive("cid", valid()).list("sync/devices")).toEqual(["a", "c"]);
    expect(calls[0].url).toContain("approot:/sync/devices:/children");
    expect(calls).toHaveLength(2);
  });

  it("uploads small files in one PUT and large files through an upload session", async () => {
    const calls = fakeFetch((c) => c.url.endsWith("createUploadSession") ? Response.json({ uploadUrl: "https://upload.example/s" }) : new Response("{}"));
    const od = new OneDrive("cid", valid());
    await od.put("sync/devices/me/state.json", new Uint8Array(10));
    expect(calls[0]).toMatchObject({ method: "PUT", url: expect.stringMatching(/state\.json:\/content$/) });

    calls.length = 0;
    const big = new Uint8Array(12 * 1024 * 1024);
    await od.put("sync/devices/me/state.json", big);
    expect(calls[0].url).toMatch(/:\/createUploadSession$/);
    const chunks = calls.slice(1);
    expect(chunks.map((c) => c.headers["Content-Range"])).toEqual([`bytes 0-10485759/${big.length}`, `bytes 10485760-${big.length - 1}/${big.length}`]);
    expect(chunks[0].headers.Authorization).toBeUndefined();
  });
});

describe("OAuth tokens", () => {
  it("refreshes an expired token and keeps the old refresh token if none is returned", async () => {
    const calls = fakeFetch(() => Response.json({ access_token: "NEW", expires_in: 3600 }));
    const store = memStore({ access_token: "OLD", refresh_token: "RT", expires_at: 0 });
    expect(await accessToken("onedrive", "cid", store)).toBe("NEW");
    expect(store.t?.refresh_token).toBe("RT");
    const form = new URLSearchParams(calls[0].body as URLSearchParams);
    expect(form.get("grant_type")).toBe("refresh_token");
    expect(form.get("scope")).toContain("Files.ReadWrite.AppFolder");
  });

  it("signs out and asks for a new sign-in when the refresh token is rejected", async () => {
    fakeFetch(() => Response.json({ error: "invalid_grant" }, { status: 400 }));
    const store = memStore({ access_token: "OLD", refresh_token: "RT", expires_at: 0 });
    await expect(accessToken("onedrive", "cid", store)).rejects.toBeInstanceOf(SignInExpired);
    expect(store.t).toBeNull();
  });

  it("keeps the tokens when the network is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const store = memStore({ access_token: "OLD", refresh_token: "RT", expires_at: 0 });
    await expect(accessToken("dropbox", "cid", store)).rejects.toBeInstanceOf(TypeError);
    expect(store.t?.refresh_token).toBe("RT");
  });
});

describe("WebDAV", () => {
  const cfg = { url: "https://cloud.example.com/remote.php/dav/files/me/LocalLib/", username: "me", password: "pä55" };

  it("parses PROPFIND responses with any namespace prefix, leaving out the folder itself", () => {
    const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
      <d:response><d:href>/remote.php/dav/files/me/LocalLib/sync/devices/</d:href></d:response>
      <d:response><d:href>/remote.php/dav/files/me/LocalLib/sync/devices/abc123/</d:href></d:response>
      <d:response><d:href>/remote.php/dav/files/me/LocalLib/sync/devices/My%20Mac/</d:href></d:response>
      <d:response><d:href>/remote.php/dav/files/me/LocalLib/sync/devices/.DS_Store</d:href></d:response>
    </d:multistatus>`;
    expect(parsePropfind(xml, "sync/devices")).toEqual(["abc123", "My Mac"]);
    expect(parsePropfind(`<D:multistatus xmlns:D="DAV:"><D:response><D:href>https://h/dav/sync/media/</D:href></D:response><D:response><D:href>https://h/dav/sync/media/x.png</D:href></D:response></D:multistatus>`, "sync/media")).toEqual(["x.png"]);
  });

  it("sends Basic auth (UTF-8) to the folder URL and creates parent folders before PUT", async () => {
    const calls = fakeFetch((c) => new Response("", { status: c.method === "MKCOL" ? 405 : 201 }));
    await new WebDav(cfg).put("sync/devices/me/state.json", new Uint8Array(3));
    expect(calls.map((c) => `${c.method} ${c.url.replace(cfg.url, "")}`)).toEqual(["MKCOL sync", "MKCOL sync/devices", "MKCOL sync/devices/me", "PUT sync/devices/me/state.json"]);
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from("me:pä55").toString("base64")}`);
  });

  it("lists with PROPFIND Depth 1 and treats 404 as empty", async () => {
    const calls = fakeFetch(() => new Response("", { status: 404 }));
    expect(await new WebDav(cfg).list("sync/devices")).toEqual([]);
    expect(calls[0]).toMatchObject({ method: "PROPFIND", url: `${cfg.url}sync/devices/`, headers: { Depth: "1" } });
  });

  it("checks that the folder exists and the login works", async () => {
    const calls = fakeFetch(() => new Response("", { status: 207 }));
    await new WebDav(cfg).check();
    expect(calls[0]).toMatchObject({ method: "PROPFIND", url: cfg.url, headers: { Depth: "0" } });
    fakeFetch(() => new Response("", { status: 404 }));
    await expect(new WebDav(cfg).check()).rejects.toThrow(/doesn't exist/);
    fakeFetch(() => new Response("", { status: 401 }));
    await expect(new WebDav(cfg).check()).rejects.toThrow(/username or password/);
  });

  it("refuses plain http and explains a CORS block", async () => {
    await expect(new WebDav({ ...cfg, url: "http://nas.local/dav" }).get("x")).rejects.toThrow(/https/);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Load failed"); }));
    await expect(new WebDav(cfg).get("x")).rejects.toThrow(/CORS/);
  });
});
