import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster, toast } from "@/components/ui/toast";
import { PromptHost } from "@/components/ui/prompt";
import { MobileApp } from "./ui/MobileApp";
import { loadData } from "./store/db";
import { completeSignIn, PROVIDERS } from "./sync/oauth";
import { syncNow, tokenStoreFor } from "./sync/run";
import { captureInstallPrompt } from "./install";
import "./mobile.css";

// Chromium fires this early; catch it before React mounts so the banner can offer a one-tap Install.
captureInstallPrompt();

async function boot() {
  await loadData();
  // Ask the browser not to evict our library (granted automatically for Home Screen apps on iOS).
  navigator.storage?.persist?.().catch(() => {});
  try {
    const p = await completeSignIn(tokenStoreFor);
    if (p) toast(`Signed in to ${PROVIDERS[p].name}`, "Syncing your library…", "success");
  } catch (e) {
    toast("Sign-in failed", e instanceof Error ? e.message : String(e), "error");
  }
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ThemeProvider defaultTheme="system" storageKey="local-lib-theme">
        <MobileApp />
        <div className="mobile-toasts"><Toaster /></div>
        <PromptHost />
      </ThemeProvider>
    </React.StrictMode>,
  );
  void syncNow();
}

void boot();
