import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster, toast } from "@/components/ui/toast";
import { PromptHost } from "@/components/ui/prompt";
import { MobileApp } from "./ui/MobileApp";
import { loadData } from "./store/db";
import { completeSignIn } from "./sync/dropbox";
import { syncNow, tokenStore } from "./sync/run";
import "./mobile.css";

async function boot() {
  await loadData();
  // Ask the browser not to evict our library (granted automatically for Home Screen apps on iOS).
  navigator.storage?.persist?.().catch(() => {});
  try {
    if (await completeSignIn(tokenStore)) toast("Signed in to Dropbox", "Syncing your library…", "success");
  } catch (e) {
    toast("Dropbox sign-in failed", e instanceof Error ? e.message : String(e), "error");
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
