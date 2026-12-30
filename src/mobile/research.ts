// Research chats synced from the desktop (read-only on the phone). Turns are stored as the desktop saves them,
// with book references as uids: `sources[].book_uid` and `[@<uid>:p.77]` citations in answers.
import type { Source } from "@/lib/assistant";
import { linkAgentCitations, linkCitations } from "@/lib/assistant";
import { renderMarkdown } from "@/lib/markdown";
import { data } from "./store/db";
import { idOf } from "./webApi";
import { parseJson, str } from "./sync/types";

export interface ChatTurn { user: string; answer: string; sources: (Source & { book_uid?: string })[]; mode: "research" | "quick"; error?: string | null; model?: string | null }
export interface Chat { bookUid: string; turns: ChatTurn[]; mode: string; scope: string }

export function chatFor(uid: string): Chat | null {
  const r = data.chats[uid];
  if (!r) return null;
  const turns = parseJson<ChatTurn[]>(r.turns, []).filter((t) => t && (t.user || t.answer));
  return turns.length ? { bookUid: uid, turns, mode: str(r.mode) ?? "research", scope: str(r.scope) ?? "book" } : null;
}

export const allChats = (): Chat[] => Object.keys(data.chats).map(chatFor).filter((c): c is Chat => !!c);

/** An answer as HTML with citation chips: `open://<local id>/p77` (research mode) or `cite://<n>` (quick mode). */
export function answerHtml(t: ChatTurn): string {
  // Citations name books by uid; map them to this phone's local ids (unknown books keep a plain label).
  const local = (t.answer ?? "").replace(/\[@([A-Za-z0-9_-]+):/g, (m, uid: string) => (data.books[uid] ? `[${idOf(uid)}:` : m.replace("@" + uid, "book")));
  const html = renderMarkdown(local);
  if (t.mode === "research") {
    return linkAgentCitations(html, (id) => Object.values(data.books).find((b) => idOf(str(b.uid)!) === id)?.title as string | undefined);
  }
  return linkCitations(html, (t.sources ?? []).map((s) => ({ ...s, book_id: s.book_uid && data.books[s.book_uid] ? idOf(s.book_uid) : s.book_id })));
}

/** Where a tapped chip points: a book (local id) and a page or section. */
export function parseChip(href: string, t: ChatTurn): { bookId: number; page?: number; section?: number } | null {
  let m = href.match(/^open:\/\/(\d+)\/([ps])(\d+)/);
  if (m) return { bookId: Number(m[1]), ...(m[2] === "p" ? { page: Number(m[3]) } : { section: Number(m[3]) }) };
  m = href.match(/^cite:\/\/(\d+)/);
  if (m) {
    const s = t.sources?.find((x) => x.n === Number(m![1]));
    const uid = s?.book_uid;
    const lm = s?.loc.match(/^([ps])(\d+)/);
    if (uid && data.books[uid] && lm) return { bookId: idOf(uid), ...(lm[1] === "p" ? { page: Number(lm[2]) } : { section: Number(lm[2]) }) };
  }
  return null;
}
