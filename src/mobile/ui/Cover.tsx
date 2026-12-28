import { useEffect, useState } from "react";
import type { Book } from "@/lib/api";
import { cn } from "@/lib/utils";
import { media } from "../store/db";
import { uidOf } from "../webApi";

/** Covers aren't synced: EPUB covers are saved the first time a book is opened; otherwise a title card. */
export function Cover({ book, className }: { book: Book; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    media.get(`cover:${uidOf(book.id)}`).then((b) => { if (b) { url = URL.createObjectURL(b); setSrc(url); } });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [book.id]);
  if (src) return <img src={src} alt="" className={cn("rounded object-cover shadow-sm", className)} />;
  const hue = [...book.title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <div className={cn("flex items-center justify-center overflow-hidden rounded p-1 text-center shadow-sm", className)} style={{ background: `hsl(${hue} 35% 88%)`, color: `hsl(${hue} 40% 25%)` }}>
      <span className="line-clamp-4 font-serif text-[8px] font-semibold leading-tight">{book.title}</span>
    </div>
  );
}
