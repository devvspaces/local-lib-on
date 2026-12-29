// What sync needs from a storage provider. Paths are relative to the sync root, with "/" separators.
export interface Remote {
  readonly name: string;
  put(rel: string, bytes: Uint8Array): Promise<void>;
  /** null when the file doesn't exist. */
  get(rel: string): Promise<Uint8Array | null>;
  /** Names (not paths) of entries directly inside `dir`; [] when `dir` doesn't exist. */
  list(dir: string): Promise<string[]>;
}

export type ProviderKind = "dropbox" | "onedrive" | "webdav";

export const PROVIDER_NAMES: Record<ProviderKind, string> = { dropbox: "Dropbox", onedrive: "OneDrive", webdav: "WebDAV" };

/** Encode each segment of a relative path for use in a URL. */
export const encodePath = (rel: string) => rel.split("/").map(encodeURIComponent).join("/");
