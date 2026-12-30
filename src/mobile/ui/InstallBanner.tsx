// "Add Local Lib to your home screen": a one-time banner with the right steps for this browser.
import { useEffect, useState } from "react";
import { Download, MoreVertical, PlusSquare, Share, X } from "lucide-react";
import { dismissInstall, dismissedRecently, installHow, installPrompt, isStandalone, onInstallChange, promptInstall, type InstallHow } from "../install";

const env = (): InstallHow => installHow({ ua: navigator.userAgent, standalone: isStandalone(), hasPrompt: !!installPrompt(), maxTouchPoints: navigator.maxTouchPoints });

export function InstallBanner() {
  const [how, setHow] = useState<InstallHow>(env);
  const [hidden, setHidden] = useState(() => dismissedRecently());
  useEffect(() => onInstallChange(() => { setHow(env()); setHidden(dismissedRecently()); }), []);
  if (hidden || how.kind === "none" || how.kind === "desktop") return null;
  const close = () => { dismissInstall(); setHidden(true); };
  const I = ({ children }: { children: React.ReactNode }) => <span className="mx-0.5 inline-flex translate-y-0.5 items-center">{children}</span>;

  let steps: React.ReactNode;
  switch (how.kind) {
    case "prompt": steps = <>Install it for full-screen reading, offline books and an icon on your home screen.</>; break;
    case "ios-safari": steps = <>Tap <I><Share className="h-4 w-4" /></I> <b>Share</b> in the toolbar, then <I><PlusSquare className="h-4 w-4" /></I> <b>Add to Home Screen</b>.</>; break;
    case "ios-other": steps = <>In {how.browser}, tap <I><Share className="h-4 w-4" /></I> <b>Share</b> (in the address bar or the menu), then <b>Add to Home Screen</b>.</>; break;
    case "ios-unsupported": steps = <>On this iOS version only Safari can add apps to the home screen. Open this page in <b>Safari</b>, then Share → <b>Add to Home Screen</b>.</>; break;
    case "android-firefox": steps = <>Tap the <I><MoreVertical className="h-4 w-4" /></I> menu, then <b>Install</b> (or <b>Add to Home screen</b>).</>; break;
    case "android-samsung": steps = <>Tap the <b>≡</b> menu, then <b>Add page to</b> → <b>Home screen</b>.</>; break;
    case "android-menu": steps = <>In {how.browser}, open the <I><MoreVertical className="h-4 w-4" /></I> menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</>; break;
  }

  return (
    <div role="region" aria-label="Install the app" className="mx-3 mt-3 flex items-start gap-3 rounded-xl border bg-accent/50 p-3 text-sm">
      <img src={`${import.meta.env.BASE_URL}favicon.png`} alt="" className="h-10 w-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Add Local Lib to your home screen</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{steps}</p>
        {how.kind === "prompt" && (
          <button onClick={async () => { if (await promptInstall()) setHidden(true); }} className="mt-2 flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[13px] text-primary-foreground"><Download className="h-4 w-4" />Install</button>
        )}
      </div>
      <button onClick={close} aria-label="Not now" className="-m-1 p-1 text-muted-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}
