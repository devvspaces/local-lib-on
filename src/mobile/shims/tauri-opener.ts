// Mobile web build: stands in for @tauri-apps/plugin-opener.
export async function openUrl(url: string) { window.open(url, "_blank", "noopener"); }
export const openPath = openUrl;
