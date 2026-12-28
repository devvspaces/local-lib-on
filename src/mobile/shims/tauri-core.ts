// Mobile web build: stands in for @tauri-apps/api/core. There is no Rust backend in the browser.
import { fileUrl } from "@/mobile/fileUrls";

export async function invoke<T>(cmd: string, _args?: unknown): Promise<T> {
  throw new Error(`“${cmd}” isn't available in the phone app.`);
}
export const convertFileSrc = (path: string) => fileUrl(path);
export class Channel<T = unknown> { onmessage: (m: T) => void = () => {}; }
