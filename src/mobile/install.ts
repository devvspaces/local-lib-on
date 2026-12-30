// "Install the app" guidance: which browser this is, and how to add Local Lib to the home screen there.
// Chromium browsers on Android (and desktop) fire `beforeinstallprompt`, so we can offer a one-tap Install.
// Everywhere else the browser has to be told by hand, and where that menu lives differs per browser.

export type InstallHow =
  | { kind: "prompt" }                       // Chrome, Edge, Samsung, Opera on Android: one-tap Install
  | { kind: "ios-safari" }                   // Share → Add to Home Screen
  | { kind: "ios-other"; browser: string }   // Chrome/Edge/Firefox on iOS (16.4+): Share in the address bar → Add to Home Screen
  | { kind: "ios-unsupported"; browser: string } // older iOS: only Safari can install
  | { kind: "android-firefox" }              // ⋮ menu → Install
  | { kind: "android-samsung" }              // ≡ menu → Add page to → Home screen
  | { kind: "android-menu"; browser: string } // ⋮ menu → Add to Home screen / Install app
  | { kind: "desktop" }                      // a computer: this app is meant for phones
  | { kind: "none" };                        // already installed, or nothing to say

export interface Env { ua: string; standalone: boolean; hasPrompt: boolean; maxTouchPoints?: number }

export function detectBrowser(ua: string): string {
  if (/EdgiOS|EdgA|Edg\//.test(ua)) return "Edge";
  if (/SamsungBrowser/.test(ua)) return "Samsung Internet";
  if (/OPR\/|OPT\//.test(ua)) return "Opera";
  if (/FxiOS|Firefox\//.test(ua)) return "Firefox";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "your browser";
}

export function installHow({ ua, standalone, hasPrompt, maxTouchPoints = 0 }: Env): InstallHow {
  if (standalone) return { kind: "none" };
  const browser = detectBrowser(ua);
  // iPadOS reports itself as a Mac; touch points give it away.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) {
    if (browser === "Safari") return { kind: "ios-safari" };
    const v = ua.match(/OS (\d+)_(\d+)/);
    const ver = v ? Number(v[1]) + Number(v[2]) / 100 : 0;
    return ver >= 16.04 ? { kind: "ios-other", browser } : { kind: "ios-unsupported", browser };
  }
  if (hasPrompt) return { kind: "prompt" };
  if (/Android/.test(ua)) {
    if (browser === "Firefox") return { kind: "android-firefox" };
    if (browser === "Samsung Internet") return { kind: "android-samsung" };
    return { kind: "android-menu", browser };
  }
  return /Mobi/.test(ua) ? { kind: "android-menu", browser } : { kind: "desktop" };
}

const DISMISS_KEY = "local-lib-install-dismissed";
const DAYS_14 = 14 * 864e5;
export const dismissedRecently = (now = Date.now()) => { const t = Number(localStorage.getItem(DISMISS_KEY) ?? 0); return now - t < DAYS_14; };
export const dismissInstall = (now = Date.now()) => { try { localStorage.setItem(DISMISS_KEY, String(now)); } catch { /* private mode */ } };

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** The deferred install prompt (Chromium). Captured as early as possible, in main.tsx. */
export interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
export function captureInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; listeners.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { deferred = null; dismissInstall(Date.now() + 3650 * 864e5); listeners.forEach((f) => f()); });
}
export const installPrompt = () => deferred;
export const onInstallChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  listeners.forEach((f) => f());
  return outcome === "accepted";
}
