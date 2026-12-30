// Research chats from the desktop's assistant, read-only. Citation chips open the cited page.
import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { answerHtml, parseChip, type Chat } from "../research";

export function ResearchView({ chat, onCite }: { chat: Chat; onCite: (at: { bookId: number; page?: number; section?: number }) => void }) {
  const html = useMemo(() => chat.turns.map(answerHtml), [chat]);
  return (
    <div className="space-y-5 px-4 py-3">
      {chat.turns.map((t, i) => (
        <div key={i}>
          {t.user && <p className="ml-8 rounded-xl rounded-br-sm bg-accent px-3 py-2 text-[14px] text-accent-foreground">{t.user}</p>}
          <div className="md-preview mt-2 text-[14px]" onClick={(e) => {
            const a = (e.target as HTMLElement).closest("a");
            const href = a?.getAttribute("href") ?? "";
            if (!a || !/^(open|cite):\/\//.test(href)) return;
            e.preventDefault();
            const at = parseChip(href, t);
            if (at) onCite(at);
          }} dangerouslySetInnerHTML={{ __html: html[i] }} />
          {t.error && <p className="mt-1 text-xs text-destructive">{t.error}</p>}
        </div>
      ))}
      <p className="flex items-center gap-1.5 border-t pt-3 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5" />Asking the assistant is on the desktop app for now. Chats you have there show up here.</p>
    </div>
  );
}
