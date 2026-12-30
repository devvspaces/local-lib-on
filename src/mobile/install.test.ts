import { describe, expect, it } from "vitest";
import { detectBrowser, installHow } from "./install";

const UA = {
  iosSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1",
  iosChromeOld: "Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/109.0 Mobile/15E148 Safari/604.1",
  iosEdge: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/120.0 Mobile/15E148 Safari/605.1.15",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("install guidance", () => {
  it("names the browser", () => {
    expect(detectBrowser(UA.iosChrome)).toBe("Chrome");
    expect(detectBrowser(UA.iosEdge)).toBe("Edge");
    expect(detectBrowser(UA.samsung)).toBe("Samsung Internet");
    expect(detectBrowser(UA.androidFirefox)).toBe("Firefox");
    expect(detectBrowser(UA.iosSafari)).toBe("Safari");
  });
  it("says nothing when already installed", () => {
    expect(installHow({ ua: UA.iosSafari, standalone: true, hasPrompt: false }).kind).toBe("none");
  });
  it("iOS: Safari's Share menu; other browsers only from iOS 16.4", () => {
    expect(installHow({ ua: UA.iosSafari, standalone: false, hasPrompt: false }).kind).toBe("ios-safari");
    expect(installHow({ ua: UA.iosChrome, standalone: false, hasPrompt: false })).toEqual({ kind: "ios-other", browser: "Chrome" });
    expect(installHow({ ua: UA.iosChromeOld, standalone: false, hasPrompt: false })).toEqual({ kind: "ios-unsupported", browser: "Chrome" });
    expect(installHow({ ua: UA.ipad, standalone: false, hasPrompt: false, maxTouchPoints: 5 }).kind).toBe("ios-safari");
  });
  it("Android: one tap when the browser offers it, else the right menu", () => {
    expect(installHow({ ua: UA.androidChrome, standalone: false, hasPrompt: true }).kind).toBe("prompt");
    expect(installHow({ ua: UA.androidChrome, standalone: false, hasPrompt: false })).toEqual({ kind: "android-menu", browser: "Chrome" });
    expect(installHow({ ua: UA.androidFirefox, standalone: false, hasPrompt: false }).kind).toBe("android-firefox");
    expect(installHow({ ua: UA.samsung, standalone: false, hasPrompt: false }).kind).toBe("android-samsung");
  });
  it("a computer gets a pointer to the phone", () => {
    expect(installHow({ ua: UA.macChrome, standalone: false, hasPrompt: false }).kind).toBe("desktop");
  });
});
