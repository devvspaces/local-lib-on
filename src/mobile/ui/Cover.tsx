import { useEffect, useState } from "react";
import type { Book } from "@/lib/api";
import { cn } from "@/lib/utils";
import { data, media, useDataVersion } from "../store/db";
import { uidOf } from "../webApi";

/**
 * The desktop's cover (synced by content hash as `cover:<hash>`), else the EPUB cover this phone saved when the
 * book was first opened (`cover:<uid>`), else a title card.
 */
export function Cover({ book, className }: { book: Book; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const v = useDataVersion((s) => s.v); // a cover that arrives with a sync shows without a reload
  const uid = uidOf(book.id);
  const hash = typeof data.books[uid]?.cover === "string" ? (data.books[uid].cover as string) : null;
  useEffect(() => {
    let url: string | null = null, dead = false;
    (async () => (hash && (await media.get(`cover:${hash}`))) || (await media.get(`cover:${uid}`)))().then((b) => {
      if (b && !dead) { url = URL.createObjectURL(b); setSrc(url); }
    });
    return () => { dead = true; if (url) URL.revokeObjectURL(url); };
  }, [uid, hash, src === null ? v : 0]);
  if (src) return <img src={src} alt="" className={cn("rounded object-cover shadow-sm", className)} />;
  const hue = [...book.title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <div className={cn("flex items-center justify-center overflow-hidden rounded p-1 text-center shadow-sm", className)} style={{ background: `hsl(${hue} 35% 88%)`, color: `hsl(${hue} 40% 25%)` }}>
      <span className="line-clamp-4 font-serif text-[8px] font-semibold leading-tight">{book.title}</span>
    </div>
  );
}
