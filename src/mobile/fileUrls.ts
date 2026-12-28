// Book files on the phone are blobs in IndexedDB. Before a reader opens a book, its blob URL is
// registered here under the "path" the engines receive (the file's content hash), so the engines'
// fileUrl(path) → fetch(url) keeps working unchanged.
const urls = new Map<string, string>();

export function registerFile(path: string, blob: Blob) {
  const old = urls.get(path);
  if (old) URL.revokeObjectURL(old);
  const u = URL.createObjectURL(blob);
  urls.set(path, u);
  return u;
}
export const fileUrl = (path: string) => urls.get(path) ?? path;
